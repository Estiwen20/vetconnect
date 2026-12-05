// =====================================================================
// VetConnect (React) - Pantalla de inventario de medicamentos (HU-8)
// Archivo: frontend-react/src/pages/Inventario.jsx
//
// Qué hace este archivo:
// Es la pantalla para llevar el control de los medicamentos:
//   - Ver la lista en tarjetas pequeñas, separada en tres pestañas:
//     Disponibles, Agotados e Inactivos
//   - Tocar una tarjeta para ver el detalle completo
//   - Buscar medicamentos por nombre, tipo o unidad de medida
//   - Registrar un medicamento nuevo (nombre, tipo, cantidad y fecha de
//     vencimiento son obligatorios; la unidad de medida es opcional)
//   - Editar sus datos
//   - Registrar entradas (agregar unidades) y salidas (retirar unidades):
//     la cantidad se actualiza al instante en la lista
//   - Marcar un medicamento como inactivo, o activarlo de nuevo, sin
//     borrar nada (así se conserva el historial)
//   - Cuando la cantidad llega a cero, el medicamento pasa solo a la
//     pestaña Agotados
//
// Se conecta a las rutas /api/medicamentos del servidor. El menú, la
// barra inferior y el aviso flotante los pone el Layout, y las ventanas
// emergentes usan el componente Ventana.
// =====================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { api, esAdmin } from '../api.js'
import { normalizar } from '../utils.js'
import { useAviso } from '../components/Layout.jsx'
import Ventana from '../components/Ventana.jsx'
import { Chip, Dato, FichaCompacta, Icono, Perfil } from '../components/Ficha.jsx'

// Sugerencias que aparecen al escribir en "Tipo" y "Unidad de medida".
// Son solo ayudas: se puede escribir cualquier otro valor.
const TIPOS_SUGERIDOS = ['Antibiótico', 'Antiparasitario', 'Vacuna', 'Analgésico', 'Antiinflamatorio', 'Vitamina', 'Antiséptico']
const UNIDADES_SUGERIDAS = ['unidades', 'ml', 'mg', 'g', 'tabletas', 'dosis']

// Las tres pestañas: coinciden con el "estado" que calcula el servidor
const PESTANAS = [
  { id: 'disponible', nombre: 'Disponibles' },
  { id: 'agotado', nombre: 'Agotados' },
  { id: 'inactivo', nombre: 'Inactivos' },
]
const COLOR_ESTADO = { disponible: 'verde', agotado: 'rojo', inactivo: 'gris' }
const TEXTO_ESTADO = { disponible: 'Disponible', agotado: 'Agotado', inactivo: 'Inactivo' }

// Convierte "2026-03-15" en "15/03/2026"
function formatearFecha(texto) {
  const [anio, mes, dia] = texto.split('-')
  return `${dia}/${mes}/${anio}`
}

// Cuántos días faltan para una fecha "AAAA-MM-DD" (negativo si ya pasó)
function diasHasta(texto) {
  const [anio, mes, dia] = texto.split('-').map(Number)
  const fecha = new Date(anio, mes - 1, dia)
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  return Math.round((fecha - hoy) / 86400000)
}

// Avisa si un medicamento ya venció o vence en menos de 30 días.
// Devuelve null si no tiene fecha, si está lejos de vencer o si está inactivo.
function avisoVencimiento(med) {
  if (!med.fecha_vencimiento || !med.activo) return null
  const dias = diasHasta(med.fecha_vencimiento)
  if (dias < 0) return { color: 'rojo', corto: 'Vencido', largo: `Vencido hace ${-dias} ${dias === -1 ? 'día' : 'días'}` }
  if (dias === 0) return { color: 'naranja', corto: 'Vence hoy', largo: 'Vence hoy' }
  if (dias <= 30) return { color: 'naranja', corto: 'Vence pronto', largo: `Vence en ${dias} ${dias === 1 ? 'día' : 'días'}` }
  return null
}

// Escribe la cantidad con su unidad: "20 unidades" (o solo "20" si no tiene unidad)
function textoCantidad(med) {
  return med.unidad_medida ? `${med.cantidad_disponible} ${med.unidad_medida}` : String(med.cantidad_disponible)
}

