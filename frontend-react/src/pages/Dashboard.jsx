// =====================================================================
// VetConnect (React) - Pantalla del dashboard (HU-12)
// Archivo: frontend-react/src/pages/Dashboard.jsx
//
// Qué hace este archivo:
// Es el panel de estadísticas de la veterinaria. Usa solo los datos que
// ya maneja el sistema, y se calcula de nuevo cada vez que se abre:
//   - Un selector de mes (con flechas) para ver otros meses
//   - Cuatro tarjetas con las cifras del mes (citas atendidas, programadas
//     y canceladas, e historias clínicas), cada una con una mini línea de
//     tendencia y la comparación con el mes anterior
//   - Una gráfica de evolución de los últimos 6 meses (tocando una columna
//     se cambia de mes) y una dona con las citas del mes
//   - Los medicamentos más recetados del mes (barras)
//   - El estado del inventario (dona) con la lista de medicamentos agotados,
//     vencidos y por vencer
//   - Los recordatorios pendientes (dona y lista), con los mismos criterios
//     del aviso del menú
//
// Se conecta a /api/dashboard (los números del mes y del inventario) y a
// /api/recordatorios (los recordatorios, que no dependen del mes). Cada
// parte se pide por separado: si una falla, la otra se sigue viendo.
// Las gráficas están en components/Graficas.jsx y los estilos en
// dashboard.css. El menú lo pone el Layout.
// =====================================================================

import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api.js'
import { DIAS_AVISO, alertasRecordatorios } from '../alertas.js'
import { Chip } from '../components/Ficha.jsx'
import {
  COLOR_ATENDIDAS,
  COLOR_CANCELADAS,
  COLOR_HISTORIAS,
  COLOR_PROGRAMADAS,
  Dona,
  GraficoEvolucion,
  Sparkline,
} from '../components/Graficas.jsx'
import './dashboard.css'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

// Colores del inventario y de los recordatorios (los mismos del resto del proyecto)
const COLOR_BIEN = 'var(--verde)'
const COLOR_AVISO = 'var(--c-naranja)'
const COLOR_ALERTA = 'var(--c-rojo)'
const COLOR_NEUTRO = '#b5c0c8'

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

// Compara una cifra con la del mes anterior: dice si subió, bajó o sigue igual.
//   mejorSiSube -> true si subir es bueno, false si es malo y null si no es ni bueno ni malo
function comparar(valor, anterior, mejorSiSube) {
  const diferencia = valor - anterior
  if (diferencia === 0) return { clase: 'igual', texto: 'Igual' }
  const bueno = mejorSiSube === null ? null : (diferencia > 0) === mejorSiSube
  return {
    clase: bueno === null ? 'neutro' : bueno ? 'bien' : 'mal',
    texto: `${diferencia > 0 ? '▲ +' : '▼ −'}${Math.abs(diferencia)}`,
  }
}

// Los dibujos de las cuatro tarjetas
const ICONOS = {
  atendidas: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </>
  ),
  programadas: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </>
  ),
  canceladas: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </>
  ),
  historias: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </>
  ),
}

