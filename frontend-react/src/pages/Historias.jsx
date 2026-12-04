// =====================================================================
// VetConnect (React) - Pantalla de historias clínicas (HU-4)
// Archivo: frontend-react/src/pages/Historias.jsx
//
// Qué hace este archivo:
// Es la pantalla de las historias clínicas. Cada atención que hace un
// veterinario queda como UNA entrada nueva; las entradas nunca se editan
// ni se borran, solo se agregan nuevas.
//   - Ver las entradas en tarjetas pequeñas (la más reciente primero) y
//     tocar una para ver su ficha completa
//   - Buscar por mascota, propietario, motivo, diagnóstico, veterinario,
//     medicamentos o fecha
//   - Registrar una entrada nueva: mascota, veterinario (solo activos),
//     fecha, motivo, peso, diagnóstico, tratamiento, medicamentos
//     recetados y observaciones. Los medicamentos se eligen SOLO del
//     inventario (con la cantidad, la dosis y la duración) y, al guardar,
//     se descuentan del inventario al instante (HU-8).
//   - Ver el historial completo de UNA mascota: se llega desde su ficha en
//     la pantalla de Mascotas (dirección /historias?mascota=5). En ese modo,
//     la mascota ya viene elegida al registrar una entrada.
//
// Se conecta a las rutas /api/historias del servidor. El menú, la barra
// inferior y el aviso flotante los pone el Layout.
// =====================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '../api.js'
import { normalizar } from '../utils.js'
import { useAviso } from '../components/Layout.jsx'
import Ventana from '../components/Ventana.jsx'
import SelectorMascota from '../components/SelectorMascota.jsx'
import { Avatar, Chip, Dato, FichaCompacta, Perfil } from '../components/Ficha.jsx'

// ---------------------------------------------------------------------
// FUNCIONES DE AYUDA PARA MOSTRAR LOS DATOS
// ---------------------------------------------------------------------
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function capitalizar(texto) {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : ''
}

// Convierte "2026-03-15" en "15/03/2026"
function formatearFecha(texto) {
  const [anio, mes, dia] = texto.split('-')
  return `${dia}/${mes}/${anio}`
}

// La fecha de hoy como "AAAA-MM-DD"
function fechaDeHoy() {
  const hoy = new Date()
  const mes = String(hoy.getMonth() + 1).padStart(2, '0')
  const dia = String(hoy.getDate()).padStart(2, '0')
  return `${hoy.getFullYear()}-${mes}-${dia}`
}

// Dice si una entrada coincide con lo que se escribió en el buscador.
// Revisa la mascota, su propietario, el motivo, el diagnóstico, el
// tratamiento, las observaciones, el veterinario, los medicamentos y la
// fecha (escrita como 15/03/2026). Si se escriben varias palabras, deben
// aparecer todas.
function coincide(h, palabras) {
  if (palabras.length === 0) return true
  const texto = normalizar(
    [
      h.mascota.nombre,
      h.mascota.propietario,
      h.motivo_consulta,
      h.diagnostico,
      h.tratamiento,
      h.observaciones,
      h.veterinario.nombre_completo,
      formatearFecha(h.fecha_atencion),
      ...h.medicamentos.map((med) => med.nombre),
    ].join(' ')
  )
  return palabras.every((palabra) => texto.includes(palabra))
}

// Lo que se lee en la lista de medicamentos del inventario:
// "Amoxicilina 500 mg · 15 tabletas disp." (y VENCIDO si ya pasó su fecha)
function etiquetaMedicamento(m) {
  const unidad = m.unidad_medida ? ` ${m.unidad_medida}` : ''
  const vencido = m.fecha_vencimiento && m.fecha_vencimiento < fechaDeHoy() ? ' · VENCIDO' : ''
  return `${m.nombre} · ${m.cantidad_disponible}${unidad} disp.${vencido}`
}

