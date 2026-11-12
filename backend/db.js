// =====================================================================
// VetConnect - Conexión a la base de datos
// Archivo: backend/db.js
//
// Qué hace este archivo:
// Abre la conexión entre el servidor (Node) y PostgreSQL usando los
// datos del archivo .env. Todos los demás archivos del proyecto van a
// importar este para hablar con la base de datos.
//
// Además, si lo ejecutas directamente (node db.js), hace una prueba
// para confirmar que la conexión funciona y que las tablas existen.
// =====================================================================

// 1. Carga las variables del archivo .env (usuario, contraseña, etc.)
//    para poder leerlas con process.env.NOMBRE
require('dotenv').config();

// 2. Trae la librería "pg", que es la que sabe hablar con PostgreSQL.
//    "Pool" es un grupo de conexiones listas para usarse: es más
//    eficiente que abrir y cerrar una conexión en cada consulta.
const { Pool } = require('pg');

// 3. Crea el grupo de conexiones con los datos que pusimos en el .env
const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

// 4. Exporta el pool para que otros archivos puedan usarlo con:
//    const pool = require('./db');
module.exports = pool;

// ---------------------------------------------------------------------
// PRUEBA DE CONEXIÓN
// Este bloque solo corre cuando ejecutas "node db.js" a mano.
// Cuando otro archivo importa db.js, este bloque NO se ejecuta.
// ---------------------------------------------------------------------
if (require.main === module) {
  // Cuenta cuántas tablas hay en la base de datos (debería dar 10)
  const consulta = `
    SELECT COUNT(*) AS total
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `;

  pool
    .query(consulta)
    .then((resultado) => {
      console.log('Conexión exitosa a la base de datos.');
      console.log('Tablas encontradas:', resultado.rows[0].total);
    })
    .catch((error) => {
      console.log('No se pudo conectar a la base de datos.');
      console.log('Motivo:', error.message);
    })
    .finally(() => {
      // Cierra las conexiones para que la terminal quede libre
      pool.end();
    });
}
