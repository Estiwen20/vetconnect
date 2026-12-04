// =====================================================================
// VetConnect (React) - Pantalla de recordatorios (HU-7)
// Archivo: frontend-react/src/pages/Recordatorios.jsx
//
// Qué hace este archivo:
// Es la pantalla para llevar el seguimiento de las próximas vacunas y
// controles de las mascotas:
//   - Ver la lista en tarjetas pequeñas, separada en tres pestañas:
//     Pendientes, Cumplidos y Cancelados
//   - Los pendientes salen ordenados por fecha (los más próximos primero)
//     e indican la mascota, el tipo y cuántos días faltan
//   - Tocar una tarjeta para ver el detalle completo (con el propietario)
//   - Buscar por mascota, propietario, tipo o nombre del recordatorio
//   - Registrar un recordatorio: mascota, tipo (vacuna o control), nombre
//     específico y fecha. El propietario se asocia solo, por la mascota
//   - Editar un recordatorio pendiente (tipo, nombre o fecha)
//   - Marcarlo como «cumplido» o «cancelado» (no se borra nada, así se
//     conserva el historial) y reactivarlo si fue por error
//
// Se conecta a las rutas /api/recordatorios del servidor. El menú, la
// barra inferior y el aviso flotante los pone el Layout, y las ventanas
// emergentes usan el componente Ventana.
// =====================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api.js'
import { normalizar } from '../utils.js'
import { useAviso } from '../components/Layout.jsx'
import Ventana from '../components/Ventana.jsx'
import SelectorMascota from '../components/SelectorMascota.jsx'
import { Avatar, Chip, Dato, FichaCompacta, Perfil } from '../components/Ficha.jsx'

// Sugerencias para el campo «Nombre». Son solo ayudas: se puede escribir otro.
const SUGERENCIAS = {
  vacuna: ['Vacuna antirrábica', 'Vacuna triple viral', 'Vacuna séxtuple', 'Vacuna triple felina', 'Refuerzo anual'],
  control: ['Control de peso', 'Control general', 'Desparasitación', 'Control postoperatorio', 'Control dental'],
}

// Las tres pestañas: coinciden con el "estado" que guarda el servidor
const PESTANAS = [
  { id: 'pendiente', nombre: 'Pendientes' },
  { id: 'cumplido', nombre: 'Cumplidos' },
  { id: 'cancelado', nombre: 'Cancelados' },
]
const COLOR_ESTADO = { pendiente: 'azul', cumplido: 'verde', cancelado: 'gris' }
const TEXTO_ESTADO = { pendiente: 'Pendiente', cumplido: 'Cumplido', cancelado: 'Cancelado' }
const TEXTO_TIPO = { vacuna: 'Vacuna', control: 'Control' }

// Convierte "2026-03-15" en "15/03/2026"
function formatearFecha(texto) {
  const [anio, mes, dia] = texto.split('-')
  return `${dia}/${mes}/${anio}`
}

