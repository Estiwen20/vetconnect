// =====================================================================
// VetConnect (React) - Pantalla de mascotas y propietarios (HU-3)
// Archivo: frontend-react/src/pages/Mascotas.jsx
//
// Qué hace este archivo:
// Es la pantalla para manejar a los pacientes de la veterinaria y a sus
// dueños:
//   - Ver las mascotas en tarjetas pequeñas, con su foto (o una huellita) y
//     el nombre de su propietario
//   - Tocar una tarjeta para ver su ficha completa; tocar la foto para verla en grande
//   - Filtrar por especie (Todas, Perros o Gatos)
//   - Buscar por nombre, raza, señas o datos del propietario
//   - Registrar una mascota nueva junto con su propietario. Si el
//     propietario ya existe (porque ya tiene otra mascota), sus datos
//     se cargan solos al escribir su documento
//   - Editar la mascota, su foto y los datos de su propietario
//   - Desde su ficha, ir a su historia clínica para ver o agregar entradas
//
// Se conecta a las rutas /api/mascotas del servidor. El menú, la barra
// inferior y el aviso flotante los pone el Layout, y las ventanas
// emergentes usan el componente Ventana.
// =====================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, quitarFoto, subirFoto } from '../api.js'
import { normalizar } from '../utils.js'
import { useAviso } from '../components/Layout.jsx'
import Ventana from '../components/Ventana.jsx'
import CampoFoto from '../components/CampoFoto.jsx'
import { Avatar, Chip, Dato, FichaCompacta, Perfil } from '../components/Ficha.jsx'

// ---------------------------------------------------------------------
// FUNCIONES DE AYUDA PARA MOSTRAR LOS DATOS
// ---------------------------------------------------------------------

// Pone la primera letra en mayúscula (macho -> Macho)
function capitalizar(texto) {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : ''
}

// Convierte "2021-03-15" en "15/03/2021"
function formatearFecha(texto) {
  const [anio, mes, dia] = texto.split('-')
  return `${dia}/${mes}/${anio}`
}

// Calcula la edad a partir de la fecha de nacimiento: "2 años", "5 meses"
function edadDesdeFecha(texto) {
  const [anio, mes, dia] = texto.split('-').map(Number)
  const hoy = new Date()
  let meses = (hoy.getFullYear() - anio) * 12 + (hoy.getMonth() - (mes - 1))
  if (hoy.getDate() < dia) meses -= 1
  if (meses < 1) return 'menos de 1 mes'
  if (meses < 12) return meses === 1 ? '1 mes' : `${meses} meses`
  const anios = Math.floor(meses / 12)
  return anios === 1 ? '1 año' : `${anios} años`
}

// La fecha de hoy como "AAAA-MM-DD" (para que no se pueda elegir una fecha futura)
function fechaDeHoy() {
  const hoy = new Date()
  const mes = String(hoy.getMonth() + 1).padStart(2, '0')
  const dia = String(hoy.getDate()).padStart(2, '0')
  return `${hoy.getFullYear()}-${mes}-${dia}`
}

// Dice si una mascota coincide con lo que se escribió en el buscador.
// Revisa el nombre, la especie, la raza, las señas y los datos del
// propietario. Si se escriben varias palabras, deben aparecer todas.
function coincide(m, palabras) {
  if (palabras.length === 0) return true
  const p = m.propietario
  const texto = normalizar(
    [m.nombre, m.especie, m.raza, m.color_senas, p.nombre_completo, p.documento, p.telefono].join(' ')
  )
  return palabras.every((palabra) => texto.includes(palabra))
}

