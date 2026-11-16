// =====================================================================
// VetConnect - Rutas de mascotas y propietarios (HU-3)
// Archivo: backend/routes/mascotas.js
//
// Qué hace este archivo:
// Define las rutas para manejar a los pacientes de la veterinaria y a
// sus dueños:
//   POST  /api/mascotas                          -> registrar una mascota
//                                                   (junto con su propietario)
//   GET   /api/mascotas                          -> ver la lista de mascotas
//   GET   /api/mascotas/:id                      -> ver una sola mascota
//   PUT   /api/mascotas/:id                      -> editar la mascota y los
//                                                   datos de su propietario
//   GET   /api/mascotas/propietario/:documento   -> buscar un propietario por
//                                                   su documento (sirve para
//                                                   autocompletar el formulario)
//
// Detalles importantes:
//   - Un propietario puede tener varias mascotas. Si al registrar una
//     mascota el documento del propietario ya existe, se reutiliza ese
//     propietario (y se actualizan sus datos) en vez de duplicarlo.
//   - Todas las rutas exigen sesión iniciada (ver verificarToken).
//   - La mascota puede tener una foto (opcional), guardada como texto en la
//     columna "foto" de la tabla mascotas.
// =====================================================================

const express = require('express');
const pool = require('../db');
const verificarToken = require('../middleware/verificarToken');

const router = express.Router();

// El "portero": todas las rutas de este archivo piden sesión iniciada
router.use(verificarToken);

// ---------------------------------------------------------------------
// CONSULTA BASE
// Trae los datos de la mascota junto con los de su propietario en una
// sola consulta. El propietario llega como un objeto dentro de la
// mascota, por ejemplo:
//   propietario: { id: 1, nombre_completo: "...", documento: "...", ... }
// Notas:
//   - La fecha de nacimiento se convierte a texto "AAAA-MM-DD" para que
//     no cambie de día por las zonas horarias.
//   - El peso se convierte a número normal.
// ---------------------------------------------------------------------
const CONSULTA_BASE = `
  SELECT m.id, m.nombre, m.especie, m.raza, m.sexo,
         to_char(m.fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento,
         m.edad_aproximada,
         m.peso_kg::float8 AS peso_kg,
         m.color_senas, m.discapacidad, m.alergia_medicamento, m.foto,
         json_build_object(
           'id', p.id,
           'nombre_completo', p.nombre_completo,
           'documento', p.documento,
           'telefono', p.telefono,
           'direccion', p.direccion,
           'correo', p.correo
         ) AS propietario
  FROM mascotas m
  JOIN propietarios p ON p.id = m.propietario_id
`;

// ---------------------------------------------------------------------
// VALORES PERMITIDOS Y FORMATOS PARA VALIDAR
// ---------------------------------------------------------------------
const ESPECIES = ['perro', 'gato'];     // solo se manejan perros y gatos
const SEXOS = ['macho', 'hembra'];
const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;  // algo@algo.algo
const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;           // 2021-03-15
// La foto llega como texto "data:image/jpeg;base64,...." (la pantalla ya la
// redujo). Se acepta JPG, PNG o WEBP y un máximo de 400.000 caracteres
// (unos 300 KB), para que la base de datos no se llene de fotos enormes.
const FORMATO_FOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
const MAX_FOTO = 400000;

// Largo máximo de cada texto (coincide con lo que acepta la base de
// datos). Cada uno lleva su nombre legible para el mensaje de error.
const LIMITES = {
  nombre: [100, 'el nombre de la mascota'],
  raza: [100, 'la raza'],
  edad_aproximada: [50, 'la edad aproximada'],
  color_senas: [200, 'el color o las señas particulares'],
  discapacidad: [200, 'la discapacidad'],
  alergia_medicamento: [200, 'la alergia a medicamentos'],
  prop_nombre: [150, 'el nombre del propietario'],
  prop_documento: [20, 'el documento del propietario'],
  prop_telefono: [20, 'el teléfono del propietario'],
  prop_direccion: [200, 'la dirección del propietario'],
  prop_correo: [150, 'el correo del propietario'],
};

// Comprueba que un texto "AAAA-MM-DD" sea una fecha real
// (por ejemplo, rechaza 2024-02-31)
function fechaValida(texto) {
  if (!FORMATO_FECHA.test(texto)) return false;
  const [anio, mes, dia] = texto.split('-').map(Number);
  const fecha = new Date(anio, mes - 1, dia);
  return (
    fecha.getFullYear() === anio &&
    fecha.getMonth() === mes - 1 &&
    fecha.getDate() === dia
  );
}

