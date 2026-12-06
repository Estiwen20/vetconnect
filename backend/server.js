// =====================================================================
// VetConnect - Servidor principal
// Archivo: backend/server.js
//
// Qué hace este archivo:
// Es el "corazón" del backend. Enciende el servidor con Express, le
// enseña a entender datos en formato JSON, le dice dónde están las
// pantallas (carpeta frontend) y deja una ruta de prueba para
// confirmar que el servidor y la base de datos están funcionando.
// Más adelante aquí se irán conectando las rutas de cada módulo
// (login, veterinarios, mascotas, citas, etc.).
// =====================================================================

// 1. Carga las variables del archivo .env (por ejemplo el PORT)
require('dotenv').config();

// 2. Importa las librerías que vamos a usar
const express = require('express'); // el framework del servidor
const cors = require('cors');       // permite que el navegador hable con el servidor sin bloqueos
const path = require('path');       // ayuda a armar rutas de carpetas sin errores

// 3. Importa la conexión a la base de datos que creamos en db.js
const pool = require('./db');
const rutasAuth = require('./routes/auth');
const rutasRecuperacion = require('./routes/recuperacion'); // HU-10
const rutasInvitaciones = require('./routes/invitaciones'); // invitaciones a veterinarios
const rutasVeterinarios = require('./routes/veterinarios');
const rutasMascotas = require('./routes/mascotas');
// 4. Crea la aplicación de Express (el servidor en sí)
const app = express();
const rutasFotos = require('./routes/fotos');
const rutasHistorias = require('./routes/historias');
const rutasCitas = require('./routes/citas');
const rutasMedicamentos = require('./routes/medicamentos'); // HU-8
const rutasRecordatorios = require('./routes/recordatorios'); // HU-7
const rutasDashboard = require('./routes/dashboard'); // HU-12
const rutasPerfil = require('./routes/perfil'); // HU-12: perfil de usuario

// ---------------------------------------------------------------------
// MIDDLEWARES
// Son "filtros" que se aplican a todas las peticiones antes de que
// lleguen a su ruta.
// ---------------------------------------------------------------------

// Permite peticiones desde el navegador (necesario para la app web)
app.use(cors());

// Permite que el servidor entienda los datos que llegan en formato JSON
// (por ejemplo, cuando un formulario envía correo y contraseña)
// El límite es de 2 MB (el normal es 100 KB) porque la foto de la mascota
// viaja dentro del JSON como texto.
app.use(express.json({ limit: '2mb' }));

// Le dice al servidor que las pantallas (HTML, CSS, JS) están en la
// carpeta "frontend", que queda una carpeta arriba de "backend"
app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.use('/api/auth', rutasAuth);
app.use('/api/auth', rutasRecuperacion); // HU-10: olvide-password y restablecer-password
app.use('/api/invitaciones', rutasInvitaciones); // solo administradores
app.use('/api/veterinarios', rutasVeterinarios);
app.use('/api/mascotas', rutasMascotas);
app.use('/api/fotos', rutasFotos);
app.use('/api/historias', rutasHistorias);
app.use('/api/citas', rutasCitas);
app.use('/api/medicamentos', rutasMedicamentos);
app.use('/api/recordatorios', rutasRecordatorios); // HU-7: recordatorios
app.use('/api/dashboard', rutasDashboard); // HU-12: dashboard
app.use('/api/perfil', rutasPerfil); // HU-12: perfil de usuario
// Las fotos subidas se pueden ver en /uploads/... (la carpeta backend/uploads)
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), { maxAge: '7d' }));
// ---------------------------------------------------------------------
// RUTA DE PRUEBA
// Al entrar a http://localhost:3000/api/salud el servidor intenta
// hacerle una consulta sencilla a la base de datos. Si responde bien,
// todo está conectado correctamente.
// ---------------------------------------------------------------------
app.get('/api/salud', async (req, res) => {
  try {
    // "SELECT 1" es la consulta más simple posible: solo comprueba
    // que la base de datos responde
    await pool.query('SELECT 1');
    res.json({
      estado: 'ok',
      mensaje: 'Servidor y base de datos funcionando',
    });
  } catch (error) {
    // Si algo falla, avisa con el código 500 (error del servidor)
    res.status(500).json({
      estado: 'error',
      mensaje: 'No se pudo conectar a la base de datos',
      detalle: error.message,
    });
  }
});

// ---------------------------------------------------------------------
// ENCENDER EL SERVIDOR
// Usa el puerto del .env (3000). Si por alguna razón no existiera,
// usa 3000 por defecto.
// ---------------------------------------------------------------------
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor VetConnect corriendo en http://localhost:${PORT}`);
});