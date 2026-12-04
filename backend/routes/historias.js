// =====================================================================
// VetConnect - Rutas de historias clínicas (HU-4)
// Archivo: backend/routes/historias.js
//
// Qué hace este archivo:
// Maneja las historias clínicas de las mascotas. Cada atención que hace
// un veterinario queda como UNA entrada nueva en la historia de la
// mascota, con sus medicamentos recetados:
//   POST  /api/historias            -> registrar una entrada nueva
//   GET   /api/historias            -> ver las entradas (todas, o solo las de
//                                      una mascota con ?mascota_id=5)
//   GET   /api/historias/:id        -> ver una sola entrada
//
// Detalles importantes:
//   - Las entradas NO se editan ni se borran: la historia clínica solo
//     crece. Así nunca se sobrescribe un registro anterior (criterio de HU-4).
//   - Campos obligatorios: mascota, veterinario, fecha de atención, motivo
//     de consulta y diagnóstico. Si falta alguno, dice exactamente cuál.
//   - Solo se puede elegir un veterinario que exista y esté ACTIVO (los
//     inhabilitados no aparecen para nuevas historias, ver HU-9).
//   - Los medicamentos recetados SOLO se pueden elegir del inventario
//     (HU-8). Cada uno lleva la cantidad de unidades que se entregan, y
//     al guardar la historia esas unidades se DESCUENTAN del inventario
//     en la misma operación: o se guarda todo (historia y descuentos), o
//     no se guarda nada. Si no alcanzan las unidades, o el medicamento
//     está inactivo, la historia no se guarda y dice cuál es el problema.
//   - Todas las rutas exigen sesión iniciada (ver verificarToken).
// =====================================================================

const express = require('express');
const pool = require('../db');
const verificarToken = require('../middleware/verificarToken');

const router = express.Router();

// El "portero": todas las rutas de este archivo piden sesión iniciada
router.use(verificarToken);

// ---------------------------------------------------------------------
// CONSULTA BASE
// Trae cada entrada con todo lo necesario para mostrarla: los datos de
// la atención, un resumen de la mascota (con su foto y el nombre de su
// propietario), el veterinario que atendió y la lista de medicamentos.
// Notas:
//   - La fecha se convierte a texto "AAAA-MM-DD" para que no cambie de
//     día por las zonas horarias, y el peso a número normal.
//   - Las entradas más recientes salen primero.
// ---------------------------------------------------------------------
const CONSULTA_BASE = `
  SELECT h.id,
         to_char(h.fecha_atencion, 'YYYY-MM-DD') AS fecha_atencion,
         h.motivo_consulta,
         h.peso_actual_kg::float8 AS peso_actual_kg,
         h.diagnostico,
         h.tratamiento,
         h.observaciones,
         json_build_object(
           'id', m.id,
           'nombre', m.nombre,
           'especie', m.especie,
           'foto', CASE WHEN m.foto_archivo IS NULL THEN NULL
                        ELSE '/uploads/mascotas/' || m.foto_archivo END,
           'propietario', p.nombre_completo
         ) AS mascota,
         json_build_object(
           'id', v.id,
           'nombre_completo', v.nombre_completo,
           'especialidad', v.especialidad
         ) AS veterinario,
         COALESCE(
           (SELECT json_agg(
                     json_build_object(
                       'id', r.id,
                       'nombre', r.nombre_medicamento,
                       'dosis', r.dosis,
                       'duracion', r.duracion,
                       'cantidad', r.cantidad_descontada
                     ) ORDER BY r.id)
            FROM medicamentos_recetados r
            WHERE r.historia_clinica_id = h.id),
           '[]'
         ) AS medicamentos
  FROM historias_clinicas h
  JOIN mascotas m ON m.id = h.mascota_id
  JOIN propietarios p ON p.id = m.propietario_id
  JOIN veterinarios v ON v.id = h.veterinario_id
`;
const ORDEN = 'ORDER BY h.fecha_atencion DESC, h.id DESC';

// ---------------------------------------------------------------------
// FORMATOS Y LÍMITES PARA VALIDAR
// ---------------------------------------------------------------------
const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/; // 2026-03-15

// Largo máximo de la dosis y la duración (coincide con la base de datos)
const MAX_DOSIS = 100;
const MAX_DURACION = 100;

// Tope de unidades de un medicamento en una sola receta (el mismo del inventario)
const MAX_CANTIDAD_MEDICAMENTO = 1000000;

// Largo máximo de los textos libres (para que nadie pegue un libro entero)
const MAX_TEXTO = 5000;