// ---------------------------------------------------------------------
// FUNCIÓN: validarMascota
// Revisa los datos que llegan del formulario, tanto al registrar como
// al editar. Devuelve { error, faltantes } si algo está mal, o
// { datos } con la información ya limpia si todo está bien.
//
// Cumple el criterio de HU-3: si falta un campo obligatorio (nombre o
// especie de la mascota; nombre, documento o teléfono del propietario),
// dice específicamente cuál falta.
//
// "esEdicion" es true al editar: ahí el documento del propietario no se
// puede cambiar, así que no se exige ni se usa.
// ---------------------------------------------------------------------
function validarMascota(body, esEdicion = false) {
  const prop = body.propietario ?? {};
  const limpiar = (valor) => String(valor ?? '').trim();

  // Datos de la mascota
  const nombre = limpiar(body.nombre);
  const especie = limpiar(body.especie).toLowerCase();
  const raza = limpiar(body.raza);
  const sexo = limpiar(body.sexo).toLowerCase();
  const fechaNacimiento = limpiar(body.fecha_nacimiento);
  const edadAproximada = limpiar(body.edad_aproximada);
  const colorSenas = limpiar(body.color_senas);
  const discapacidad = limpiar(body.discapacidad);
  const alergia = limpiar(body.alergia_medicamento);
  const foto = limpiar(body.foto);

  // Datos del propietario (el documento se guarda sin espacios)
  const propNombre = limpiar(prop.nombre_completo);
  const propDocumento = limpiar(prop.documento).replace(/\s+/g, '');
  const propTelefono = limpiar(prop.telefono);
  const propDireccion = limpiar(prop.direccion);
  const propCorreo = limpiar(prop.correo).toLowerCase();

  // 1. Campos obligatorios que faltan
  const faltantes = [];
  if (!nombre) faltantes.push('nombre de la mascota');
  if (!especie) faltantes.push('especie');
  if (!propNombre) faltantes.push('nombre completo del propietario');
  if (!esEdicion && !propDocumento) faltantes.push('número de documento del propietario');
  if (!propTelefono) faltantes.push('teléfono del propietario');

  if (faltantes.length > 0) {
    return {
      error: 'Falta completar: ' + faltantes.join(', '),
      faltantes,
    };
  }

  // 2. Valores permitidos
  if (!ESPECIES.includes(especie)) {
    return { error: 'La especie debe ser perro o gato' };
  }
  if (sexo && !SEXOS.includes(sexo)) {
    return { error: 'El sexo debe ser macho o hembra' };
  }
  if (propCorreo && !FORMATO_CORREO.test(propCorreo)) {
    return { error: 'El correo electrónico del propietario no tiene un formato válido' };
  }

  // 3. Fecha de nacimiento (opcional): debe ser real y no futura
  if (fechaNacimiento) {
    if (!fechaValida(fechaNacimiento)) {
      return { error: 'La fecha de nacimiento no es válida' };
    }
    const [anio, mes, dia] = fechaNacimiento.split('-').map(Number);
    if (new Date(anio, mes - 1, dia) > new Date()) {
      return { error: 'La fecha de nacimiento no puede ser futura' };
    }
  }

  // 4. Peso (opcional): número mayor que cero. Se acepta coma o punto
  //    decimal (28,5 o 28.5)
  let peso = null;
  const pesoTexto = limpiar(body.peso_kg).replace(',', '.');
  if (pesoTexto !== '') {
    peso = Number(pesoTexto);
    if (!Number.isFinite(peso) || peso <= 0 || peso >= 1000) {
      return { error: 'El peso debe ser un número mayor que cero, en kilogramos' };
    }
    peso = Math.round(peso * 100) / 100; // máximo dos decimales
  }

  // 5. Largo máximo de los textos
  const textos = {
    nombre, raza, edad_aproximada: edadAproximada, color_senas: colorSenas,
    discapacidad, alergia_medicamento: alergia,
    prop_nombre: propNombre, prop_documento: propDocumento,
    prop_telefono: propTelefono, prop_direccion: propDireccion,
    prop_correo: propCorreo,
  };
  for (const [campo, [maximo, etiqueta]] of Object.entries(LIMITES)) {
    if (textos[campo].length > maximo) {
      return {
        error: `Revisa ${etiqueta}: es demasiado largo (máximo ${maximo} caracteres)`,
      };
    }
  }

  // 6. Foto (opcional): debe ser una imagen válida y no muy pesada
  if (foto) {
    if (foto.length > MAX_FOTO) {
      return { error: 'La foto es demasiado pesada. Prueba con otra más pequeña' };
    }
    if (!FORMATO_FOTO.test(foto)) {
      return { error: 'La foto no es válida. Usa una imagen JPG, PNG o WEBP' };
    }
  }

  // Todo bien: devuelve los datos limpios. Lo que venga vacío y sea
  // opcional se guarda como null (vacío) en la base de datos.
  return {
    datos: {
      mascota: {
        nombre,
        especie,
        raza: raza || null,
        sexo: sexo || null,
        fecha_nacimiento: fechaNacimiento || null,
        edad_aproximada: edadAproximada || null,
        peso_kg: peso,
        color_senas: colorSenas || null,
        discapacidad: discapacidad || null,
        alergia_medicamento: alergia || null,
        foto: foto || null,
      },
      propietario: {
        nombre_completo: propNombre,
        documento: propDocumento,
        telefono: propTelefono,
        direccion: propDireccion || null,
        correo: propCorreo || null,
      },
    },
  };
}

