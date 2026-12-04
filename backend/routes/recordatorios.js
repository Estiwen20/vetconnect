// =====================================================================
// VetConnect - Rutas de recordatorios de vacunas y controles (HU-7)
// Archivo: backend/routes/recordatorios.js
//
// Qué hace este archivo:
// Maneja los recordatorios de próximas vacunas y controles de las mascotas:
//   POST   /api/recordatorios              -> registrar un recordatorio
//   GET    /api/recordatorios              -> ver todos los recordatorios
//   GET    /api/recordatorios/:id          -> ver uno solo
//   PUT    /api/recordatorios/:id          -> editar el tipo, el nombre o la fecha
//   PATCH  /api/recordatorios/:id/estado   -> marcar como "cumplido" o
//                                             "cancelado" (o volver a "pendiente")
//
// Detalles importantes:
//   - Campos obligatorios: mascota, tipo (vacuna o control), nombre
//     específico (por ejemplo "Vacuna antirrábica") y fecha. Si falta
//     alguno, el servidor dice exactamente cuál.
//   - El recordatorio queda asociado a la mascota, y por medio de ella a
//     su propietario: el propietario no se escribe aparte, se obtiene
//     solo de la mascota.
//   - Cada recordatorio sale con "dias_restantes" (cuántos días faltan
//     para la fecha; negativo si ya pasó), calculado por la base de datos.
//   - Los recordatorios no se borran: se marcan como "cumplido" (ya se
//     hizo la vacuna o el control) o "cancelado" (ya no aplica), así se
//     conserva el historial de seguimiento de la mascota.
//   - Solo se pueden editar los recordatorios pendientes.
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
// Trae cada recordatorio junto con su mascota y el propietario de esa
// mascota. La mascota llega como un objeto dentro del recordatorio:
//   mascota: { id, nombre, especie, foto, propietario: { ... } }
// Notas:
//   - La fecha se convierte a texto "AAAA-MM-DD" para que no cambie de
//     día por las zonas horarias.
//   - "dias_restantes" = fecha del recordatorio - fecha de hoy.
// ---------------------------------------------------------------------
const CONSULTA_BASE = `
  SELECT r.id, r.mascota_id, r.tipo, r.nombre, r.estado,
         to_char(r.fecha, 'YYYY-MM-DD') AS fecha,
         (r.fecha - CURRENT_DATE)::int AS dias_restantes,
         json_build_object(
           'id', m.id,
           'nombre', m.nombre,
           'especie', m.especie,
           'foto', CASE WHEN m.foto_archivo IS NULL THEN NULL
                        ELSE '/uploads/mascotas/' || m.foto_archivo END,
           'propietario', json_build_object(
             'id', p.id,
             'nombre_completo', p.nombre_completo,
             'telefono', p.telefono,
             'correo', p.correo
           )
         ) AS mascota
  FROM recordatorios r
  JOIN mascotas m ON m.id = r.mascota_id
  JOIN propietarios p ON p.id = m.propietario_id
`;

// ---------------------------------------------------------------------
// VALORES PERMITIDOS Y LÍMITES PARA VALIDAR
// ---------------------------------------------------------------------
const TIPOS = ['vacuna', 'control'];
const ESTADOS = ['pendiente', 'cumplido', 'cancelado'];
const MAX_NOMBRE = 150; // coincide con la base de datos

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

