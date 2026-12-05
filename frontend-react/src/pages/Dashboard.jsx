// =====================================================================
// VetConnect (React) - Pantalla del dashboard (HU-12)
// Archivo: frontend-react/src/pages/Dashboard.jsx
//
// Qué hace este archivo:
// Es el panel de estadísticas de la veterinaria. Usa solo los datos que
// ya maneja el sistema, y se calcula de nuevo cada vez que se abre:
//   - Un selector de mes (con flechas) para ver otros meses
//   - Cuatro cifras del mes: citas atendidas, programadas y canceladas,
//     e historias clínicas registradas
//   - Los medicamentos más recetados del mes (por unidades entregadas)
//   - Alertas del inventario: medicamentos agotados, vencidos y por vencer
//   - Los recordatorios pendientes (vacunas y controles), con los mismos
//     criterios del aviso del menú
//
// Se conecta a /api/dashboard (los números del mes y del inventario) y a
// /api/recordatorios (los recordatorios, que no dependen del mes). Cada
// parte se pide por separado: si una falla, la otra se sigue viendo.
// Los gráficos son barras hechas con CSS, sin librerías. Los estilos
// están en dashboard.css y el menú lo pone el Layout.
// =====================================================================

import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api.js'
import { DIAS_AVISO, alertasRecordatorios } from '../alertas.js'
import { Chip } from '../components/Ficha.jsx'
import './dashboard.css'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