// ---------------------------------------------------------------------
// FORMULARIO DE REGISTRAR / EDITAR
// Es la misma ventana para las dos cosas:
//   - Sin "mascota": queda vacío y registra una nueva (POST)
//   - Con "mascota": se llena con sus datos y la edita (PUT)
//   onCerrar   -> cierra la ventana sin guardar
//   onGuardado -> se llama cuando el servidor guardó bien (recibe el mensaje)
// ---------------------------------------------------------------------
const AVISO_EDICION =
  'El documento del propietario no se puede cambiar. Los cambios en sus datos se aplican también a sus otras mascotas.'

function FormularioMascota({ mascota, onCerrar, onGuardado }) {
  const editando = Boolean(mascota)
  const dueno = mascota?.propietario

  // Lo que hay escrito en cada campo (al editar, empieza con los datos guardados)
  const [valores, setValores] = useState({
    nombre: mascota?.nombre ?? '',
    especie: mascota?.especie ?? '',
    sexo: mascota?.sexo ?? '',
    raza: mascota?.raza ?? '',
    peso_kg: mascota?.peso_kg ?? '',
    fecha_nacimiento: mascota?.fecha_nacimiento ?? '',
    edad_aproximada: mascota?.edad_aproximada ?? '',
    color_senas: mascota?.color_senas ?? '',
    discapacidad: mascota?.discapacidad ?? '',
    alergia_medicamento: mascota?.alergia_medicamento ?? '',
    documento: dueno?.documento ?? '',
    prop_nombre: dueno?.nombre_completo ?? '',
    prop_telefono: dueno?.telefono ?? '',
    prop_correo: dueno?.correo ?? '',
    prop_direccion: dueno?.direccion ?? '',
  })

  // Lo que se decidió con la foto: { archivo: la foto nueva o null, quitar: true si pidió quitarla }.
  // Se sube (o se borra) después de guardar la mascota.
  const [foto, setFoto] = useState({ archivo: null, quitar: false })

  // Aviso verde bajo el documento del propietario
  const [avisoPropietario, setAvisoPropietario] = useState(editando ? AVISO_EDICION : '')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  // Cuando aparece un error, se baja hasta él para que se vea
  const cajaError = useRef(null)
  useEffect(() => {
    if (error) cajaError.current?.scrollIntoView?.({ block: 'nearest' })
  }, [error])

  // Devuelve la función que actualiza un campo cuando se escribe en él
  const cambiar = (campo) => (evento) => {
    const nuevo = evento.target.value
    setValores((anterior) => ({ ...anterior, [campo]: nuevo }))
  }

  // AUTOCOMPLETAR AL PROPIETARIO
  // Al escribir el documento y salir del campo, se revisa si ese propietario
  // ya está registrado (porque tiene otra mascota). Si es así, se llenan sus
  // datos, pero solo en los campos que estén vacíos, para no borrar lo que la
  // persona ya escribió. Si no existe, no pasa nada: es un propietario nuevo.
  async function buscarPropietario() {
    if (editando) return // al editar, el documento no se cambia
    setAvisoPropietario('')

    const documento = valores.documento.replace(/\s+/g, '')
    if (documento.length < 4) return

    try {
      const { ok, datos } = await api('/api/mascotas/propietario/' + encodeURIComponent(documento))
      if (!ok) return // 404 = propietario nuevo

      const llenar = (actual, guardado) => (actual.trim() ? actual : guardado ?? '')
      setValores((anterior) => ({
        ...anterior,
        prop_nombre: llenar(anterior.prop_nombre, datos.nombre_completo),
        prop_telefono: llenar(anterior.prop_telefono, datos.telefono),
        prop_correo: llenar(anterior.prop_correo, datos.correo),
        prop_direccion: llenar(anterior.prop_direccion, datos.direccion),
      }))

      const n = datos.total_mascotas
      setAvisoPropietario(
        `Este propietario ya está registrado y tiene ${n} ${n === 1 ? 'mascota' : 'mascotas'}. ` +
          'Se cargaron sus datos; si cambiaron, corrígelos y se actualizarán al guardar.'
      )
    } catch (e) {
      // Si falla la búsqueda no se hace nada: se puede seguir llenando a mano
    }
  }

  // Al enviar el formulario: manda los datos al servidor
  async function enviar(evento) {
    evento.preventDefault() // evita que la página se recargue
    setError('')
    setGuardando(true)

    const cuerpo = {
      nombre: valores.nombre,
      especie: valores.especie,
      sexo: valores.sexo,
      raza: valores.raza,
      peso_kg: valores.peso_kg,
      fecha_nacimiento: valores.fecha_nacimiento,
      edad_aproximada: valores.edad_aproximada,
      color_senas: valores.color_senas,
      discapacidad: valores.discapacidad,
      alergia_medicamento: valores.alergia_medicamento,
      propietario: {
        documento: valores.documento,
        nombre_completo: valores.prop_nombre,
        telefono: valores.prop_telefono,
        correo: valores.prop_correo,
        direccion: valores.prop_direccion,
      },
    }

    try {
      const { ok, datos } = await api(editando ? `/api/mascotas/${mascota.id}` : '/api/mascotas', {
        method: editando ? 'PUT' : 'POST',
        body: cuerpo,
      })

      if (ok) {
        // La mascota ya quedó guardada. Ahora se maneja la foto, si se eligió
        // una nueva o se pidió quitar la que tenía. Si algo falla con la
        // foto, la mascota NO se pierde: solo se avisa.
        const id = editando ? mascota.id : datos.mascota.id
        let aviso = datos.mensaje
        try {
          if (foto.archivo) {
            const resultado = await subirFoto('mascotas', id, foto.archivo)
            if (!resultado.ok) {
              aviso += `. La foto no se pudo subir: ${resultado.datos.mensaje || 'error desconocido'}`
            }
          } else if (foto.quitar) {
            await quitarFoto('mascotas', id)
          }
        } catch (errorFoto) {
          aviso += '. La foto no se pudo subir por un problema de conexión'
        }
        onGuardado(aviso)
      } else {
        // Muestra el mensaje del servidor (por ejemplo, qué campo falta)
        setError(datos.mensaje || 'No se pudo guardar la mascota')
      }
    } catch (e) {
      setError('No se pudo conectar con el servidor')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Ventana titulo={editando ? 'Editar mascota' : 'Nueva mascota'} onCerrar={onCerrar}>
      {error && (
        <div className="mensaje error" role="alert" ref={cajaError}>
          {error}
        </div>
      )}

      {/* "noValidate" apaga los avisos del navegador para que se vean
          los mensajes en español que manda nuestro servidor */}
      <form onSubmit={enviar} noValidate>
        {/* Foto de la mascota (opcional) */}
        <CampoFoto fotoActual={mascota?.foto ?? null} tipo="mascota" onCambio={setFoto} />

        {/* ---------- DATOS DE LA MASCOTA ---------- */}
        <p className="titulo-tarjeta">Datos de la mascota</p>

        <div className="campo">
          <label htmlFor="m-nombre">Nombre *</label>
          <input
            id="m-nombre"
            type="text"
            placeholder="Nombre de la mascota"
            autoComplete="off"
            autoFocus
            value={valores.nombre}
            onChange={cambiar('nombre')}
          />
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="m-especie">Especie *</label>
            <select id="m-especie" value={valores.especie} onChange={cambiar('especie')}>
              <option value="">Selecciona...</option>
              <option value="perro">Perro</option>
              <option value="gato">Gato</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor="m-sexo">Sexo</label>
            <select id="m-sexo" value={valores.sexo} onChange={cambiar('sexo')}>
              <option value="">Sin especificar</option>
              <option value="macho">Macho</option>
              <option value="hembra">Hembra</option>
            </select>
          </div>
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="m-raza">Raza</label>
            <input
              id="m-raza"
              type="text"
              placeholder="Ej: Labrador"
              autoComplete="off"
              value={valores.raza}
              onChange={cambiar('raza')}
            />
          </div>
          <div className="campo">
            <label htmlFor="m-peso">Peso (kg)</label>
            <input
              id="m-peso"
              type="number"
              min="0"
              step="0.1"
              inputMode="decimal"
              placeholder="Ej: 12.5"
              value={valores.peso_kg}
              onChange={cambiar('peso_kg')}
            />
          </div>
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="m-fecha">Fecha de nacimiento</label>
            <input
              id="m-fecha"
              type="date"
              max={fechaDeHoy()}
              value={valores.fecha_nacimiento}
              onChange={cambiar('fecha_nacimiento')}
            />
          </div>
          <div className="campo">
            <label htmlFor="m-edad">Edad aproximada</label>
            <input
              id="m-edad"
              type="text"
              placeholder="Si no sabes la fecha. Ej: 3 años"
              autoComplete="off"
              value={valores.edad_aproximada}
              onChange={cambiar('edad_aproximada')}
            />
          </div>
        </div>

        <div className="campo">
          <label htmlFor="m-color">Color o señas particulares</label>
          <input
            id="m-color"
            type="text"
            placeholder="Ej: Blanco con mancha negra en el ojo"
            autoComplete="off"
            value={valores.color_senas}
            onChange={cambiar('color_senas')}
          />
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="m-discapacidad">Discapacidad</label>
            <input
              id="m-discapacidad"
              type="text"
              placeholder="Si tiene alguna"
              autoComplete="off"
              value={valores.discapacidad}
              onChange={cambiar('discapacidad')}
            />
          </div>
          <div className="campo">
            <label htmlFor="m-alergia">Alergia a medicamentos</label>
            <input
              id="m-alergia"
              type="text"
              placeholder="Si tiene alguna"
              autoComplete="off"
              value={valores.alergia_medicamento}
              onChange={cambiar('alergia_medicamento')}
            />
          </div>
        </div>

        {/* ---------- DATOS DEL PROPIETARIO ---------- */}
        <p className="titulo-tarjeta" style={{ marginTop: 8 }}>
          Datos del propietario
        </p>

        <div className="campo">
          <label htmlFor="p-documento">Número de documento *</label>
          <input
            id="p-documento"
            type="text"
            inputMode="numeric"
            placeholder="Cédula del propietario"
            autoComplete="off"
            readOnly={editando}
            style={editando ? { background: '#f3f4f6' } : undefined}
            value={valores.documento}
            onChange={cambiar('documento')}
            onBlur={buscarPropietario}
          />
        </div>

        {/* Aviso del propietario: aparece si ya existe, o al editar para
            recordar que el documento no cambia */}
        {avisoPropietario && <div className="mensaje exito">{avisoPropietario}</div>}

        <div className="campo">
          <label htmlFor="p-nombre">Nombre completo *</label>
          <input
            id="p-nombre"
            type="text"
            placeholder="Nombre y apellidos"
            autoComplete="off"
            value={valores.prop_nombre}
            onChange={cambiar('prop_nombre')}
          />
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="p-telefono">Teléfono *</label>
            <input
              id="p-telefono"
              type="tel"
              inputMode="tel"
              placeholder="Número de contacto"
              autoComplete="off"
              value={valores.prop_telefono}
              onChange={cambiar('prop_telefono')}
            />
          </div>
          <div className="campo">
            <label htmlFor="p-correo">Correo electrónico</label>
            <input
              id="p-correo"
              type="email"
              placeholder="Opcional"
              autoComplete="off"
              value={valores.prop_correo}
              onChange={cambiar('prop_correo')}
            />
          </div>
        </div>

        <div className="campo">
          <label htmlFor="p-direccion">Dirección</label>
          <input
            id="p-direccion"
            type="text"
            placeholder="Dirección del propietario"
            autoComplete="off"
            value={valores.prop_direccion}
            onChange={cambiar('prop_direccion')}
          />
        </div>

        <div className="modal-botones">
          <button type="button" className="btn btn-secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-principal" disabled={guardando}>
            {guardando ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </form>
    </Ventana>
  )
}

// ---------------------------------------------------------------------
// TARJETA PEQUEÑA DE UNA MASCOTA (la de la lista)
// Solo lo necesario para identificarla: foto (o huellita), nombre, raza,
// propietario y etiquetas (especie y, si tiene, una alerta de alergia).
// Al tocarla se abre su ficha completa.
// ---------------------------------------------------------------------
function TarjetaMascota({ m, alAbrir }) {
  return (
    <FichaCompacta
      avatar={<Avatar foto={m.foto} nombre={m.nombre} tipo="mascota" ampliable />}
      titulo={m.nombre}
      subtitulo={m.raza}
      linea={m.propietario.nombre_completo}
      iconoLinea="persona"
      etiquetas={
        <>
          <Chip color={m.especie === 'perro' ? 'azul' : 'morado'}>{capitalizar(m.especie)}</Chip>
          {m.alergia_medicamento && (
            <Chip color="rojo" icono="alerta">
              Alergia
            </Chip>
          )}
        </>
      }
      onAbrir={() => alAbrir(m)}
    />
  )
}

// ---------------------------------------------------------------------
// FICHA COMPLETA DE UNA MASCOTA (dentro de una ventana)
// Foto grande (se puede tocar para verla en grande), todas las etiquetas
// y todos los datos: edad, peso, señas, discapacidad, alergia y, en un
// recuadro aparte, los datos del propietario.
// ---------------------------------------------------------------------
function PerfilMascota({ m, onCerrar, onEditar, onHistoria }) {
  const p = m.propietario
  const contacto = [p.direccion, p.correo].filter(Boolean).join(' · ')

  return (
    <Perfil
      avatar={<Avatar foto={m.foto} nombre={m.nombre} tipo="mascota" grande ampliable />}
      titulo={m.nombre}
      subtitulo={m.raza}
      etiquetas={
        <>
          <Chip color={m.especie === 'perro' ? 'azul' : 'morado'}>{capitalizar(m.especie)}</Chip>
          {m.sexo && <Chip color="gris">{capitalizar(m.sexo)}</Chip>}
          {m.alergia_medicamento && (
            <Chip color="rojo" icono="alerta">
              Alergia
            </Chip>
          )}
        </>
      }
      acciones={
        <>
          <button type="button" className="btn btn-secundario" onClick={onCerrar}>
            Cerrar
          </button>
          <button type="button" className="btn btn-secundario" onClick={onHistoria}>
            Historia clínica
          </button>
          <button type="button" className="btn btn-principal" onClick={onEditar}>
            Editar
          </button>
        </>
      }
    >
      {m.fecha_nacimiento ? (
        <Dato icono="calendario" etiqueta="Edad">
          {edadDesdeFecha(m.fecha_nacimiento)}
          <small className="dato-nota">Nació el {formatearFecha(m.fecha_nacimiento)}</small>
        </Dato>
      ) : (
        m.edad_aproximada && (
          <Dato icono="calendario" etiqueta="Edad aproximada">
            {m.edad_aproximada}
          </Dato>
        )
      )}

      {m.peso_kg && (
        <Dato icono="peso" etiqueta="Peso">
          {m.peso_kg} kg
        </Dato>
      )}

      {m.color_senas && (
        <Dato icono="etiqueta" etiqueta="Color o señas" ancho>
          {m.color_senas}
        </Dato>
      )}

      {m.discapacidad && (
        <Dato icono="alerta" etiqueta="Discapacidad" ancho>
          {m.discapacidad}
        </Dato>
      )}

      {/* La alergia se resalta en rojo porque es un dato importante al atender */}
      {m.alergia_medicamento && (
        <Dato icono="alerta" etiqueta="Alergia a medicamentos" ancho alerta>
          {m.alergia_medicamento}
        </Dato>
      )}

      {/* Datos del propietario, en un recuadro aparte */}
      <div className="ficha-aparte">
        <Dato icono="persona" etiqueta="Propietario">
          {p.nombre_completo}
          <small className="dato-nota">
            Doc. {p.documento} · Tel. {p.telefono}
          </small>
          {contacto && <small className="dato-nota">{contacto}</small>}
        </Dato>
      </div>
    </Perfil>
  )
}

// ---------------------------------------------------------------------
// PANTALLA DE MASCOTAS
// ---------------------------------------------------------------------
export default function Mascotas() {
  const mostrarAviso = useAviso() // el aviso flotante, que viene del Layout
  const navigate = useNavigate() // para ir a la historia clínica de una mascota

  const [mascotas, setMascotas] = useState([]) // la lista completa que llega del servidor
  const [estadoCarga, setEstadoCarga] = useState('cargando') // 'cargando', 'listo' o 'error'
  const [mensajeError, setMensajeError] = useState('')

  const [especie, setEspecie] = useState('todas') // pestaña elegida: 'todas', 'perro' o 'gato'
  const [busqueda, setBusqueda] = useState('') // lo que hay escrito en el buscador
  const cajaBusqueda = useRef(null)

  // El formulario: { mascota } (null = nueva) o null si está cerrado
  const [formulario, setFormulario] = useState(null)
  const [perfilId, setPerfilId] = useState(null) // la mascota cuya ficha está abierta

  // Pide la lista al servidor
  const cargar = useCallback(async () => {
    try {
      const { ok, datos } = await api('/api/mascotas')
      if (ok) {
        setMascotas(datos)
        setEstadoCarga('listo')
      } else {
        setMensajeError(datos.mensaje || 'No se pudo cargar la lista')
        setEstadoCarga('error')
      }
    } catch (error) {
      setMensajeError('No se pudo conectar con el servidor')
      setEstadoCarga('error')
    }
  }, [])

  // Al abrir la pantalla, carga la lista (una sola vez)
  useEffect(() => {
    cargar()
  }, [cargar])

  // Se llama cuando el formulario guardó bien: cierra la ventana, avisa y
  // refresca la lista para que aparezca el cambio
  function alGuardar(mensaje) {
    setFormulario(null)
    mostrarAviso(mensaje)
    cargar()
  }

  // ---------- Datos para dibujar la pestaña elegida ----------
  const perros = mascotas.filter((m) => m.especie === 'perro')
  const gatos = mascotas.filter((m) => m.especie === 'gato')
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean)
  const deLaPestana = especie === 'todas' ? mascotas : especie === 'perro' ? perros : gatos
  const resultados = deLaPestana.filter((m) => coincide(m, palabras))

  // Las pestañas, con su número entre paréntesis
  const pestanas = [
    { clave: 'todas', texto: 'Todas', total: mascotas.length },
    { clave: 'perro', texto: 'Perros', total: perros.length },
    { clave: 'gato', texto: 'Gatos', total: gatos.length },
  ]

  // Debajo del panel de filtros se muestran las fichas, o un mensaje si no hay nada
  let fichas = null
  let mensaje = null

  if (estadoCarga === 'cargando') {
    mensaje = 'Cargando mascotas...'
  } else if (estadoCarga === 'error') {
    mensaje = mensajeError
  } else if (mascotas.length === 0) {
    // Todavía no hay ninguna: invita a registrar la primera
    mensaje = (
      <>
        Aún no hay mascotas registradas.
        <br />
        Toca «Nueva mascota» para registrar la primera.
      </>
    )
  } else if (resultados.length === 0) {
    // No hay nada que mostrar: explica por qué
    if (palabras.length > 0) {
      const enTodas = mascotas.filter((m) => coincide(m, palabras)).length
      mensaje = (
        <>
          No encontramos mascotas que coincidan con «{busqueda.trim()}».
          {especie !== 'todas' && enTodas > 0 && (
            <>
              <br />
              Hay {enTodas} {enTodas === 1 ? 'coincidencia' : 'coincidencias'} en la pestaña Todas.
            </>
          )}
        </>
      )
    } else {
      mensaje = especie === 'perro' ? 'No hay perros registrados.' : 'No hay gatos registrados.'
    }
  } else {
    fichas = resultados.map((m) => <TarjetaMascota key={m.id} m={m} alAbrir={(mascota) => setPerfilId(mascota.id)} />)
  }

  // La mascota cuya ficha está abierta (se busca en la lista para que
  // siempre muestre los datos más recientes)
  const mascotaPerfil = perfilId !== null ? mascotas.find((x) => x.id === perfilId) : null

  return (
    <>
      <main className="contenido">
        <header className="encabezado-pagina">
          <h1>Mascotas</h1>
          <p>Registra a los pacientes y a sus propietarios</p>
        </header>

        {/* Botón para registrar una mascota nueva */}
        <div className="barra-acciones">
          <button type="button" className="btn btn-oscuro" onClick={() => setFormulario({ mascota: null })}>
            + Nueva mascota
          </button>
        </div>

        {/* Panel con las pestañas por especie y el buscador */}
        <section className="tarjeta-app" aria-label="Filtros de la lista">
          <div className="pestanas" role="tablist">
            {pestanas.map((p) => (
              <button
                key={p.clave}
                type="button"
                role="tab"
                aria-selected={especie === p.clave}
                className={especie === p.clave ? 'activa' : undefined}
                onClick={() => setEspecie(p.clave)}
              >
                {p.texto} ({p.total})
              </button>
            ))}
          </div>

          {/* Buscador: filtra la lista mientras escribes */}
          <div className="buscador">
            <svg className="icono" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={cajaBusqueda}
              type="search"
              placeholder="Buscar por mascota, raza o propietario..."
              autoComplete="off"
              aria-label="Buscar mascotas"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            {/* El botón "x" borra la búsqueda y deja el cursor listo para escribir otra */}
            {busqueda && (
              <button
                type="button"
                className="buscador-limpiar"
                aria-label="Borrar búsqueda"
                onClick={() => {
                  setBusqueda('')
                  cajaBusqueda.current.focus()
                }}
              >
                &times;
              </button>
            )}
          </div>

          {/* Con una búsqueda activa, muestra cuántos resultados hay */}
          {palabras.length > 0 && estadoCarga === 'listo' && mascotas.length > 0 && (
            <p className="contador">
              Mostrando {resultados.length} de {deLaPestana.length}
            </p>
          )}
        </section>

        {/* Las fichas, o un mensaje cuando no hay nada que mostrar */}
        {fichas ? (
          <div className="rejilla-fichas">{fichas}</div>
        ) : (
          <section className="tarjeta-app">
            <div className="vacio">{mensaje}</div>
          </section>
        )}
      </main>

      {/* Ficha completa de la mascota (se abre al tocar su tarjeta) */}
      {mascotaPerfil && (
        <Ventana titulo="Ficha de la mascota" onCerrar={() => setPerfilId(null)}>
          <PerfilMascota
            m={mascotaPerfil}
            onCerrar={() => setPerfilId(null)}
            onEditar={() => {
              setPerfilId(null)
              setFormulario({ mascota: mascotaPerfil })
            }}
            onHistoria={() => navigate(`/historias?mascota=${mascotaPerfil.id}`)}
          />
        </Ventana>
      )}

      {/* La ventana va FUERA de <main> para que quede por encima del menú */}
      {formulario && (
        <FormularioMascota
          mascota={formulario.mascota}
          onCerrar={() => setFormulario(null)}
          onGuardado={alGuardar}
        />
      )}
    </>
  )
}
