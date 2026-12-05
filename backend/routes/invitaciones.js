// =====================================================================
// VetConnect - Invitaciones para veterinarios
// Archivo: backend/routes/invitaciones.js
//
// Solo los administradores pueden usar estas rutas:
//   POST   /api/invitaciones      -> crea y envía una invitación
//   GET    /api/invitaciones      -> lista las invitaciones y su estado
//   DELETE /api/invitaciones/:id  -> revoca una invitación pendiente
//
// Cómo funciona:
//   1. El administrador elige un veterinario ya registrado (HU-2).
//   2. Se crea un token al azar. En la base se guarda solo su huella.
//   3. Se envía al correo un enlace /registro?token=...
//   4. El veterinario abre el enlace y crea su contraseña (ver
//      POST /api/auth/registro en auth.js).
// =====================================================================

const express = require('express');
const pool = require('../db');
const verificarToken = require('../middleware/verificarToken');
const soloAdmin = require('../middleware/soloAdmin');
const { generarToken, huella } = require('../tokens');
const { enviarCorreoInvitacion } = require('../correo');

const router = express.Router();

// El "portero": sesión iniciada Y rol administrador
router.use(verificarToken, soloAdmin);

const HORAS_VALIDEZ = Number(process.env.INVITACION_HORAS) || 72;
const SEGUNDOS_ESPERA = 60; // mínimo entre una invitación y otra a la misma ficha
const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------------
// CREAR Y ENVIAR UNA INVITACIÓN
// Recibe: veterinario_id y (opcional) correo. Si no se envía correo,
// se usa el que tenga la ficha del veterinario.
// ---------------------------------------------------------------------
router.post('/', async (req, res) => {
  try {
    const veterinarioId = Number(req.body?.veterinario_id);
    if (!Number.isInteger(veterinarioId) || veterinarioId <= 0) {
      return res.status(400).json({ mensaje: 'Debes indicar el veterinario' });
    }

    const vet = await pool.query(
      'SELECT id, nombre_completo, correo, activo, usuario_id FROM veterinarios WHERE id = $1',
      [veterinarioId]
    );
    const veterinario = vet.rows[0];
    if (!veterinario) {
      return res.status(404).json({ mensaje: 'No se encontró el veterinario' });
    }
    if (!veterinario.activo) {
      return res.status(409).json({ mensaje: 'El veterinario está inhabilitado' });
    }
    if (veterinario.usuario_id) {
      return res.status(409).json({ mensaje: 'Este veterinario ya tiene una cuenta' });
    }

    // Correo de destino: el enviado o, si no, el de la ficha
    const correo = String(req.body?.correo ?? veterinario.correo ?? '').trim().toLowerCase();
    if (!correo) {
      return res.status(400).json({
        mensaje: 'El veterinario no tiene correo registrado. Escríbelo para enviar la invitación.',
      });
    }
    if (!FORMATO_CORREO.test(correo)) {
      return res.status(400).json({ mensaje: 'El correo electrónico no tiene un formato válido' });
    }

    const existente = await pool.query('SELECT 1 FROM usuarios WHERE correo = $1', [correo]);
    if (existente.rows.length > 0) {
      return res.status(409).json({ mensaje: 'Ese correo ya pertenece a otra cuenta' });
    }

    // Evita enviar invitaciones seguidas a la misma ficha
    const reciente = await pool.query(
      `SELECT 1 FROM invitaciones
        WHERE veterinario_id = $1
          AND creado_en > now() - make_interval(secs => $2)
        LIMIT 1`,
      [veterinarioId, SEGUNDOS_ESPERA]
    );
    if (reciente.rows.length > 0) {
      return res.status(429).json({
        mensaje: 'Ya se envió una invitación hace un momento. Espera un minuto para reenviarla.',
      });
    }

    // Las invitaciones pendientes anteriores de esta ficha dejan de servir
    await pool.query(
      `UPDATE invitaciones SET revocada_en = now()
        WHERE veterinario_id = $1 AND usado_en IS NULL AND revocada_en IS NULL`,
      [veterinarioId]
    );

    const token = generarToken();
    const nueva = await pool.query(
      `INSERT INTO invitaciones (correo, veterinario_id, token_hash, expira_en, creado_por)
       VALUES ($1, $2, $3, now() + make_interval(hours => $4), $5)
       RETURNING id, expira_en`,
      [correo, veterinarioId, huella(token), HORAS_VALIDEZ, req.usuario.id]
    );

    const base = (process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, '');
    const enlace = `${base}/registro?token=${token}`;

    try {
      await enviarCorreoInvitacion(correo, enlace, HORAS_VALIDEZ, veterinario.nombre_completo);
    } catch (errorCorreo) {
      // Si el correo no salió, la invitación no sirve de nada: se revoca
      await pool.query('UPDATE invitaciones SET revocada_en = now() WHERE id = $1', [
        nueva.rows[0].id,
      ]);
      console.error('No se pudo enviar la invitación:', errorCorreo.message);
      return res.status(502).json({
        mensaje: 'No se pudo enviar el correo de invitación. Revisa la configuración del correo e inténtalo de nuevo.',
      });
    }

    res.status(201).json({
      mensaje: `Invitación enviada a ${correo}`,
      invitacion: { id: nueva.rows[0].id, correo, expira_en: nueva.rows[0].expira_en },
    });
  } catch (error) {
    console.error('Error al crear invitación:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al crear la invitación' });
  }
});

// ---------------------------------------------------------------------
// LISTA DE INVITACIONES
// El estado se calcula: usada, revocada, vencida o pendiente.
// Opcional: ?veterinario_id=3 para ver solo las de una ficha.
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const filtro = Number(req.query.veterinario_id);
    const hayFiltro = Number.isInteger(filtro) && filtro > 0;

    const resultado = await pool.query(
      `SELECT i.id, i.correo, i.veterinario_id, v.nombre_completo,
              i.creado_en, i.expira_en, i.usado_en, i.revocada_en,
              CASE
                WHEN i.usado_en IS NOT NULL THEN 'usada'
                WHEN i.revocada_en IS NOT NULL THEN 'revocada'
                WHEN i.expira_en <= now() THEN 'vencida'
                ELSE 'pendiente'
              END AS estado
         FROM invitaciones i
         JOIN veterinarios v ON v.id = i.veterinario_id
        ${hayFiltro ? 'WHERE i.veterinario_id = $1' : ''}
        ORDER BY i.creado_en DESC`,
      hayFiltro ? [filtro] : []
    );

    res.json({ invitaciones: resultado.rows });
  } catch (error) {
    console.error('Error al listar invitaciones:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar las invitaciones' });
  }
});

// ---------------------------------------------------------------------
// REVOCAR UNA INVITACIÓN PENDIENTE
// ---------------------------------------------------------------------
router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ mensaje: 'Identificador no válido' });
    }

    const resultado = await pool.query(
      `UPDATE invitaciones SET revocada_en = now()
        WHERE id = $1 AND usado_en IS NULL AND revocada_en IS NULL
        RETURNING id`,
      [id]
    );
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'La invitación no existe o ya no está pendiente' });
    }

    res.json({ mensaje: 'Invitación revocada' });
  } catch (error) {
    console.error('Error al revocar invitación:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al revocar la invitación' });
  }
});

module.exports = router;