// La fecha de hoy como texto "AAAA-MM-DD" (para comparar fechas)
function hoyTexto() {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

// ---------------------------------------------------------------------
// FUNCIÓN: validarRecordatorio
// Revisa los datos que llegan del formulario. Devuelve { error,
// faltantes } si algo está mal, o { datos } ya limpios si todo está bien.
//
// Cumple el criterio de HU-7: si falta mascota, tipo, nombre o fecha, no
// deja guardar y dice cuál falta.
//
// "esEdicion" es true al editar: ahí la mascota no se puede cambiar, así
// que no se exige ni se usa.
// ---------------------------------------------------------------------
function validarRecordatorio(body, esEdicion = false) {
  const limpiar = (valor) => String(valor ?? '').trim();

  const mascotaId = Number(body.mascota_id);
  const tipo = limpiar(body.tipo).toLowerCase();
  const nombre = limpiar(body.nombre);
  const fecha = limpiar(body.fecha);

  // 1. Campos obligatorios que faltan
  const faltantes = [];
  if (!esEdicion && !Number.isInteger(mascotaId)) faltantes.push('mascota');
  if (!tipo) faltantes.push('tipo (vacuna o control)');
  if (!nombre) faltantes.push('nombre del recordatorio');
  if (!fecha) faltantes.push('fecha');

  if (faltantes.length > 0) {
    return { error: 'Falta completar: ' + faltantes.join(', '), faltantes };
  }

  // 2. Valores permitidos
  if (!TIPOS.includes(tipo)) {
    return { error: 'El tipo debe ser vacuna o control' };
  }
  if (nombre.length > MAX_NOMBRE) {
    return { error: `El nombre es demasiado largo (máximo ${MAX_NOMBRE} caracteres)` };
  }
  if (!esFechaReal(fecha)) {
    return { error: 'La fecha no es válida' };
  }

  return { datos: { mascota_id: mascotaId, tipo, nombre, fecha } };
}

// ---------------------------------------------------------------------
// REGISTRAR RECORDATORIO (HU-7)
// Solo se necesita la mascota: el propietario se obtiene de ella.
// La fecha no puede estar en el pasado (un recordatorio es para algo
// que todavía está por hacerse).
// ---------------------------------------------------------------------
router.post('/', async (req, res) => {
  const { error, faltantes, datos } = validarRecordatorio(req.body);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }
  if (datos.fecha < hoyTexto()) {
    return res.status(400).json({ mensaje: 'La fecha del recordatorio no puede estar en el pasado' });
  }

  try {
    // Revisa que la mascota exista
    const mascota = await pool.query('SELECT id FROM mascotas WHERE id = $1', [datos.mascota_id]);
    if (mascota.rows.length === 0) {
      return res.status(404).json({ mensaje: 'La mascota seleccionada no existe' });
    }

    const nuevo = await pool.query(
      `INSERT INTO recordatorios (mascota_id, tipo, nombre, fecha)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [datos.mascota_id, datos.tipo, datos.nombre, datos.fecha]
    );

    // Devuelve el recordatorio completo para que aparezca de inmediato
    const completo = await pool.query(`${CONSULTA_BASE} WHERE r.id = $1`, [nuevo.rows[0].id]);
    res.status(201).json({
      mensaje: 'Recordatorio registrado correctamente',
      recordatorio: completo.rows[0],
    });
  } catch (err) {
    console.error('Error al registrar recordatorio:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al registrar el recordatorio' });
  }
});

// ---------------------------------------------------------------------
// LISTA DE RECORDATORIOS (HU-7)
// Devuelve todos, ordenados por fecha (los más próximos primero). La
// pantalla los separa en pendientes, cumplidos y cancelados.
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const resultado = await pool.query(`${CONSULTA_BASE} ORDER BY r.fecha, r.id`);
    res.json(resultado.rows);
  } catch (err) {
    console.error('Error al listar recordatorios:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar los recordatorios' });
  }
});

// ---------------------------------------------------------------------
// VER UN RECORDATORIO (HU-7)
// ---------------------------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ mensaje: 'Identificador de recordatorio no válido' });
    }

    const resultado = await pool.query(`${CONSULTA_BASE} WHERE r.id = $1`, [id]);
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Recordatorio no encontrado' });
    }
    res.json(resultado.rows[0]);
  } catch (err) {
    console.error('Error al consultar recordatorio:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar el recordatorio' });
  }
});

// ---------------------------------------------------------------------
// EDITAR RECORDATORIO (HU-7)
// Permite cambiar el tipo, el nombre y la fecha. La mascota no se cambia
// (si se equivocaron de mascota, se cancela y se crea otro). Solo se
// editan los recordatorios pendientes: los cumplidos y cancelados
// quedan como historial. Si la fecha no cambia, se permite guardar
// aunque ya haya pasado (por ejemplo, para corregir solo el nombre de
// un recordatorio vencido).
// ---------------------------------------------------------------------
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ mensaje: 'Identificador de recordatorio no válido' });
  }

  const { error, faltantes, datos } = validarRecordatorio(req.body, true);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

  try {
    const existente = await pool.query(
      `SELECT estado, to_char(fecha, 'YYYY-MM-DD') AS fecha
       FROM recordatorios WHERE id = $1`,
      [id]
    );
    if (existente.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Recordatorio no encontrado' });
    }
    if (existente.rows[0].estado !== 'pendiente') {
      return res.status(409).json({
        mensaje: 'Solo se pueden editar recordatorios pendientes. Reactívalo primero si necesitas cambiarlo',
      });
    }
    if (datos.fecha !== existente.rows[0].fecha && datos.fecha < hoyTexto()) {
      return res.status(400).json({ mensaje: 'La nueva fecha no puede estar en el pasado' });
    }

    await pool.query(
      `UPDATE recordatorios SET tipo = $1, nombre = $2, fecha = $3 WHERE id = $4`,
      [datos.tipo, datos.nombre, datos.fecha, id]
    );

    const completo = await pool.query(`${CONSULTA_BASE} WHERE r.id = $1`, [id]);
    res.json({
      mensaje: 'Recordatorio actualizado correctamente',
      recordatorio: completo.rows[0],
    });
  } catch (err) {
    console.error('Error al editar recordatorio:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al actualizar el recordatorio' });
  }
});

// ---------------------------------------------------------------------
// CAMBIAR EL ESTADO (HU-7)
// Recibe { estado: 'cumplido' | 'cancelado' | 'pendiente' }.
//   cumplido  -> la vacuna o el control ya se realizó
//   cancelado -> ya no aplica
//   pendiente -> sirve para reactivar uno que se marcó por error
// Nada se borra: así se conserva el historial de la mascota.
// ---------------------------------------------------------------------
router.patch('/:id/estado', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ mensaje: 'Identificador de recordatorio no válido' });
    }

    const estado = String(req.body.estado ?? '').trim().toLowerCase();
    if (!ESTADOS.includes(estado)) {
      return res.status(400).json({ mensaje: 'El estado debe ser pendiente, cumplido o cancelado' });
    }

    const resultado = await pool.query(
      'UPDATE recordatorios SET estado = $1 WHERE id = $2 RETURNING id',
      [estado, id]
    );
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Recordatorio no encontrado' });
    }

    const mensajes = {
      cumplido: 'Recordatorio marcado como cumplido',
      cancelado: 'Recordatorio cancelado',
      pendiente: 'Recordatorio reactivado',
    };
    const completo = await pool.query(`${CONSULTA_BASE} WHERE r.id = $1`, [id]);
    res.json({ mensaje: mensajes[estado], recordatorio: completo.rows[0] });
  } catch (err) {
    console.error('Error al cambiar estado del recordatorio:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al cambiar el estado' });
  }
});

// Exporta el router para que server.js pueda conectarlo
module.exports = router;
