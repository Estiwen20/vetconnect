// =====================================================================
// VetConnect - Rutas de fotos (veterinarios y mascotas)
// Archivo: backend/routes/fotos.js
//
// Qué hace este archivo:
// Maneja las fotos de los veterinarios y de las mascotas con solo dos
// rutas, que sirven para los dos casos:
//   POST    /api/fotos/veterinarios/:id   -> sube (o reemplaza) la foto
//   POST    /api/fotos/mascotas/:id       -> sube (o reemplaza) la foto
//   DELETE  /api/fotos/veterinarios/:id   -> quita la foto
//   DELETE  /api/fotos/mascotas/:id       -> quita la foto
//
// Cómo funciona:
//   - La foto se guarda como archivo en la carpeta backend/uploads
//     (en una subcarpeta por tipo) con un nombre aleatorio. En la base de
//     datos solo se guarda el nombre del archivo (columna foto_archivo).
//   - Se acepta solo JPG, PNG o WEBP, de hasta 3 MB. Se comprueba el
//     contenido real del archivo, no solo su extensión.
//   - Al reemplazar o quitar una foto, el archivo viejo se borra.
//   - Las rutas de lista (veterinarios y mascotas) devuelven la dirección
//     de la foto en un campo llamado "foto" (por ejemplo
//     /uploads/mascotas/abc123.jpg), o null si no tiene.
//
// Todas las rutas exigen sesión iniciada (ver verificarToken).
// =====================================================================

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const pool = require('../db');
const verificarToken = require('../middleware/verificarToken');
const soloAdmin = require('../middleware/soloAdmin');

const router = express.Router();

// El "portero": todas las rutas de este archivo piden sesión iniciada
router.use(verificarToken);

// Las fotos de veterinarios solo las gestiona un administrador
// (las de mascotas las pueden cambiar también los veterinarios)
router.use('/veterinarios', soloAdmin);

// ---------------------------------------------------------------------
// CONFIGURACIÓN
// ---------------------------------------------------------------------

// Solo estos dos tipos tienen foto. El nombre que llega en la dirección
// se traduce a la tabla real de la base de datos. Como solo se aceptan
// estos nombres, nadie puede colar otro nombre de tabla.
const TABLAS = {
  veterinarios: 'veterinarios',
  mascotas: 'mascotas',
};

// Carpeta donde se guardan las fotos: backend/uploads
const CARPETA_FOTOS = path.join(__dirname, '..', 'uploads');

// Tamaño máximo de la foto: 3 MB
const MAX_BYTES = 3 * 1024 * 1024;

// "multer" es la librería que recibe archivos. Aquí la dejamos
// configurada para recibir UNA foto, en un campo llamado "foto", y
// mantenerla en memoria mientras la revisamos (todavía no se guarda).
const recibirFoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
}).single('foto');

// ---------------------------------------------------------------------
// FUNCIONES DE AYUDA
// ---------------------------------------------------------------------

// Mira los primeros bytes del archivo para saber si de verdad es una
// imagen JPG, PNG o WEBP. Devuelve su extensión, o null si no lo es.
// (Fiarse solo de la extensión no basta: alguien podría subir otro tipo
// de archivo con nombre "foto.jpg".)
function detectarExtension(buffer) {
  if (buffer.length < 12) return null;

  // JPG: empieza con FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg';

  // PNG: empieza con la firma 89 50 4E 47 0D 0A 1A 0A
  const firmaPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.subarray(0, 8).equals(firmaPng)) return '.png';

  // WEBP: empieza con "RIFF", y en la posición 8 dice "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }

  return null;
}

// Borra un archivo de foto del disco. Si ya no existe, no pasa nada.
// path.basename evita que un nombre raro pueda salirse de la carpeta.
function borrarArchivo(tabla, nombre) {
  if (!nombre) return;
  const ruta = path.join(CARPETA_FOTOS, tabla, path.basename(nombre));
  fs.promises.unlink(ruta).catch(() => {});
}

