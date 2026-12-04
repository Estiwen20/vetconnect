// =====================================================================
// VetConnect (React) - Pantalla de inicio de la app
// Archivo: frontend-react/src/pages/Inicio.jsx
//
// Qué hace este archivo:
// Es la primera pantalla a la que se llega después de iniciar sesión
// (dirección "/inicio"). Muestra el saludo con la fecha de hoy y cuatro
// tarjetas de resumen, sobre la portada de VetConnect, que queda como
// fondo de toda la pantalla.
//
// Las cuatro tarjetas muestran datos reales pedidos al servidor y son
// accesos directos: al tocarlas llevan a su sección.
//   - Mascotas registradas      -> total de mascotas
//   - Historias clínicas        -> total de entradas registradas
//   - Citas de hoy              -> citas programadas para hoy + la próxima
//   - Medicamentos en inventario-> medicamentos activos + cuántos agotados
// Cada tarjeta pide su dato por separado: si una falla, las demás se ven.
// Debajo de las tarjetas sale un panel rojo si hay recordatorios por atender.
//
// El menú, la barra inferior y el aviso flotante los pone el Layout.
// Los estilos de esta pantalla están en inicio.css.
// =====================================================================

import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api.js'
import { useAlertas } from '../components/Layout.jsx'
import { textoRecordatorios } from '../alertas.js'
import './inicio.css'

// ---------------------------------------------------------------------
// TARJETA DE RESUMEN (ACCESO DIRECTO)
// Un número grande con su descripción y un ícono de color. Toda la
// tarjeta es un enlace a su sección.
//   color    -> 'azul', 'morado', 'naranja' o 'rojo'
//   icono    -> el dibujo que va dentro del cuadrito de color
//   valor    -> el número (o "—" si todavía no hay dato)
//   etiqueta -> lo que significa el número
//   ruta     -> a dónde lleva al tocarla (por ejemplo '/citas')
//   detalle  -> línea pequeña con información importante (opcional)
//   alerta   -> true para pintar el detalle en rojo (algo requiere atención)
// ---------------------------------------------------------------------
function TarjetaResumen({ color, icono, valor, etiqueta, ruta, detalle, alerta }) {
  return (
    <Link to={ruta} className="resumen" aria-label={`${etiqueta}: ${valor}. Abrir sección`}>
      {/* El puntico se ve en celular y el cuadro con ícono en computador */}
      <span className={`punto c-${color}`} />
      <div className={`icono-caja c-${color}`}>{icono}</div>
      <div className="numero">{valor}</div>
      <div className="etiqueta">{etiqueta}</div>
      {detalle && <div className={'detalle' + (alerta ? ' detalle-alerta' : '')}>{detalle}</div>}
    </Link>
  )
}

