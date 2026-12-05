// =====================================================================
// VetConnect - Rutas de veterinarios (HU-2 y HU-9)
// Archivo: backend/routes/veterinarios.js
//
// Qué hace este archivo:
// Define las rutas para manejar al personal de la veterinaria:
//   POST   /api/veterinarios              -> registrar un veterinario (HU-2)
//   GET    /api/veterinarios              -> ver la lista (HU-9)
//   GET    /api/veterinarios/:id          -> ver uno solo (HU-9)
//   PUT    /api/veterinarios/:id          -> editar sus datos (HU-9)
//   PATCH  /api/veterinarios/:id/estado   -> inhabilitar o habilitar (HU-9)
//
// No hay ruta para borrar: los veterinarios se inhabilitan, no se
// eliminan, para conservar el historial de las atenciones que hicieron.
// Todas las rutas exigen sesión iniciada (ver verificarToken).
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
// Trae los datos del veterinario junto con todos sus horarios en una
// sola consulta. Los horarios llegan como una lista dentro de cada
// veterinario, por ejemplo:
//   horarios: [{ dia_semana: 1, hora_inicio: "08:00", hora_fin: "12:00" }]
// Se usa en varias rutas, por eso la guardamos en una variable.
// ---------------------------------------------------------------------
const CONSULTA_BASE = `
  SELECT v.id, v.nombre_completo, v.documento, v.tarjeta_profesional,
         v.especialidad, v.correo, v.telefono, v.activo,
         (v.usuario_id IS NOT NULL) AS tiene_cuenta,
            CASE WHEN v.foto_archivo IS NULL THEN NULL
              ELSE '/uploads/veterinarios/' || v.foto_archivo END AS foto,
         COALESCE(
           json_agg(
             json_build_object(
               'id', h.id,
               'dia_semana', h.dia_semana,
               'hora_inicio', to_char(h.hora_inicio, 'HH24:MI'),
               'hora_fin', to_char(h.hora_fin, 'HH24:MI')
             ) ORDER BY h.dia_semana, h.hora_inicio
           ) FILTER (WHERE h.id IS NOT NULL),
           '[]'
         ) AS horarios
  FROM veterinarios v
  LEFT JOIN horarios_veterinario h ON h.veterinario_id = v.id
`;

// Cierre de la consulta: agrupa los horarios por veterinario y ordena
// la lista alfabéticamente por nombre
const AGRUPAR = `GROUP BY v.id ORDER BY v.nombre_completo`;

// ---------------------------------------------------------------------
// FORMATOS PARA VALIDAR
// ---------------------------------------------------------------------
const FORMATO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;    // 08:00, 14:30, etc.
const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;  // algo@algo.algo

// ---------------------------------------------------------------------
// FUNCIÓN: validarVeterinario
// Revisa los datos que llegan del formulario, tanto al registrar como
// al editar. Devuelve { error, faltantes } si algo está mal, o
// { datos } con la información ya limpia si todo está bien.
// Cumple el criterio de HU-2: si falta un campo obligatorio, dice
// específicamente cuál falta.
// ---------------------------------------------------------------------
function validarVeterinario(body) {
  // Limpia los textos (quita espacios de más). Si no vienen, quedan vacíos.
  const nombre = String(body.nombre_completo ?? '').trim();
  const documento = String(body.documento ?? '').trim();
  const tarjeta = String(body.tarjeta_profesional ?? '').trim();
  const especialidad = String(body.especialidad ?? '').trim();
  const correo = String(body.correo ?? '').trim().toLowerCase();
  const telefono = String(body.telefono ?? '').trim();
  const horarios = body.horarios;

  // Arma la lista de campos obligatorios que faltan
  const faltantes = [];
  if (!nombre) faltantes.push('nombre completo');
  if (!documento) faltantes.push('número de documento');
  if (!tarjeta) faltantes.push('tarjeta profesional');
  if (!especialidad) faltantes.push('especialidad');
  if (!Array.isArray(horarios) || horarios.length === 0) {
    faltantes.push('horario de servicio');
  }

  if (faltantes.length > 0) {
    return {
      error: 'Falta completar: ' + faltantes.join(', '),
      faltantes,
    };
  }

  // El correo es opcional, pero si lo escriben debe tener buen formato
  if (correo && !FORMATO_CORREO.test(correo)) {
    return { error: 'El correo electrónico no tiene un formato válido' };
  }

  // Revisa cada horario (día y rango de horas)
  const horariosLimpios = [];
  for (const h of horarios) {
    if (!h || typeof h !== 'object') {
      return { error: 'El horario de servicio no es válido' };
    }

    const dia = Number(h.dia_semana);
    if (!Number.isInteger(dia) || dia < 1 || dia > 7) {
      return {
        error: 'Cada horario debe tener un día válido (1 = lunes ... 7 = domingo)',
      };
    }

    if (!FORMATO_HORA.test(h.hora_inicio || '') || !FORMATO_HORA.test(h.hora_fin || '')) {
      return { error: 'Las horas deben tener el formato HH:MM, por ejemplo 08:00' };
    }

    // Como las horas son texto "HH:MM", se pueden comparar directamente
    if (h.hora_fin <= h.hora_inicio) {
      return { error: 'La hora de fin debe ser posterior a la hora de inicio' };
    }

    horariosLimpios.push({
      dia_semana: dia,
      hora_inicio: h.hora_inicio,
      hora_fin: h.hora_fin,
    });
  }

  // Todo bien: devuelve los datos limpios. Si correo o teléfono vienen
  // vacíos, se guardan como null (vacío) en la base de datos.
  return {
    datos: {
      nombre_completo: nombre,
      documento,
      tarjeta_profesional: tarjeta,
      especialidad,
      correo: correo || null,
      telefono: telefono || null,
      horarios: horariosLimpios,
    },
  };
}