// Dice si un medicamento coincide con lo que se escribió en el buscador.
// Revisa nombre, tipo, unidad y estado. Si se escriben varias palabras,
// deben aparecer todas.
function coincide(med, palabras) {
  if (palabras.length === 0) return true
  const texto = normalizar([med.nombre, med.tipo, med.unidad_medida, TEXTO_ESTADO[med.estado]].join(' '))
  return palabras.every((palabra) => texto.includes(palabra))
}

// El círculo con la pastilla que hace de "foto" del medicamento
function IconoMedicamento({ grande = false }) {
  return (
    <div className={'avatar' + (grande ? ' avatar-grande' : '')}>
      <Icono nombre="pastilla" />
    </div>
  )
}

// Las etiquetas de una tarjeta: el estado y, si aplica, el aviso de vencimiento
function Etiquetas({ med }) {
  const vence = avisoVencimiento(med)
  return (
    <>
      <Chip color={COLOR_ESTADO[med.estado]}>{TEXTO_ESTADO[med.estado]}</Chip>
      {vence && <Chip color={vence.color}>{vence.corto}</Chip>}
    </>
  )
}

// ---------------------------------------------------------------------
// FORMULARIO DE REGISTRAR / EDITAR
// Es la misma ventana para las dos cosas:
//   - Sin "medicamento": queda vacío y registra uno nuevo (POST)
//   - Con "medicamento": se llena con sus datos y lo edita (PUT)
//   onCerrar   -> cierra la ventana sin guardar
//   onGuardado -> se llama cuando el servidor guardó bien (recibe el mensaje)
// ---------------------------------------------------------------------
function FormularioMedicamento({ medicamento, onCerrar, onGuardado }) {
  const editando = Boolean(medicamento)

  // Lo que hay escrito en cada campo (al editar, empieza con los datos guardados)
  const [valores, setValores] = useState({
    nombre: medicamento?.nombre ?? '',
    tipo: medicamento?.tipo ?? '',
    cantidad_disponible: medicamento ? String(medicamento.cantidad_disponible) : '',
    unidad_medida: medicamento?.unidad_medida ?? '',
    fecha_vencimiento: medicamento?.fecha_vencimiento ?? '',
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

  // Al enviar el formulario: manda los datos al servidor
  async function enviar(evento) {
    evento.preventDefault() // evita que la página se recargue
    setError('')
    setGuardando(true)

    try {
      const { ok, datos } = await api(editando ? `/api/medicamentos/${medicamento.id}` : '/api/medicamentos', {
        method: editando ? 'PUT' : 'POST',
        body: valores,
      })

      if (ok) {
        onGuardado(datos.mensaje)
      } else {
        // Muestra el mensaje del servidor (por ejemplo, qué campo falta)
        setError(datos.mensaje || 'No se pudo guardar el medicamento')
      }
    } catch (e) {
      setError('No se pudo conectar con el servidor')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Ventana titulo={editando ? 'Editar medicamento' : 'Nuevo medicamento'} onCerrar={onCerrar}>
      {error && (
        <div className="mensaje error" role="alert" ref={cajaError}>
          {error}
        </div>
      )}

      {/* "noValidate" apaga los avisos del navegador para que se vean
          los mensajes en español que manda nuestro servidor */}
      <form onSubmit={enviar} noValidate>
        <div className="campo">
          <label htmlFor="med-nombre">Nombre *</label>
          <input
            id="med-nombre"
            type="text"
            placeholder="Ej: Amoxicilina 500 mg"
            autoComplete="off"
            autoFocus
            value={valores.nombre}
            onChange={cambiar('nombre')}
          />
        </div>

        <div className="campo">
          <label htmlFor="med-tipo">Tipo *</label>
          <input
            id="med-tipo"
            type="text"
            list="med-tipos"
            placeholder="Ej: Antibiótico, antiparasitario, vacuna"
            autoComplete="off"
            value={valores.tipo}
            onChange={cambiar('tipo')}
          />
          <datalist id="med-tipos">
            {TIPOS_SUGERIDOS.map((tipo) => (
              <option key={tipo} value={tipo} />
            ))}
          </datalist>
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="med-cantidad">Cantidad disponible *</label>
            <input
              id="med-cantidad"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              placeholder="0"
              autoComplete="off"
              value={valores.cantidad_disponible}
              onChange={cambiar('cantidad_disponible')}
            />
          </div>
          <div className="campo">
            <label htmlFor="med-unidad">Unidad de medida</label>
            <input
              id="med-unidad"
              type="text"
              list="med-unidades"
              placeholder="Ej: unidades, ml, mg"
              autoComplete="off"
              value={valores.unidad_medida}
              onChange={cambiar('unidad_medida')}
            />
            <datalist id="med-unidades">
              {UNIDADES_SUGERIDAS.map((unidad) => (
                <option key={unidad} value={unidad} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="campo">
          <label htmlFor="med-vencimiento">Fecha de vencimiento *</label>
          <input
            id="med-vencimiento"
            type="date"
            value={valores.fecha_vencimiento}
            onChange={cambiar('fecha_vencimiento')}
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
// VENTANA DE ENTRADA / SALIDA
// Sirve para agregar unidades (llegó mercancía) o retirarlas (se usó o
// se vendió). Muestra cuántas quedarían antes de guardar.
//   onCerrar   -> cierra la ventana sin guardar
//   onGuardado -> se llama cuando el servidor guardó bien (recibe el mensaje)
// ---------------------------------------------------------------------
function FormularioMovimiento({ medicamento, onCerrar, onGuardado }) {
  const [tipo, setTipo] = useState('entrada') // 'entrada' o 'salida'
  const [cantidad, setCantidad] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  // Con una cantidad válida, calcula cuántas unidades quedarían
  const numero = /^\d+$/.test(cantidad.trim()) ? Number(cantidad) : null
  const quedaria =
    numero === null ? null : tipo === 'entrada' ? medicamento.cantidad_disponible + numero : medicamento.cantidad_disponible - numero
  const unidad = medicamento.unidad_medida ? ` ${medicamento.unidad_medida}` : ''

  async function enviar(evento) {
    evento.preventDefault()
    setError('')
    setGuardando(true)

    try {
      const { ok, datos } = await api(`/api/medicamentos/${medicamento.id}/cantidad`, {
        method: 'PATCH',
        body: { tipo, cantidad },
      })

      if (ok) {
        onGuardado(datos.mensaje)
      } else {
        setError(datos.mensaje || 'No se pudo registrar el movimiento')
      }
    } catch (e) {
      setError('No se pudo conectar con el servidor')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Ventana titulo="Entrada o salida" onCerrar={onCerrar}>
      {error && (
        <div className="mensaje error" role="alert">
          {error}
        </div>
      )}

      <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--gris)', marginBottom: 14 }}>
        {medicamento.nombre}: hay {textoCantidad(medicamento)} disponibles.
      </p>

      <form onSubmit={enviar} noValidate>
        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="mov-tipo">Movimiento</label>
            <select id="mov-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="entrada">Entrada (agregar)</option>
              <option value="salida">Salida (retirar)</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor="mov-cantidad">Cantidad *</label>
            <input
              id="mov-cantidad"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              placeholder="0"
              autoComplete="off"
              autoFocus
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
            />
          </div>
        </div>

        {quedaria !== null && (
          <p className="contador" style={{ margin: '0 0 4px' }}>
            {quedaria < 0 ? `Solo hay ${medicamento.cantidad_disponible}${unidad} disponibles` : `Quedarán ${quedaria}${unidad}`}
          </p>
        )}

        <div className="modal-botones">
          <button type="button" className="btn btn-secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-principal" disabled={guardando}>
            {guardando ? 'Guardando...' : 'Registrar'}
          </button>
        </div>
      </form>
    </Ventana>
  )
}

// ---------------------------------------------------------------------
// PANTALLA DE INVENTARIO
// ---------------------------------------------------------------------
export default function Inventario() {
  const admin = esAdmin() // el veterinario solo consulta; el administrador gestiona
  const mostrarAviso = useAviso() // el aviso flotante, que viene del Layout

  const [medicamentos, setMedicamentos] = useState([]) // la lista completa que llega del servidor
  const [estadoCarga, setEstadoCarga] = useState('cargando') // 'cargando', 'listo' o 'error'
  const [mensajeError, setMensajeError] = useState('')

  const [pestana, setPestana] = useState('disponible') // 'disponible', 'agotado' o 'inactivo'
  const [busqueda, setBusqueda] = useState('') // lo que hay escrito en el buscador
  const cajaBusqueda = useRef(null)

  // Ventanas: el formulario ({ medicamento } o null si está cerrado), la de
  // entrada/salida (el medicamento o null), la confirmación de inactivar
  // (el medicamento o null) y el detalle abierto (el id o null)
  const [formulario, setFormulario] = useState(null)
  const [movimiento, setMovimiento] = useState(null)
  const [porInactivar, setPorInactivar] = useState(null)
  const [detalleId, setDetalleId] = useState(null)

  // Pide la lista al servidor
  const cargar = useCallback(async () => {
    try {
      const { ok, datos } = await api('/api/medicamentos')
      if (ok) {
        setMedicamentos(datos)
        setEstadoCarga('listo')
      } else {
        setMensajeError(datos.mensaje || 'No se pudo cargar el inventario')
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

  // Se llama cuando una ventana guardó bien: la cierra, avisa y refresca
  // la lista para que aparezca el cambio
  function alGuardar(mensaje) {
    setFormulario(null)
    setMovimiento(null)
    mostrarAviso(mensaje)
    cargar()
  }

  // Marca un medicamento como inactivo o lo activa. Al refrescar, cambia de pestaña solo.
  async function cambiarEstado(med, activo) {
    try {
      const { ok, datos } = await api(`/api/medicamentos/${med.id}/estado`, {
        method: 'PATCH',
        body: { activo },
      })
      mostrarAviso(ok ? datos.mensaje : datos.mensaje || 'No se pudo cambiar el estado')
      if (ok) await cargar()
    } catch (error) {
      mostrarAviso('No se pudo conectar con el servidor')
    }
  }

  // El botón de inactivar pide confirmación; el de activar no la necesita
  function alTocarEstado(med) {
    if (med.activo) setPorInactivar(med)
    else cambiarEstado(med, true)
  }

  async function confirmarInactivar() {
    const med = porInactivar
    setPorInactivar(null)
    if (med) await cambiarEstado(med, false)
  }

  // ---------- Datos para dibujar la pestaña elegida ----------
  const porEstado = { disponible: [], agotado: [], inactivo: [] }
  for (const med of medicamentos) {
    porEstado[med.estado]?.push(med)
  }
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean)
  const deLaPestana = porEstado[pestana]
  const resultados = deLaPestana.filter((m) => coincide(m, palabras))

  // Debajo del panel de filtros se muestran las fichas, o un mensaje si no hay nada
  let fichas = null
  let mensaje = null

  if (estadoCarga === 'cargando') {
    mensaje = 'Cargando inventario...'
  } else if (estadoCarga === 'error') {
    mensaje = mensajeError
  } else if (medicamentos.length === 0) {
    // Todavía no hay ninguno: invita a registrar el primero
    mensaje = (
      <>
        Aún no hay medicamentos registrados.
        {admin && (
          <>
            <br />
            Toca «Nuevo medicamento» para agregar el primero.
          </>
        )}
      </>
    )
  } else if (resultados.length === 0) {
    // No hay nada que mostrar: explica por qué
    if (palabras.length > 0) {
      const enLasOtras = medicamentos.filter((m) => m.estado !== pestana && coincide(m, palabras)).length
      mensaje = (
        <>
          No encontramos medicamentos que coincidan con «{busqueda.trim()}».
          {enLasOtras > 0 && (
            <>
              <br />
              Hay {enLasOtras} {enLasOtras === 1 ? 'coincidencia' : 'coincidencias'} en las otras pestañas.
            </>
          )}
        </>
      )
    } else if (pestana === 'disponible') {
      mensaje = (
        <>
          No hay medicamentos disponibles en este momento.
          <br />
          Revisa la pestaña Agotados.
        </>
      )
    } else if (pestana === 'agotado') {
      mensaje = 'No hay medicamentos agotados.'
    } else {
      mensaje = 'No hay medicamentos inactivos.'
    }
  } else {
    fichas = resultados.map((m) => (
      <FichaCompacta
        key={m.id}
        apagada={!m.activo}
        avatar={<IconoMedicamento />}
        titulo={m.nombre}
        subtitulo={m.tipo}
        linea={textoCantidad(m)}
        iconoLinea="peso"
        etiquetas={<Etiquetas med={m} />}
        onAbrir={() => setDetalleId(m.id)}
      />
    ))
  }

  // El medicamento cuyo detalle está abierto (se busca en la lista para que
  // siempre muestre los datos más recientes)
  const medDetalle = detalleId !== null ? medicamentos.find((m) => m.id === detalleId) : null
  const vencimientoDetalle = medDetalle ? avisoVencimiento(medDetalle) : null

  return (
    <>
      <main className="contenido">
        <header className="encabezado-pagina">
          <h1>Inventario</h1>
          <p>Controla los medicamentos y sus existencias</p>
        </header>

        {/* Botón para registrar un medicamento nuevo (solo administrador) */}
        {admin && (
          <div className="barra-acciones">
            <button type="button" className="btn btn-oscuro" onClick={() => setFormulario({ medicamento: null })}>
              + Nuevo medicamento
            </button>
          </div>
        )}

        {/* Panel con las pestañas y el buscador */}
        <section className="tarjeta-app" aria-label="Filtros de la lista">
          {/* Pestañas: Disponibles / Agotados / Inactivos (con el número entre paréntesis) */}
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

          {/* Buscador: filtra la lista mientras escribes */}
          <div className="buscador">
            <svg className="icono" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={cajaBusqueda}
              type="search"
              placeholder="Buscar por nombre, tipo o unidad..."
              autoComplete="off"
              aria-label="Buscar medicamentos"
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
          {palabras.length > 0 && estadoCarga === 'listo' && medicamentos.length > 0 && (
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
      {/* Detalle del medicamento (se abre al tocar su tarjeta) */}
      {medDetalle && (
        <Ventana titulo="Detalle del medicamento" onCerrar={() => setDetalleId(null)}>
          <Perfil
            avatar={<IconoMedicamento grande />}
            titulo={medDetalle.nombre}
            subtitulo={medDetalle.tipo}
            etiquetas={<Etiquetas med={medDetalle} />}
            acciones={
              <>
                <button type="button" className="btn btn-secundario" onClick={() => setDetalleId(null)}>
                  Cerrar
                </button>
                {admin && (<>
                <button
                  type="button"
                  className="btn btn-principal"
                  onClick={() => {
                    setDetalleId(null)
                    setFormulario({ medicamento: medDetalle })
                  }}
                >
                  Editar
                </button>
                {/* Un medicamento inactivo no admite entradas ni salidas */}
                {medDetalle.activo && (
                  <button
                    type="button"
                    className="btn btn-secundario"
                    onClick={() => {
                      setDetalleId(null)
                      setMovimiento(medDetalle)
                    }}
                  >
                    Entrada / salida
                  </button>
                )}
                <button
                  type="button"
                  className={`btn ${medDetalle.activo ? 'btn-peligro' : 'btn-secundario'}`}
                  onClick={() => {
                    setDetalleId(null)
                    alTocarEstado(medDetalle)
                  }}
                >
                  {medDetalle.activo ? 'Marcar inactivo' : 'Activar'}
                </button>
                </>)}
              </>
            }
          >
            <Dato icono="peso" etiqueta="Cantidad disponible">
              {textoCantidad(medDetalle)}
            </Dato>
            <Dato icono="etiqueta" etiqueta="Tipo">
              {medDetalle.tipo}
            </Dato>
            {medDetalle.fecha_vencimiento && (
              <Dato icono="calendario" etiqueta="Fecha de vencimiento" alerta={Boolean(vencimientoDetalle)}>
                {formatearFecha(medDetalle.fecha_vencimiento)}
                {vencimientoDetalle && <small className="dato-nota">{vencimientoDetalle.largo}</small>}
              </Dato>
            )}
          </Perfil>
        </Ventana>
      )}

      {formulario && (
        <FormularioMedicamento
          medicamento={formulario.medicamento}
          onCerrar={() => setFormulario(null)}
          onGuardado={alGuardar}
        />
      )}

      {movimiento && (
        <FormularioMovimiento medicamento={movimiento} onCerrar={() => setMovimiento(null)} onGuardado={alGuardar} />
      )}

      {porInactivar && (
        <Ventana titulo="Marcar como inactivo" onCerrar={() => setPorInactivar(null)}>
          <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--gris)' }}>
            ¿Quieres marcar {porInactivar.nombre} como inactivo? No se borra nada y su información se conserva, pero
            no admitirá entradas ni salidas. Podrás activarlo de nuevo cuando quieras desde la pestaña Inactivos.
          </p>
          <div className="modal-botones">
            <button type="button" className="btn btn-secundario" onClick={() => setPorInactivar(null)}>
              Cancelar
            </button>
            <button type="button" className="btn btn-peligro" onClick={confirmarInactivar}>
              Marcar inactivo
            </button>
          </div>
        </Ventana>
      )}
    </>
  )
}
