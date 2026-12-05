// =====================================================================
// VetConnect - Rutas de registro e inicio de sesión (HU-1)
// Archivo: backend/routes/auth.js
//
// Rutas:
//   GET  /api/auth/invitacion?token=...  -> revisa que la invitación sea
//                                           válida y devuelve el correo
//   POST /api/auth/registro              -> crea la cuenta de un
//                                           veterinario CON invitación
//   POST /api/auth/login                 -> verifica correo y contraseña
//                                           y entrega el token de sesión
//
// Cómo se obtiene una cuenta:
//   - Los administradores se crean con "npm run seed" (seed_admins.js).
//   - Los veterinarios solo pueden registrarse con el enlace que les
//     envía un administrador. El rol sale de la invitación, NUNCA de
//     lo que envíe el formulario.
// =====================================================================

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const pool = require('../db');
const { huella, tokenValido } = require('../tokens');

const router = express.Router();

const MENSAJE_INVITACION_INVALIDA =
  'La invitación no es válida o ya venció. Pide a un administrador que te envíe una nueva.';

// Condición SQL de una invitación utilizable
const INVITACION_VIGENTE = `
  i.token_hash = $1
  AND i.usado_en IS NULL
  AND i.revocada_en IS NULL
  AND i.expira_en > now()
`;

// ---------------------------------------------------------------------
// VALIDAR INVITACIÓN
// Lo usa la pantalla de registro al abrirse, para mostrar el correo
// (bloqueado) y el nombre de quien fue invitado.
// ---------------------------------------------------------------------
router.get('/invitacion', async (req, res) => {
  try {
    const { token } = req.query;
    if (!tokenValido(token)) {
      return res.status(400).json({ mensaje: MENSAJE_INVITACION_INVALIDA });
    }

    const resultado = await pool.query(
      `SELECT i.correo, v.nombre_completo
         FROM invitaciones i
         JOIN veterinarios v ON v.id = i.veterinario_id
        WHERE ${INVITACION_VIGENTE}`,
      [huella(token)]
    );

    if (resultado.rows.length === 0) {
      return res.status(400).json({ mensaje: MENSAJE_INVITACION_INVALIDA });
    }

    res.json({
      correo: resultado.rows[0].correo,
      nombre: resultado.rows[0].nombre_completo,
    });
  } catch (error) {
    console.error('Error al validar invitación:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al validar la invitación' });
  }
});

