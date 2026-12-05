// =====================================================================
// VetConnect - Rutas del inventario de medicamentos (HU-8)
// Archivo: backend/routes/medicamentos.js
//
// Qué hace este archivo:
// Maneja el inventario de medicamentos de la veterinaria:
//   POST   /api/medicamentos                -> registrar un medicamento nuevo
//   GET    /api/medicamentos                -> ver todos los medicamentos
//   GET    /api/medicamentos/:id            -> ver uno solo
//   PUT    /api/medicamentos/:id            -> editar sus datos (nombre, tipo,
//                                              cantidad, unidad, vencimiento)
//   PATCH  /api/medicamentos/:id/cantidad   -> registrar una ENTRADA (agregar
//                                              unidades) o una SALIDA (retirar)
//   PATCH  /api/medicamentos/:id/estado     -> marcar como inactivo o activo
//
// Detalles importantes:
//   - Campos obligatorios: nombre, tipo, cantidad disponible y fecha de
//     vencimiento. Si falta alguno, dice exactamente cuál. La unidad de
//     medida es opcional.
//   - Cada medicamento sale con un "estado" que se calcula solo:
//       inactivo   -> se marcó como inactivo (no se borra, queda en el historial)
//       agotado    -> está activo y su cantidad llegó a cero
//       disponible -> está activo y todavía tiene unidades
//   - La cantidad nunca puede quedar por debajo de cero: una salida más
//     grande que lo que hay se rechaza (la base de datos también lo vigila).
//   - Las entradas y salidas se hacen en una sola instrucción a la base de
//     datos, así dos personas registrando a la vez no se pisan el cálculo.
//   - Un medicamento inactivo no admite entradas ni salidas hasta que se
//     vuelva a activar.
//   - Todas las rutas exigen sesión iniciada (ver verificarToken).
// =====================================================================

const express = require('express');
const pool = require('../db');
const verificarToken = require('../middleware/verificarToken');
const soloAdmin = require('../middleware/soloAdmin');

const router = express.Router();

// El "portero": todas las rutas de este archivo piden sesión iniciada
router.use(verificarToken);

// ---------------------------------------------------------------------
// CONSULTA BASE
// Trae cada medicamento con su estado ya calculado.
// Notas:
//   - La fecha de vencimiento se convierte a texto "AAAA-MM-DD" para que
//     no cambie de día por las zonas horarias (null si no tiene).
// ---------------------------------------------------------------------
const CONSULTA_BASE = `
  SELECT id, nombre, tipo, cantidad_disponible, unidad_medida,
         to_char(fecha_vencimiento, 'YYYY-MM-DD') AS fecha_vencimiento,
         activo,
         CASE
           WHEN NOT activo THEN 'inactivo'
           WHEN cantidad_disponible = 0 THEN 'agotado'
           ELSE 'disponible'
         END AS estado
  FROM medicamentos
`;

// ---------------------------------------------------------------------
// LÍMITES PARA VALIDAR (los largos coinciden con la base de datos)
// ---------------------------------------------------------------------
const MAX_NOMBRE = 150;
const MAX_TIPO = 50;
const MAX_UNIDAD = 20;
const MAX_CANTIDAD = 1000000; // un tope razonable para que nadie escriba un número absurdo

