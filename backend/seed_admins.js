// =====================================================================
// VetConnect - Creación de los administradores por defecto
// Archivo: backend/seed_admins.js
//
// Qué hace:
// Crea las dos cuentas de administrador iniciales. Es la ÚNICA forma
// de crear administradores: desde la app solo se pueden invitar
// veterinarios.
//
// Los datos se leen del archivo .env (nunca se escriben en el código):
//   ADMIN1_CORREO=...    ADMIN1_PASSWORD=...
//   ADMIN2_CORREO=...    ADMIN2_PASSWORD=...
//
// Cómo correrlo (desde la carpeta backend):
//   npm run seed
//
// Se puede ejecutar varias veces sin problema: si el administrador ya
// existe no lo toca (ni le cambia la contraseña).
// =====================================================================

require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./db');

const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function crearAdmin(numero) {
  const correo = (process.env[`ADMIN${numero}_CORREO`] || '').trim().toLowerCase();
  const password = process.env[`ADMIN${numero}_PASSWORD`] || '';

  if (!correo || !password) {
    console.warn(`Admin ${numero}: faltan ADMIN${numero}_CORREO o ADMIN${numero}_PASSWORD en el .env. Se omite.`);
    return;
  }
  if (!FORMATO_CORREO.test(correo)) {
    console.warn(`Admin ${numero}: el correo "${correo}" no tiene un formato válido. Se omite.`);
    return;
  }
  if (password.length < 8 || password.length > 72) {
    console.warn(`Admin ${numero}: la contraseña debe tener entre 8 y 72 caracteres. Se omite.`);
    return;
  }

  const existente = await pool.query('SELECT rol FROM usuarios WHERE correo = $1', [correo]);
  if (existente.rows.length > 0) {
    console.log(`Admin ${numero}: ${correo} ya existe (rol: ${existente.rows[0].rol}). No se modifica.`);
    return;
  }

  const passwordCifrada = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO usuarios (correo, password_hash, rol) VALUES ($1, $2, 'administrador')`,
    [correo, passwordCifrada]
  );
  console.log(`Admin ${numero}: ${correo} creado correctamente.`);
}

(async () => {
  try {
    await crearAdmin(1);
    await crearAdmin(2);
  } catch (error) {
    console.error('No se pudieron crear los administradores:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