// El mes de hoy como "AAAA-MM" (por ejemplo, "2026-12")
function mesDeHoy() {
  const hoy = new Date()
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`
}

// "2026-12" -> "Diciembre 2026"
function nombreMes(mes) {
  const [anio, numero] = mes.split('-')
  return `${MESES[Number(numero) - 1]} ${anio}`
}

// Suma (o resta) meses a un "AAAA-MM". Los años van de 2000 a 2100.
function sumarMeses(mes, cantidad) {
  const [anio, numero] = mes.split('-').map(Number)
  const total = anio * 12 + (numero - 1) + cantidad
  const nuevoAnio = Math.floor(total / 12)
  if (nuevoAnio < 2000 || nuevoAnio > 2100) return mes
  return `${nuevoAnio}-${String((total % 12) + 1).padStart(2, '0')}`
}

// "2026-03-15" -> "15/03/2026"
function formatearFecha(texto) {
  const [anio, mes, dia] = texto.split('-')
  return `${dia}/${mes}/${anio}`
}

// "1 día" o "3 días" según el número
function dias(n) {
  return `${n} ${n === 1 ? 'día' : 'días'}`
}

// Las unidades de un medicamento del ranking: "12 tabletas" (o solo "12")
function textoUnidades(med) {
  return med.unidad_medida ? `${med.unidades} ${med.unidad_medida}` : String(med.unidades)
}

// Cuánto falta (o cuánto pasó) para que venza un medicamento
function textoVencimiento(restantes) {
  if (restantes < 0) return { color: 'rojo', texto: `Vencido hace ${dias(-restantes)}` }
  if (restantes === 0) return { color: 'rojo', texto: 'Vence hoy' }
  return { color: 'naranja', texto: `Vence en ${dias(restantes)}` }
}

// Cuánto falta (o cuánto pasó) para la fecha de un recordatorio
function textoRecordatorio(restantes) {
  if (restantes < 0) return { color: 'rojo', texto: `Vencido hace ${dias(-restantes)}` }
  if (restantes === 0) return { color: 'naranja', texto: 'Es hoy' }
  if (restantes <= DIAS_AVISO) return { color: 'naranja', texto: `Falta ${dias(restantes)}` }
  return { color: 'gris', texto: `Faltan ${dias(restantes)}` }
}

// Una cifra grande con su título (las cuatro de arriba)
function Cifra({ valor, etiqueta }) {
  return (
    <div className="dash-cifra">
      <div className="numero">{valor}</div>
      <div className="etiqueta">{etiqueta}</div>
    </div>
  )
}

export default function Dashboard() {
  // ---------- Los números del mes y del inventario ----------
  const [mesPedido, setMesPedido] = useState(mesDeHoy) // el mes que se está viendo
  const [intento, setIntento] = useState(0) // sube cuando se toca "Reintentar"
  // "para" dice de qué mes es la respuesta guardada: si es distinto del mes
  // pedido, es porque todavía está cargando el nuevo
  const [respuesta, setRespuesta] = useState({ para: null, datos: null, error: '' })
  const cargando = respuesta.para !== mesPedido

  useEffect(() => {
    let sigueAbierta = true // evita actualizar la pantalla si ya se salió de ella

    async function cargar() {
      let nueva
      try {
        const { ok, datos } = await api(`/api/dashboard?mes=${mesPedido}`)
        nueva = ok
          ? { para: mesPedido, datos, error: '' }
          : { para: mesPedido, datos: null, error: datos.mensaje || 'No se pudo cargar el dashboard' }
      } catch {
        nueva = { para: mesPedido, datos: null, error: 'No se pudo conectar con el servidor' }
      }
      if (sigueAbierta) setRespuesta(nueva)
    }
    cargar()

    return () => {
      sigueAbierta = false
    }
  }, [mesPedido, intento])

  // ---------- Los recordatorios (no dependen del mes) ----------
  const [recordatorios, setRecordatorios] = useState({ estado: 'cargando', lista: [], mensaje: '' })

  useEffect(() => {
    let sigueAbierta = true

    async function cargarRecordatorios() {
      let nueva
      try {
        const { ok, datos } = await api('/api/recordatorios')
        nueva = ok
          ? { estado: 'listo', lista: datos, mensaje: '' }
          : { estado: 'error', lista: [], mensaje: datos.mensaje || 'No se pudieron cargar los recordatorios' }
      } catch {
        nueva = { estado: 'error', lista: [], mensaje: 'No se pudo conectar con el servidor' }
      }
      if (sigueAbierta) setRecordatorios(nueva)
    }
    cargarRecordatorios()

    return () => {
      sigueAbierta = false
    }
  }, [])

  // ---------- Datos listos para dibujar ----------
  const datos = respuesta.datos
  const ranking = datos?.medicamentos_mas_recetados ?? []
  const maximo = ranking.length > 0 ? ranking[0].unidades : 1 // el primero es el que más tiene
  const inv = datos?.inventario
  const hayAlertas = inv ? inv.agotados + inv.vencidos + inv.por_vencer > 0 : false

  // Recordatorios pendientes, los más urgentes primero (la fecha en texto AAAA-MM-DD se ordena bien)
  const pendientes = recordatorios.lista
    .filter((r) => r.estado === 'pendiente')
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
  const alertas = alertasRecordatorios(recordatorios.lista)

  return (
    <main className="contenido pagina-dashboard">
      <header className="encabezado-pagina">
        <h1>Dashboard</h1>
        <p>Resumen del mes con los datos registrados en VetConnect</p>
      </header>

      {/* Selector de mes: flechas para ir al anterior o al siguiente */}
      <section className="tarjeta-app selector-mes" aria-label="Mes que se está viendo">
        <button
          type="button"
          className="btn btn-secundario btn-chico"
          aria-label="Mes anterior"
          onClick={() => setMesPedido(sumarMeses(mesPedido, -1))}
        >
          &lsaquo;
        </button>
        <div className="mes-centro">
          <div className="mes-nombre">{nombreMes(mesPedido)}</div>
          {mesPedido !== mesDeHoy() && (
            <button type="button" className="dash-enlace" onClick={() => setMesPedido(mesDeHoy())}>
              Ir al mes actual
            </button>
          )}
        </div>
        <button
          type="button"
          className="btn btn-secundario btn-chico"
          aria-label="Mes siguiente"
          onClick={() => setMesPedido(sumarMeses(mesPedido, 1))}
        >
          &rsaquo;
        </button>
      </section>

      {/* Mientras llega la respuesta, o si algo falló */}
      {cargando && (
        <section className="tarjeta-app">
          <div className="vacio">Cargando datos...</div>
        </section>
      )}
      {!cargando && respuesta.error && (
        <section className="tarjeta-app">
          <div className="mensaje error" role="alert">
            {respuesta.error}
          </div>
          <button type="button" className="btn btn-secundario btn-chico" onClick={() => setIntento(intento + 1)}>
            Reintentar
          </button>
        </section>
      )}

      {!cargando && datos && (
        <>
          {/* Las cuatro cifras del mes */}
          <div className="dash-cifras">
            <Cifra valor={datos.citas.completadas} etiqueta="Citas atendidas" />
            <Cifra valor={datos.citas.programadas} etiqueta="Citas programadas" />
            <Cifra valor={datos.citas.canceladas} etiqueta="Citas canceladas" />
            <Cifra valor={datos.historias} etiqueta="Historias clínicas" />
          </div>

          <div className="dash-paneles">
            {/* ---------- Medicamentos más recetados ---------- */}
            <section className="tarjeta-app" aria-label="Medicamentos más recetados">
              <div className="dash-cabecera">
                <h2 className="titulo-tarjeta">Medicamentos más recetados</h2>
              </div>
              {ranking.length === 0 ? (
                <div className="vacio">No se recetaron medicamentos en {nombreMes(mesPedido)}.</div>
              ) : (
                <>
                  <ol className="rank-lista">
                    {ranking.map((med, posicion) => (
                      <li className="rank-fila" key={med.id}>
                        <span className="rank-pos">{posicion + 1}</span>
                        <div>
                          <div className="rank-linea">
                            <strong>{med.nombre}</strong>
                            <span>{textoUnidades(med)}</span>
                          </div>
                          <div className="rank-barra">
                            <i style={{ width: `${Math.max(4, (med.unidades / maximo) * 100)}%` }} />
                          </div>
                          <small>
                            {med.recetas} {med.recetas === 1 ? 'receta' : 'recetas'}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <p className="dash-nota">Ordenados por unidades entregadas en las historias clínicas del mes.</p>
                </>
              )}
            </section>

            {/* ---------- Alertas del inventario ---------- */}
            <section className="tarjeta-app" aria-label="Alertas del inventario">
              <div className="dash-cabecera">
                <h2 className="titulo-tarjeta">Alertas del inventario</h2>
                <Link to="/inventario" className="dash-enlace">
                  Ir al inventario
                </Link>
              </div>

              <div className="chips" style={{ marginBottom: 14 }}>
                <Chip color={inv.agotados > 0 ? 'rojo' : 'gris'}>Agotados: {inv.agotados}</Chip>
                <Chip color={inv.por_vencer > 0 ? 'naranja' : 'gris'}>Por vencer: {inv.por_vencer}</Chip>
                <Chip color={inv.vencidos > 0 ? 'rojo' : 'gris'}>Vencidos: {inv.vencidos}</Chip>
              </div>

              {!hayAlertas && (
                <div className="vacio">Todo en orden: no hay medicamentos agotados, por vencer ni vencidos.</div>
              )}

              {inv.lista_agotados.length > 0 && (
                <div className="dash-bloque">
                  <h3 className="dash-subtitulo">Agotados</h3>
                  <div className="chips">
                    {inv.lista_agotados.map((m) => (
                      <Chip key={m.id} color="rojo">
                        {m.nombre}
                      </Chip>
                    ))}
                  </div>
                  {inv.agotados > inv.lista_agotados.length && (
                    <p className="dash-nota">y {inv.agotados - inv.lista_agotados.length} más</p>
                  )}
                </div>
              )}

              {inv.lista_vencimientos.length > 0 && (
                <div className="dash-bloque">
                  <h3 className="dash-subtitulo">Vencidos y por vencer</h3>
                  <ul className="dash-filas">
                    {inv.lista_vencimientos.map((m) => {
                      const vence = textoVencimiento(m.dias_restantes)
                      return (
                        <li className="dash-fila" key={m.id}>
                          <div>
                            <strong>{m.nombre}</strong>
                            <small>
                              {m.cantidad_disponible}
                              {m.unidad_medida ? ` ${m.unidad_medida}` : ''} · {formatearFecha(m.fecha_vencimiento)}
                            </small>
                          </div>
                          <Chip color={vence.color}>{vence.texto}</Chip>
                        </li>
                      )
                    })}
                  </ul>
                  {inv.vencidos + inv.por_vencer > inv.lista_vencimientos.length && (
                    <p className="dash-nota">
                      y {inv.vencidos + inv.por_vencer - inv.lista_vencimientos.length} más
                    </p>
                  )}
                </div>
              )}

              <p className="dash-nota">
                {inv.activos} {inv.activos === 1 ? 'medicamento activo' : 'medicamentos activos'} en el inventario. «Por
                vencer» son los que vencen en los próximos {inv.dias_por_vencer} días.
              </p>
            </section>
          </div>
        </>
      )}

      {/* ---------- Recordatorios pendientes (no dependen del mes) ---------- */}
      <section className="tarjeta-app dash-recordatorios" aria-label="Recordatorios pendientes">
        <div className="dash-cabecera">
          <h2 className="titulo-tarjeta">Recordatorios pendientes</h2>
          <Link to="/recordatorios" className="dash-enlace">
            Ver todos
          </Link>
        </div>

        {recordatorios.estado === 'cargando' && <div className="vacio">Cargando recordatorios...</div>}
        {recordatorios.estado === 'error' && (
          <div className="mensaje error" role="alert">
            {recordatorios.mensaje}
          </div>
        )}

        {recordatorios.estado === 'listo' && pendientes.length === 0 && (
          <div className="vacio">No hay recordatorios pendientes.</div>
        )}

        {recordatorios.estado === 'listo' && pendientes.length > 0 && (
          <>
            <div className="chips" style={{ marginBottom: 14 }}>
              <Chip color="gris">Pendientes: {pendientes.length}</Chip>
              <Chip color={alertas.vencidos > 0 ? 'rojo' : 'gris'}>Vencidos: {alertas.vencidos}</Chip>
              <Chip color={alertas.hoy > 0 ? 'naranja' : 'gris'}>Para hoy: {alertas.hoy}</Chip>
              <Chip color={alertas.proximos > 0 ? 'naranja' : 'gris'}>
                Próximos ({DIAS_AVISO} días): {alertas.proximos}
              </Chip>
            </div>
            <ul className="dash-filas">
              {pendientes.slice(0, 5).map((r) => {
                const cuando = textoRecordatorio(r.dias_restantes)
                return (
                  <li className="dash-fila" key={r.id}>
                    <div>
                      <strong>
                        {r.mascota.nombre} · {r.nombre}
                      </strong>
                      <small>
                        {r.tipo === 'vacuna' ? 'Vacuna' : 'Control'} · {formatearFecha(r.fecha)}
                      </small>
                    </div>
                    <Chip color={cuando.color}>{cuando.texto}</Chip>
                  </li>
                )
              })}
            </ul>
            {pendientes.length > 5 && <p className="dash-nota">y {pendientes.length - 5} más</p>}
          </>
        )}
      </section>
    </main>
  )
}
