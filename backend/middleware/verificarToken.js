// =====================================================================
// VetConnect - Middleware de seguridad (revisa que haya sesión iniciada)
// Archivo: backend/middleware/verificarToken.js
//
// Qué hace este archivo:
// Es un "portero". Se pone delante de las rutas que solo deben usar
// personas con sesión iniciada. Revisa que la petición traiga el token
// que entregó el login y que sea válido.
//
// Además, en cada petición consulta la base de datos para confirmar:
//   - que el usuario todavía existe;
//   - que su rol actual es el de la base (no el que quedó guardado en
//     el token, que puede estar desactualizado);
//   - que, si es veterinario, no haya sido inhabilitado (así un
//     veterinario inhabilitado pierde el acceso de inmediato y no
//     tiene que esperar a que venza su token de 8 horas).
// Si todo está bien, deja pasar y guarda { id, rol, correo } en
// req.usuario para que la ruta lo pueda usar.
// =====================================================================

const jwt = require('jsonwebtoken');
const pool = require('../db');

async function verificarToken(req, res, next) {
  const encabezado = req.headers['authorization'];

  if (!encabezado || !encabezado.startsWith('Bearer ')) {
    return res.status(401).json({
      mensaje: 'Debes iniciar sesión para acceder',
    });
  }

  const token = encabezado.split(' ')[1];

  // 1. ¿El token es auténtico y no ha vencido?
  let datos;
  try {
    datos = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({
      mensaje: 'Tu sesión expiró o no es válida. Inicia sesión de nuevo',
    });
  }

  // 2. ¿La cuenta sigue existiendo y habilitada?
  try {
    const resultado = await pool.query(
      `SELECT u.id, u.correo, u.rol, v.activo AS vet_activo
         FROM usuarios u
         LEFT JOIN veterinarios v ON v.usuario_id = u.id
        WHERE u.id = $1`,
      [datos.id]
    );
    const usuario = resultado.rows[0];

    if (!usuario || usuario.vet_activo === false) {
      return res.status(401).json({
        mensaje: 'Tu cuenta no está habilitada. Contacta al administrador',
      });
    }

    req.usuario = { id: usuario.id, rol: usuario.rol, correo: usuario.correo };
    next();
  } catch (error) {
    console.error('Error al verificar la sesión:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al verificar la sesión' });
  }
}

module.exports = verificarToken;