// Comprueba que un texto "AAAA-MM-DD" sea una fecha real
// (por ejemplo, rechaza 2024-02-31)
function fechaValida(texto) {
  if (!FORMATO_FECHA.test(texto)) return false;
  const [anio, mes, dia] = texto.split('-').map(Number);
  const fecha = new Date(anio, mes - 1, dia);
  return (
    fecha.getFullYear() === anio &&
    fecha.getMonth() === mes - 1 &&
    fecha.getDate() === dia
  );
}

// ---------------------------------------------------------------------
// ERRORES DEL INVENTARIO (HU-8)
// Cuando un medicamento no se puede descontar, se lanza este error para
// salir de la transacción (así se deshace todo) y responderle a la
// persona con un mensaje claro.
// ---------------------------------------------------------------------
class ErrorDeInventario extends Error {
  constructor(mensaje, estado = 409) {
    super(mensaje);
    this.estado = estado;
  }
}

// Explica por qué no se pudo descontar un medicamento.
//   actual   -> la fila del medicamento (o undefined si ya no existe)
//   pedidas  -> las unidades que se querían descontar
function mensajeDeInventario(actual, pedidas) {
  if (!actual) {
    return 'Uno de los medicamentos elegidos ya no existe en el inventario';
  }
  if (!actual.activo) {
    return `«${actual.nombre}» está inactivo en el inventario y no se puede recetar`;
  }
  if (actual.cantidad_disponible === 0) {
    return `«${actual.nombre}» está agotado en el inventario`;
  }
  return `No hay suficientes unidades de «${actual.nombre}»: se piden ${pedidas} y solo quedan ${actual.cantidad_disponible}`;
}

// ---------------------------------------------------------------------
// FUNCIÓN: validarHistoria
// Revisa los datos que llegan del formulario. Devuelve { error, faltantes }
// si algo está mal, o { datos } con la información ya limpia.
//
// Cumple el criterio de HU-4: si falta un campo obligatorio (fecha,
// motivo de consulta o diagnóstico), dice específicamente cuál falta.
// ---------------------------------------------------------------------
function validarHistoria(body) {
  const limpiar = (valor) => String(valor ?? '').trim();

  const mascotaId = Number(body.mascota_id);
  const veterinarioId = Number(body.veterinario_id);
  const fecha = limpiar(body.fecha_atencion);
  const motivo = limpiar(body.motivo_consulta);
  const diagnostico = limpiar(body.diagnostico);
  const tratamiento = limpiar(body.tratamiento);
  const observaciones = limpiar(body.observaciones);

  // 1. Campos obligatorios que faltan
  const faltantes = [];
  if (!Number.isInteger(mascotaId) || mascotaId <= 0) faltantes.push('mascota');
  if (!Number.isInteger(veterinarioId) || veterinarioId <= 0) {
    faltantes.push('veterinario que realizó la atención');
  }
  if (!fecha) faltantes.push('fecha de atención');
  if (!motivo) faltantes.push('motivo de consulta');
  if (!diagnostico) faltantes.push('diagnóstico');

  if (faltantes.length > 0) {
    return {
      error: 'Falta completar: ' + faltantes.join(', '),
      faltantes,
    };
  }

  // 2. Fecha de atención: debe ser real y no futura
  if (!fechaValida(fecha)) {
    return { error: 'La fecha de atención no es válida' };
  }
  const [anio, mes, dia] = fecha.split('-').map(Number);
  if (new Date(anio, mes - 1, dia) > new Date()) {
    return { error: 'La fecha de atención no puede ser futura' };
  }

  // 3. Peso actual (opcional): número mayor que cero. Se acepta coma o
  //    punto decimal (12,5 o 12.5)
  let peso = null;
  const pesoTexto = limpiar(body.peso_actual_kg).replace(',', '.');
  if (pesoTexto !== '') {
    peso = Number(pesoTexto);
    if (!Number.isFinite(peso) || peso <= 0 || peso >= 1000) {
      return { error: 'El peso debe ser un número mayor que cero, en kilogramos' };
    }
    peso = Math.round(peso * 100) / 100; // máximo dos decimales
  }

  // 4. Largo de los textos libres
  const textos = [
    ['el motivo de consulta', motivo],
    ['el diagnóstico', diagnostico],
    ['el tratamiento', tratamiento],
    ['las observaciones', observaciones],
  ];
  for (const [etiqueta, valor] of textos) {
    if (valor.length > MAX_TEXTO) {
      return { error: `Revisa ${etiqueta}: es demasiado largo (máximo ${MAX_TEXTO} caracteres)` };
    }
  }

  // 5. Medicamentos recetados (opcionales). Se eligen del inventario: cada
  //    fila lleva el id del medicamento, la cantidad que se entrega, la
  //    dosis y la duración. Las filas completamente vacías se ignoran; si
  //    una fila tiene algo, debe estar completa.
  const medicamentos = [];
  const idsUsados = new Set();
  const lista = Array.isArray(body.medicamentos) ? body.medicamentos : [];
  for (const fila of lista) {
    const idTexto = limpiar(fila?.medicamento_id);
    const cantidadTexto = limpiar(fila?.cantidad);
    const dosis = limpiar(fila?.dosis);
    const duracion = limpiar(fila?.duracion);

    if (!idTexto && !cantidadTexto && !dosis && !duracion) continue;

    const medicamentoId = Number(idTexto);
    if (!Number.isInteger(medicamentoId) || medicamentoId <= 0) {
      return { error: 'Elige el medicamento del inventario en cada fila de medicamentos' };
    }
    if (idsUsados.has(medicamentoId)) {
      return { error: 'Un medicamento está repetido: deja una sola fila y ajusta su cantidad' };
    }
    idsUsados.add(medicamentoId);

    const cantidad = Number(cantidadTexto);
    if (!/^\d+$/.test(cantidadTexto) || cantidad < 1 || cantidad > MAX_CANTIDAD_MEDICAMENTO) {
      return { error: 'La cantidad de cada medicamento debe ser un número entero mayor que cero' };
    }
    if (!dosis || !duracion) {
      return { error: 'Cada medicamento necesita su dosis y su duración' };
    }
    if (dosis.length > MAX_DOSIS) {
      return { error: `La dosis de un medicamento es demasiado larga (máximo ${MAX_DOSIS} caracteres)` };
    }
    if (duracion.length > MAX_DURACION) {
      return { error: `La duración de un medicamento es demasiado larga (máximo ${MAX_DURACION} caracteres)` };
    }
    medicamentos.push({ medicamento_id: medicamentoId, cantidad, dosis, duracion });
  }

  // Todo bien: devuelve los datos limpios. Lo que venga vacío y sea
  // opcional se guarda como null (vacío) en la base de datos.
  return {
    datos: {
      mascota_id: mascotaId,
      veterinario_id: veterinarioId,
      fecha_atencion: fecha,
      motivo_consulta: motivo,
      peso_actual_kg: peso,
      diagnostico,
      tratamiento: tratamiento || null,
      observaciones: observaciones || null,
      medicamentos,
    },
  };
}

