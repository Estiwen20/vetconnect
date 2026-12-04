// =====================================================================
// VetConnect - Rutas de citas (HU-5 y HU-6)
// Archivo: backend/routes/citas.js
//
// Qué hace este archivo:
// Maneja el agendamiento de citas y la agenda de cada veterinario:
//   POST   /api/citas              -> agendar una cita nueva (HU-6)
//   GET    /api/citas              -> ver las citas (HU-6). Con filtros
//                                     opcionales sirve como AGENDA (HU-5):
//                                       ?veterinario_id=2   citas de un veterinario
//                                       ?fecha=2026-12-05   citas de un día
//                                       ?estado=programada  solo ese estado
//                                       ?mascota_id=5       citas de una mascota
//   GET    /api/citas/:id          -> ver una sola cita
//   PUT    /api/citas/:id          -> modificar fecha, hora, veterinario o
//                                     motivo de una cita programada (HU-6)
//   PATCH  /api/citas/:id/estado   -> cancelar o marcar como atendida (HU-6)
//
// Detalles importantes:
//   - La cita queda asociada a la mascota, y por la mascota, a su
//     propietario: no hay que ingresarlo por separado.
//   - Campos obligatorios: mascota, veterinario, fecha y hora. Si falta
//     alguno, dice exactamente cuál. El motivo de consulta es opcional.
//   - Solo se puede elegir un veterinario que exista y esté ACTIVO.
//   - No se puede agendar fuera del horario de trabajo del veterinario
//     (el que se registró en HU-2), ni en una fecha/hora que ya pasó.
//   - No se pueden cruzar dos citas programadas del mismo veterinario en
//     el mismo día y hora. La base de datos lo refuerza con un índice único.
//   - Cancelar NO borra la cita: queda como "cancelada" en el historial y
//     el horario se libera solo (el índice único solo vigila las citas
//     "programadas"), así que se puede agendar otra cita en su lugar.
//   - Reasignar una cita a otro veterinario (PUT) hace que desaparezca de
//     la agenda del primero y aparezca en la del segundo.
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
// Trae cada cita con todo lo necesario para mostrarla: la mascota (con su
// foto y los datos de su propietario) y el veterinario asignado.
// Notas:
//   - La fecha y la hora se convierten a texto ("AAAA-MM-DD" y "HH:MM")
//     para que no cambien por las zonas horarias.
//   - Las citas salen en orden: primero la fecha más cercana, y dentro
//     del mismo día, la hora más temprana.
// ---------------------------------------------------------------------
const CONSULTA_BASE = `
  SELECT c.id,
         to_char(c.fecha, 'YYYY-MM-DD') AS fecha,
         to_char(c.hora, 'HH24:MI') AS hora,
         c.motivo_consulta,
         c.estado,
         json_build_object(
           'id', m.id,
           'nombre', m.nombre,
           'especie', m.especie,
           'foto', CASE WHEN m.foto_archivo IS NULL THEN NULL
                        ELSE '/uploads/mascotas/' || m.foto_archivo END,
           'propietario', json_build_object(
             'id', p.id,
             'nombre_completo', p.nombre_completo,
             'telefono', p.telefono
           )
         ) AS mascota,
         json_build_object(
           'id', v.id,
           'nombre_completo', v.nombre_completo,
           'especialidad', v.especialidad,
           'activo', v.activo
         ) AS veterinario
  FROM citas c
  JOIN mascotas m ON m.id = c.mascota_id
  JOIN propietarios p ON p.id = m.propietario_id
  JOIN veterinarios v ON v.id = c.veterinario_id
`;
const ORDEN = 'ORDER BY c.fecha, c.hora, c.id';

// ---------------------------------------------------------------------
// FORMATOS Y VALORES PARA VALIDAR
// ---------------------------------------------------------------------
const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;          // 2026-12-05
const FORMATO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;     // 08:00, 14:30, etc.
const ESTADOS = ['programada', 'cancelada', 'completada'];
const MAX_MOTIVO = 5000; // para que nadie pegue un libro entero
// Los días en plural, porque se usan en frases como "no atiende los domingos"
const DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

// Comprueba que un texto "AAAA-MM-DD" sea una fecha real
// (por ejemplo, rechaza 2026-02-31)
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

// Dice qué día de la semana es una fecha, con el mismo número que se usa
// en los horarios de los veterinarios: 1 = lunes ... 7 = domingo.
// (JavaScript cuenta 0 = domingo, por eso hay que ajustarlo.)
function diaDeLaSemana(texto) {
  const [anio, mes, dia] = texto.split('-').map(Number);
  const numero = new Date(anio, mes - 1, dia).getDay();
  return numero === 0 ? 7 : numero;
}

// Dice si una fecha y hora ya pasaron (comparado con el momento actual)
function yaPaso(fecha, hora) {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  return new Date(anio, mes - 1, dia, h, min) < new Date();
}