// ---------------------------------------------------------------------
// FECHA DE HOY EN TEXTO "AAAA-MM-DD"
// Se arma con la fecha del equipo (no con UTC) para que a las 8 p. m. en
// Colombia no se pase al día siguiente.
// ---------------------------------------------------------------------
function hoyTexto() {
  const d = new Date()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

// Hora actual en texto "HH:MM" (para comparar con la hora de las citas)
function ahoraTexto() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// Convierte "15:30" en "3:30 p. m."
function horaBonita(hora24) {
  const [h, m] = hora24.split(':').map(Number)
  const sufijo = h >= 12 ? 'p. m.' : 'a. m.'
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${sufijo}`
}

// ---------------------------------------------------------------------
// PANTALLA DE INICIO
// ---------------------------------------------------------------------
export default function Inicio() {
  // Alertas de recordatorios (las calcula el Layout)
  const alertas = useAlertas()

  // Los datos del resumen. null = todavía no se sabe (se ve "—")
  const [resumen, setResumen] = useState({
    mascotas: null,
    historias: null,
    citasHoy: null, // lista de citas programadas para hoy
    medicamentos: null, // lista de medicamentos
  })

  // Al abrir la pantalla, pide los datos al servidor. Se piden los cuatro a
  // la vez (Promise.all) y, si alguno falla, los demás se muestran igual.
  useEffect(() => {
    let sigueAbierta = true // evita actualizar la pantalla si ya se salió de ella

    // Pide una lista al servidor y devuelve null si algo sale mal
    async function pedir(url) {
      try {
        const { ok, datos } = await api(url)
        return ok && Array.isArray(datos) ? datos : null
      } catch (error) {
        return null
      }
    }

    async function cargarResumen() {
      const [mascotas, historias, citas, medicamentos] = await Promise.all([
        pedir('/api/mascotas'),
        pedir('/api/historias'),
        pedir(`/api/citas?fecha=${hoyTexto()}&estado=programada`),
        pedir('/api/medicamentos'),
      ])
      if (!sigueAbierta) return
      setResumen({
        mascotas: mascotas ? mascotas.length : null,
        historias: historias ? historias.length : null,
        citasHoy: citas,
        medicamentos,
      })
    }
    cargarResumen()

    return () => {
      sigueAbierta = false
    }
  }, [])

  // ---- Datos calculados para las tarjetas ----

  // Citas de hoy: la próxima es la primera cuya hora todavía no ha pasado
  let detalleCitas = null
  if (resumen.citasHoy) {
    if (resumen.citasHoy.length === 0) {
      detalleCitas = 'Sin citas programadas'
    } else {
      const proxima = resumen.citasHoy.find((c) => c.hora >= ahoraTexto())
      detalleCitas = proxima
        ? `Próxima: ${horaBonita(proxima.hora)} · ${proxima.mascota.nombre}`
        : 'Ya pasó la hora de todas'
    }
  }

  // Inventario: se cuentan los medicamentos activos y los agotados
  let totalActivos = null
  let detalleInventario = null
  let hayAgotados = false
  if (resumen.medicamentos) {
    const activos = resumen.medicamentos.filter((m) => m.activo)
    const agotados = activos.filter((m) => m.estado === 'agotado').length
    totalActivos = activos.length
    hayAgotados = agotados > 0
    detalleInventario = hayAgotados
      ? `${agotados} ${agotados === 1 ? 'agotado' : 'agotados'}`
      : 'Todo con existencias'
  }

  // Fecha de hoy, por ejemplo "Sábado, 14 de noviembre"
  let fecha = new Date().toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  fecha = fecha.charAt(0).toUpperCase() + fecha.slice(1)

  return (
    <>
{/* Fondo de la app: la portada de VetConnect (solo adorno) */}
<div className="fondo-portada" aria-hidden="true" />
      <main className="contenido pagina-inicio">
        <header className="encabezado-pagina">
          <h1>Hola de nuevo</h1>
          <p>{fecha}</p>
        </header>

        <section className="rejilla-resumen" aria-label="Resumen de la veterinaria">
          <TarjetaResumen
            color="azul"
            valor={resumen.mascotas ?? '—'}
            etiqueta="Mascotas registradas"
            ruta="/mascotas"
            icono={
              <svg className="icono icono-relleno" viewBox="0 0 64 64">
                <use href="#huella" />
              </svg>
            }
          />
          <TarjetaResumen
            color="morado"
            valor={resumen.historias ?? '—'}
            etiqueta="Historias clínicas"
            ruta="/historias"
            icono={
              <svg className="icono" viewBox="0 0 24 24">
                <rect x="8" y="2" width="8" height="4" rx="1" />
                <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                <path d="M12 11h4M12 16h4M8 11h.01M8 16h.01" />
              </svg>
            }
          />
          <TarjetaResumen
            color="naranja"
            valor={resumen.citasHoy ? resumen.citasHoy.length : '—'}
            etiqueta="Citas de hoy"
            ruta="/citas"
            detalle={detalleCitas}
            icono={
              <svg className="icono" viewBox="0 0 24 24">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
              </svg>
            }
          />
          <TarjetaResumen
            color="rojo"
            valor={totalActivos ?? '—'}
            etiqueta="Medicamentos en inventario"
            ruta="/inventario"
            detalle={detalleInventario}
            alerta={hayAgotados}
            icono={
              <svg className="icono" viewBox="0 0 24 24">
                <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
                <path d="m8.5 8.5 7 7" />
              </svg>
            }
          />
        </section>

        {/* Alerta de recordatorios: solo aparece si hay algo que atender */}
        {alertas.recordatorios.total > 0 && (
          <Link to="/recordatorios" className="panel-alerta">
            <strong>Tienes recordatorios por atender</strong>
            <span>{textoRecordatorios(alertas.recordatorios)}. Toca para verlos.</span>
          </Link>
        )}

      </main>
    </>
  )
}