// ---------------------------------------------------------------------
// BUSCAR PROPIETARIO POR DOCUMENTO
// Sirve para que el formulario de registro autocomplete los datos si
// el propietario ya existe (porque ya tiene otra mascota registrada).
// Responde 404 si no hay ningún propietario con ese documento: eso no
// es un error, solo significa que es un propietario nuevo.
// IMPORTANTE: esta ruta va antes de "/:id" para que no se confunda.
// ---------------------------------------------------------------------
router.get('/propietario/:documento', async (req, res) => {
  try {
    const documento = String(req.params.documento).replace(/\s+/g, '');

    const resultado = await pool.query(
      `SELECT p.id, p.nombre_completo, p.documento, p.telefono, p.direccion, p.correo,
              (SELECT COUNT(*) FROM mascotas m WHERE m.propietario_id = p.id)::int AS total_mascotas
       FROM propietarios p
       WHERE p.documento = $1`,
      [documento]
    );

    if (resultado.rows.length === 0) {
      return res.status(404).json({
        mensaje: 'No hay un propietario registrado con ese documento',
      });
    }
    res.json(resultado.rows[0]);
  } catch (err) {
    console.error('Error al buscar propietario:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al buscar el propietario' });
  }
});

// ---------------------------------------------------------------------
// REGISTRAR MASCOTA (HU-3)
// Guarda al propietario y a la mascota en una sola operación
// ("transacción"): o se guarda todo, o no se guarda nada. Así nunca
// queda una mascota sin dueño ni un dueño a medias.
// Si el documento del propietario ya existe, se reutiliza ese
// propietario y se actualizan sus datos con los que llegaron.
// ---------------------------------------------------------------------
router.post('/', async (req, res) => {
  // 1. Valida los datos que llegaron
  const { error, faltantes, datos } = validarMascota(req.body);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

  let cliente;
  try {
    // 2. Abre la transacción
    cliente = await pool.connect();
    await cliente.query('BEGIN');

    // 3. Guarda al propietario. Si el documento ya existe (ON CONFLICT),
    //    en lugar de fallar actualiza sus datos. Con COALESCE, si la
    //    dirección o el correo llegan vacíos, se conservan los que ya
    //    estaban guardados.
    const p = datos.propietario;
    const propietario = await cliente.query(
      `INSERT INTO propietarios (nombre_completo, documento, telefono, direccion, correo)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (documento) DO UPDATE SET
         nombre_completo = EXCLUDED.nombre_completo,
         telefono = EXCLUDED.telefono,
         direccion = COALESCE(EXCLUDED.direccion, propietarios.direccion),
         correo = COALESCE(EXCLUDED.correo, propietarios.correo)
       RETURNING id`,
      [p.nombre_completo, p.documento, p.telefono, p.direccion, p.correo]
    );

    // 4. Guarda la mascota asociada a ese propietario
    const m = datos.mascota;
    const nueva = await cliente.query(
      `INSERT INTO mascotas
         (propietario_id, nombre, especie, raza, sexo, fecha_nacimiento,
          edad_aproximada, peso_kg, color_senas, discapacidad, alergia_medicamento, foto)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id`,
      [
        propietario.rows[0].id, m.nombre, m.especie, m.raza, m.sexo,
        m.fecha_nacimiento, m.edad_aproximada, m.peso_kg, m.color_senas,
        m.discapacidad, m.alergia_medicamento, m.foto,
      ]
    );

    // 5. Confirma todo
    await cliente.query('COMMIT');

    // 6. Devuelve la mascota completa (con su propietario) para que
    //    aparezca de inmediato en la lista
    const completa = await pool.query(
      `${CONSULTA_BASE} WHERE m.id = $1`,
      [nueva.rows[0].id]
    );
    res.status(201).json({
      mensaje: 'Mascota registrada correctamente',
      mascota: completa.rows[0],
    });
  } catch (err) {
    // Si algo falló, deshace todo lo que se alcanzó a guardar
    if (cliente) await cliente.query('ROLLBACK').catch(() => {});
    console.error('Error al registrar mascota:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al registrar la mascota' });
  } finally {
    // Libera la conexión para que otros la puedan usar
    if (cliente) cliente.release();
  }
});

