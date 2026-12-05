// =====================================================================
// VetConnect - Middleware: solo administradores
// Archivo: backend/middleware/soloAdmin.js
//
// Se pone DESPUÉS de verificarToken. Deja pasar únicamente a quien
// tenga rol "administrador"; a los demás les responde 403 (prohibido).
//
// Uso en una ruta:
//   router.post('/', soloAdmin, async (req, res) => { ... })
// Uso en todo un grupo de rutas:
//   router.use(verificarToken, soloAdmin);
// =====================================================================

function soloAdmin(req, res, next) {
  if (!req.usuario || req.usuario.rol !== 'administrador') {
    return res.status(403).json({
      mensaje: 'No tienes permiso para realizar esta acción',
    });
  }
  next();
}

module.exports = soloAdmin;
