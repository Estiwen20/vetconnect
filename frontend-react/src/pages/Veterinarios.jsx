// =====================================================================
// VetConnect (React) - Pantalla de veterinarios (HU-2 y HU-9)
// Archivo: frontend-react/src/pages/Veterinarios.jsx
//
// Qué hace este archivo:
// Es la pantalla para manejar al personal de la veterinaria:
//   - Ver la lista en tarjetas pequeñas, separada en dos pestañas: Activos e Inhabilitados
//   - Tocar una tarjeta para ver el perfil completo; tocar la foto para verla en grande
//   - Buscar veterinarios por nombre, documento, tarjeta profesional,
//     especialidad, correo o teléfono
//   - Registrar un veterinario nuevo con su horario de servicio y, si quiere, su foto (HU-2)
//   - Editar sus datos, su horario y su foto (HU-9)
//   - Inhabilitarlo o volver a habilitarlo, sin borrar su historial (HU-9)
//
// Se conecta a las rutas /api/veterinarios del servidor. El menú, la
// barra inferior y el aviso flotante los pone el Layout, y las ventanas
// emergentes usan el componente Ventana.
// =====================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { api, esAdmin, quitarFoto, subirFoto } from '../api.js'
import { normalizar } from '../utils.js'
import { useAviso } from '../components/Layout.jsx'
import Ventana from '../components/Ventana.jsx'
import CampoFoto from '../components/CampoFoto.jsx'
import { Avatar, Chip, Dato, FichaCompacta, Perfil } from '../components/Ficha.jsx'

const DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const DIAS_CORTOS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

// Dice si un veterinario coincide con lo que se escribió en el buscador.
// Revisa nombre, documento, tarjeta profesional, especialidad, correo y
// teléfono. Si se escriben varias palabras, deben aparecer todas.
function coincide(vet, palabras) {
  if (palabras.length === 0) return true
  const texto = normalizar(
    [vet.nombre_completo, vet.documento, vet.tarjeta_profesional, vet.especialidad, vet.correo, vet.telefono].join(' ')
  )
  return palabras.every((palabra) => texto.includes(palabra))
}