// ---------------------------------------------------------------------
// FORMULARIO DE UNA ENTRADA NUEVA
//   mascotas     -> todas las mascotas (para el selector)
//   veterinarios -> solo los veterinarios ACTIVOS
//   mascotaFija  -> si viene, la mascota ya está elegida y no se puede cambiar
//   onCerrar     -> cierra la ventana sin guardar
//   onGuardado   -> se llama cuando el servidor guardó bien (recibe el mensaje)
// ---------------------------------------------------------------------
function FormularioHistoria({ mascotas, veterinarios, mascotaFija, onCerrar, onGuardado }) {
  // Cada fila de medicamento necesita una "clave" única para que React sepa
  // cuál es cuál al agregar o quitar filas.
  const contadorFilas = useRef(0)
  const nuevaFila = () => ({ clave: contadorFilas.current++, medicamento_id: '', cantidad: '', dosis: '', duracion: '' })

  // Lo que hay escrito en cada campo. La fecha empieza en hoy; y si hay un
  // solo veterinario activo, ya viene elegido.
  const [valores, setValores] = useState({
    mascota_id: mascotaFija ? mascotaFija.id : null,
    veterinario_id: veterinarios.length === 1 ? String(veterinarios[0].id) : '',
    fecha_atencion: fechaDeHoy(),
    motivo_consulta: '',
    peso_actual_kg: '',
    diagnostico: '',
    tratamiento: '',
    observaciones: '',
  })
  const [filas, setFilas] = useState(() => [nuevaFila()])
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  // Los medicamentos del inventario que se pueden recetar (los disponibles).
  // Se piden al abrir el formulario para que las existencias estén al día.
  const [inventario, setInventario] = useState({ estado: 'cargando', lista: [], mensaje: '' })
  useEffect(() => {
    let sigueAbierta = true // evita actualizar la pantalla si ya se cerró el formulario

    async function cargarInventario() {
      try {
        const { ok, datos } = await api('/api/medicamentos')
        if (!sigueAbierta) return
        if (ok) {
          setInventario({ estado: 'listo', lista: datos.filter((m) => m.estado === 'disponible'), mensaje: '' })
        } else {
          setInventario({ estado: 'error', lista: [], mensaje: datos.mensaje || 'No se pudo cargar el inventario' })
        }
      } catch {
        if (sigueAbierta) setInventario({ estado: 'error', lista: [], mensaje: 'No se pudo conectar con el servidor' })
      }
    }
    cargarInventario()

    return () => {
      sigueAbierta = false
    }
  }, [])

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

  // Al elegir un medicamento del inventario, la cantidad empieza en 1
  // (si todavía no se había escrito otra)
  function elegirMedicamento(clave, id) {
    setFilas((anteriores) =>
      anteriores.map((f) =>
        f.clave === clave ? { ...f, medicamento_id: id, cantidad: id && !f.cantidad ? '1' : f.cantidad } : f
      )
    )
  }

  function cambiarFila(clave, campo, valor) {
    setFilas((anteriores) => anteriores.map((f) => (f.clave === clave ? { ...f, [campo]: valor } : f)))
  }
  const quitarFila = (clave) => setFilas((anteriores) => anteriores.filter((f) => f.clave !== clave))
  const agregarFila = () => setFilas((anteriores) => [...anteriores, nuevaFila()])

  // Al enviar el formulario: manda los datos al servidor. Las filas de
  // medicamento completamente vacías las ignora el servidor. Al guardar, el
  // servidor descuenta del inventario las unidades de cada medicamento.
  async function enviar(evento) {
    evento.preventDefault() // evita que la página se recargue
    setError('')
    setGuardando(true)

    const cuerpo = {
      ...valores,
      medicamentos: filas.map(({ medicamento_id, cantidad, dosis, duracion }) => ({
        medicamento_id,
        cantidad,
        dosis,
        duracion,
      })),
    }

    try {
      const { ok, datos } = await api('/api/historias', { method: 'POST', body: cuerpo })
      if (ok) {
        onGuardado(datos.mensaje)
      } else {
        // Muestra el mensaje del servidor (por ejemplo, qué campo falta)
        setError(datos.mensaje || 'No se pudo guardar la historia clínica')
      }
    } catch (e) {
      setError('No se pudo conectar con el servidor')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Ventana titulo="Nueva historia clínica" onCerrar={onCerrar}>
      {error && (
        <div className="mensaje error" role="alert" ref={cajaError}>
          {error}
        </div>
      )}

      {/* "noValidate" apaga los avisos del navegador para que se vean
          los mensajes en español que manda nuestro servidor */}
      <form onSubmit={enviar} noValidate>
        {/* ---------- MASCOTA Y VETERINARIO ---------- */}
        <div className="campo">
          <label htmlFor="hc-mascota">Mascota *</label>
          <SelectorMascota
            id="hc-mascota"
            mascotas={mascotas}
            valor={valores.mascota_id}
            bloqueado={Boolean(mascotaFija)}
            onCambio={(id) => setValores((anterior) => ({ ...anterior, mascota_id: id }))}
          />
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="hc-veterinario">Veterinario que atendió *</label>
            <select
              id="hc-veterinario"
              value={valores.veterinario_id}
              onChange={cambiar('veterinario_id')}
              disabled={veterinarios.length === 0}
            >
              <option value="">{veterinarios.length === 0 ? 'No hay veterinarios activos' : 'Selecciona...'}</option>
              {veterinarios.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nombre_completo} · {v.especialidad}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="hc-fecha">Fecha de atención *</label>
            <input
              id="hc-fecha"
              type="date"
              max={fechaDeHoy()}
              value={valores.fecha_atencion}
              onChange={cambiar('fecha_atencion')}
            />
          </div>
        </div>

        {/* ---------- LA ATENCIÓN ---------- */}
        <p className="titulo-tarjeta">La atención</p>

        <div className="campo">
          <label htmlFor="hc-motivo">Motivo de consulta *</label>
          <textarea
            id="hc-motivo"
            rows={2}
            placeholder="¿Por qué trajeron a la mascota?"
            value={valores.motivo_consulta}
            onChange={cambiar('motivo_consulta')}
          />
        </div>

        <div className="fila-campos">
          <div className="campo">
            <label htmlFor="hc-peso">Peso actual (kg)</label>
            <input
              id="hc-peso"
              type="number"
              min="0"
              step="0.1"
              inputMode="decimal"
              placeholder="Ej: 12.5"
              value={valores.peso_actual_kg}
              onChange={cambiar('peso_actual_kg')}
            />
          </div>
        </div>

        <div className="campo">
          <label htmlFor="hc-diagnostico">Diagnóstico *</label>
          <textarea
            id="hc-diagnostico"
            rows={3}
            placeholder="Diagnóstico del veterinario"
            value={valores.diagnostico}
            onChange={cambiar('diagnostico')}
          />
        </div>

        <div className="campo">
          <label htmlFor="hc-tratamiento">Tratamiento indicado</label>
          <textarea
            id="hc-tratamiento"
            rows={3}
            placeholder="Qué se debe hacer en casa, cuidados, dieta..."
            value={valores.tratamiento}
            onChange={cambiar('tratamiento')}
          />
        </div>

        {/* ---------- MEDICAMENTOS RECETADOS (solo los del inventario) ---------- */}
        <p className="titulo-tarjeta">Medicamentos recetados</p>
        <p className="contador" style={{ margin: '0 0 10px' }}>
          Solo se pueden elegir medicamentos del inventario. Al guardar la historia, se descuentan de las existencias.
        </p>
        {inventario.estado === 'cargando' && <p className="contador">Cargando inventario...</p>}
        {inventario.estado === 'error' && (
          <div className="mensaje error" role="alert">
            {inventario.mensaje}
          </div>
        )}
        {inventario.estado === 'listo' && inventario.lista.length === 0 && (
          <p className="contador">No hay medicamentos disponibles en el inventario en este momento.</p>
        )}
        {filas.map((fila) => {
          // El medicamento elegido en esta fila (para limitar la cantidad a lo que hay)
          const elegido = inventario.lista.find((m) => String(m.id) === fila.medicamento_id)
          return (
            <div className="fila-medicamento del-inventario" key={fila.clave}>
              <select
                aria-label="Medicamento del inventario"
                value={fila.medicamento_id}
                onChange={(e) => elegirMedicamento(fila.clave, e.target.value)}
                disabled={inventario.lista.length === 0}
              >
                <option value="">{inventario.lista.length === 0 ? 'Sin medicamentos disponibles' : 'Medicamento...'}</option>
                {inventario.lista.map((m) => (
                  <option
                    key={m.id}
                    value={m.id}
                    // un medicamento que ya está en otra fila no se puede repetir
                    disabled={String(m.id) !== fila.medicamento_id && filas.some((f) => f.medicamento_id === String(m.id))}
                  >
                    {etiquetaMedicamento(m)}
                  </option>
                ))}
              </select>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max={elegido ? elegido.cantidad_disponible : undefined}
                step="1"
                aria-label="Cantidad a descontar del inventario"
                placeholder="Cant."
                autoComplete="off"
                value={fila.cantidad}
                onChange={(e) => cambiarFila(fila.clave, 'cantidad', e.target.value)}
              />
              <input
                type="text"
                aria-label="Dosis"
                placeholder="Dosis"
                autoComplete="off"
                value={fila.dosis}
                onChange={(e) => cambiarFila(fila.clave, 'dosis', e.target.value)}
              />
              <input
                type="text"
                aria-label="Duración"
                placeholder="Duración"
                autoComplete="off"
                value={fila.duracion}
                onChange={(e) => cambiarFila(fila.clave, 'duracion', e.target.value)}
              />
              <button type="button" className="btn btn-peligro btn-chico" onClick={() => quitarFila(fila.clave)}>
                Quitar
              </button>
            </div>
          )
        })}
        <button type="button" className="btn btn-secundario btn-chico" onClick={agregarFila}>
          + Agregar medicamento
        </button>

        {/* ---------- OBSERVACIONES ---------- */}
        <div className="campo" style={{ marginTop: 18 }}>
          <label htmlFor="hc-observaciones">Observaciones adicionales</label>
          <textarea
            id="hc-observaciones"
            rows={2}
            placeholder="Cualquier otro detalle importante"
            value={valores.observaciones}
            onChange={cambiar('observaciones')}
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
// FICHA COMPLETA DE UNA ENTRADA (dentro de una ventana)
// Todos los datos de la atención: veterinario, peso, motivo, diagnóstico,
// tratamiento, medicamentos y observaciones.
//   alVerHistorial -> si viene, muestra el botón "Ver historial de ..."
// ---------------------------------------------------------------------
function PerfilHistoria({ h, onCerrar, alVerHistorial }) {
  return (
    <Perfil
      avatar={<Avatar foto={h.mascota.foto} nombre={h.mascota.nombre} tipo="mascota" grande ampliable />}
      titulo={h.mascota.nombre}
      subtitulo={`${capitalizar(h.mascota.especie)} · Propietario: ${h.mascota.propietario}`}
      etiquetas={
        <Chip color="azul" icono="calendario">
          {formatearFecha(h.fecha_atencion)}
        </Chip>
      }
      acciones={
        <>
          <button type="button" className="btn btn-secundario" onClick={onCerrar}>
            Cerrar
          </button>
          {alVerHistorial && (
            <button type="button" className="btn btn-principal" onClick={alVerHistorial}>
              Ver historial de {h.mascota.nombre}
            </button>
          )}
        </>
      }
    >
      <Dato icono="persona" etiqueta="Atendió">
        {h.veterinario.nombre_completo}
        <small className="dato-nota">{h.veterinario.especialidad}</small>
      </Dato>

      {h.peso_actual_kg && (
        <Dato icono="peso" etiqueta="Peso ese día">
          {h.peso_actual_kg} kg
        </Dato>
      )}

      <Dato icono="documento" etiqueta="Motivo de consulta" ancho>
        <span className="texto-largo">{h.motivo_consulta}</span>
      </Dato>

      <Dato icono="documento" etiqueta="Diagnóstico" ancho>
        <span className="texto-largo">{h.diagnostico}</span>
      </Dato>

      {h.tratamiento && (
        <Dato icono="documento" etiqueta="Tratamiento indicado" ancho>
          <span className="texto-largo">{h.tratamiento}</span>
        </Dato>
      )}

      {h.medicamentos.length > 0 && (
        <Dato icono="pastilla" etiqueta="Medicamentos recetados" ancho>
          <div className="medicamentos-lista">
            {h.medicamentos.map((med) => (
              <div className="medicamento-item" key={med.id}>
                <strong>{med.nombre}</strong>
                <span>
                  {med.cantidad ? `Cantidad: ${med.cantidad} · ` : ''}
                  {med.dosis} · {med.duracion}
                </span>
              </div>
            ))}
          </div>
        </Dato>
      )}

      {h.observaciones && (
        <Dato icono="documento" etiqueta="Observaciones" ancho>
          <span className="texto-largo">{h.observaciones}</span>
        </Dato>
      )}
    </Perfil>
  )
}

// ---------------------------------------------------------------------
// PANTALLA DE HISTORIAS CLÍNICAS
// ---------------------------------------------------------------------
export default function Historias() {
  const mostrarAviso = useAviso() // el aviso flotante, que viene del Layout

  // Si la dirección trae ?mascota=5, se muestra solo el historial de esa mascota
  const [parametros, setParametros] = useSearchParams()
  const mascotaId = Number(parametros.get('mascota')) || null

  // Las entradas llegan junto con la mascota para la que se pidieron. Así,
  // al cambiar de mascota se sabe que la lista vieja ya no sirve (cargando).
  const [entradas, setEntradas] = useState({ para: undefined, lista: [] })
  const [mensajeError, setMensajeError] = useState('')
  const cargando = entradas.para !== mascotaId && !mensajeError

  // Mascotas y veterinarios activos (para el selector y la lista del formulario)
  const [catalogos, setCatalogos] = useState({ mascotas: [], veterinarios: [] })

  const [busqueda, setBusqueda] = useState('') // lo que hay escrito en el buscador
  const cajaBusqueda = useRef(null)
  const [formulario, setFormulario] = useState(false) // ¿está abierto el formulario?
  const [perfilId, setPerfilId] = useState(null) // la entrada cuya ficha está abierta

  // Pide las entradas al servidor (todas, o las de la mascota elegida)
  const cargar = useCallback(async () => {
    try {
      const url = mascotaId ? `/api/historias?mascota_id=${mascotaId}` : '/api/historias'
      const { ok, datos } = await api(url)
      if (ok) {
        setMensajeError('')
        setEntradas({ para: mascotaId, lista: datos })
      } else {
        setMensajeError(datos.mensaje || 'No se pudo cargar las historias clínicas')
      }
    } catch (error) {
      setMensajeError('No se pudo conectar con el servidor')
    }
  }, [mascotaId])

  // Carga las entradas al abrir la pantalla y cada vez que cambia la mascota
  useEffect(() => {
    cargar()
  }, [cargar])

  // Al abrir la pantalla, carga también las mascotas y los veterinarios activos
  useEffect(() => {
    async function cargarCatalogos() {
      try {
        const [mascotas, veterinarios] = await Promise.all([
          api('/api/mascotas'),
          api('/api/veterinarios?activos=true'),
        ])
        setCatalogos({
          mascotas: mascotas.ok ? mascotas.datos : [],
          veterinarios: veterinarios.ok ? veterinarios.datos : [],
        })
      } catch (error) {
        // Si falla, el formulario mostrará las listas vacías
      }
    }
    cargarCatalogos()
  }, [])

  // Se llama cuando el formulario guardó bien: cierra la ventana, avisa y
  // refresca la lista para que aparezca la entrada nueva
  function alGuardar(mensaje) {
    setFormulario(false)
    mostrarAviso(mensaje)
    cargar()
  }

  // ---------- Datos para dibujar la pantalla ----------
  const lista = entradas.para === mascotaId ? entradas.lista : []
  const mascotaFiltro = mascotaId ? catalogos.mascotas.find((m) => m.id === mascotaId) : null
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean)
  const resultados = lista.filter((h) => coincide(h, palabras))

  // Debajo del panel de búsqueda se muestran las tarjetas, o un mensaje si no hay nada
  let tarjetas = null
  let mensaje = null

  if (cargando) {
    mensaje = 'Cargando historias clínicas...'
  } else if (mensajeError) {
    mensaje = mensajeError
  } else if (lista.length === 0) {
    // Todavía no hay ninguna: invita a registrar la primera
    mensaje = mascotaId ? (
      <>
        {mascotaFiltro ? mascotaFiltro.nombre : 'Esta mascota'} todavía no tiene entradas en su historia clínica.
        <br />
        Toca «Nueva historia clínica» para agregar la primera.
      </>
    ) : (
      <>
        Aún no hay historias clínicas registradas.
        <br />
        Toca «Nueva historia clínica» para registrar la primera.
      </>
    )
  } else if (resultados.length === 0) {
    mensaje = <>No encontramos entradas que coincidan con «{busqueda.trim()}».</>
  } else {
    tarjetas = resultados.map((h) => {
      const [, mes, dia] = h.fecha_atencion.split('-')
      const chips = (
        <>
          <Chip color="azul" icono="calendario">
            {formatearFecha(h.fecha_atencion)}
          </Chip>
          {h.medicamentos.length > 0 && (
            <Chip icono="pastilla">
              {h.medicamentos.length} {h.medicamentos.length === 1 ? 'medicamento' : 'medicamentos'}
            </Chip>
          )}
        </>
      )

      // En el historial de una mascota, todas las tarjetas serían de la misma
      // mascota; por eso ahí se muestra el día en vez de su foto, y el
      // diagnóstico como título.
      return mascotaId ? (
        <FichaCompacta
          key={h.id}
          avatar={
            <div className="fecha-bloque" aria-hidden="true">
              <span>{Number(dia)}</span>
              <small>{MESES_CORTOS[Number(mes) - 1]}</small>
            </div>
          }
          titulo={h.diagnostico}
          subtitulo={h.motivo_consulta}
          linea={h.veterinario.nombre_completo}
          iconoLinea="persona"
          etiquetas={chips}
          onAbrir={() => setPerfilId(h.id)}
        />
      ) : (
        <FichaCompacta
          key={h.id}
          avatar={<Avatar foto={h.mascota.foto} nombre={h.mascota.nombre} tipo="mascota" ampliable />}
          titulo={h.mascota.nombre}
          subtitulo={h.diagnostico}
          linea={h.veterinario.nombre_completo}
          iconoLinea="persona"
          etiquetas={chips}
          onAbrir={() => setPerfilId(h.id)}
        />
      )
    })
  }

  // La entrada cuya ficha está abierta (se busca en la lista para que
  // siempre muestre los datos más recientes)
  const entradaPerfil = perfilId !== null ? lista.find((h) => h.id === perfilId) : null

  return (
    <>
      <main className="contenido">
        <header className="encabezado-pagina">
          <h1>Historias clínicas</h1>
          <p>{mascotaId ? 'Historial de la mascota' : 'El registro de cada atención de tus pacientes'}</p>
        </header>

        {/* Con una mascota elegida, su tarjeta de presentación arriba */}
        {mascotaId && mascotaFiltro && (
          <section className="tarjeta-app encabezado-mascota">
            <Avatar foto={mascotaFiltro.foto} nombre={mascotaFiltro.nombre} tipo="mascota" grande ampliable />
            <div className="encabezado-mascota-datos">
              <h2>{mascotaFiltro.nombre}</h2>
              <p>
                {capitalizar(mascotaFiltro.especie)}
                {mascotaFiltro.raza ? ` · ${mascotaFiltro.raza}` : ''}
              </p>
              <p>Propietario: {mascotaFiltro.propietario.nombre_completo}</p>
              {!cargando && !mensajeError && (
                <p>
                  {lista.length} {lista.length === 1 ? 'entrada' : 'entradas'} en su historia
                </p>
              )}
            </div>
            <button type="button" className="btn btn-secundario btn-chico" onClick={() => setParametros({})}>
              Ver todas las historias
            </button>
          </section>
        )}

        {/* Botón para registrar una entrada nueva */}
        <div className="barra-acciones">
          <button type="button" className="btn btn-oscuro" onClick={() => setFormulario(true)}>
            + Nueva historia clínica
          </button>
        </div>

        {/* Panel con el buscador */}
        <section className="tarjeta-app" aria-label="Búsqueda">
          <div className="buscador">
            <svg className="icono" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={cajaBusqueda}
              type="search"
              placeholder="Buscar por mascota, diagnóstico, veterinario, medicamento o fecha..."
              autoComplete="off"
              aria-label="Buscar historias clínicas"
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
          {palabras.length > 0 && !cargando && lista.length > 0 && (
            <p className="contador">
              Mostrando {resultados.length} de {lista.length}
            </p>
          )}
        </section>

        {/* Las tarjetas, o un mensaje cuando no hay nada que mostrar */}
        {tarjetas ? (
          <div className="rejilla-fichas">{tarjetas}</div>
        ) : (
          <section className="tarjeta-app">
            <div className="vacio">{mensaje}</div>
          </section>
        )}
      </main>

      {/* Las ventanas van FUERA de <main> para que queden por encima del menú */}
      {formulario && (
        <FormularioHistoria
          mascotas={catalogos.mascotas}
          veterinarios={catalogos.veterinarios}
          mascotaFija={mascotaFiltro}
          onCerrar={() => setFormulario(false)}
          onGuardado={alGuardar}
        />
      )}

      {entradaPerfil && (
        <Ventana titulo="Historia clínica" onCerrar={() => setPerfilId(null)}>
          <PerfilHistoria
            h={entradaPerfil}
            onCerrar={() => setPerfilId(null)}
            alVerHistorial={
              mascotaId
                ? null
                : () => {
                    setPerfilId(null)
                    setParametros({ mascota: entradaPerfil.mascota.id })
                  }
            }
          />
        </Ventana>
      )}
    </>
  )
}