// ---------------------------------------------------------------------
// REGISTRO CON INVITACIÓN
// Recibe: token (el del enlace) y password
// El correo y el rol NO se reciben: salen de la invitación.
// ---------------------------------------------------------------------
router.post('/registro', async (req, res) => {
  const { token, password } = req.body || {};

  if (!tokenValido(token)) {
    return res.status(400).json({ mensaje: MENSAJE_INVITACION_INVALIDA });
  }
  if (!password || typeof password !== 'string') {
    return res.status(400).json({ mensaje: 'Debes ingresar la contraseña' });
  }
  if (password.length < 6) {
    return res.status(400).json({ mensaje: 'La contraseña debe tener al menos 6 caracteres' });
  }
  if (password.length > 72) {
    // bcrypt solo lee los primeros 72 caracteres; mejor avisar
    return res.status(400).json({ mensaje: 'La contraseña no puede superar los 72 caracteres' });
  }

  // Transacción: o se hace todo (cuenta + enlace con la ficha +
  // invitación gastada) o no se hace nada.
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');

    // FOR UPDATE bloquea la fila: si dos personas usan el mismo enlace
    // al mismo tiempo, solo una lo logra.
    const encontrada = await cliente.query(
      `SELECT i.id, i.correo, i.veterinario_id
         FROM invitaciones i
        WHERE ${INVITACION_VIGENTE}
        FOR UPDATE`,
      [huella(token)]
    );

    if (encontrada.rows.length === 0) {
      await cliente.query('ROLLBACK');
      return res.status(400).json({ mensaje: MENSAJE_INVITACION_INVALIDA });
    }

    const invitacion = encontrada.rows[0];

    // El correo no debe haberse registrado mientras tanto
    const existente = await cliente.query('SELECT 1 FROM usuarios WHERE correo = $1', [
      invitacion.correo,
    ]);
    if (existente.rows.length > 0) {
      await cliente.query('ROLLBACK');
      return res.status(409).json({ mensaje: 'Este correo electrónico ya está registrado' });
    }

    // Rol fijo: las invitaciones solo crean veterinarios
    const passwordCifrada = await bcrypt.hash(password, 10);
    const nuevo = await cliente.query(
      `INSERT INTO usuarios (correo, password_hash, rol)
       VALUES ($1, $2, 'veterinario')
       RETURNING id, correo, rol`,
      [invitacion.correo, passwordCifrada]
    );

    // Enlaza la cuenta con la ficha del veterinario (solo si la ficha
    // todavía no tiene cuenta y sigue activa)
    const enlazado = await cliente.query(
      `UPDATE veterinarios
          SET usuario_id = $1,
              correo = COALESCE(correo, $3)
        WHERE id = $2 AND usuario_id IS NULL AND activo = true`,
      [nuevo.rows[0].id, invitacion.veterinario_id, invitacion.correo]
    );
    if (enlazado.rowCount === 0) {
      await cliente.query('ROLLBACK');
      return res.status(409).json({
        mensaje: 'Este veterinario ya tiene cuenta o fue inhabilitado. Contacta al administrador.',
      });
    }

    // Gasta la invitación (y cualquier otra pendiente de esa ficha)
    await cliente.query(
      `UPDATE invitaciones SET usado_en = now()
        WHERE veterinario_id = $1 AND usado_en IS NULL AND revocada_en IS NULL`,
      [invitacion.veterinario_id]
    );

    await cliente.query('COMMIT');
    res.status(201).json({
      mensaje: 'Cuenta creada correctamente. Ya puedes iniciar sesión.',
      usuario: nuevo.rows[0],
    });
  } catch (error) {
    try {
      await cliente.query('ROLLBACK');
    } catch (_) {
      // si el rollback también falla, no hay nada más que hacer
    }
    if (error.code === '23505') {
      return res.status(409).json({ mensaje: 'Este correo electrónico ya está registrado' });
    }
    console.error('Error en registro:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al registrar la cuenta' });
  } finally {
    cliente.release();
  }
});

// ---------------------------------------------------------------------
// INICIO DE SESIÓN
// Recibe: correo y password
// ---------------------------------------------------------------------
router.post('/login', async (req, res) => {
  try {
    const { correo, password } = req.body || {};

    if (!correo || !password || typeof correo !== 'string' || typeof password !== 'string') {
      return res.status(400).json({
        mensaje: 'Debes ingresar el correo electrónico y la contraseña',
      });
    }

    const correoLimpio = correo.trim().toLowerCase();

    // Trae también si el veterinario está activo (los administradores
    // no tienen ficha, así que vet_activo llega NULL)
    const resultado = await pool.query(
      `SELECT u.id, u.correo, u.password_hash, u.rol, v.activo AS vet_activo
         FROM usuarios u
         LEFT JOIN veterinarios v ON v.usuario_id = u.id
        WHERE u.correo = $1`,
      [correoLimpio]
    );
    const usuario = resultado.rows[0];

    // Mismo mensaje si el correo no existe o la contraseña es mala,
    // para no dar pistas de cuál falló.
    const passwordCorrecta = usuario
      ? await bcrypt.compare(password, usuario.password_hash)
      : false;

    if (!passwordCorrecta) {
      return res.status(401).json({ mensaje: 'Correo o contraseña incorrectos' });
    }

    // Veterinario inhabilitado: no entra (se avisa solo después de
    // comprobar la contraseña, para no revelar cuentas a desconocidos)
    if (usuario.vet_activo === false) {
      return res.status(403).json({
        mensaje: 'Tu cuenta está inhabilitada. Contacta al administrador.',
      });
    }

    const token = jwt.sign(
      { id: usuario.id, rol: usuario.rol },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      mensaje: 'Inicio de sesión exitoso',
      token,
      usuario: { id: usuario.id, correo: usuario.correo, rol: usuario.rol },
    });
  } catch (error) {
    console.error('Error en login:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al iniciar sesión' });
  }
});

module.exports = router;
