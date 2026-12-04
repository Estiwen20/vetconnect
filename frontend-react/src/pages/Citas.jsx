// =====================================================================
// VetConnect (React) - Pantalla de citas y agenda (HU-5 y HU-6)
// Archivo: frontend-react/src/pages/Citas.jsx
//
// Qué hace este archivo:
// Es la pantalla para agendar y gestionar las citas de las mascotas, y
// para consultar la agenda de cada veterinario.
//   - Ver las citas en tarjetas pequeñas, agrupadas por día y ordenadas
//     por hora, con pestañas: Programadas / Atendidas / Canceladas
//   - AGENDA (HU-5): filtrar por veterinario y/o por día. Si el usuario
//     que inició sesión es un veterinario registrado (mismo correo),
//     aparece el botón «Mi agenda». Un día sin citas muestra un mensaje
//     de estado vacío.
//   - Buscar por mascota, propietario, veterinario, motivo, fecha u hora
//   - Agendar una cita nueva (HU-6): mascota, veterinario (solo activos),
//     día, hora y motivo. La hora se elige de una lista que sale del
//     horario del veterinario; las horas ya ocupadas salen deshabilitadas
//     (cruce de horario) y las que ya pasaron también.
//   - Modificar una cita programada (fecha, hora, veterinario o motivo).
//     Al cambiar de veterinario, la cita pasa a la agenda del nuevo.
//   - Cancelar una cita (el horario queda libre) o marcarla como atendida.
//     Las citas no se borran: quedan en su pestaña como historial.
//
// Se conecta a las rutas /api/citas del servidor. El menú, la barra
// inferior y el aviso flotante los pone el Layout.
// =====================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { api, leerSesion } from '../api.js'
import { normalizar } from '../utils.js'
import { useAviso } from '../components/Layout.jsx'
import Ventana from '../components/Ventana.jsx'
import SelectorMascota from '../components/SelectorMascota.jsx'
import { Avatar, Chip, Dato, FichaCompacta, Perfil } from '../components/Ficha.jsx'
import './citas.css'

// ---------------------------------------------------------------------
// FUNCIONES DE AYUDA PARA FECHAS Y HORAS
// Las fechas viajan como texto "AAAA-MM-DD" y las horas como "HH:MM".
// ---------------------------------------------------------------------
const DIAS_LARGOS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const DIAS_CORTOS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

// Cada cuántos minutos se ofrece una hora en la lista (citas de media hora)
const PASO_MINUTOS = 30

function capitalizar(texto) {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : ''
}

// Convierte un texto "2026-03-15" en una fecha de JavaScript (a medianoche, hora local)
function aFecha(texto) {
  const [anio, mes, dia] = texto.split('-').map(Number)
  return new Date(anio, mes - 1, dia)
}