// ---------------------------------------------------------------------
// LISTA DE MASCOTAS (HU-3)
// Devuelve todas las mascotas con los datos de su propietario. Los
// filtros y la búsqueda los hace la pantalla.
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const resultado = await pool.query(
      `${CONSULTA_BASE} ORDER BY m.nombre, m.id`
    );
    res.json(resultado.rows);
  } catch (err) {
    console.error('Error al listar mascotas:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar las mascotas' });
  }
});

// ---------------------------------------------------------------------
// VER UNA MASCOTA (HU-3)
// ---------------------------------------------------------------------
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ mensaje: 'Identificador de mascota no válido' });
    }

    const resultado = await pool.query(`${CONSULTA_BASE} WHERE m.id = $1`, [id]);
    if (resultado.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Mascota no encontrada' });
    }
    res.json(resultado.rows[0]);
  } catch (err) {
    console.error('Error al consultar mascota:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al consultar la mascota' });
  }
});

// ---------------------------------------------------------------------
// EDITAR MASCOTA Y SU PROPIETARIO (HU-3)
// Recibe todos los datos del formulario (igual que al registrar).
// Actualiza los datos de la mascota y los datos de contacto de su
// propietario (nombre, teléfono, dirección y correo). El documento del
// propietario no se cambia. Como el propietario es el mismo para todas
// sus mascotas, el cambio se ve en todas ellas.
// ---------------------------------------------------------------------
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ mensaje: 'Identificador de mascota no válido' });
  }

  const { error, faltantes, datos } = validarMascota(req.body, true);
  if (error) {
    return res.status(400).json({ mensaje: error, faltantes });
  }

  let cliente;
  try {
    // Revisa que la mascota exista y averigua quién es su propietario
    const existente = await pool.query(
      'SELECT id, propietario_id FROM mascotas WHERE id = $1',
      [id]
    );
    if (existente.rows.length === 0) {
      return res.status(404).json({ mensaje: 'Mascota no encontrada' });
    }
    const propietarioId = existente.rows[0].propietario_id;

    cliente = await pool.connect();
    await cliente.query('BEGIN');

    // Actualiza los datos de la mascota
    const m = datos.mascota;
    await cliente.query(
      `UPDATE mascotas SET
         nombre = $1, especie = $2, raza = $3, sexo = $4,
         fecha_nacimiento = $5, edad_aproximada = $6, peso_kg = $7,
         color_senas = $8, discapacidad = $9, alergia_medicamento = $10,
         foto = $11
       WHERE id = $12`,
      [
        m.nombre, m.especie, m.raza, m.sexo, m.fecha_nacimiento,
        m.edad_aproximada, m.peso_kg, m.color_senas, m.discapacidad,
        m.alergia_medicamento, m.foto, id,
      ]
    );

    // Actualiza los datos de contacto del propietario
    const p = datos.propietario;
    await cliente.query(
      `UPDATE propietarios SET
         nombre_completo = $1, telefono = $2, direccion = $3, correo = $4
       WHERE id = $5`,
      [p.nombre_completo, p.telefono, p.direccion, p.correo, propietarioId]
    );

    await cliente.query('COMMIT');

    const completa = await pool.query(`${CONSULTA_BASE} WHERE m.id = $1`, [id]);
    res.json({
      mensaje: 'Mascota actualizada correctamente',
      mascota: completa.rows[0],
    });
  } catch (err) {
    if (cliente) await cliente.query('ROLLBACK').catch(() => {});
    console.error('Error al editar mascota:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al actualizar la mascota' });
  } finally {
    if (cliente) cliente.release();
  }
});

// Exporta el router para que server.js pueda conectarlo
module.exports = router;