// ---------------------------------------------------------------------
// FUNCIÓN: validarCita
// Revisa los datos que llegan del formulario, tanto al agendar como al
// modificar. Devuelve { error, faltantes } si algo está mal, o { datos }
// con la información ya limpia.
//
// Cumple el criterio de HU-6: si falta un campo obligatorio (mascota,
// veterinario, fecha u hora), dice específicamente cuál falta.
// ---------------------------------------------------------------------
function validarCita(body) {
  const limpiar = (valor) => String(valor ?? '').trim();

  const mascotaId = Number(body.mascota_id);
  const veterinarioId = Number(body.veterinario_id);
  const fecha = limpiar(body.fecha);
  const hora = limpiar(body.hora);
  const motivo = limpiar(body.motivo_consulta);

  // 1. Campos obligatorios que faltan
  const faltantes = [];
  if (!Number.isInteger(mascotaId) || mascotaId <= 0) faltantes.push('mascota');
  if (!Number.isInteger(veterinarioId) || veterinarioId <= 0) faltantes.push('veterinario');
  if (!fecha) faltantes.push('fecha');
  if (!hora) faltantes.push('hora');

  if (faltantes.length > 0) {
    return {
      error: 'Falta completar: ' + faltantes.join(', '),
      faltantes,
    };
  }

  // 2. Formato de la fecha y la hora
  if (!fechaValida(fecha)) {
    return { error: 'La fecha de la cita no es válida' };
  }
  if (!FORMATO_HORA.test(hora)) {
    return { error: 'La hora debe tener el formato HH:MM, por ejemplo 08:30' };
  }

  // 3. Largo del motivo (opcional)
  if (motivo.length > MAX_MOTIVO) {
    return {
      error: `El motivo de consulta es demasiado largo (máximo ${MAX_MOTIVO} caracteres)`,
    };
  }

  return {
    datos: {
      mascota_id: mascotaId,
      veterinario_id: veterinarioId,
      fecha,
      hora,
      motivo_consulta: motivo || null,
    },
  };
}

// ---------------------------------------------------------------------
// FUNCIÓN: revisarHorario
// Comprueba que el veterinario atienda ese día y a esa hora, según el
// horario de servicio que se registró en HU-2. Devuelve el mensaje de
// error, o null si la hora está dentro de su horario.
// ---------------------------------------------------------------------
async function revisarHorario(veterinarioId, fecha, hora) {
  const dia = diaDeLaSemana(fecha);

  const turnos = await pool.query(
    `SELECT to_char(hora_inicio, 'HH24:MI') AS inicio,
            to_char(hora_fin, 'HH24:MI') AS fin
     FROM horarios_veterinario
     WHERE veterinario_id = $1 AND dia_semana = $2
     ORDER BY hora_inicio`,
    [veterinarioId, dia]
  );

  // No trabaja ese día de la semana
  if (turnos.rows.length === 0) {
    return `El veterinario no atiende los ${DIAS[dia]}. Elige otro día u otro veterinario`;
  }

  // Las horas son texto "HH:MM", así que se pueden comparar directamente.
  // La hora de fin no cuenta como inicio de cita (a las 12:00 ya no atiende).
  const dentro = turnos.rows.some((t) => hora >= t.inicio && hora < t.fin);
  if (!dentro) {
    const rangos = turnos.rows.map((t) => `${t.inicio} a ${t.fin}`).join(' y ');
    return `Esa hora está fuera del horario del veterinario los ${DIAS[dia]} (${rangos})`;
  }

  return null;
}

// ---------------------------------------------------------------------
// FUNCIÓN: revisarCruce
// Revisa si el veterinario ya tiene OTRA cita programada ese mismo día y
// a esa misma hora. "excluirId" sirve al modificar, para que la cita no
// se compare consigo misma. Las citas canceladas no cuentan.
// Devuelve el mensaje de error, o null si el horario está libre.
// ---------------------------------------------------------------------
async function revisarCruce(veterinarioId, fecha, hora, excluirId = 0) {
  const resultado = await pool.query(
    `SELECT 1
     FROM citas
     WHERE veterinario_id = $1 AND fecha = $2 AND hora = $3
       AND estado = 'programada' AND id <> $4`,
    [veterinarioId, fecha, hora, excluirId]
  );
  if (resultado.rows.length > 0) {
    return 'Cruce de horario: el veterinario ya tiene una cita programada ese día a esa hora';
  }
  return null;
}

const MENSAJE_CRUCE_BD =
  'Cruce de horario: el veterinario ya tiene una cita programada ese día a esa hora';

