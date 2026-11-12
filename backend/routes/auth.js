// =====================================================================
// VetConnect - Rutas de registro e inicio de sesión (HU-1)
// Archivo: backend/routes/auth.js
//
// Qué hace este archivo:
// Define dos rutas:
//   POST /api/auth/registro  -> crea una cuenta nueva
//   POST /api/auth/login     -> verifica correo y contraseña y, si son
//                               correctos, entrega un "token" (una
//                               especie de pase de entrada) para usar
//                               la app.
// =====================================================================

// 1. Importa las librerías necesarias
const express = require('express');
const bcrypt = require('bcryptjs');   // para cifrar y comparar contraseñas
const jwt = require('jsonwebtoken');  // para crear el token de sesión

// 2. Importa la conexión a la base de datos.
//    Ojo con la ruta: este archivo está dentro de "routes", por eso
//    sube una carpeta con "../" para encontrar db.js
const pool = require('../db');

// 3. Crea un "router": un mini-servidor donde agrupamos estas rutas.
//    Luego server.js lo conecta bajo el prefijo /api/auth
const router = express.Router();

// Roles permitidos (los mismos que acepta la base de datos)
const ROLES_VALIDOS = ['administrador', 'veterinario'];

// ---------------------------------------------------------------------
// REGISTRO
// Recibe: correo, password y (opcional) rol
// Criterios de HU-1 que cumple:
//   - Se debe ingresar correo y contraseña
//   - Se verifica que el correo no esté registrado antes
// ---------------------------------------------------------------------
router.post('/registro', async (req, res) => {
  try {
    // Saca los datos que envió el formulario
    const { correo, password, rol } = req.body;

    // Validación: que no falte ningún dato obligatorio
    if (!correo || !password) {
      return res.status(400).json({
        mensaje: 'Debes ingresar el correo electrónico y la contraseña',
      });
    }

    // Limpia el correo: sin espacios y en minúsculas, para que
    // "Ana@Vet.com" y "ana@vet.com" cuenten como el mismo correo
    const correoLimpio = correo.trim().toLowerCase();

    // Validación: que el correo tenga forma de correo (algo@algo.algo)
    const formatoCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!formatoCorreo.test(correoLimpio)) {
      return res.status(400).json({
        mensaje: 'El correo electrónico no tiene un formato válido',
      });
    }

    // Validación: contraseña de al menos 6 caracteres
    if (password.length < 6) {
      return res.status(400).json({
        mensaje: 'La contraseña debe tener al menos 6 caracteres',
      });
    }

    // Si no envían rol, queda como veterinario por defecto
    const rolFinal = rol || 'veterinario';
    if (!ROLES_VALIDOS.includes(rolFinal)) {
      return res.status(400).json({
        mensaje: 'El rol debe ser administrador o veterinario',
      });
    }

    // Revisa si ya existe una cuenta con ese correo
    const existente = await pool.query(
      'SELECT id FROM usuarios WHERE correo = $1',
      [correoLimpio]
    );
    if (existente.rows.length > 0) {
      return res.status(409).json({
        mensaje: 'Este correo electrónico ya está registrado',
      });
    }

    // Cifra la contraseña. NUNCA se guarda la contraseña real:
    // se guarda este código cifrado que no se puede "descifrar".
    // El 10 es qué tan fuerte es el cifrado (10 es el valor estándar).
    const passwordCifrada = await bcrypt.hash(password, 10);

    // Guarda el usuario nuevo. Los $1, $2, $3 se reemplazan por los
    // valores de la lista, y así se evita que alguien "cuele" código
    // malicioso en los datos.
    const resultado = await pool.query(
      `INSERT INTO usuarios (correo, password_hash, rol)
       VALUES ($1, $2, $3)
       RETURNING id, correo, rol`,
      [correoLimpio, passwordCifrada, rolFinal]
    );

    // 201 significa "creado correctamente"
    res.status(201).json({
      mensaje: 'Cuenta creada correctamente',
      usuario: resultado.rows[0],
    });
  } catch (error) {
    console.error('Error en registro:', error.message);
    res.status(500).json({ mensaje: 'Error del servidor al registrar la cuenta' });
  }
});

// ---------------------------------------------------------------------
// INICIO DE SESIÓN
// Recibe: correo y password
// Criterios de HU-1 que cumple:
//   - Con credenciales correctas da acceso (entrega el token)
//   - Con credenciales incorrectas muestra un mensaje de error
// ---------------------------------------------------------------------
router.post('/login', async (req, res) => {
  try {
    const { correo, password } = req.body;

    // Validación: que no falte ningún dato
    if (!correo || !password) {
      return res.status(400).json({
        mensaje: 'Debes ingresar el correo electrónico y la contraseña',
      });
    }

    const correoLimpio = correo.trim().toLowerCase();

    // Busca al usuario por su correo
    const resultado = await pool.query(
      'SELECT id, correo, password_hash, rol FROM usuarios WHERE correo = $1',
      [correoLimpio]
    );
    const usuario = resultado.rows[0];

    // Compara la contraseña escrita con la cifrada que está guardada.
    // Si el usuario no existe o la contraseña no coincide, damos el
    // MISMO mensaje en ambos casos, para no dar pistas de cuál falló.
    const passwordCorrecta = usuario
      ? await bcrypt.compare(password, usuario.password_hash)
      : false;

    if (!passwordCorrecta) {
      return res.status(401).json({
        mensaje: 'Correo o contraseña incorrectos',
      });
    }

    // Crea el token: guarda el id y el rol del usuario, lo firma con la
    // frase secreta del .env y dura 8 horas. Pasado ese tiempo, hay que
    // iniciar sesión otra vez.
    const token = jwt.sign(
      { id: usuario.id, rol: usuario.rol },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    // Responde con el token y los datos básicos del usuario
    // (sin la contraseña, claro)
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

// 4. Exporta el router para que server.js pueda conectarlo
module.exports = router;