// ---------------------------------------------------------------------
// REGISTRAR UNA ENTRADA DE HISTORIA CLÍNICA (HU-4)
// Guarda la atención, sus medicamentos y el descuento del inventario en
// una sola operación ("transacción"): o se guarda todo, o no se guarda
// nada. Siempre crea una entrada NUEVA: nunca modifica las anteriores.
// ---------------------------------------------------------------------
router.post('/', async (req, res) => {
  // 1. Valida los datos que llegaron
  const { error, faltantes, datos } = validarHistoria(req.body);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

  let cliente;
  try {
    // 2. Revisa que la mascota exista
    const mascota = await pool.query('SELECT id FROM mascotas WHERE id = $1', [datos.mascota_id]);
    if (mascota.rows.length === 0) {
      return res.status(400).json({ mensaje: 'La mascota seleccionada no existe' });
    }

    // 3. Revisa que el veterinario exista y esté activo
    const veterinario = await pool.query(
      'SELECT id FROM veterinarios WHERE id = $1 AND activo = TRUE',
      [datos.veterinario_id]
    );
    if (veterinario.rows.length === 0) {
      return res.status(400).json({
        mensaje: 'El veterinario seleccionado no existe o está inhabilitado',
      });
    }

    // 4. Abre la transacción y guarda la entrada
    cliente = await pool.connect();
    await cliente.query('BEGIN');

    const nueva = await cliente.query(
      `INSERT INTO historias_clinicas
         (mascota_id, veterinario_id, fecha_atencion, motivo_consulta,
          peso_actual_kg, diagnostico, tratamiento, observaciones)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        datos.mascota_id, datos.veterinario_id, datos.fecha_atencion,
        datos.motivo_consulta, datos.peso_actual_kg, datos.diagnostico,
        datos.tratamiento, datos.observaciones,
      ]
    );
    const historiaId = nueva.rows[0].id;

    // 5. Descuenta del inventario cada medicamento recetado (HU-8).
    //    Se hace en una sola instrucción por medicamento: solo descuenta si
    //    está activo y tiene unidades suficientes, así dos personas
    //    guardando a la vez no pueden dejar el inventario en negativo.
    //    Se recorren ordenados por id para que dos historias a la vez no
    //    se bloqueen entre sí.
    const inventario = new Map(); // id del medicamento -> { nombre, quedan }
    const ordenados = [...datos.medicamentos].sort((a, b) => a.medicamento_id - b.medicamento_id);
    for (const med of ordenados) {
      const descuento = await cliente.query(
        `UPDATE medicamentos
         SET cantidad_disponible = cantidad_disponible - $1
         WHERE id = $2 AND activo = TRUE AND cantidad_disponible >= $1
         RETURNING nombre, cantidad_disponible`,
        [med.cantidad, med.medicamento_id]
      );

      if (descuento.rows.length === 0) {
        // No se pudo descontar: se averigua por qué para explicarlo bien
        const actual = await cliente.query(
          'SELECT nombre, activo, cantidad_disponible FROM medicamentos WHERE id = $1',
          [med.medicamento_id]
        );
        throw new ErrorDeInventario(mensajeDeInventario(actual.rows[0], med.cantidad));
      }

      inventario.set(med.medicamento_id, {
        nombre: descuento.rows[0].nombre,
        quedan: descuento.rows[0].cantidad_disponible,
      });
    }

    // 6. Guarda sus medicamentos recetados (en el orden en que se escribieron),
    //    con el medicamento del inventario y las unidades descontadas
    for (const med of datos.medicamentos) {
      await cliente.query(
        `INSERT INTO medicamentos_recetados
           (historia_clinica_id, nombre_medicamento, dosis, duracion,
            medicamento_id, cantidad_descontada)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          historiaId,
          inventario.get(med.medicamento_id).nombre,
          med.dosis,
          med.duracion,
          med.medicamento_id,
          med.cantidad,
        ]
      );
    }

    // 7. Confirma todo
    await cliente.query('COMMIT');

    // 8. Devuelve la entrada completa para que aparezca de inmediato. Si algún
    //    medicamento quedó en cero, lo avisa en el mensaje.
    const agotados = [...inventario.values()].filter((i) => i.quedan === 0).map((i) => i.nombre);
    let mensaje = 'Historia clínica registrada correctamente';
    if (datos.medicamentos.length > 0) mensaje += ' y medicamentos descontados del inventario';
    if (agotados.length > 0) mensaje += `. Quedó agotado: ${agotados.join(', ')}`;

    const completa = await pool.query(`${CONSULTA_BASE} WHERE h.id = $1`, [historiaId]);
    res.status(201).json({
      mensaje,
      historia: completa.rows[0],
    });
  } catch (err) {
    // Si algo falló, deshace todo lo que se alcanzó a guardar (la historia
    // y también los descuentos del inventario)
    if (cliente) await cliente.query('ROLLBACK').catch(() => {});

    // Problema con el inventario (no alcanza, está inactivo...): se explica
    if (err instanceof ErrorDeInventario) {
      return res.status(err.estado).json({ mensaje: err.message });
    }
    console.error('Error al registrar historia clínica:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al registrar la historia clínica' });
  } finally {
    // Libera la conexión para que otros la puedan usar
    if (cliente) cliente.release();
  }
});