// ---------------------------------------------------------------------
// AGENDAR UNA CITA (HU-6)
// ---------------------------------------------------------------------
router.post('/', async (req, res) => {
  // 1. Valida los datos que llegaron
  const { error, faltantes, datos } = validarCita(req.body);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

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

    // 4. No se puede agendar en el pasado
    if (yaPaso(datos.fecha, datos.hora)) {
      return res.status(400).json({
        mensaje: 'No se puede agendar una cita en una fecha u hora que ya pasó',
      });
    }

    // 5. Debe estar dentro del horario de trabajo del veterinario
    const fueraDeHorario = await revisarHorario(datos.veterinario_id, datos.fecha, datos.hora);
    if (fueraDeHorario) {
      return res.status(400).json({ mensaje: fueraDeHorario });
    }

    // 6. No puede cruzarse con otra cita del mismo veterinario
    const cruce = await revisarCruce(datos.veterinario_id, datos.fecha, datos.hora);
    if (cruce) {
      return res.status(409).json({ mensaje: cruce });
    }

    // 7. Guarda la cita
    const nueva = await pool.query(
      `INSERT INTO citas (mascota_id, veterinario_id, fecha, hora, motivo_consulta)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [datos.mascota_id, datos.veterinario_id, datos.fecha, datos.hora, datos.motivo_consulta]
    );

    // 8. Devuelve la cita completa para que aparezca de inmediato
    const completa = await pool.query(`${CONSULTA_BASE} WHERE c.id = $1`, [nueva.rows[0].id]);
    res.status(201).json({
      mensaje: 'Cita agendada correctamente',
      cita: completa.rows[0],
    });
  } catch (err) {
    // Código 23505 = la base de datos detectó el cruce (por ejemplo, si
    // dos personas agendaron el mismo horario al mismo tiempo)
    if (err.code === '23505') {
      return res.status(409).json({ mensaje: MENSAJE_CRUCE_BD });
    }
    console.error('Error al agendar cita:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al agendar la cita' });
  }
});

// ---------------------------------------------------------------------
// LISTA DE CITAS / AGENDA (HU-5 y HU-6)
// Devuelve las citas en orden de fecha y hora. Los filtros son opcionales
// y se pueden combinar: veterinario_id, fecha, estado y mascota_id.
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const condiciones = [];
    const valores = [];

    if (req.query.veterinario_id !== undefined) {
      const id = Number(req.query.veterinario_id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ mensaje: 'Identificador de veterinario no válido' });
      }
      valores.push(id);
      condiciones.push(`c.veterinario_id = $${valores.length}`);
    }

    if (req.query.mascota_id !== undefined) {
      const id = Number(req.query.mascota_id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ mensaje: 'Identificador de mascota no válido' });
      }
      valores.push(id);
      condiciones.push(`c.mascota_id = $${valores.length}`);
    }

    if (req.query.fecha !== undefined) {
      const fecha = String(req.query.fecha);
      if (!fechaValida(fecha)) {
        return res.status(400).json({ mensaje: 'La fecha no es válida (usa AAAA-MM-DD)' });
      }
      valores.push(fecha);
      condiciones.push(`c.fecha = $${valores.length}`);
    }

    if (req.query.estado !== undefined) {
      const estado = String(req.query.estado);
      if (!ESTADOS.includes(estado)) {
        return res.status(400).json({
          mensaje: 'El estado debe ser: programada, cancelada o completada',
        });
      }
      valores.push(estado);
      condiciones.push(`c.estado = $${valores.length}`);
    }

    const where = condiciones.length > 0 ? 'WHERE ' + condiciones.join(' AND ') : '';
    const resultado = await pool.query(`${CONSULTA_BASE} ${where} ${ORDEN}`, valores);
    res.json(resultado.rows);
  } catch (err) {
    console.error('Error al listar citas:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar las citas' });
  }
});

// ---------------------------------------------------------------------
// VER UNA CITA (HU-6)
// ---------------------------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ mensaje: 'Identificador de cita no válido' });
    }

    const resultado = await pool.query(`${CONSULTA_BASE} WHERE c.id = $1`, [id]);
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Cita no encontrada' });
    }
    res.json(resultado.rows[0]);
  } catch (err) {
    console.error('Error al consultar cita:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar la cita' });
  }
});

// ---------------------------------------------------------------------
// MODIFICAR UNA CITA (HU-6)
// Permite cambiar la fecha, la hora, el veterinario asignado y el motivo.
// La mascota de la cita no cambia (si es otra mascota, se agenda otra cita).
// Solo se pueden modificar las citas "programadas".
//
// Las revisiones de horario del veterinario, de cruce y de "no en el
// pasado" solo se hacen si cambió el veterinario, la fecha o la hora:
// así se puede corregir solo el motivo de una cita sin que estorben.
// Al pasar la cita a otro veterinario, desaparece de la agenda del primero
// y aparece en la del segundo (la agenda sale de la misma tabla de citas).
// ---------------------------------------------------------------------
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ mensaje: 'Identificador de cita no válido' });
  }

  try {
    // 1. Busca la cita actual
    const actual = await pool.query(
      `SELECT mascota_id, veterinario_id,
              to_char(fecha, 'YYYY-MM-DD') AS fecha,
              to_char(hora, 'HH24:MI') AS hora,
              estado
       FROM citas WHERE id = $1`,
      [id]
    );
    if (actual.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Cita no encontrada' });
    }
    const anterior = actual.rows[0];

    if (anterior.estado !== 'programada') {
      return res.status(409).json({
        mensaje: `Solo se pueden modificar las citas programadas (esta está ${anterior.estado})`,
      });
    }

    // 2. Valida los datos (la mascota siempre es la de la cita)
    const { error, faltantes, datos } = validarCita({
      ...req.body,
      mascota_id: anterior.mascota_id,
    });
    if (error) {
      return res.status(400).json({ mensaje: error, faltantes });
    }

    const cambioVeterinario = datos.veterinario_id !== anterior.veterinario_id;
    const cambioHorario = datos.fecha !== anterior.fecha || datos.hora !== anterior.hora;

    // 3. Si se asigna a otro veterinario, debe existir y estar activo
    if (cambioVeterinario) {
      const veterinario = await pool.query(
        'SELECT id FROM veterinarios WHERE id = $1 AND activo = TRUE',
        [datos.veterinario_id]
      );
      if (veterinario.rows.length === 0) {
        return res.status(400).json({
          mensaje: 'El veterinario seleccionado no existe o está inhabilitado',
        });
      }
    }

    // 4. Si cambió quién, cuándo o a qué hora, se repiten las revisiones
    if (cambioVeterinario || cambioHorario) {
      if (yaPaso(datos.fecha, datos.hora)) {
        return res.status(400).json({
          mensaje: 'No se puede dejar una cita en una fecha u hora que ya pasó',
        });
      }

      const fueraDeHorario = await revisarHorario(datos.veterinario_id, datos.fecha, datos.hora);
      if (fueraDeHorario) {
        return res.status(400).json({ mensaje: fueraDeHorario });
      }

      const cruce = await revisarCruce(datos.veterinario_id, datos.fecha, datos.hora, id);
      if (cruce) {
        return res.status(409).json({ mensaje: cruce });
      }
    }

    // 5. Guarda los cambios
    await pool.query(
      `UPDATE citas
       SET veterinario_id = $1, fecha = $2, hora = $3, motivo_consulta = $4
       WHERE id = $5`,
      [datos.veterinario_id, datos.fecha, datos.hora, datos.motivo_consulta, id]
    );

    const completa = await pool.query(`${CONSULTA_BASE} WHERE c.id = $1`, [id]);
    res.json({
      mensaje: 'Cita actualizada correctamente',
      cita: completa.rows[0],
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ mensaje: MENSAJE_CRUCE_BD });
    }
    console.error('Error al modificar cita:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al modificar la cita' });
  }
});

// ---------------------------------------------------------------------
// CANCELAR O MARCAR COMO ATENDIDA UNA CITA (HU-6)
// Recibe { "estado": "cancelada" } o { "estado": "completada" }.
// Solo cambia el estado de una cita "programada"; no se borra nada.
// Al cancelarla, el horario queda libre para agendar otra cita.
// ---------------------------------------------------------------------
router.patch('/:id/estado', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ mensaje: 'Identificador de cita no válido' });
    }

    const { estado } = req.body;
    if (estado !== 'cancelada' && estado !== 'completada') {
      return res.status(400).json({
        mensaje: 'El nuevo estado debe ser: cancelada o completada',
      });
    }

    // Solo cambia si la cita sigue programada
    const resultado = await pool.query(
      `UPDATE citas SET estado = $1
       WHERE id = $2 AND estado = 'programada'
       RETURNING id`,
      [estado, id]
    );

    if (resultado.rows.length === 0) {
      // No se actualizó nada: o no existe, o ya no estaba programada
      const existe = await pool.query('SELECT estado FROM citas WHERE id = $1', [id]);
      if (existe.rows.length === 0) {
        return res.status(404).json({ mensaje: 'Cita no encontrada' });
      }
      return res.status(409).json({
        mensaje: `Solo se pueden cambiar las citas programadas (esta ya está ${existe.rows[0].estado})`,
      });
    }

    const completa = await pool.query(`${CONSULTA_BASE} WHERE c.id = $1`, [id]);
    res.json({
      mensaje:
        estado === 'cancelada'
          ? 'Cita cancelada. El horario quedó libre'
          : 'Cita marcada como atendida',
      cita: completa.rows[0],
    });
  } catch (err) {
    console.error('Error al cambiar estado de la cita:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al cambiar el estado de la cita' });
  }
});

// Exporta el router para que server.js pueda conectarlo
module.exports = router;