// ---------------------------------------------------------------------
// FUNCIÓN: buscarDuplicado
// Revisa si ya existe OTRO veterinario con el mismo documento o la
// misma tarjeta profesional. Devuelve el mensaje de error, o null si
// no hay duplicados. "excluirId" sirve al editar, para que el
// veterinario no se compare consigo mismo.
// ---------------------------------------------------------------------
async function buscarDuplicado(documento, tarjeta, excluirId = 0) {
  const resultado = await pool.query(
    `SELECT documento, tarjeta_profesional
     FROM veterinarios
     WHERE (documento = $1 OR tarjeta_profesional = $2) AND id <> $3`,
    [documento, tarjeta, excluirId]
  );

  for (const fila of resultado.rows) {
    if (fila.documento === documento) {
      return 'Ya existe un veterinario registrado con ese número de documento';
    }
    if (fila.tarjeta_profesional === tarjeta) {
      return 'Ya existe un veterinario registrado con ese número de tarjeta profesional';
    }
  }
  return null;
}

// ---------------------------------------------------------------------
// FUNCIÓN: guardarHorarios
// Inserta los horarios de un veterinario. Recibe "cliente", que es la
// conexión que está dentro de una transacción (ver más abajo).
// ---------------------------------------------------------------------
async function guardarHorarios(cliente, veterinarioId, horarios) {
  for (const h of horarios) {
    await cliente.query(
      `INSERT INTO horarios_veterinario (veterinario_id, dia_semana, hora_inicio, hora_fin)
       VALUES ($1, $2, $3, $4)`,
      [veterinarioId, h.dia_semana, h.hora_inicio, h.hora_fin]
    );
  }
}