// Convierte una fecha de JavaScript en el texto "AAAA-MM-DD"
function deFecha(fecha) {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${fecha.getFullYear()}-${mes}-${dia}`
}

const fechaDeHoy = () => deFecha(new Date())

// La fecha de mañana como "AAAA-MM-DD"
function fechaDeManana() {
  const manana = new Date()
  manana.setDate(manana.getDate() + 1)
  return deFecha(manana)
}

// Convierte "2026-03-15" en "15/03/2026"
function formatearFecha(texto) {
  const [anio, mes, dia] = texto.split('-')
  return `${dia}/${mes}/${anio}`
}

// Escribe la fecha en palabras: "Hoy", "Mañana" o "Lunes 7 de diciembre"
function etiquetaDia(texto) {
  if (texto === fechaDeHoy()) return 'Hoy'
  if (texto === fechaDeManana()) return 'Mañana'
  const fecha = aFecha(texto)
  const dia = DIAS_LARGOS[diaSemanaISO(texto)]
  return `${dia} ${fecha.getDate()} de ${MESES[fecha.getMonth()]}`
}

// Número del día de la semana como en los horarios de los veterinarios:
// 1 = lunes ... 7 = domingo (JavaScript cuenta 0 = domingo)
function diaSemanaISO(texto) {
  const numero = aFecha(texto).getDay()
  return numero === 0 ? 7 : numero
}

// "08:30" -> 510 minutos, y al revés
function aMinutos(hora) {
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}
function deMinutos(minutos) {
  const h = String(Math.floor(minutos / 60)).padStart(2, '0')
  const m = String(minutos % 60).padStart(2, '0')
  return `${h}:${m}`
}

// ¿Ya pasaron esta fecha y hora?
function yaPaso(fecha, hora) {
  const [h, m] = hora.split(':').map(Number)
  const momento = aFecha(fecha)
  momento.setHours(h, m, 0, 0)
  return momento < new Date()
}

// Los turnos que tiene un veterinario en un día concreto
function turnosDelDia(vet, fecha) {
  if (!vet || !fecha) return []
  const dia = diaSemanaISO(fecha)
  return vet.horarios.filter((h) => h.dia_semana === dia)
}

// Las horas que se pueden ofrecer ese día, según su horario de servicio.
// Por ejemplo, de 08:00 a 10:00 salen 08:00, 08:30, 09:00 y 09:30.
function generarHoras(vet, fecha) {
  const horas = new Set()
  for (const turno of turnosDelDia(vet, fecha)) {
    const fin = aMinutos(turno.hora_fin)
    for (let m = aMinutos(turno.hora_inicio); m < fin; m += PASO_MINUTOS) {
      horas.add(deMinutos(m))
    }
  }
  return [...horas].sort()
}

// Resume el horario completo de un veterinario: "Lun 08:00–12:00 · Mar 08:00–12:00"
function resumenHorario(vet) {
  return vet.horarios
    .map((h) => `${DIAS_CORTOS[h.dia_semana]} ${h.hora_inicio}–${h.hora_fin}`)
    .join(' · ')
}

// Una cita programada cuya hora ya pasó (falta atenderla o cerrarla)
const estaAtrasada = (c) => c.estado === 'programada' && yaPaso(c.fecha, c.hora)

// Dice si una cita coincide con lo que se escribió en el buscador.
// Si se escriben varias palabras, deben aparecer todas.
function coincide(c, palabras) {
  if (palabras.length === 0) return true
  const texto = normalizar(
    [
      c.mascota.nombre,
      c.mascota.propietario.nombre_completo,
      c.veterinario.nombre_completo,
      c.motivo_consulta,
      formatearFecha(c.fecha),
      c.hora,
    ].join(' ')
  )
  return palabras.every((palabra) => texto.includes(palabra))
}

// La etiqueta de color con el estado de la cita
function ChipEstado({ c }) {
  if (c.estado === 'completada') return <Chip color="gris">Atendida</Chip>
  if (c.estado === 'cancelada') return <Chip color="rojo">Cancelada</Chip>
  if (estaAtrasada(c)) {
    return (
      <Chip color="naranja" icono="alerta">
        Sin cerrar
      </Chip>
    )
  }
  return <Chip>Programada</Chip>
}

// ---------------------------------------------------------------------
// FORMULARIO PARA AGENDAR O MODIFICAR UNA CITA
//   cita              -> si viene, se está MODIFICANDO esa cita; si no, es nueva
//   mascotas          -> todas las mascotas (para el selector)
//   veterinarios      -> TODOS los veterinarios (se ofrecen solo los activos,
//                        y el de la cita que se modifica aunque esté inhabilitado)
//   veterinarioInicial-> id del veterinario que ya viene elegido (opcional)
//   fechaInicial      -> día que ya viene elegido (opcional)
//   onCerrar          -> cierra la ventana sin guardar
//   onGuardado        -> se llama cuando el servidor guardó bien (recibe el mensaje)
// ---------------------------------------------------------------------
function FormularioCita({ cita, mascotas, veterinarios, veterinarioInicial, fechaInicial, onCerrar, onGuardado }) {
  const editando = Boolean(cita)

  // Veterinarios que se pueden elegir
  const opcionesVet = veterinarios.filter((v) => v.activo || (cita && v.id === cita.veterinario.id))
  const activos = veterinarios.filter((v) => v.activo)

  // Quién viene elegido al abrir: el de la cita, el del filtro de la pantalla,
  // o el único veterinario activo si solo hay uno
  const vetInicial = cita
    ? String(cita.veterinario.id)
    : activos.some((v) => v.id === Number(veterinarioInicial))
      ? String(veterinarioInicial)
      : activos.length === 1
        ? String(activos[0].id)
        : ''

  const [valores, setValores] = useState({
    mascota_id: cita ? cita.mascota.id : null,
    veterinario_id: vetInicial,
    fecha: cita ? cita.fecha : fechaInicial || fechaDeHoy(),
    hora: cita ? cita.hora : '',
    motivo_consulta: cita?.motivo_consulta ?? '',
  })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  // Cuando aparece un error, se baja hasta él para que se vea
  const cajaError = useRef(null)
  useEffect(() => {
    if (error) cajaError.current?.scrollIntoView?.({ block: 'nearest' })
  }, [error])

  const cambiarMotivo = (evento) => {
    const nuevo = evento.target.value
    setValores((anterior) => ({ ...anterior, motivo_consulta: nuevo }))
  }

  // Al cambiar de veterinario o de día, las horas disponibles son otras:
  // por eso se borra la hora que estaba elegida
  const cambiarVeterinario = (evento) => {
    const nuevo = evento.target.value
    setValores((anterior) => ({ ...anterior, veterinario_id: nuevo, hora: '' }))
  }
  const cambiarFecha = (evento) => {
    const nuevo = evento.target.value
    setValores((anterior) => ({ ...anterior, fecha: nuevo, hora: '' }))
  }

  // ---------- Las horas que ya están ocupadas ----------
  // Cada vez que se elige veterinario y día, se pregunta al servidor qué
  // citas programadas tiene ese día para marcar sus horas como ocupadas.
  // "recarga" sirve para volver a preguntar después de un error de cruce.
  const veterinarioElegido = veterinarios.find((v) => String(v.id) === valores.veterinario_id)
  const claveAgenda = valores.veterinario_id && valores.fecha ? `${valores.veterinario_id}|${valores.fecha}` : ''
  const [agenda, setAgenda] = useState({ clave: '', horas: [] })
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    if (!claveAgenda) return undefined
    let vigente = true // si el usuario cambia de día antes de que llegue la respuesta, se ignora

    api(`/api/citas?veterinario_id=${valores.veterinario_id}&fecha=${valores.fecha}&estado=programada`)
      .then(({ ok, datos }) => {
        if (!vigente) return
        // La cita que se está modificando no se cuenta como ocupada (es la propia)
        const horas = ok ? datos.filter((c) => !cita || c.id !== cita.id).map((c) => c.hora) : []
        setAgenda({ clave: claveAgenda, horas })
      })
      .catch(() => {
        if (vigente) setAgenda({ clave: claveAgenda, horas: [] })
      })

    return () => {
      vigente = false
    }
  }, [claveAgenda, valores.veterinario_id, valores.fecha, cita, recarga])

  const cargandoAgenda = Boolean(claveAgenda) && agenda.clave !== claveAgenda
  const ocupadas = agenda.clave === claveAgenda ? agenda.horas : []

  // Horas que se ofrecen: las del horario del veterinario ese día. Si se
  // está modificando y la hora actual ya no cabe en su horario, se deja
  // visible para que el campo no quede en blanco.
  const horas = generarHoras(veterinarioElegido, valores.fecha)
  if (
    cita &&
    valores.veterinario_id === String(cita.veterinario.id) &&
    valores.fecha === cita.fecha &&
    !horas.includes(cita.hora)
  ) {
    horas.push(cita.hora)
    horas.sort()
  }

  const turnos = turnosDelDia(veterinarioElegido, valores.fecha)
  const sinAtencion = Boolean(veterinarioElegido) && Boolean(valores.fecha) && !cargandoAgenda && turnos.length === 0

  // Al enviar el formulario: manda los datos al servidor (que vuelve a revisar todo)
  async function enviar(evento) {
    evento.preventDefault() // evita que la página se recargue
    setError('')
    setGuardando(true)

    const cuerpo = {
      mascota_id: valores.mascota_id,
      veterinario_id: Number(valores.veterinario_id),
      fecha: valores.fecha,
      hora: valores.hora,
      motivo_consulta: valores.motivo_consulta,
    }

    try {
      const { ok, datos } = editando
        ? await api(`/api/citas/${cita.id}`, { method: 'PUT', body: cuerpo })
        : await api('/api/citas', { method: 'POST', body: cuerpo })

      if (ok) {
        onGuardado(datos.mensaje)
      } else {
        // Muestra el mensaje del servidor (qué falta, cruce de horario, fuera de horario...)
        setError(datos.mensaje || 'No se pudo guardar la cita')
        setRecarga((n) => n + 1) // refresca las horas ocupadas por si cambiaron
      }
    } catch (e) {
      setError('No se pudo conectar con el servidor')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Ventana titulo={editando ? 'Modificar cita' : 'Nueva cita'} onCerrar={onCerrar}>
      {error && (
        <div className="mensaje error" role="alert" ref={cajaError}>
          {error}
        </div>
      )}

      {/* "noValidate" apaga los avisos del navegador para que se vean
          los mensajes en español que manda nuestro servidor */}
      <form onSubmit={enviar} noValidate>
        {/* ---------- MASCOTA ---------- */}
        {/* El propietario no se pide aparte: queda asociado por la mascota.
            Al modificar, la mascota no se puede cambiar. */}
        <div className="campo">
          <label htmlFor="ci-mascota">Mascota *</label>
          <SelectorMascota
            id="ci-mascota"
            mascotas={mascotas}
            valor={valores.mascota_id}
            bloqueado={editando}
            onCambio={(id) => setValores((anterior) => ({ ...anterior, mascota_id: id }))}
          />
        </div>

        {/* ---------- VETERINARIO ---------- */}
        <div className="campo">
          <label htmlFor="ci-veterinario">Veterinario *</label>
          <select
            id="ci-veterinario"
            value={valores.veterinario_id}
            onChange={cambiarVeterinario}
            disabled={opcionesVet.length === 0}
          >
            <option value="">{opcionesVet.length === 0 ? 'No hay veterinarios activos' : 'Selecciona...'}</option>
            {opcionesVet.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nombre_completo} · {v.especialidad}
                {v.activo ? '' : ' (inhabilitado)'}
              </option>
            ))}
          </select>
        </div>

        {/* ---------- DÍA Y HORA ---------- */}
        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="ci-fecha">Día *</label>
            <input
              id="ci-fecha"
              type="date"
              min={editando && cita.fecha < fechaDeHoy() ? cita.fecha : fechaDeHoy()}
              value={valores.fecha}
              onChange={cambiarFecha}
            />
          </div>
          <div className="campo">
            <label htmlFor="ci-hora">Hora *</label>
            <select
              id="ci-hora"
              value={valores.hora}
              onChange={(e) => {
                const nueva = e.target.value
                setValores((anterior) => ({ ...anterior, hora: nueva }))
              }}
              disabled={!claveAgenda || cargandoAgenda || horas.length === 0}
            >
              <option value="">
                {!claveAgenda ? 'Elige veterinario y día' : cargandoAgenda ? 'Cargando...' : 'Selecciona...'}
              </option>
              {horas.map((hora) => {
                const ocupada = ocupadas.includes(hora)
                return (
                  <option key={hora} value={hora} disabled={ocupada || yaPaso(valores.fecha, hora)}>
                    {hora}
                    {ocupada ? ' · ocupada' : ''}
                  </option>
                )
              })}
            </select>
          </div>
        </div>

        {/* Ayuda según lo que se haya elegido */}
        {!claveAgenda && (
          <p className="ayuda-campo">Elige el veterinario y el día para ver las horas disponibles.</p>
        )}
        {sinAtencion && (
          <p className="ayuda-campo alerta">
            {veterinarioElegido.nombre_completo} no atiende ese día. Su horario es: {resumenHorario(veterinarioElegido)}.
          </p>
        )}
        {claveAgenda && !cargandoAgenda && turnos.length > 0 && (
          <p className="ayuda-campo">
            Horario ese día: {turnos.map((t) => `${t.hora_inicio}–${t.hora_fin}`).join(' y ')}. Las horas ocupadas o
            que ya pasaron salen deshabilitadas.
          </p>
        )}

        {/* ---------- MOTIVO ---------- */}
        <div className="campo">
          <label htmlFor="ci-motivo">Motivo de consulta</label>
          <textarea
            id="ci-motivo"
            rows={3}
            placeholder="¿Por qué traen a la mascota? (vacuna, control, malestar...)"
            value={valores.motivo_consulta}
            onChange={cambiarMotivo}
          />
        </div>

        <div className="modal-botones">
          <button type="button" className="btn btn-secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-principal" disabled={guardando}>
            {guardando ? 'Guardando...' : editando ? 'Guardar cambios' : 'Agendar'}
          </button>
        </div>
      </form>
    </Ventana>
  )
}

// ---------------------------------------------------------------------
// FICHA COMPLETA DE UNA CITA (dentro de una ventana)
// Mascota, propietario, veterinario, fecha, hora y motivo. Si la cita
// sigue programada, ofrece modificarla, cancelarla o marcarla atendida.
// ---------------------------------------------------------------------
function PerfilCita({ c, procesando, onCerrar, onEditar, onCancelar, onAtendida }) {
  const programada = c.estado === 'programada'

  return (
    <Perfil
      avatar={<Avatar foto={c.mascota.foto} nombre={c.mascota.nombre} tipo="mascota" grande ampliable />}
      titulo={c.mascota.nombre}
      subtitulo={`${capitalizar(c.mascota.especie)} · Propietario: ${c.mascota.propietario.nombre_completo}`}
      etiquetas={
        <>
          <Chip color="azul" icono="calendario">
            {formatearFecha(c.fecha)}
          </Chip>
          <Chip color="azul" icono="reloj">
            {c.hora}
          </Chip>
          <ChipEstado c={c} />
        </>
      }
      acciones={
        <>
          <button type="button" className="btn btn-secundario" onClick={onCerrar}>
            Cerrar
          </button>
          {programada && (
            <>
              <button type="button" className="btn btn-peligro" disabled={procesando} onClick={onCancelar}>
                Cancelar cita
              </button>
              <button type="button" className="btn btn-secundario" disabled={procesando} onClick={onEditar}>
                Modificar
              </button>
              <button type="button" className="btn btn-principal" disabled={procesando} onClick={onAtendida}>
                Marcar atendida
              </button>
            </>
          )}
        </>
      }
    >
      <Dato icono="calendario" etiqueta="Día y hora">
        {etiquetaDia(c.fecha)} · {c.hora}
        <small className="dato-nota">{formatearFecha(c.fecha)}</small>
      </Dato>

      <Dato icono="persona" etiqueta="Veterinario">
        {c.veterinario.nombre_completo}
        <small className="dato-nota">
          {c.veterinario.especialidad}
          {c.veterinario.activo ? '' : ' · Inhabilitado'}
        </small>
      </Dato>

      <Dato icono="persona" etiqueta="Propietario">
        {c.mascota.propietario.nombre_completo}
      </Dato>

      {c.mascota.propietario.telefono && (
        <Dato icono="telefono" etiqueta="Teléfono del propietario">
          {c.mascota.propietario.telefono}
        </Dato>
      )}

      <Dato icono="documento" etiqueta="Motivo de consulta" ancho>
        <span className="texto-largo">{c.motivo_consulta || 'Sin motivo indicado'}</span>
      </Dato>
    </Perfil>
  )
}

// ---------------------------------------------------------------------
// PESTAÑAS DE ESTADO
// ---------------------------------------------------------------------
const PESTANAS = [
  { estado: 'programada', texto: 'Programadas' },
  { estado: 'completada', texto: 'Atendidas' },
  { estado: 'cancelada', texto: 'Canceladas' },
]

// ---------------------------------------------------------------------
// PANTALLA DE CITAS
// ---------------------------------------------------------------------
export default function Citas() {
  const mostrarAviso = useAviso() // el aviso flotante, que viene del Layout

  // Filtros: pestaña de estado, veterinario (agenda) y día
  const [estado, setEstado] = useState('programada')
  const [vetFiltro, setVetFiltro] = useState('') // id del veterinario, o '' = todos
  const [fechaFiltro, setFechaFiltro] = useState('') // "AAAA-MM-DD", o '' = todos los días
  const [busqueda, setBusqueda] = useState('')
  const cajaBusqueda = useRef(null)

  // Las citas llegan junto con los filtros para los que se pidieron. Así,
  // al cambiar un filtro se sabe que la lista vieja ya no sirve (cargando).
  const clave = `${estado}|${vetFiltro}|${fechaFiltro}`
  const [citas, setCitas] = useState({ clave: '', lista: [] })
  const [mensajeError, setMensajeError] = useState('')
  const cargando = citas.clave !== clave && !mensajeError

  // Mascotas y veterinarios (para el selector, los filtros y el formulario)
  const [catalogos, setCatalogos] = useState({ mascotas: [], veterinarios: [] })

  const [formulario, setFormulario] = useState(null) // { cita } cuando está abierto
  const [perfilId, setPerfilId] = useState(null) // la cita cuya ficha está abierta
  const [porCancelar, setPorCancelar] = useState(null) // la cita que se va a cancelar (confirmación)
  const [procesando, setProcesando] = useState(false)

  // Para ignorar respuestas viejas si se cambian los filtros muy rápido
  const ultimaPeticion = useRef(0)

  // Pide las citas al servidor, con los filtros elegidos
  const cargar = useCallback(async () => {
    const numero = ++ultimaPeticion.current
    const parametros = new URLSearchParams({ estado })
    if (vetFiltro) parametros.set('veterinario_id', vetFiltro)
    if (fechaFiltro) parametros.set('fecha', fechaFiltro)

    try {
      const { ok, datos } = await api(`/api/citas?${parametros}`)
      if (numero !== ultimaPeticion.current) return // llegó tarde: ya hay otra petición más nueva
      if (ok) {
        setMensajeError('')
        setCitas({ clave: `${estado}|${vetFiltro}|${fechaFiltro}`, lista: datos })
      } else {
        setMensajeError(datos.mensaje || 'No se pudo cargar las citas')
      }
    } catch (error) {
      if (numero === ultimaPeticion.current) setMensajeError('No se pudo conectar con el servidor')
    }
  }, [estado, vetFiltro, fechaFiltro])

  // Carga las citas al abrir la pantalla y cada vez que cambia un filtro
  useEffect(() => {
    cargar()
  }, [cargar])

  // Al abrir la pantalla, carga también las mascotas y los veterinarios
  useEffect(() => {
    async function cargarCatalogos() {
      try {
        const [mascotas, veterinarios] = await Promise.all([api('/api/mascotas'), api('/api/veterinarios')])
        setCatalogos({
          mascotas: mascotas.ok ? mascotas.datos : [],
          veterinarios: veterinarios.ok ? veterinarios.datos : [],
        })
      } catch (error) {
        // Si falla, el formulario y los filtros mostrarán las listas vacías
      }
    }
    cargarCatalogos()
  }, [])

  // Se llama cuando el formulario guardó bien: cierra la ventana, avisa y
  // refresca la lista para que aparezca el cambio
  function alGuardar(mensaje) {
    setFormulario(null)
    mostrarAviso(mensaje)
    cargar()
  }

  // Cancela o marca como atendida una cita
  async function cambiarEstado(cita, nuevoEstado) {
    setProcesando(true)
    try {
      const { ok, datos } = await api(`/api/citas/${cita.id}/estado`, {
        method: 'PATCH',
        body: { estado: nuevoEstado },
      })
      mostrarAviso(datos.mensaje || (ok ? 'Cita actualizada' : 'No se pudo actualizar la cita'))
      if (ok) setPerfilId(null)
      cargar()
    } catch (error) {
      mostrarAviso('No se pudo conectar con el servidor')
    } finally {
      setProcesando(false)
    }
  }

  // Tras confirmar en la ventanita, se cancela de verdad
  async function confirmarCancelar() {
    const cita = porCancelar
    setPorCancelar(null)
    await cambiarEstado(cita, 'cancelada')
  }

  // ---------- Datos para dibujar la pantalla ----------
  const lista = citas.clave === clave ? citas.lista : []
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean)
  const resultados = lista.filter((c) => coincide(c, palabras))

  const veterinarioFiltrado = vetFiltro ? catalogos.veterinarios.find((v) => String(v.id) === vetFiltro) : null

  // "Mi agenda": si el correo de la sesión es el de un veterinario activo
  const sesion = leerSesion()
  const miVeterinario = sesion
    ? catalogos.veterinarios.find(
        (v) => v.activo && v.correo && v.correo.toLowerCase() === String(sesion.correo).toLowerCase()
      )
    : null

  // Las programadas van de la más próxima a la más lejana; las atendidas y
  // las canceladas, de la más reciente a la más antigua
  const ordenadas = estado === 'programada' ? resultados : [...resultados].reverse()

  // Agrupa las citas por día para ponerle su título a cada grupo
  const grupos = []
  for (const c of ordenadas) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.fecha === c.fecha) ultimo.citas.push(c)
    else grupos.push({ fecha: c.fecha, citas: [c] })
  }

  // Qué mensaje se muestra cuando no hay tarjetas
  let mensaje = null
  if (cargando) {
    mensaje = 'Cargando citas...'
  } else if (mensajeError) {
    mensaje = mensajeError
  } else if (lista.length === 0) {
    // Estado vacío (HU-5): dice claramente qué no hay y para quién / qué día
    const quien = veterinarioFiltrado ? ` para ${veterinarioFiltrado.nombre_completo}` : ''
    const cuando = fechaFiltro ? ` ${fechaFiltro === fechaDeHoy() ? 'para hoy' : 'el ' + formatearFecha(fechaFiltro)}` : ''
    if (estado === 'programada') {
      mensaje =
        quien || cuando ? (
          <>
            No hay citas programadas{quien}
            {cuando}.
          </>
        ) : (
          <>
            Aún no hay citas programadas.
            <br />
            Toca «Nueva cita» para agendar la primera.
          </>
        )
    } else if (estado === 'completada') {
      mensaje = `No hay citas atendidas${quien}${cuando}.`
    } else {
      mensaje = `No hay citas canceladas${quien}${cuando}.`
    }
  } else if (resultados.length === 0) {
    mensaje = <>No encontramos citas que coincidan con «{busqueda.trim()}».</>
  }

  // La cita cuya ficha está abierta (se busca en la lista para que
  // siempre muestre los datos más recientes)
  const citaPerfil = perfilId !== null ? lista.find((c) => c.id === perfilId) : null

  return (
    <>
      <main className="contenido">
        <header className="encabezado-pagina">
          <h1>Citas</h1>
          <p>
            {veterinarioFiltrado
              ? `Agenda de ${veterinarioFiltrado.nombre_completo}`
              : 'Organiza las consultas de tus pacientes'}
          </p>
        </header>

        {/* Botón para agendar una cita nueva */}
        <div className="barra-acciones">
          <button type="button" className="btn btn-oscuro" onClick={() => setFormulario({ cita: null })}>
            + Nueva cita
          </button>
        </div>

        {/* Panel con las pestañas, el buscador y los filtros de la agenda */}
        <section className="tarjeta-app" aria-label="Búsqueda y agenda">
          <div className="pestanas" role="tablist">
            {PESTANAS.map((p) => (
              <button
                key={p.estado}
                type="button"
                role="tab"
                aria-selected={estado === p.estado}
                className={estado === p.estado ? 'activa' : undefined}
                onClick={() => setEstado(p.estado)}
              >
                {p.texto}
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
              placeholder="Buscar por mascota, propietario, veterinario, motivo o fecha..."
              autoComplete="off"
              aria-label="Buscar citas"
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

          {/* AGENDA: veterinario y día */}
          <div className="fila-campos filtros-citas">
            <div className="campo">
              <label htmlFor="filtro-veterinario">Veterinario</label>
              <select id="filtro-veterinario" value={vetFiltro} onChange={(e) => setVetFiltro(e.target.value)}>
                <option value="">Todos los veterinarios</option>
                {catalogos.veterinarios.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nombre_completo}
                    {v.activo ? '' : ' (inhabilitado)'}
                  </option>
                ))}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="filtro-fecha">Día</label>
              <input
                id="filtro-fecha"
                type="date"
                value={fechaFiltro}
                onChange={(e) => setFechaFiltro(e.target.value)}
              />
            </div>
          </div>

          {/* Atajos para no tener que escribir la fecha ni buscar al veterinario */}
          <div className="atajos-citas">
            <button
              type="button"
              className={'btn btn-chico ' + (fechaFiltro === fechaDeHoy() ? 'btn-principal' : 'btn-secundario')}
              onClick={() => setFechaFiltro(fechaDeHoy())}
            >
              Hoy
            </button>
            <button
              type="button"
              className={'btn btn-chico ' + (fechaFiltro === fechaDeManana() ? 'btn-principal' : 'btn-secundario')}
              onClick={() => setFechaFiltro(fechaDeManana())}
            >
              Mañana
            </button>
            <button
              type="button"
              className={'btn btn-chico ' + (fechaFiltro === '' ? 'btn-principal' : 'btn-secundario')}
              onClick={() => setFechaFiltro('')}
            >
              Todos los días
            </button>
            {miVeterinario && (
              <button
                type="button"
                className={
                  'btn btn-chico ' + (vetFiltro === String(miVeterinario.id) ? 'btn-principal' : 'btn-secundario')
                }
                onClick={() => setVetFiltro(vetFiltro === String(miVeterinario.id) ? '' : String(miVeterinario.id))}
              >
                Mi agenda
              </button>
            )}
          </div>

          {/* Con una búsqueda activa, muestra cuántos resultados hay */}
          {palabras.length > 0 && !cargando && lista.length > 0 && (
            <p className="contador">
              Mostrando {resultados.length} de {lista.length}
            </p>
          )}
        </section>

        {/* Las citas agrupadas por día, o un mensaje cuando no hay nada que mostrar */}
        {mensaje ? (
          <section className="tarjeta-app">
            <div className="vacio">{mensaje}</div>
          </section>
        ) : (
          grupos.map((grupo) => {
            const [, mes, dia] = grupo.fecha.split('-')
            return (
              <section key={grupo.fecha} aria-label={etiquetaDia(grupo.fecha)}>
                <h2 className="grupo-fecha">
                  {etiquetaDia(grupo.fecha)}
                  <small>
                    {grupo.citas.length} {grupo.citas.length === 1 ? 'cita' : 'citas'}
                  </small>
                </h2>
                <div className="rejilla-fichas">
                  {grupo.citas.map((c) => (
                    <FichaCompacta
                      key={c.id}
                      apagada={c.estado === 'cancelada'}
                      avatar={
                        <div className="fecha-bloque" aria-hidden="true">
                          <span>{Number(dia)}</span>
                          <small>{MESES_CORTOS[Number(mes) - 1]}</small>
                        </div>
                      }
                      titulo={c.mascota.nombre}
                      subtitulo={c.motivo_consulta || 'Sin motivo indicado'}
                      linea={c.veterinario.nombre_completo}
                      iconoLinea="persona"
                      etiquetas={
                        <>
                          <Chip color="azul" icono="reloj">
                            {c.hora}
                          </Chip>
                          <ChipEstado c={c} />
                        </>
                      }
                      onAbrir={() => setPerfilId(c.id)}
                    />
                  ))}
                </div>
              </section>
            )
          })
        )}
      </main>

      {/* Las ventanas van FUERA de <main> para que queden por encima del menú */}
      {formulario && (
        <FormularioCita
          cita={formulario.cita}
          mascotas={catalogos.mascotas}
          veterinarios={catalogos.veterinarios}
          veterinarioInicial={vetFiltro}
          fechaInicial={fechaFiltro && fechaFiltro >= fechaDeHoy() ? fechaFiltro : ''}
          onCerrar={() => setFormulario(null)}
          onGuardado={alGuardar}
        />
      )}

      {citaPerfil && !porCancelar && (
        <Ventana titulo="Cita" onCerrar={() => setPerfilId(null)}>
          <PerfilCita
            c={citaPerfil}
            procesando={procesando}
            onCerrar={() => setPerfilId(null)}
            onEditar={() => {
              setPerfilId(null)
              setFormulario({ cita: citaPerfil })
            }}
            onCancelar={() => setPorCancelar(citaPerfil)}
            onAtendida={() => cambiarEstado(citaPerfil, 'completada')}
          />
        </Ventana>
      )}

      {porCancelar && (
        <Ventana titulo="Cancelar cita" onCerrar={() => setPorCancelar(null)}>
          <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--gris)' }}>
            ¿Quieres cancelar la cita de {porCancelar.mascota.nombre} del {formatearFecha(porCancelar.fecha)} a las{' '}
            {porCancelar.hora}? La cita se conserva en la pestaña Canceladas y el horario queda libre para agendar
            otra cita en su lugar.
          </p>
          <div className="modal-botones">
            <button type="button" className="btn btn-secundario" onClick={() => setPorCancelar(null)}>
              Volver
            </button>
            <button type="button" className="btn btn-peligro" onClick={confirmarCancelar}>
              Cancelar cita
            </button>
          </div>
        </Ventana>
      )}
    </>
  )
}