// Una tarjeta de cifra: icono, número, mini línea de tendencia y comparación
// con el mes anterior
function TarjetaCifra({ clase, icono, etiqueta, valor, serie, color, anterior, mejorSiSube }) {
  const cambio = anterior === null ? null : comparar(valor, anterior, mejorSiSube)
  return (
    <div className={`kpi ${clase}`}>
      <div className="kpi-cabeza">
        <span className="kpi-icono">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {ICONOS[icono]}
          </svg>
        </span>
        <span className="kpi-etiqueta">{etiqueta}</span>
      </div>
      <div className="kpi-cuerpo">
        <div className="kpi-numero">{valor}</div>
        <Sparkline valores={serie} color={color} />
      </div>
      {cambio && (
        <div className={`kpi-cambio ${cambio.clase}`}>
          <strong>{cambio.texto}</strong> <span>vs. mes anterior</span>
        </div>
      )}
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
  const tendencia = datos?.tendencia ?? []
  const anterior = tendencia.length >= 2 ? tendencia[tendencia.length - 2] : null // el mes anterior al que se ve
  const totalCitas = datos ? datos.citas.completadas + datos.citas.programadas + datos.citas.canceladas : 0

  const ranking = datos?.medicamentos_mas_recetados ?? []
  const maximo = ranking.length > 0 ? ranking[0].unidades : 1 // el primero es el que más tiene
  const inv = datos?.inventario
  const hayAlertas = inv ? inv.agotados + inv.vencidos + inv.por_vencer > 0 : false
  // Los medicamentos activos se reparten en cuatro grupos que no se cruzan
  const enBuenEstado = inv ? Math.max(inv.activos - inv.agotados - inv.vencidos - inv.por_vencer, 0) : 0

  // Recordatorios pendientes, los más urgentes primero (la fecha en texto AAAA-MM-DD se ordena bien)
  const pendientes = recordatorios.lista
    .filter((r) => r.estado === 'pendiente')
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
  const alertas = alertasRecordatorios(recordatorios.lista)
  const masAdelante = Math.max(pendientes.length - alertas.vencidos - alertas.hoy - alertas.proximos, 0)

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
          {/* ---------- Las cuatro cifras del mes ---------- */}
          <div className="dash-cifras">
            <TarjetaCifra
              clase="kpi-verde"
              icono="atendidas"
              etiqueta="Citas atendidas"
              valor={datos.citas.completadas}
              serie={tendencia.map((t) => t.completadas)}
              color={COLOR_ATENDIDAS}
              anterior={anterior ? anterior.completadas : null}
              mejorSiSube={true}
            />
            <TarjetaCifra
              clase="kpi-azul"
              icono="programadas"
              etiqueta="Citas programadas"
              valor={datos.citas.programadas}
              serie={tendencia.map((t) => t.programadas)}
              color={COLOR_PROGRAMADAS}
              anterior={anterior ? anterior.programadas : null}
              mejorSiSube={null}
            />
            <TarjetaCifra
              clase="kpi-rojo"
              icono="canceladas"
              etiqueta="Citas canceladas"
              valor={datos.citas.canceladas}
              serie={tendencia.map((t) => t.canceladas)}
              color={COLOR_CANCELADAS}
              anterior={anterior ? anterior.canceladas : null}
              mejorSiSube={false}
            />
            <TarjetaCifra
              clase="kpi-morado"
              icono="historias"
              etiqueta="Historias clínicas"
              valor={datos.historias}
              serie={tendencia.map((t) => t.historias)}
              color={COLOR_HISTORIAS}
              anterior={anterior ? anterior.historias : null}
              mejorSiSube={true}
            />
          </div>

          {/* ---------- Evolución y citas del mes ---------- */}
          <div className="dash-graficas dash-evolucion">
            <section className="tarjeta-app" aria-label="Evolución de los últimos meses">
              <h2 className="titulo-tarjeta">Evolución de los últimos {tendencia.length} meses</h2>
              <p className="dash-sub">Citas por estado e historias clínicas. Toca un mes para ver su detalle.</p>
              <GraficoEvolucion datos={tendencia} mesActivo={mesPedido} onElegirMes={setMesPedido} />
            </section>

            <section className="tarjeta-app" aria-label="Citas del mes">
              <h2 className="titulo-tarjeta">Citas de {nombreMes(mesPedido)}</h2>
              <p className="dash-sub">Cómo quedaron las citas del mes.</p>
              <Dona
                segmentos={[
                  { etiqueta: 'Atendidas', valor: datos.citas.completadas, color: COLOR_ATENDIDAS },
                  { etiqueta: 'Programadas', valor: datos.citas.programadas, color: COLOR_PROGRAMADAS },
                  { etiqueta: 'Canceladas', valor: datos.citas.canceladas, color: COLOR_CANCELADAS },
                ]}
                centro={totalCitas}
                subcentro={totalCitas === 1 ? 'cita en el mes' : 'citas en el mes'}
                textoVacio="Sin citas este mes"
              />
            </section>
          </div>

          {/* ---------- Medicamentos más recetados e inventario ---------- */}
          <div className="dash-graficas dash-parejas">
            <section className="tarjeta-app" aria-label="Medicamentos más recetados">
              <h2 className="titulo-tarjeta">Medicamentos más recetados</h2>
              <p className="dash-sub">Por unidades entregadas en las historias clínicas de {nombreMes(mesPedido)}.</p>
              {ranking.length === 0 ? (
                <div className="vacio">No se recetaron medicamentos en este mes.</div>
              ) : (
                <ol className="rank-lista">
                  {ranking.map((med, posicion) => (
                    <li className="rank-fila" key={med.id}>
                      <span className="rank-pos">{posicion + 1}</span>
                      <div className="rank-cuerpo">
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
              )}
            </section>

            <section className="tarjeta-app" aria-label="Estado del inventario">
              <div className="dash-cabecera">
                <h2 className="titulo-tarjeta">Estado del inventario</h2>
                <Link to="/inventario" className="dash-enlace">
                  Ir al inventario
                </Link>
              </div>
              <p className="dash-sub">Medicamentos activos según su existencia y su fecha de vencimiento.</p>

              <Dona
                horizontal
                segmentos={[
                  { etiqueta: 'En buen estado', valor: enBuenEstado, color: COLOR_BIEN },
                  { etiqueta: `Por vencer (${inv.dias_por_vencer} días)`, valor: inv.por_vencer, color: COLOR_AVISO },
                  { etiqueta: 'Vencidos', valor: inv.vencidos, color: COLOR_ALERTA },
                  { etiqueta: 'Agotados', valor: inv.agotados, color: COLOR_NEUTRO },
                ]}
                centro={inv.activos}
                subcentro={inv.activos === 1 ? 'medicamento activo' : 'medicamentos activos'}
                textoVacio="Sin medicamentos"
              />

              {!hayAlertas && inv.activos > 0 && (
                <p className="dash-ok">Todo en orden: no hay medicamentos agotados, por vencer ni vencidos.</p>
              )}

              {inv.lista_agotados.length > 0 && (
                <div className="dash-bloque">
                  <h3 className="dash-subtitulo">Agotados</h3>
                  <div className="chips">
                    {inv.lista_agotados.map((m) => (
                      <Chip key={m.id} color="gris">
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
                    <p className="dash-nota">y {inv.vencidos + inv.por_vencer - inv.lista_vencimientos.length} más</p>
                  )}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* ---------- Recordatorios pendientes (no dependen del mes) ---------- */}
      <section className="tarjeta-app" aria-label="Recordatorios pendientes">
        <div className="dash-cabecera">
          <h2 className="titulo-tarjeta">Recordatorios pendientes</h2>
          <Link to="/recordatorios" className="dash-enlace">
            Ver todos
          </Link>
        </div>
        <p className="dash-sub">Vacunas y controles que todavía no se han cumplido.</p>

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
          <div className="rec-cuerpo">
            <Dona
              segmentos={[
                { etiqueta: 'Vencidos', valor: alertas.vencidos, color: COLOR_ALERTA },
                { etiqueta: 'Para hoy', valor: alertas.hoy, color: COLOR_AVISO },
                { etiqueta: `Próximos (${DIAS_AVISO} días)`, valor: alertas.proximos, color: COLOR_PROGRAMADAS },
                { etiqueta: 'Más adelante', valor: masAdelante, color: COLOR_NEUTRO },
              ]}
              centro={pendientes.length}
              subcentro={pendientes.length === 1 ? 'pendiente' : 'pendientes'}
            />
            <div>
              <h3 className="dash-subtitulo">Los más urgentes</h3>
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
            </div>
          </div>
        )}
      </section>
    </main>
  )
}