// La fecha de hoy como "AAAA-MM-DD" (sirve de mínimo en el campo de fecha)
function hoyTexto() {
  const d = new Date()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

// Dice cuánto falta para un recordatorio PENDIENTE, con el color de su etiqueta.
// Para los cumplidos y cancelados devuelve null (ya no tiene sentido contar días).
function tiempoRestante(rec) {
  if (rec.estado !== 'pendiente') return null
  const d = rec.dias_restantes
  if (d < 0) return { color: 'rojo', corto: 'Vencido', largo: `Vencido hace ${-d} ${d === -1 ? 'día' : 'días'}` }
  if (d === 0) return { color: 'naranja', corto: 'Hoy', largo: 'Es hoy' }
  if (d === 1) return { color: 'naranja', corto: 'Mañana', largo: 'Falta 1 día' }
  if (d <= 7) return { color: 'naranja', corto: `Faltan ${d} días`, largo: `Faltan ${d} días` }
  return { color: 'verde', corto: `Faltan ${d} días`, largo: `Faltan ${d} días` }
}

// Dice si un recordatorio coincide con lo que se escribió en el buscador.
// Si se escriben varias palabras, deben aparecer todas.
function coincide(rec, palabras) {
  if (palabras.length === 0) return true
  const texto = normalizar(
    [rec.nombre, TEXTO_TIPO[rec.tipo], rec.mascota.nombre, rec.mascota.propietario.nombre_completo].join(' ')
  )
  return palabras.every((palabra) => texto.includes(palabra))
}

// Las etiquetas de una tarjeta: el tipo y, si está pendiente, cuánto falta
function Etiquetas({ rec }) {
  const resto = tiempoRestante(rec)
  return (
    <>
      <Chip color={rec.tipo === 'vacuna' ? 'morado' : 'azul'}>{TEXTO_TIPO[rec.tipo]}</Chip>
      {resto ? <Chip color={resto.color}>{resto.corto}</Chip> : <Chip color={COLOR_ESTADO[rec.estado]}>{TEXTO_ESTADO[rec.estado]}</Chip>}
    </>
  )
}

// ---------------------------------------------------------------------
// FORMULARIO DE REGISTRAR / EDITAR
// Es la misma ventana para las dos cosas:
//   - Sin "recordatorio": queda vacío y registra uno nuevo (POST)
//   - Con "recordatorio": se llena con sus datos y lo edita (PUT)
//   mascotas   -> la lista de mascotas (para el selector)
//   onCerrar   -> cierra la ventana sin guardar
//   onGuardado -> se llama cuando el servidor guardó bien (recibe el mensaje)
// ---------------------------------------------------------------------
function FormularioRecordatorio({ recordatorio, mascotas, onCerrar, onGuardado }) {
  const editando = Boolean(recordatorio)

  const [valores, setValores] = useState({
    mascota_id: recordatorio?.mascota_id ?? null,
    tipo: recordatorio?.tipo ?? '',
    nombre: recordatorio?.nombre ?? '',
    fecha: recordatorio?.fecha ?? '',
  })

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

  async function enviar(evento) {
    evento.preventDefault() // evita que la página se recargue
    setError('')
    setGuardando(true)

    try {
      const { ok, datos } = await api(editando ? `/api/recordatorios/${recordatorio.id}` : '/api/recordatorios', {
        method: editando ? 'PUT' : 'POST',
        body: valores,
      })

      if (ok) {
        onGuardado(datos.mensaje)
      } else {
        // Muestra el mensaje del servidor (por ejemplo, qué campo falta)
        setError(datos.mensaje || 'No se pudo guardar el recordatorio')
      }
    } catch (e) {
      setError('No se pudo conectar con el servidor')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Ventana titulo={editando ? 'Editar recordatorio' : 'Nuevo recordatorio'} onCerrar={onCerrar}>
      {error && (
        <div className="mensaje error" role="alert" ref={cajaError}>
          {error}
        </div>
      )}

      {/* "noValidate" apaga los avisos del navegador para que se vean
          los mensajes en español que manda nuestro servidor */}
      <form onSubmit={enviar} noValidate>
        <div className="campo">
          <label htmlFor="rec-mascota">Mascota *</label>
          {/* Al editar, la mascota no se puede cambiar (bloqueado) */}
          <SelectorMascota
            id="rec-mascota"
            mascotas={mascotas}
            valor={valores.mascota_id}
            onCambio={(id) => setValores((anterior) => ({ ...anterior, mascota_id: id }))}
            bloqueado={editando}
          />
        </div>

        <div className="campo">
          <label htmlFor="rec-tipo">Tipo *</label>
          <select id="rec-tipo" value={valores.tipo} onChange={cambiar('tipo')}>
            <option value="">Selecciona el tipo</option>
            <option value="vacuna">Vacuna</option>
            <option value="control">Control</option>
          </select>
        </div>

        <div className="campo">
          <label htmlFor="rec-nombre">Nombre del recordatorio *</label>
          <input
            id="rec-nombre"
            type="text"
            list="rec-sugerencias"
            placeholder="Ej: Vacuna antirrábica, Control de peso"
            autoComplete="off"
            value={valores.nombre}
            onChange={cambiar('nombre')}
          />
          <datalist id="rec-sugerencias">
            {(SUGERENCIAS[valores.tipo] ?? []).map((texto) => (
              <option key={texto} value={texto} />
            ))}
          </datalist>
        </div>

        <div className="campo">
          <label htmlFor="rec-fecha">Fecha en que debe realizarse *</label>
          <input
            id="rec-fecha"
            type="date"
            min={editando ? undefined : hoyTexto()}
            value={valores.fecha}
            onChange={cambiar('fecha')}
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
// PANTALLA DE RECORDATORIOS
// ---------------------------------------------------------------------
export default function Recordatorios() {
  const mostrarAviso = useAviso() // el aviso flotante, que viene del Layout

  const [recordatorios, setRecordatorios] = useState([]) // la lista completa que llega del servidor
  const [mascotas, setMascotas] = useState([]) // para el selector del formulario
  const [estadoCarga, setEstadoCarga] = useState('cargando') // 'cargando', 'listo' o 'error'
  const [mensajeError, setMensajeError] = useState('')

  const [pestana, setPestana] = useState('pendiente') // 'pendiente', 'cumplido' o 'cancelado'
  const [busqueda, setBusqueda] = useState('')
  const cajaBusqueda = useRef(null)

  // Ventanas: el formulario ({ recordatorio } o null si está cerrado), la
  // confirmación de cancelar (el recordatorio o null) y el detalle (el id o null)
  const [formulario, setFormulario] = useState(null)
  const [porCancelar, setPorCancelar] = useState(null)
  const [detalleId, setDetalleId] = useState(null)

  // Pide la lista al servidor
  const cargar = useCallback(async () => {
    try {
      const { ok, datos } = await api('/api/recordatorios')
      if (ok) {
        setRecordatorios(datos)
        setEstadoCarga('listo')
      } else {
        setMensajeError(datos.mensaje || 'No se pudieron cargar los recordatorios')
        setEstadoCarga('error')
      }
    } catch (error) {
      setMensajeError('No se pudo conectar con el servidor')
      setEstadoCarga('error')
    }
  }, [])

  // Al abrir la pantalla, carga los recordatorios y las mascotas (una sola vez)
  useEffect(() => {
    cargar()
    api('/api/mascotas').then(({ ok, datos }) => {
      if (ok) setMascotas(datos)
    })
  }, [cargar])

  // Se llama cuando el formulario guardó bien: lo cierra, avisa y refresca
  function alGuardar(mensaje) {
    setFormulario(null)
    mostrarAviso(mensaje)
    cargar()
  }

  // Cambia el estado: 'cumplido', 'cancelado' o 'pendiente' (reactivar)
  async function cambiarEstado(rec, estado) {
    try {
      const { ok, datos } = await api(`/api/recordatorios/${rec.id}/estado`, {
        method: 'PATCH',
        body: { estado },
      })
      mostrarAviso(ok ? datos.mensaje : datos.mensaje || 'No se pudo cambiar el estado')
      if (ok) await cargar()
    } catch (error) {
      mostrarAviso('No se pudo conectar con el servidor')
    }
  }

  async function confirmarCancelar() {
    const rec = porCancelar
    setPorCancelar(null)
    if (rec) await cambiarEstado(rec, 'cancelado')
  }

  // ---------- Datos para dibujar la pestaña elegida ----------
  // El servidor ya los manda ordenados por fecha, así que cada grupo
  // queda con los más próximos primero.
  const porEstado = { pendiente: [], cumplido: [], cancelado: [] }
  for (const rec of recordatorios) {
    porEstado[rec.estado]?.push(rec)
  }
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean)
  const deLaPestana = porEstado[pestana]
  const resultados = deLaPestana.filter((r) => coincide(r, palabras))

  // Debajo del panel de filtros se muestran las fichas, o un mensaje si no hay nada
  let fichas = null
  let mensaje = null

  if (estadoCarga === 'cargando') {
    mensaje = 'Cargando recordatorios...'
  } else if (estadoCarga === 'error') {
    mensaje = mensajeError
  } else if (recordatorios.length === 0) {
    mensaje = (
      <>
        Aún no hay recordatorios registrados.
        <br />
        Toca «Nuevo recordatorio» para agregar el primero.
      </>
    )
  } else if (resultados.length === 0) {
    if (palabras.length > 0) {
      const enLasOtras = recordatorios.filter((r) => r.estado !== pestana && coincide(r, palabras)).length
      mensaje = (
        <>
          No encontramos recordatorios que coincidan con «{busqueda.trim()}».
          {enLasOtras > 0 && (
            <>
              <br />
              Hay {enLasOtras} {enLasOtras === 1 ? 'coincidencia' : 'coincidencias'} en las otras pestañas.
            </>
          )}
        </>
      )
    } else if (pestana === 'pendiente') {
      mensaje = 'No hay recordatorios pendientes.'
    } else if (pestana === 'cumplido') {
      mensaje = 'Todavía no hay recordatorios cumplidos.'
    } else {
      mensaje = 'No hay recordatorios cancelados.'
    }
  } else {
    fichas = resultados.map((r) => (
      <FichaCompacta
        key={r.id}
        apagada={r.estado === 'cancelado'}
        avatar={<Avatar foto={r.mascota.foto} nombre={r.mascota.nombre} tipo="mascota" />}
        titulo={r.nombre}
        subtitulo={`${r.mascota.nombre} · ${r.mascota.propietario.nombre_completo}`}
        linea={formatearFecha(r.fecha)}
        iconoLinea="calendario"
        etiquetas={<Etiquetas rec={r} />}
        onAbrir={() => setDetalleId(r.id)}
      />
    ))
  }

  // El recordatorio cuyo detalle está abierto (se busca en la lista para
  // que siempre muestre los datos más recientes)
  const recDetalle = detalleId !== null ? recordatorios.find((r) => r.id === detalleId) : null
  const restanteDetalle = recDetalle ? tiempoRestante(recDetalle) : null

  return (
    <>
      <main className="contenido">
        <header className="encabezado-pagina">
          <h1>Recordatorios</h1>
          <p>Seguimiento de próximas vacunas y controles</p>
        </header>

        {/* Botón para registrar un recordatorio nuevo */}
        <div className="barra-acciones">
          <button type="button" className="btn btn-oscuro" onClick={() => setFormulario({ recordatorio: null })}>
            + Nuevo recordatorio
          </button>
        </div>

        {/* Panel con las pestañas y el buscador */}
        <section className="tarjeta-app" aria-label="Filtros de la lista">
          <div className="pestanas" role="tablist">
            {PESTANAS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={pestana === p.id}
                className={pestana === p.id ? 'activa' : undefined}
                onClick={() => setPestana(p.id)}
              >
                {p.nombre} ({porEstado[p.id].length})
              </button>
            ))}
          </div>

          <div className="buscador">
            <svg className="icono" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={cajaBusqueda}
              type="search"
              placeholder="Buscar por mascota, propietario o recordatorio..."
              autoComplete="off"
              aria-label="Buscar recordatorios"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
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

          {palabras.length > 0 && estadoCarga === 'listo' && recordatorios.length > 0 && (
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

      {/* Las ventanas van FUERA de <main> para que queden por encima del menú */}
      {/* Detalle del recordatorio (se abre al tocar su tarjeta) */}
      {recDetalle && (
        <Ventana titulo="Detalle del recordatorio" onCerrar={() => setDetalleId(null)}>
          <Perfil
            avatar={<Avatar foto={recDetalle.mascota.foto} nombre={recDetalle.mascota.nombre} tipo="mascota" grande ampliable />}
            titulo={recDetalle.nombre}
            subtitulo={recDetalle.mascota.nombre}
            etiquetas={<Etiquetas rec={recDetalle} />}
            acciones={
              <>
                <button type="button" className="btn btn-secundario" onClick={() => setDetalleId(null)}>
                  Cerrar
                </button>
                {recDetalle.estado === 'pendiente' ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-principal"
                      onClick={() => {
                        setDetalleId(null)
                        cambiarEstado(recDetalle, 'cumplido')
                      }}
                    >
                      Marcar cumplido
                    </button>
                    <button
                      type="button"
                      className="btn btn-secundario"
                      onClick={() => {
                        setDetalleId(null)
                        setFormulario({ recordatorio: recDetalle })
                      }}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-peligro"
                      onClick={() => {
                        setDetalleId(null)
                        setPorCancelar(recDetalle)
                      }}
                    >
                      Cancelar recordatorio
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secundario"
                    onClick={() => {
                      setDetalleId(null)
                      cambiarEstado(recDetalle, 'pendiente')
                    }}
                  >
                    Reactivar
                  </button>
                )}
              </>
            }
          >
            <Dato icono="calendario" etiqueta="Fecha" alerta={recDetalle.estado === 'pendiente' && recDetalle.dias_restantes < 0}>
              {formatearFecha(recDetalle.fecha)}
              {restanteDetalle && <small className="dato-nota">{restanteDetalle.largo}</small>}
            </Dato>
            <Dato icono="etiqueta" etiqueta="Tipo">
              {TEXTO_TIPO[recDetalle.tipo]}
            </Dato>
            <Dato icono="persona" etiqueta="Propietario">
              {recDetalle.mascota.propietario.nombre_completo}
            </Dato>
            <Dato icono="telefono" etiqueta="Teléfono">
              {recDetalle.mascota.propietario.telefono}
            </Dato>
            {recDetalle.mascota.propietario.correo && (
              <Dato icono="correo" etiqueta="Correo" ancho>
                {recDetalle.mascota.propietario.correo}
              </Dato>
            )}
          </Perfil>
        </Ventana>
      )}

      {formulario && (
        <FormularioRecordatorio
          recordatorio={formulario.recordatorio}
          mascotas={mascotas}
          onCerrar={() => setFormulario(null)}
          onGuardado={alGuardar}
        />
      )}

      {porCancelar && (
        <Ventana titulo="Cancelar recordatorio" onCerrar={() => setPorCancelar(null)}>
          <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--gris)' }}>
            ¿Quieres cancelar «{porCancelar.nombre}» de {porCancelar.mascota.nombre}? No se borra nada: pasa a la
            pestaña Cancelados y se conserva en el historial. Podrás reactivarlo desde allí.
          </p>
          <div className="modal-botones">
            <button type="button" className="btn btn-secundario" onClick={() => setPorCancelar(null)}>
              Volver
            </button>
            <button type="button" className="btn btn-peligro" onClick={confirmarCancelar}>
              Cancelar recordatorio
            </button>
          </div>
        </Ventana>
      )}
    </>
  )
}