// ---------------------------------------------------------------------
// REGISTRAR VETERINARIO (HU-2)
// Guarda al veterinario y sus horarios. Se hace dentro de una
// "transacción": o se guarda todo, o no se guarda nada. Así nunca
// queda un veterinario a medias (por ejemplo, sin sus horarios).
// ---------------------------------------------------------------------
router.post('/', soloAdmin, async (req, res) => {
  // 1. Valida los datos que llegaron
  const { error, faltantes, datos } = validarVeterinario(req.body);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

  let cliente;
  try {
    // 2. Revisa que documento y tarjeta profesional no estén repetidos
    const duplicado = await buscarDuplicado(datos.documento, datos.tarjeta_profesional);
    if (duplicado) {
      return res.status(409).json({ mensaje: duplicado });
    }

    // 3. Abre la transacción
    cliente = await pool.connect();
    await cliente.query('BEGIN');

    // 4. Guarda al veterinario y recupera el id que le asignó la base
    const nuevo = await cliente.query(
      `INSERT INTO veterinarios
         (nombre_completo, documento, tarjeta_profesional, especialidad, correo, telefono)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        datos.nombre_completo,
        datos.documento,
        datos.tarjeta_profesional,
        datos.especialidad,
        datos.correo,
        datos.telefono,
      ]
    );
    const veterinarioId = nuevo.rows[0].id;

    // 5. Guarda sus horarios y confirma todo
    await guardarHorarios(cliente, veterinarioId, datos.horarios);
    await cliente.query('COMMIT');

    // 6. Devuelve el veterinario completo (con horarios) para que
    //    aparezca de inmediato en la lista
    const completo = await pool.query(
      `${CONSULTA_BASE} WHERE v.id = $1 ${AGRUPAR}`,
      [veterinarioId]
    );
    res.status(201).json({
      mensaje: 'Veterinario registrado correctamente',
      veterinario: completo.rows[0],
    });
  } catch (err) {
    // Si algo falló, deshace todo lo que se alcanzó a guardar
    if (cliente) await cliente.query('ROLLBACK').catch(() => {});

    // Código 23505 = la base de datos detectó un valor repetido
    if (err.code === '23505') {
      return res.status(409).json({
        mensaje: 'Ya existe un veterinario con ese documento o tarjeta profesional',
      });
    }
    console.error('Error al registrar veterinario:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al registrar el veterinario' });
  } finally {
    // Libera la conexión para que otros la puedan usar
    if (cliente) cliente.release();
  }
});

// ---------------------------------------------------------------------
// LISTA DE VETERINARIOS (HU-9)
// Devuelve todos los veterinarios. Si se agrega ?activos=true a la
// dirección, devuelve solo los que están activos. Esa versión es la
// que usarán las citas y las historias clínicas, para que un
// veterinario inhabilitado no aparezca para seleccionarse.
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const soloActivos = req.query.activos === 'true';
    const condicion = soloActivos ? 'WHERE v.activo = TRUE' : '';

    const resultado = await pool.query(`${CONSULTA_BASE} ${condicion} ${AGRUPAR}`);
    res.json(resultado.rows);
  } catch (err) {
    console.error('Error al listar veterinarios:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar los veterinarios' });
  }
});

// ---------------------------------------------------------------------
// VER UN VETERINARIO (HU-9)
// Sirve para llenar el formulario de edición con sus datos actuales.
// ---------------------------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ mensaje: 'Identificador de veterinario no válido' });
    }

    const resultado = await pool.query(
      `${CONSULTA_BASE} WHERE v.id = $1 ${AGRUPAR}`,
      [id]
    );
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Veterinario no encontrado' });
    }
    res.json(resultado.rows[0]);
  } catch (err) {
    console.error('Error al consultar veterinario:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar el veterinario' });
  }
});

// ---------------------------------------------------------------------
// EDITAR VETERINARIO (HU-9)
// Recibe todos los datos del formulario (igual que al registrar) y
// reemplaza los anteriores. Los horarios se borran y se vuelven a
// guardar con la versión nueva, todo dentro de una transacción.
// ---------------------------------------------------------------------
router.put('/:id', soloAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ mensaje: 'Identificador de veterinario no válido' });
  }

  const { error, faltantes, datos } = validarVeterinario(req.body);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

  let cliente;
  try {
    // Revisa que el veterinario exista
    const existe = await pool.query('SELECT id FROM veterinarios WHERE id = $1', [id]);
    if (existe.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Veterinario no encontrado' });
    }

    // Revisa duplicados, ignorando al propio veterinario
    const duplicado = await buscarDuplicado(datos.documento, datos.tarjeta_profesional, id);
    if (duplicado) {
      return res.status(409).json({ mensaje: duplicado });
    }

    cliente = await pool.connect();
    await cliente.query('BEGIN');

    // Actualiza los datos principales
    await cliente.query(
      `UPDATE veterinarios
       SET nombre_completo = $1, documento = $2, tarjeta_profesional = $3,
           especialidad = $4, correo = $5, telefono = $6
       WHERE id = $7`,
      [
        datos.nombre_completo,
        datos.documento,
        datos.tarjeta_profesional,
        datos.especialidad,
        datos.correo,
        datos.telefono,
        id,
      ]
    );

    // Reemplaza los horarios: borra los viejos y guarda los nuevos
    await cliente.query('DELETE FROM horarios_veterinario WHERE veterinario_id = $1', [id]);
    await guardarHorarios(cliente, id, datos.horarios);

    await cliente.query('COMMIT');

    const completo = await pool.query(
      `${CONSULTA_BASE} WHERE v.id = $1 ${AGRUPAR}`,
      [id]
    );
    res.json({
      mensaje: 'Veterinario actualizado correctamente',
      veterinario: completo.rows[0],
    });
  } catch (err) {
    if (cliente) await cliente.query('ROLLBACK').catch(() => {});

    if (err.code === '23505') {
      return res.status(409).json({
        mensaje: 'Ya existe un veterinario con ese documento o tarjeta profesional',
      });
    }
    console.error('Error al editar veterinario:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al actualizar el veterinario' });
  } finally {
    if (cliente) cliente.release();
  }
});

// ---------------------------------------------------------------------
// INHABILITAR O HABILITAR VETERINARIO (HU-9)
// Recibe { "activo": false } para inhabilitar o { "activo": true }
// para volver a habilitar. No se borra nada: su información y el
// historial de sus atenciones se conservan.
// ---------------------------------------------------------------------
router.patch('/:id/estado', soloAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ mensaje: 'Identificador de veterinario no válido' });
    }

    const { activo } = req.body;
    if (typeof activo !== 'boolean') {
      return res.status(400).json({
        mensaje: 'Debes indicar si el veterinario queda activo (true) o inhabilitado (false)',
      });
    }

    const resultado = await pool.query(
      `UPDATE veterinarios SET activo = $1 WHERE id = $2
       RETURNING id, nombre_completo, activo`,
      [activo, id]
    );
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Veterinario no encontrado' });
    }

    res.json({
      mensaje: activo
        ? 'Veterinario habilitado correctamente'
        : 'Veterinario inhabilitado correctamente',
      veterinario: resultado.rows[0],
    });
  } catch (err) {
    console.error('Error al cambiar estado del veterinario:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al cambiar el estado' });
  }
});

// Exporta el router para que server.js pueda conectarlo
module.exports = router;