// Comprueba que un texto "AAAA-MM-DD" sea una fecha real
// (por ejemplo, rechaza 2026-02-31)
function esFechaReal(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [anio, mes, dia] = texto.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

// Convierte el id de la dirección en número (o null si no sirve)
function leerId(valor) {
  const id = Number(valor);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// ---------------------------------------------------------------------
// FUNCIÓN: validarMedicamento
// Revisa los datos de un medicamento (sirve para registrar y para editar).
// Devuelve { error } si algo está mal, o { datos } ya limpios.
// ---------------------------------------------------------------------
function validarMedicamento(body) {
  const nombre = String(body.nombre ?? '').trim();
  const tipo = String(body.tipo ?? '').trim();
  const cantidadTexto = String(body.cantidad_disponible ?? '').trim();
  const unidad = String(body.unidad_medida ?? '').trim();
  const vencimiento = String(body.fecha_vencimiento ?? '').trim();

  // Campos obligatorios: dice exactamente cuál falta
  const faltantes = [];
  if (!nombre) faltantes.push('nombre');
  if (!tipo) faltantes.push('tipo');
  if (cantidadTexto === '') faltantes.push('cantidad disponible');
  if (!vencimiento) faltantes.push('fecha de vencimiento');

  if (faltantes.length > 0) {
    return { error: 'Falta completar: ' + faltantes.join(', '), faltantes };
  }

  if (nombre.length > MAX_NOMBRE) {
    return { error: `El nombre no puede tener más de ${MAX_NOMBRE} caracteres` };
  }
  if (tipo.length > MAX_TIPO) {
    return { error: `El tipo no puede tener más de ${MAX_TIPO} caracteres` };
  }
  if (unidad.length > MAX_UNIDAD) {
    return { error: `La unidad de medida no puede tener más de ${MAX_UNIDAD} caracteres` };
  }

  // La cantidad: un número entero de 0 en adelante
  if (!/^\d+$/.test(cantidadTexto)) {
    return { error: 'La cantidad disponible debe ser un número entero (0 o más)' };
  }
  const cantidad = Number(cantidadTexto);
  if (cantidad > MAX_CANTIDAD) {
    return { error: `La cantidad disponible no puede ser mayor a ${MAX_CANTIDAD}` };
  }

  if (!esFechaReal(vencimiento)) {
    return { error: 'La fecha de vencimiento no es una fecha válida' };
  }

  return {
    datos: {
      nombre,
      tipo,
      cantidad_disponible: cantidad,
      unidad_medida: unidad || null,
      fecha_vencimiento: vencimiento,
    },
  };
}

// Busca un medicamento por su id con la consulta base (o null si no existe)
async function buscarPorId(id) {
  const resultado = await pool.query(CONSULTA_BASE + ' WHERE id = $1', [id]);
  return resultado.rows[0] || null;
}

// ---------------------------------------------------------------------
// POST /api/medicamentos
// Registra un medicamento nuevo.
// Recibe: nombre, tipo, cantidad_disponible, unidad_medida, fecha_vencimiento
// ---------------------------------------------------------------------
router.post('/', soloAdmin, async (req, res) => {
  const { error, faltantes, datos } = validarMedicamento(req.body);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

  try {
    const resultado = await pool.query(
      `INSERT INTO medicamentos
         (nombre, tipo, cantidad_disponible, unidad_medida, fecha_vencimiento)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [
        datos.nombre,
        datos.tipo,
        datos.cantidad_disponible,
        datos.unidad_medida,
        datos.fecha_vencimiento,
      ]
    );

    res.status(201).json({
      mensaje: 'Medicamento registrado correctamente',
      medicamento: await buscarPorId(resultado.rows[0].id),
    });
  } catch (err) {
    console.error('Error al registrar el medicamento:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al registrar el medicamento' });
  }
});

// ---------------------------------------------------------------------
// GET /api/medicamentos
// Devuelve todos los medicamentos (activos e inactivos), por nombre.
// El que muestra la lista se encarga de separarlos por estado.
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const resultado = await pool.query(CONSULTA_BASE + ' ORDER BY nombre, id');
    res.json(resultado.rows);
  } catch (err) {
    console.error('Error al consultar los medicamentos:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar los medicamentos' });
  }
});

// ---------------------------------------------------------------------
// GET /api/medicamentos/:id
// Devuelve un solo medicamento.
// ---------------------------------------------------------------------
router.get('/:id', async (req, res) => {
  const id = leerId(req.params.id);
  if (!id) {
    return res.status(400).json({ mensaje: 'Identificador de medicamento no válido' });
  }

  try {
    const medicamento = await buscarPorId(id);
    if (!medicamento) {
      return res.status(404).json({ mensaje: 'Medicamento no encontrado' });
    }
    res.json(medicamento);
  } catch (err) {
    console.error('Error al consultar el medicamento:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar el medicamento' });
  }
});

// ---------------------------------------------------------------------
// PUT /api/medicamentos/:id
// Edita los datos de un medicamento (nombre, tipo, cantidad, unidad y
// fecha de vencimiento). No cambia si está activo o inactivo: eso se
// hace con la ruta de estado.
// ---------------------------------------------------------------------
router.put('/:id', soloAdmin, async (req, res) => {
  const id = leerId(req.params.id);
  if (!id) {
    return res.status(400).json({ mensaje: 'Identificador de medicamento no válido' });
  }

  const { error, faltantes, datos } = validarMedicamento(req.body);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

  try {
    const resultado = await pool.query(
      `UPDATE medicamentos
       SET nombre = $1, tipo = $2, cantidad_disponible = $3,
           unidad_medida = $4, fecha_vencimiento = $5
       WHERE id = $6
       RETURNING id`,
      [
        datos.nombre,
        datos.tipo,
        datos.cantidad_disponible,
        datos.unidad_medida,
        datos.fecha_vencimiento,
        id,
      ]
    );
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Medicamento no encontrado' });
    }

    res.json({
      mensaje: 'Medicamento actualizado correctamente',
      medicamento: await buscarPorId(id),
    });
  } catch (err) {
    console.error('Error al editar el medicamento:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al editar el medicamento' });
  }
});

// ---------------------------------------------------------------------
// PATCH /api/medicamentos/:id/cantidad
// Registra una entrada (agrega unidades) o una salida (retira unidades).
// Recibe: tipo ("entrada" o "salida") y cantidad (entero mayor que cero)
// ---------------------------------------------------------------------
router.patch('/:id/cantidad', soloAdmin, async (req, res) => {
  const id = leerId(req.params.id);
  if (!id) {
    return res.status(400).json({ mensaje: 'Identificador de medicamento no válido' });
  }

  const tipo = req.body.tipo;
  if (tipo !== 'entrada' && tipo !== 'salida') {
    return res.status(400).json({
      mensaje: 'Debes indicar si es una entrada (agregar) o una salida (retirar)',
    });
  }

  const cantidadTexto = String(req.body.cantidad ?? '').trim();
  const cantidad = Number(cantidadTexto);
  if (!/^\d+$/.test(cantidadTexto) || cantidad < 1 || cantidad > MAX_CANTIDAD) {
    return res.status(400).json({
      mensaje: 'La cantidad debe ser un número entero mayor que cero',
    });
  }

  const cambio = tipo === 'entrada' ? cantidad : -cantidad;

  try {
    // Todo en una sola instrucción: solo se actualiza si el medicamento
    // está activo y la cantidad resultante queda entre 0 y el tope.
    const resultado = await pool.query(
      `UPDATE medicamentos
       SET cantidad_disponible = cantidad_disponible + $1
       WHERE id = $2 AND activo = true
         AND cantidad_disponible + $1 BETWEEN 0 AND ${MAX_CANTIDAD}
       RETURNING id`,
      [cambio, id]
    );

    // No se actualizó nada: se averigua por qué para dar el mensaje correcto
    if (resultado.rows.length === 0) {
      const actual = await buscarPorId(id);
      if (!actual) {
        return res.status(404).json({ mensaje: 'Medicamento no encontrado' });
      }
      if (!actual.activo) {
        return res.status(409).json({
          mensaje: 'Este medicamento está inactivo. Actívalo para registrar movimientos',
        });
      }
      if (tipo === 'salida') {
        return res.status(409).json({
          mensaje: `No hay suficientes unidades: solo quedan ${actual.cantidad_disponible}`,
        });
      }
      return res.status(409).json({
        mensaje: `La cantidad disponible no puede ser mayor a ${MAX_CANTIDAD}`,
      });
    }

    const medicamento = await buscarPorId(id);
    let mensaje = tipo === 'entrada' ? 'Entrada registrada correctamente' : 'Salida registrada correctamente';
    if (medicamento.estado === 'agotado') {
      mensaje += '. El medicamento quedó agotado';
    }

    res.json({ mensaje, medicamento });
  } catch (err) {
    console.error('Error al registrar el movimiento:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al registrar el movimiento' });
  }
});

// ---------------------------------------------------------------------
// PATCH /api/medicamentos/:id/estado
// Marca un medicamento como inactivo (activo: false) o lo vuelve a
// activar (activo: true). No se borra nada, para conservar el historial.
// ---------------------------------------------------------------------
router.patch('/:id/estado', soloAdmin, async (req, res) => {
  const id = leerId(req.params.id);
  if (!id) {
    return res.status(400).json({ mensaje: 'Identificador de medicamento no válido' });
  }

  const { activo } = req.body;
  if (typeof activo !== 'boolean') {
    return res.status(400).json({
      mensaje: 'Debes indicar si el medicamento queda activo (true) o inactivo (false)',
    });
  }

  try {
    const resultado = await pool.query(
      'UPDATE medicamentos SET activo = $1 WHERE id = $2 RETURNING id',
      [activo, id]
    );
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Medicamento no encontrado' });
    }

    res.json({
      mensaje: activo
        ? 'Medicamento activado correctamente'
        : 'Medicamento marcado como inactivo',
      medicamento: await buscarPorId(id),
    });
  } catch (err) {
    console.error('Error al cambiar el estado del medicamento:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al cambiar el estado' });
  }
});

module.exports = router;