// Revisa que la dirección sea válida (tipo conocido e id numérico).
// Devuelve { tabla, id } o null.
function leerDireccion(req) {
  const tabla = TABLAS[req.params.tipo];
  const id = Number(req.params.id);
  if (!tabla || !Number.isInteger(id)) return null;
  return { tabla, id };
}

// ---------------------------------------------------------------------
// SUBIR O REEMPLAZAR UNA FOTO
// ---------------------------------------------------------------------
router.post('/:tipo/:id', (req, res) => {
  const direccion = leerDireccion(req);
  if (!direccion) {
    return res.status(400).json({ mensaje: 'Dirección no válida' });
  }
  const { tabla, id } = direccion;

  // 1. Recibe el archivo. Si multer detecta un problema (por ejemplo,
  //    que pesa demasiado), responde con un mensaje claro.
  recibirFoto(req, res, async (errorSubida) => {
    if (errorSubida) {
      if (errorSubida.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ mensaje: 'La foto pesa demasiado (máximo 3 MB)' });
      }
      return res.status(400).json({
        mensaje: 'No se pudo leer la foto. Envíala en un campo llamado "foto"',
      });
    }

    if (!req.file) {
      return res.status(400).json({ mensaje: 'Selecciona una foto para subir' });
    }

    // 2. Comprueba que el archivo sea una imagen de verdad
    const extension = detectarExtension(req.file.buffer);
    if (!extension) {
      return res.status(400).json({
        mensaje: 'El archivo no es una imagen válida. Usa una foto JPG, PNG o WEBP',
      });
    }

    try {
      // 3. Revisa que el veterinario o la mascota exista y anota su foto actual
      const actual = await pool.query(`SELECT foto_archivo FROM ${tabla} WHERE id = $1`, [id]);
      if (actual.rows.length === 0) {
        return res.status(404).json({ mensaje: 'No se encontró el registro al que va la foto' });
      }

      // 4. Guarda el archivo con un nombre aleatorio (así nadie puede
      //    adivinar la dirección de la foto de otro)
      const carpeta = path.join(CARPETA_FOTOS, tabla);
      await fs.promises.mkdir(carpeta, { recursive: true });
      const nombre = crypto.randomUUID() + extension;
      await fs.promises.writeFile(path.join(carpeta, nombre), req.file.buffer);

      // 5. Anota el nombre en la base de datos y borra la foto anterior
      await pool.query(`UPDATE ${tabla} SET foto_archivo = $1 WHERE id = $2`, [nombre, id]);
      borrarArchivo(tabla, actual.rows[0].foto_archivo);

      res.json({
        mensaje: 'Foto guardada correctamente',
        foto: `/uploads/${tabla}/${nombre}`,
      });
    } catch (err) {
      console.error('Error al guardar foto:', err.message);
      res.status(500).json({ mensaje: 'Error del servidor al guardar la foto' });
    }
  });
});

// ---------------------------------------------------------------------
// QUITAR UNA FOTO
// ---------------------------------------------------------------------
router.delete('/:tipo/:id', async (req, res) => {
  const direccion = leerDireccion(req);
  if (!direccion) {
    return res.status(400).json({ mensaje: 'Dirección no válida' });
  }
  const { tabla, id } = direccion;

  try {
    const actual = await pool.query(`SELECT foto_archivo FROM ${tabla} WHERE id = $1`, [id]);
    if (actual.rows.length === 0) {
      return res.status(404).json({ mensaje: 'No se encontró el registro' });
    }

    await pool.query(`UPDATE ${tabla} SET foto_archivo = NULL WHERE id = $1`, [id]);
    borrarArchivo(tabla, actual.rows[0].foto_archivo);

    res.json({ mensaje: 'Foto eliminada correctamente' });
  } catch (err) {
    console.error('Error al quitar foto:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al quitar la foto' });
  }
});

// Exporta el router para que server.js pueda conectarlo
module.exports = router;
