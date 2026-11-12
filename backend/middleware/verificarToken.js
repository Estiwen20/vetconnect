// =====================================================================
// VetConnect - Middleware de seguridad (revisa que haya sesión iniciada)
// Archivo: backend/middleware/verificarToken.js
//
// Qué hace este archivo:
// Es un "portero". Se pone delante de las rutas que solo deben usar
// personas con sesión iniciada (veterinarios, mascotas, citas, etc.).
// Revisa que la petición traiga el token que entregó el login y que
// sea válido. Si no lo trae o ya venció, responde con un error y la
// petición no pasa. Si todo está bien, deja pasar y guarda los datos
// del usuario (id y rol) en req.usuario para que la ruta los pueda usar.
// =====================================================================

// Librería para leer y comprobar el token
const jwt = require('jsonwebtoken');

// Un middleware recibe tres cosas:
//   req  -> la petición que llegó
//   res  -> la respuesta que se va a enviar
//   next -> una función que dice "todo bien, sigue a la ruta"
function verificarToken(req, res, next) {
  // El navegador manda el token en un encabezado llamado "authorization"
  // con este formato:  Bearer <el token largo>
  const encabezado = req.headers['authorization'];

  // Si no viene el encabezado, o no tiene el formato correcto, se rechaza
  if (!encabezado || !encabezado.startsWith('Bearer ')) {
    return res.status(401).json({
      mensaje: 'Debes iniciar sesión para acceder',
    });
  }

  // Separa la palabra "Bearer" del token y se queda solo con el token
  const token = encabezado.split(' ')[1];

  try {
    // Comprueba que el token sea auténtico (firmado con nuestra frase
    // secreta del .env) y que no haya vencido (duran 8 horas).
    // Si algo falla, jwt.verify lanza un error y se va al "catch".
    const datos = jwt.verify(token, process.env.JWT_SECRET);

    // Guarda los datos del usuario (id y rol) para usarlos después
    req.usuario = datos;

    // Todo bien: deja pasar a la ruta
    next();
  } catch (error) {
    return res.status(401).json({
      mensaje: 'Tu sesión expiró o no es válida. Inicia sesión de nuevo',
    });
  }
}

// Exporta la función para usarla en las rutas con:
//   const verificarToken = require('../middleware/verificarToken');
module.exports = verificarToken;
