// =====================================================================
// VetConnect - Recuperación de contraseña (HU-10)
// Archivo: backend/routes/recuperacion.js
//
// Qué hace este archivo:
// Define dos rutas públicas (no piden sesión, porque quien olvidó su
// contraseña justamente no puede iniciarla):
//   POST /api/auth/olvide-password       -> recibe el correo y manda un
//                                           enlace de recuperación
//   POST /api/auth/restablecer-password  -> recibe el token del enlace y
//                                           la nueva contraseña
//
// Cómo funciona por dentro:
//   1. Se crea un token al azar (32 bytes). Ese token viaja SOLO en el
//      enlace del correo.
//   2. En la base de datos se guarda su huella (SHA-256), no el token.
//   3. El enlace vence en 60 minutos y solo se puede usar una vez.
//   4. Al pedir un enlace nuevo, los anteriores dejan de servir.
//
// Seguridad: la respuesta de "olvide-password" es SIEMPRE la misma,
// exista o no el correo, para que nadie pueda averiguar qué correos
// están registrados.
// =====================================================================

const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const pool = require('../db');
const { enviarCorreoRecuperacion } = require('../correo');

const router = express.Router();

const MINUTOS_VALIDEZ = 60;   // cuánto dura el enlace
const SEGUNDOS_ESPERA = 60;   // mínimo entre un correo y otro (evita el spam)
const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MENSAJE_GENERICO =
  'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña. ' +
  'Revisa tu bandeja de entrada y la carpeta de spam. Puede tardar un par de minutos.';

const MENSAJE_ENLACE_INVALIDO =
  'El enlace no es válido o ya venció. Solicita uno nuevo.';

// Convierte el token en su "huella" (SHA-256). Siempre da el mismo
// resultado para el mismo token, pero no se puede volver atrás.
function huella(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// ---------------------------------------------------------------------
// PASO 1: PEDIR EL ENLACE
// Recibe: correo
// ---------------------------------------------------------------------
router.post('/olvide-password', async (req, res) => {
  try {
    const { correo } = req.body || {};

    if (!correo || typeof correo !== 'string') {
      return res.status(400).json({ mensaje: 'Debes ingresar tu correo electrónico' });
    }

    const correoLimpio = correo.trim().toLowerCase();
    if (!FORMATO_CORREO.test(correoLimpio)) {
      return res.status(400).json({ mensaje: 'El correo electrónico no tiene un formato válido' });
    }

    const resultado = await pool.query('SELECT id FROM usuarios WHERE correo = $1', [correoLimpio]);
    const usuario = resultado.rows[0];

    if (usuario) {
      // ¿Ya se le mandó un enlace hace menos de un minuto? Si sí, no
      // se manda otro (así nadie puede llenar de correos a otra persona).
      const reciente = await pool.query(
        `SELECT 1 FROM recuperaciones_password
          WHERE usuario_id = $1
            AND creado_en > now() - make_interval(secs => $2)
          LIMIT 1`,
        [usuario.id, SEGUNDOS_ESPERA]
      );

      if (reciente.rows.length === 0) {
        // Los enlaces anteriores sin usar dejan de servir
        await pool.query(
          'UPDATE recuperaciones_password SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL',
          [usuario.id]
        );

        // Token al azar. Se guarda su huella y se manda el token real.
        const token = crypto.randomBytes(32).toString('hex');
        await pool.query(
          `INSERT INTO recuperaciones_password (usuario_id, token_hash, expira_en)
           VALUES ($1, $2, now() + make_interval(mins => $3))`,
          [usuario.id, huella(token), MINUTOS_VALIDEZ]
        );

        // APP_URL es la dirección de la app web (la de React)
        const base = (process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, '');
        const enlace = `${base}/restablecer-password?token=${token}`;

        // El correo se envía "sin esperar" (sin await): así la respuesta
        // tarda lo mismo exista o no el correo, y no se filtra esa pista.
        // Si falla, el error queda en la terminal del servidor.
        enviarCorreoRecuperacion(correoLimpio, enlace, MINUTOS_VALIDEZ).catch((error) => {
          console.error('No se pudo enviar el correo de recuperación:', error.message);
        });
      }
    }

    // Misma respuesta siempre
    res.json({ mensaje: MENSAJE_GENERICO });
  } catch (error) {
    console.error('Error en olvide-password:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al procesar la solicitud' });
  }
});

// ---------------------------------------------------------------------
// PASO 2: GUARDAR LA NUEVA CONTRASEÑA
// Recibe: token (el del enlace) y password (la nueva)
// ---------------------------------------------------------------------
router.post('/restablecer-password', async (req, res) => {
  const { token, password } = req.body || {};

  // El token que generamos siempre son 64 letras/números hexadecimales
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({ mensaje: MENSAJE_ENLACE_INVALIDO });
  }
  if (!password || typeof password !== 'string') {
    return res.status(400).json({ mensaje: 'Debes ingresar la nueva contraseña' });
  }
  if (password.length < 6) {
    return res.status(400).json({ mensaje: 'La contraseña debe tener al menos 6 caracteres' });
  }
  if (password.length > 72) {
    // bcrypt solo lee los primeros 72 caracteres; mejor avisar
    return res.status(400).json({ mensaje: 'La contraseña no puede superar los 72 caracteres' });
  }

  // Usamos una "transacción": o se hacen los dos cambios (nueva clave y
  // enlace marcado como usado) o no se hace ninguno.
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');

    // FOR UPDATE bloquea la fila: si alguien usa el mismo enlace al mismo
    // tiempo, solo uno de los dos lo logra.
    const encontrado = await cliente.query(
      `SELECT usuario_id FROM recuperaciones_password
        WHERE token_hash = $1
          AND usado_en IS NULL
          AND expira_en > now()
        FOR UPDATE`,
      [huella(token)]
    );

    if (encontrado.rows.length === 0) {
      await cliente.query('ROLLBACK');
      return res.status(400).json({ mensaje: MENSAJE_ENLACE_INVALIDO });
    }

    const usuarioId = encontrado.rows[0].usuario_id;
    const passwordCifrada = await bcrypt.hash(password, 10);

    await cliente.query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [
      passwordCifrada,
      usuarioId,
    ]);
    // Se gastan todos los enlaces pendientes de esa persona
    await cliente.query(
      'UPDATE recuperaciones_password SET usado_en = now() WHERE usuario_id = $1 AND usado_en IS NULL',
      [usuarioId]
    );

    await cliente.query('COMMIT');
    res.json({ mensaje: 'Tu contraseña se actualizó correctamente. Ya puedes iniciar sesión.' });
  } catch (error) {
    try {
      await cliente.query('ROLLBACK');
    } catch (_) {
      // si el rollback también falla, no hay nada más que hacer
    }
    console.error('Error en restablecer-password:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al cambiar la contraseña' });
  } finally {
    cliente.release(); // devuelve la conexión al grupo
  }
});

module.exports = router;