// ---------------------------------------------------------------------
// LISTA DE ENTRADAS (HU-4)
// Devuelve las entradas más recientes primero. Con ?mascota_id=5 devuelve
// solo las de esa mascota (su historia clínica completa).
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    let condicion = '';
    const valores = [];

    if (req.query.mascota_id !== undefined) {
      const mascotaId = Number(req.query.mascota_id);
      if (!Number.isInteger(mascotaId) || mascotaId <= 0) {
        return res.status(400).json({ mensaje: 'Identificador de mascota no válido' });
      }
      condicion = 'WHERE h.mascota_id = $1';
      valores.push(mascotaId);
    }

    const resultado = await pool.query(`${CONSULTA_BASE} ${condicion} ${ORDEN}`, valores);
    res.json(resultado.rows);
  } catch (err) {
    console.error('Error al listar historias clínicas:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar las historias clínicas' });
  }
});

// ---------------------------------------------------------------------
// VER UNA ENTRADA (HU-4)
// ---------------------------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ mensaje: 'Identificador de historia clínica no válido' });
    }

    const resultado = await pool.query(`${CONSULTA_BASE} WHERE h.id = $1`, [id]);
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Historia clínica no encontrada' });
    }
    res.json(resultado.rows[0]);
  } catch (err) {
    console.error('Error al consultar historia clínica:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar la historia clínica' });
  }
});

// Exporta el router para que server.js pueda conectarlo
module.exports = router;