// ---------------------------------------------------------------------
// FORMULARIO DE REGISTRAR / EDITAR
// Es la misma ventana para las dos cosas:
//   - Sin "veterinario": queda vacío y registra uno nuevo (POST)
//   - Con "veterinario": se llena con sus datos y lo edita (PUT)
//   onCerrar   -> cierra la ventana sin guardar
//   onGuardado -> se llama cuando el servidor guardó bien (recibe el mensaje)
// ---------------------------------------------------------------------
function FormularioVeterinario({ veterinario, onCerrar, onGuardado }) {
  const editando = Boolean(veterinario)

  // Cada fila de horario necesita una "clave" única para que React sepa
  // cuál es cuál al agregar o quitar filas.
  const contadorFilas = useRef(0)
  const crearFila = (h) => ({
    clave: contadorFilas.current++,
    dia_semana: h?.dia_semana ?? 1,
    hora_inicio: h?.hora_inicio ?? '',
    hora_fin: h?.hora_fin ?? '',
  })

  // Lo que hay escrito en cada campo (al editar, empieza con los datos guardados)
  const [valores, setValores] = useState({
    nombre_completo: veterinario?.nombre_completo ?? '',
    documento: veterinario?.documento ?? '',
    tarjeta_profesional: veterinario?.tarjeta_profesional ?? '',
    especialidad: veterinario?.especialidad ?? '',
    correo: veterinario?.correo ?? '',
    telefono: veterinario?.telefono ?? '',
  })

  // Una fila por cada horario guardado, o una fila vacía si es nuevo
  const [filas, setFilas] = useState(() =>
    editando && veterinario.horarios.length > 0 ? veterinario.horarios.map((h) => crearFila(h)) : [crearFila()]
  )

  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  // Lo que se decidió con la foto: { archivo: la foto nueva o null, quitar: true si pidió quitarla }.
  // Se sube (o se borra) después de guardar al veterinario.
  const [foto, setFoto] = useState({ archivo: null, quitar: false })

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

  function cambiarFila(clave, campo, valor) {
    setFilas((anteriores) => anteriores.map((f) => (f.clave === clave ? { ...f, [campo]: valor } : f)))
  }
  const quitarFila = (clave) => setFilas((anteriores) => anteriores.filter((f) => f.clave !== clave))
  const agregarFila = () => setFilas((anteriores) => [...anteriores, crearFila()])

  // Al enviar el formulario: manda los datos al servidor. Las filas de
  // horario donde no se escribió ninguna hora se ignoran.
  async function enviar(evento) {
    evento.preventDefault() // evita que la página se recargue
    setError('')
    setGuardando(true)

    const cuerpo = {
      ...valores,
      horarios: filas
        .filter((f) => f.hora_inicio || f.hora_fin)
        .map((f) => ({ dia_semana: Number(f.dia_semana), hora_inicio: f.hora_inicio, hora_fin: f.hora_fin })),
    }

    try {
      const { ok, datos } = await api(editando ? `/api/veterinarios/${veterinario.id}` : '/api/veterinarios', {
        method: editando ? 'PUT' : 'POST',
        body: cuerpo,
      })

      if (ok) {
        // El veterinario ya quedó guardado. Ahora se maneja la foto, si se
        // eligió una nueva o se pidió quitar la que tenía. Si algo falla con
        // la foto, el veterinario NO se pierde: solo se avisa.
        const id = editando ? veterinario.id : datos.veterinario.id
        let aviso = datos.mensaje
        try {
          if (foto.archivo) {
            const resultado = await subirFoto('veterinarios', id, foto.archivo)
            if (!resultado.ok) {
              aviso += `. La foto no se pudo subir: ${resultado.datos.mensaje || 'error desconocido'}`
            }
          } else if (foto.quitar) {
            await quitarFoto('veterinarios', id)
          }
        } catch (errorFoto) {
          aviso += '. La foto no se pudo subir por un problema de conexión'
        }
        onGuardado(aviso)
      } else {
        // Muestra el mensaje del servidor (por ejemplo, qué campo falta)
        setError(datos.mensaje || 'No se pudo guardar el veterinario')
      }
    } catch (e) {
      setError('No se pudo conectar con el servidor')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Ventana titulo={editando ? 'Editar veterinario' : 'Nuevo veterinario'} onCerrar={onCerrar}>
      {error && (
        <div className="mensaje error" role="alert" ref={cajaError}>
          {error}
        </div>
      )}

      {/* "noValidate" apaga los avisos del navegador para que se vean
          los mensajes en español que manda nuestro servidor */}
      <form onSubmit={enviar} noValidate>
        {/* Foto del veterinario (opcional) */}
        <CampoFoto fotoActual={veterinario?.foto ?? null} tipo="persona" onCambio={setFoto} />

        <div className="campo">
          <label htmlFor="vet-nombre">Nombre completo *</label>
          <input
            id="vet-nombre"
            type="text"
            placeholder="Nombre y apellidos"
            autoComplete="off"
            autoFocus
            value={valores.nombre_completo}
            onChange={cambiar('nombre_completo')}
          />
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="vet-documento">Número de documento *</label>
            <input
              id="vet-documento"
              type="text"
              inputMode="numeric"
              placeholder="Cédula"
              autoComplete="off"
              value={valores.documento}
              onChange={cambiar('documento')}
            />
          </div>
          <div className="campo">
            <label htmlFor="vet-tarjeta">Tarjeta profesional *</label>
            <input
              id="vet-tarjeta"
              type="text"
              placeholder="Número de tarjeta"
              autoComplete="off"
              value={valores.tarjeta_profesional}
              onChange={cambiar('tarjeta_profesional')}
            />
          </div>
        </div>

        <div className="campo">
          <label htmlFor="vet-especialidad">Especialidad *</label>
          <input
            id="vet-especialidad"
            type="text"
            placeholder="Ej: Medicina general"
            autoComplete="off"
            value={valores.especialidad}
            onChange={cambiar('especialidad')}
          />
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="vet-correo">Correo electrónico</label>
            <input
              id="vet-correo"
              type="email"
              placeholder="Opcional"
              autoComplete="off"
              value={valores.correo}
              onChange={cambiar('correo')}
            />
          </div>
          <div className="campo">
            <label htmlFor="vet-telefono">Teléfono</label>
            <input
              id="vet-telefono"
              type="tel"
              inputMode="tel"
              placeholder="Opcional"
              autoComplete="off"
              value={valores.telefono}
              onChange={cambiar('telefono')}
            />
          </div>
        </div>

        {/* Horario de servicio: una fila por cada día que atiende */}
        <p className="titulo-tarjeta">Horario de servicio *</p>
        {filas.map((fila) => (
          <div className="fila-horario" key={fila.clave}>
            <select
              aria-label="Día"
              value={fila.dia_semana}
              onChange={(e) => cambiarFila(fila.clave, 'dia_semana', e.target.value)}
            >
              {DIAS.slice(1).map((nombre, i) => (
                <option key={nombre} value={i + 1}>
                  {nombre}
                </option>
              ))}
            </select>
            <input
              type="time"
              aria-label="Hora de inicio"
              value={fila.hora_inicio}
              onChange={(e) => cambiarFila(fila.clave, 'hora_inicio', e.target.value)}
            />
            <input
              type="time"
              aria-label="Hora de fin"
              value={fila.hora_fin}
              onChange={(e) => cambiarFila(fila.clave, 'hora_fin', e.target.value)}
            />
            <button type="button" className="btn btn-peligro btn-chico" onClick={() => quitarFila(fila.clave)}>
              Quitar
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-secundario btn-chico" onClick={agregarFila}>
          + Agregar horario
        </button>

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
// PANTALLA DE VETERINARIOS
// ---------------------------------------------------------------------
export default function Veterinarios() {
  const mostrarAviso = useAviso() // el aviso flotante, que viene del Layout
  const admin = esAdmin() // solo el administrador crea, edita, inhabilita e invita
  const [invitando, setInvitando] = useState(false)

  const [veterinarios, setVeterinarios] = useState([]) // la lista completa que llega del servidor
  const [estadoCarga, setEstadoCarga] = useState('cargando') // 'cargando', 'listo' o 'error'
  const [mensajeError, setMensajeError] = useState('')

  const [pestana, setPestana] = useState('activos') // 'activos' o 'inactivos'
  const [busqueda, setBusqueda] = useState('') // lo que hay escrito en el buscador
  const cajaBusqueda = useRef(null)

  // Ventanas: el formulario ({ veterinario } o null si está cerrado) y la
  // confirmación de inhabilitar (el veterinario o null)
  const [formulario, setFormulario] = useState(null)
  const [porInhabilitar, setPorInhabilitar] = useState(null)
  const [perfilId, setPerfilId] = useState(null) // el veterinario cuyo perfil está abierto

  // Pide la lista al servidor
  const cargar = useCallback(async () => {
    try {
      const { ok, datos } = await api('/api/veterinarios')
      if (ok) {
        setVeterinarios(datos)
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

  // Inhabilita o habilita a un veterinario. Al refrescar, cambia de pestaña solo.
  async function cambiarEstado(vet, activo) {
    try {
      const { ok, datos } = await api(`/api/veterinarios/${vet.id}/estado`, {
        method: 'PATCH',
        body: { activo },
      })
      mostrarAviso(ok ? datos.mensaje : datos.mensaje || 'No se pudo cambiar el estado')
      if (ok) await cargar()
    } catch (error) {
      mostrarAviso('No se pudo conectar con el servidor')
    }
  }

  // Envía por correo la invitación para que el veterinario cree su cuenta
  async function invitar(vet) {
    if (!vet.correo) {
      mostrarAviso('Agrega el correo del veterinario (botón Editar) para poder invitarlo')
      return
    }
    setInvitando(true)
    try {
      const { ok, datos } = await api('/api/invitaciones', {
        method: 'POST',
        body: { veterinario_id: vet.id },
      })
      mostrarAviso(datos.mensaje || (ok ? 'Invitación enviada' : 'No se pudo enviar la invitación'))
    } catch (error) {
      mostrarAviso('No se pudo conectar con el servidor')
    } finally {
      setInvitando(false)
    }
  }

  // El botón de inhabilitar pide confirmación; el de habilitar no la necesita
  function alTocarEstado(vet) {
    if (vet.activo) setPorInhabilitar(vet)
    else cambiarEstado(vet, true)
  }

  async function confirmarInhabilitar() {
    const vet = porInhabilitar
    setPorInhabilitar(null)
    if (vet) await cambiarEstado(vet, false)
  }

  // ---------- Datos para dibujar la pestaña elegida ----------
  const activos = veterinarios.filter((v) => v.activo)
  const inactivos = veterinarios.filter((v) => !v.activo)
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean)
  const deLaPestana = pestana === 'activos' ? activos : inactivos
  const deLaOtra = pestana === 'activos' ? inactivos : activos
  const resultados = deLaPestana.filter((v) => coincide(v, palabras))

  // Debajo del panel de filtros se muestran las fichas, o un mensaje si no hay nada
  let fichas = null
  let mensaje = null

  if (estadoCarga === 'cargando') {
    mensaje = 'Cargando veterinarios...'
  } else if (estadoCarga === 'error') {
    mensaje = mensajeError
  } else if (veterinarios.length === 0) {
    // Todavía no hay ninguno: invita a registrar el primero
    mensaje = (
      <>
        Aún no hay veterinarios registrados.
        {admin && (
          <>
            <br />
            Toca «Nuevo veterinario» para agregar el primero.
          </>
        )}
      </>
    )
  } else if (resultados.length === 0) {
    // No hay nada que mostrar: explica por qué
    if (palabras.length > 0) {
      const enLaOtra = deLaOtra.filter((v) => coincide(v, palabras)).length
      const nombreOtra = pestana === 'activos' ? 'Inhabilitados' : 'Activos'
      mensaje = (
        <>
          No encontramos veterinarios que coincidan con «{busqueda.trim()}».
          {enLaOtra > 0 && (
            <>
              <br />
              Hay {enLaOtra} {enLaOtra === 1 ? 'coincidencia' : 'coincidencias'} en la pestaña {nombreOtra}.
            </>
          )}
        </>
      )
    } else if (pestana === 'activos') {
      mensaje = (
        <>
          No hay veterinarios activos en este momento.
          <br />
          Los inhabilitados están en la otra pestaña.
        </>
      )
    } else {
      mensaje = 'No hay veterinarios inhabilitados.'
    }
  } else {
    fichas = resultados.map((v) => (
      <FichaCompacta
        key={v.id}
        apagada={!v.activo}
        avatar={<Avatar foto={v.foto} nombre={v.nombre_completo} ampliable />}
        titulo={v.nombre_completo}
        subtitulo={v.especialidad}
        etiquetas={<Chip color={v.activo ? 'verde' : 'gris'}>{v.activo ? 'Activo' : 'Inhabilitado'}</Chip>}
        onAbrir={() => setPerfilId(v.id)}
      />
    ))
  }

  // El veterinario cuyo perfil está abierto (se busca en la lista para que
  // siempre muestre los datos más recientes)
  const vetPerfil = perfilId !== null ? veterinarios.find((v) => v.id === perfilId) : null

  return (
    <>
      <main className="contenido">
        <header className="encabezado-pagina">
          <h1>Veterinarios</h1>
          <p>Registra y administra al personal de la veterinaria</p>
        </header>

        {/* Botón para registrar un veterinario nuevo (solo administrador) */}
        {admin && (
          <div className="barra-acciones">
            <button type="button" className="btn btn-oscuro" onClick={() => setFormulario({ veterinario: null })}>
              + Nuevo veterinario
            </button>
          </div>
        )}

        {/* Panel con las pestañas y el buscador */}
        <section className="tarjeta-app" aria-label="Filtros de la lista">
          {/* Pestañas: Activos / Inhabilitados (con el número entre paréntesis) */}
          <div className="pestanas" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={pestana === 'activos'}
              className={pestana === 'activos' ? 'activa' : undefined}
              onClick={() => setPestana('activos')}
            >
              Activos ({activos.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={pestana === 'inactivos'}
              className={pestana === 'inactivos' ? 'activa' : undefined}
              onClick={() => setPestana('inactivos')}
            >
              Inhabilitados ({inactivos.length})
            </button>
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
              placeholder="Buscar por nombre, documento, especialidad..."
              autoComplete="off"
              aria-label="Buscar veterinarios"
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
          {palabras.length > 0 && estadoCarga === 'listo' && veterinarios.length > 0 && (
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
      {/* Perfil completo del veterinario (se abre al tocar su tarjeta) */}
      {vetPerfil && (
        <Ventana titulo="Perfil del veterinario" onCerrar={() => setPerfilId(null)}>
          <Perfil
            avatar={<Avatar foto={vetPerfil.foto} nombre={vetPerfil.nombre_completo} grande ampliable />}
            titulo={vetPerfil.nombre_completo}
            subtitulo={vetPerfil.especialidad}
            etiquetas={
              <>
                <Chip color={vetPerfil.activo ? 'verde' : 'gris'}>{vetPerfil.activo ? 'Activo' : 'Inhabilitado'}</Chip>
                {admin && (
                  <Chip color={vetPerfil.tiene_cuenta ? 'azul' : 'gris'}>
                    {vetPerfil.tiene_cuenta ? 'Con acceso a la app' : 'Sin acceso a la app'}
                  </Chip>
                )}
              </>
            }
            acciones={
              <>
                <button type="button" className="btn btn-secundario" onClick={() => setPerfilId(null)}>
                  Cerrar
                </button>
                {admin && (
                  <>
                    {vetPerfil.activo && !vetPerfil.tiene_cuenta && (
                      <button
                        type="button"
                        className="btn btn-secundario"
                        disabled={invitando}
                        onClick={() => invitar(vetPerfil)}
                      >
                        {invitando ? 'Enviando...' : 'Invitar a la app'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-principal"
                      onClick={() => {
                        setPerfilId(null)
                        setFormulario({ veterinario: vetPerfil })
                      }}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className={`btn ${vetPerfil.activo ? 'btn-peligro' : 'btn-secundario'}`}
                      onClick={() => {
                        setPerfilId(null)
                        alTocarEstado(vetPerfil)
                      }}
                    >
                      {vetPerfil.activo ? 'Inhabilitar' : 'Habilitar'}
                    </button>
                  </>
                )}
              </>
            }
          >
            <Dato icono="documento" etiqueta="Documento">
              {vetPerfil.documento}
            </Dato>
            <Dato icono="tarjeta" etiqueta="Tarjeta profesional">
              {vetPerfil.tarjeta_profesional}
            </Dato>
            {vetPerfil.telefono && (
              <Dato icono="telefono" etiqueta="Teléfono">
                {vetPerfil.telefono}
              </Dato>
            )}
            {vetPerfil.correo && (
              <Dato icono="correo" etiqueta="Correo">
                {vetPerfil.correo}
              </Dato>
            )}
            <Dato icono="reloj" etiqueta="Horario de servicio" ancho>
              <div className="chips">
                {vetPerfil.horarios.map((h, i) => (
                  <Chip key={h.id ?? i} color="azul">
                    {DIAS_CORTOS[h.dia_semana]} {h.hora_inicio}–{h.hora_fin}
                  </Chip>
                ))}
              </div>
            </Dato>
          </Perfil>
        </Ventana>
      )}

      {formulario && (
        <FormularioVeterinario
          veterinario={formulario.veterinario}
          onCerrar={() => setFormulario(null)}
          onGuardado={alGuardar}
        />
      )}

      {porInhabilitar && (
        <Ventana titulo="Inhabilitar veterinario" onCerrar={() => setPorInhabilitar(null)}>
          <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--gris)' }}>
            ¿Quieres inhabilitar a {porInhabilitar.nombre_completo}? Su información y su historial se
            conservan, pero ya no aparecerá para agendar citas ni registrar historias clínicas. Podrás
            habilitarlo de nuevo cuando quieras desde la pestaña Inhabilitados.
          </p>
          <div className="modal-botones">
            <button type="button" className="btn btn-secundario" onClick={() => setPorInhabilitar(null)}>
              Cancelar
            </button>
            <button type="button" className="btn btn-peligro" onClick={confirmarInhabilitar}>
              Inhabilitar
            </button>
          </div>
        </Ventana>
      )}
    </>
  )
}
