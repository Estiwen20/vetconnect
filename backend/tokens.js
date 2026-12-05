// =====================================================================
// VetConnect - Utilidades de tokens (invitaciones)
// Archivo: backend/tokens.js
//
// Crea tokens al azar y calcula su "huella" (SHA-256). El token real
// solo viaja en el enlace del correo; en la base de datos se guarda
// únicamente la huella (mismo método de recuperacion.js).
// =====================================================================

const crypto = require('crypto');

// Token de 32 bytes al azar = 64 letras/números hexadecimales
function generarToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Huella SHA-256: siempre igual para el mismo token, pero irreversible
function huella(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// ¿Tiene el formato de un token nuestro?
function tokenValido(token) {
  return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
}

module.exports = { generarToken, huella, tokenValido };
