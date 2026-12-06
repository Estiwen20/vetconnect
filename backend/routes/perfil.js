// =====================================================================
// VetConnect - Perfil de usuario (HU-12)
// Archivo: backend/routes/perfil.js
//
// Qué hace este archivo:
// Entrega la información de la persona que tiene la sesión iniciada:
//   GET /api/perfil  -> datos de la cuenta + (si es veterinario) todos
//                       los datos de su tarjeta
//
// Cómo se carga la información "sola":
//   Cuando el veterinario crea su cuenta con la invitación, el servidor
//   enlaza la cuenta con la tarjeta (veterinarios.usuario_id, ver
//   POST /api/auth/registro en auth.js). Aquí NO se copia nada: solo se
//   busca la tarjeta que está enlazada a la cuenta que pidió el perfil.
//   Por eso, si el administrador edita la tarjeta más adelante (teléfono,
//   horario, foto...), el perfil del veterinario se actualiza solo.
//
// El administrador no tiene tarjeta, así que su perfil muestra solo los
// datos de la cuenta (correo, rol y desde cuándo existe).
//
// Es de solo lectura: el veterinario ve su información pero no la edita
// (la edita el administrador desde la sección Veterinarios).
// =====================================================================

const express = require('express');
const pool = require('../db');
const verificarToken = require('../middleware/verificarToken');

const router = express.Router();

// El "portero": hay que tener sesión iniciada. Quién eres lo saca el
// servidor del token (req.usuario.id), no de lo que mande el navegador,
// así nadie puede pedir el perfil de otra persona.
router.use(verificarToken);

// ---------------------------------------------------------------------
// VER MI PERFIL
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    // 1. Datos de la cuenta (sirven para administradores y veterinarios)
    const cuenta = await pool.query(
      'SELECT id, correo, rol, creado_en FROM usuarios WHERE id = $1',
      [req.usuario.id]
    );
    if (cuenta.rows.length === 0) {
      return res.status(404).json({ mensaje: 'No se encontró tu cuenta' });
    }

    // 2. Datos de la tarjeta del veterinario enlazada a esta cuenta.
    //    Es la misma información que el administrador escribió al
    //    registrar al veterinario, con sus horarios en una lista.
    //    Si es administrador, no habrá ninguna fila y queda en null.
    const tarjeta = await pool.query(
      `SELECT v.id, v.nombre_completo, v.documento, v.tarjeta_profesional,
              v.especialidad, v.correo, v.telefono, v.activo, v.creado_en,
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
        WHERE v.usuario_id = $1
        GROUP BY v.id`,
      [req.usuario.id]
    );

    res.json({
      usuario: cuenta.rows[0],
      veterinario: tarjeta.rows[0] || null,
    });
  } catch (error) {
    console.error('Error al consultar el perfil:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar tu perfil' });
  }
});

// Exporta el router para que server.js pueda conectarlo
module.exports = router;
