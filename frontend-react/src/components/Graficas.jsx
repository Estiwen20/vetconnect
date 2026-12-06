// =====================================================================
// VetConnect (React) - Gráficas del dashboard (HU-12)
// Archivo: frontend-react/src/components/Graficas.jsx
//
// Qué hace este archivo:
// Tiene las gráficas que usa la pantalla del dashboard. Están dibujadas
// con SVG, sin librerías externas, así que no hay nada que instalar:
//   - Dona: gráfico circular con su leyenda. Al pasar el cursor (o tocar)
//     un trozo o un elemento de la leyenda, el centro muestra su número.
//   - GraficoEvolucion: barras apiladas (citas por estado, mes a mes) con
//     una línea encima (historias clínicas). Muestra los datos al pasar
//     el cursor y deja elegir un mes tocando su columna.
//   - Sparkline: una mini línea de tendencia para las tarjetas de cifras.
//
// Los colores se pasan como variables CSS del proyecto (por ejemplo
// "var(--verde)"), y los estilos de todo esto están en dashboard.css.
// =====================================================================

import { useEffect, useId, useRef, useState } from 'react'

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const MESES_LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

// Los colores de cada cosa, para que se vean igual en todas las gráficas
export const COLOR_ATENDIDAS = 'var(--verde)'
export const COLOR_PROGRAMADAS = 'var(--c-azul)'
export const COLOR_CANCELADAS = 'var(--c-rojo)'
export const COLOR_HISTORIAS = 'var(--c-morado)'

// ---------------------------------------------------------------------
// DONA
//   segmentos   -> lista de { etiqueta, valor, color }
//   centro      -> el texto grande del centro (por ejemplo, el total)
//   subcentro   -> el texto pequeño de debajo del grande
//   textoVacio  -> lo que se lee en el centro si todos los valores son 0
//   horizontal  -> en pantallas anchas pone la leyenda al lado de la dona
// ---------------------------------------------------------------------
export function Dona({ segmentos, centro, subcentro, textoVacio = 'Sin datos', horizontal = false }) {
  const [activo, setActivo] = useState(null) // la etiqueta del trozo señalado

  const total = segmentos.reduce((suma, s) => suma + s.valor, 0)
  const visibles = segmentos.filter((s) => s.valor > 0)
  const seleccionado = segmentos.find((s) => s.etiqueta === activo)

  // Un círculo de radio 15.9155 mide justo 100 de largo, así cada trozo
  // se dibuja con un largo igual a su porcentaje
  const RADIO = 15.9155
  const hueco = visibles.length > 1 ? 1 : 0 // pequeña separación entre trozos
  const inicios = visibles.map((_, i) =>
    visibles.slice(0, i).reduce((suma, s) => suma + (s.valor / total) * 100, 0)
  )

  const resumen = segmentos.map((s) => `${s.etiqueta}: ${s.valor}`).join(', ')

  return (
    <div className={'dona-bloque' + (horizontal ? ' horizontal' : '')}>
      <div className="dona">
        <svg viewBox="0 0 42 42" role="img" aria-label={resumen}>
          <circle className="dona-pista" cx="21" cy="21" r={RADIO} />
          {visibles.map((seg, i) => {
            const porcentaje = (seg.valor / total) * 100
            return (
              <circle
                key={seg.etiqueta}
                className={'dona-trozo' + (activo === seg.etiqueta ? ' activo' : '')}
                cx="21"
                cy="21"
                r={RADIO}
                style={{ stroke: seg.color }}
                strokeDasharray={`${porcentaje - hueco} ${100 - porcentaje + hueco}`}
                strokeDashoffset={25 - inicios[i]}
                onMouseEnter={() => setActivo(seg.etiqueta)}
                onMouseLeave={() => setActivo(null)}
                onClick={() => setActivo(activo === seg.etiqueta ? null : seg.etiqueta)}
              />
            )
          })}
        </svg>
        <div className="dona-centro">
          <strong>{seleccionado ? seleccionado.valor : centro}</strong>
          <span>{seleccionado ? seleccionado.etiqueta : total > 0 ? subcentro : textoVacio}</span>
        </div>
      </div>

      <ul className="leyenda">
        {segmentos.map((seg) => (
          <li
            key={seg.etiqueta}
            className={activo === seg.etiqueta ? 'activo' : undefined}
            onMouseEnter={() => seg.valor > 0 && setActivo(seg.etiqueta)}
            onMouseLeave={() => setActivo(null)}
          >
            <i style={{ background: seg.color }} />
            <span className="leyenda-nombre">{seg.etiqueta}</span>
            <strong>{seg.valor}</strong>
            <small>{total > 0 ? `${Math.round((seg.valor / total) * 100)}%` : ''}</small>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------------
// GRÁFICO DE EVOLUCIÓN
//   datos       -> lista de { mes: "2026-12", programadas, completadas,
//                  canceladas, historias }, del mes más antiguo al más nuevo
//   mesActivo   -> el mes que se está viendo en el dashboard ("2026-12")
//   onElegirMes -> se llama con el mes ("2026-11") cuando se toca una columna
// ---------------------------------------------------------------------

// Mide el ancho de una caja y lo actualiza si la pantalla cambia de tamaño.
// (El gráfico se dibuja con medidas reales para que los textos no se encojan
// en el celular.)
function useAncho(ref) {
  const [ancho, setAncho] = useState(0)
  useEffect(() => {
    const caja = ref.current
    if (!caja || typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(() => setAncho(Math.round(caja.getBoundingClientRect().width)))
    observador.observe(caja) // al empezar a observar, avisa el tamaño inicial
    return () => observador.disconnect()
  }, [ref])
  return ancho
}

// Calcula hasta dónde sube el eje vertical y de cuánto en cuánto van las rayas
// (números enteros y "redondos": 0, 2, 4, 6... o 0, 5, 10, 15...)
function escala(maximo) {
  if (maximo <= 4) return { tope: 4, paso: 1 }
  const bruto = maximo / 4
  const magnitud = 10 ** Math.floor(Math.log10(bruto))
  const normal = bruto / magnitud
  const paso = (normal <= 1 ? 1 : normal <= 2 ? 2 : normal <= 5 ? 5 : 10) * magnitud
  return { tope: Math.ceil(maximo / paso) * paso, paso }
}

// El trazo de una barra con las esquinas de arriba redondeadas
function barra(x, y, ancho, alto, radio) {
  const r = Math.min(radio, alto, ancho / 2)
  return `M${x},${y + alto} V${y + r} Q${x},${y} ${x + r},${y} H${x + ancho - r} Q${x + ancho},${y} ${x + ancho},${y + r} V${y + alto} Z`
}

export function GraficoEvolucion({ datos, mesActivo, onElegirMes }) {
  const caja = useRef(null)
  const ancho = useAncho(caja)
  const [sobre, setSobre] = useState(null) // el número de columna señalada

  const alto = ancho > 0 && ancho < 480 ? 240 : 280
  const margen = { izquierda: 30, derecha: 8, arriba: 14, abajo: 30 }
  const areaAlto = alto - margen.arriba - margen.abajo
  const areaAncho = ancho - margen.izquierda - margen.derecha
  const banda = datos.length > 0 ? areaAncho / datos.length : 0
  const anchoBarra = Math.min(banda * 0.52, 46)

  const totales = datos.map((d) => d.completadas + d.programadas + d.canceladas)
  const maximo = Math.max(0, ...totales, ...datos.map((d) => d.historias))
  const { tope, paso } = escala(maximo)

  const y = (valor) => margen.arriba + (1 - valor / tope) * areaAlto
  const centroX = (i) => margen.izquierda + banda * (i + 0.5)

  const rayas = []
  for (let valor = 0; valor <= tope; valor += paso) rayas.push(valor)

  const puntos = datos.map((d, i) => `${centroX(i)},${y(d.historias)}`).join(' ')
  const columna = sobre !== null ? datos[sobre] : null

  // El mensaje del cuadro que aparece al señalar una columna
  let cuadro = null
  if (columna) {
    const [anio, numero] = columna.mes.split('-')
    const izquierda = Math.min(Math.max(centroX(sobre) - 82, 4), Math.max(ancho - 168, 4))
    cuadro = (
      <div className="evo-cuadro" style={{ left: izquierda, top: 6 }}>
        <div className="evo-cuadro-mes">
          {MESES_LARGOS[Number(numero) - 1]} {anio}
        </div>
        <div>
          <i style={{ background: COLOR_ATENDIDAS }} />
          Atendidas <strong>{columna.completadas}</strong>
        </div>
        <div>
          <i style={{ background: COLOR_PROGRAMADAS }} />
          Programadas <strong>{columna.programadas}</strong>
        </div>
        <div>
          <i style={{ background: COLOR_CANCELADAS }} />
          Canceladas <strong>{columna.canceladas}</strong>
        </div>
        <div>
          <i style={{ background: COLOR_HISTORIAS }} />
          Historias <strong>{columna.historias}</strong>
        </div>
      </div>
    )
  }

  return (
    <div className="evo" ref={caja}>
      <ul className="leyenda-evo">
        <li>
          <i style={{ background: COLOR_ATENDIDAS }} />
          Atendidas
        </li>
        <li>
          <i style={{ background: COLOR_PROGRAMADAS }} />
          Programadas
        </li>
        <li>
          <i style={{ background: COLOR_CANCELADAS }} />
          Canceladas
        </li>
        <li>
          <i className="linea" style={{ background: COLOR_HISTORIAS }} />
          Historias clínicas
        </li>
      </ul>

      {ancho > 0 && (
        <div className="evo-lienzo" style={{ height: alto }} onMouseLeave={() => setSobre(null)}>
          <svg
            width={ancho}
            height={alto}
            role="img"
            aria-label={datos
              .map((d, i) => `${MESES_CORTOS[Number(d.mes.split('-')[1]) - 1]}: ${totales[i]} citas y ${d.historias} historias`)
              .join('. ')}
          >
            {/* Rayas horizontales y los números del eje vertical */}
            {rayas.map((valor) => (
              <g key={valor}>
                <line className="rejilla" x1={margen.izquierda} x2={ancho - margen.derecha} y1={y(valor)} y2={y(valor)} />
                <text className="eje-y" x={margen.izquierda - 8} y={y(valor) + 4} textAnchor="end">
                  {valor}
                </text>
              </g>
            ))}

            {datos.map((d, i) => {
              const esActivo = d.mes === mesActivo
              const x = centroX(i) - anchoBarra / 2
              const [anio, numero] = d.mes.split('-')
              const etiqueta = MESES_CORTOS[Number(numero) - 1] + (i === 0 || numero === '01' ? ` ’${anio.slice(2)}` : '')

              // Las barras se apilan de abajo hacia arriba: atendidas, programadas, canceladas
              const trozos = [
                { valor: d.completadas, color: COLOR_ATENDIDAS },
                { valor: d.programadas, color: COLOR_PROGRAMADAS },
                { valor: d.canceladas, color: COLOR_CANCELADAS },
              ].filter((t) => t.valor > 0)

              return (
                <g key={d.mes}>
                  {esActivo && (
                    <rect
                      className="evo-fondo-activo"
                      x={centroX(i) - banda / 2 + 2}
                      y={margen.arriba - 4}
                      width={banda - 4}
                      height={areaAlto + 4}
                      rx="10"
                    />
                  )}
                  <g className="barra-evo" style={{ opacity: esActivo || sobre === i ? 1 : 0.6 }}>
                    {trozos.map((t, k) => {
                      const base = trozos.slice(0, k).reduce((suma, otro) => suma + otro.valor, 0)
                      const arriba = y(base + t.valor)
                      const altoTrozo = y(base) - arriba
                      return (
                        <path
                          key={k}
                          d={barra(x, arriba, anchoBarra, altoTrozo, k === trozos.length - 1 ? 6 : 0)}
                          style={{ fill: t.color }}
                        />
                      )
                    })}
                  </g>
                  <text className={'eje-x' + (esActivo ? ' activo' : '')} x={centroX(i)} y={alto - 9} textAnchor="middle">
                    {etiqueta}
                  </text>
                </g>
              )
            })}

            {/* La línea de historias clínicas, con un punto por mes */}
            {datos.length > 1 && <polyline className="linea-historias" points={puntos} />}
            {datos.map((d, i) => (
              <circle
                key={d.mes}
                className="punto-historias"
                cx={centroX(i)}
                cy={y(d.historias)}
                r={d.mes === mesActivo || sobre === i ? 5.5 : 4}
              />
            ))}

            {/* Zonas transparentes sobre cada mes: detectan el cursor y el toque */}
            {datos.map((d, i) => (
              <rect
                key={d.mes}
                className="evo-zona"
                x={centroX(i) - banda / 2}
                y={margen.arriba - 4}
                width={banda}
                height={areaAlto + 8}
                onMouseEnter={() => setSobre(i)}
                onClick={() => {
                  setSobre(i)
                  onElegirMes(d.mes)
                }}
              />
            ))}
          </svg>

          {cuadro}

          {maximo === 0 && <div className="evo-vacio">Aún no hay actividad registrada en estos meses</div>}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// SPARKLINE
// Una mini línea con un degradado suave debajo, para las tarjetas de
// cifras. Muestra cómo ha ido el número en los últimos meses.
//   valores -> lista de números (del más antiguo al más nuevo)
//   color   -> el color de la línea (por ejemplo "var(--verde)")
// ---------------------------------------------------------------------
export function Sparkline({ valores, color }) {
  const id = useId().replace(/:/g, '') // el identificador del degradado
  const ancho = 96
  const alto = 34
  const margen = 3

  if (valores.length < 2) return null

  const maximo = Math.max(...valores, 1)
  const puntos = valores.map((valor, i) => [
    margen + (i * (ancho - margen * 2)) / (valores.length - 1),
    alto - margen - (valor / maximo) * (alto - margen * 2),
  ])
  const linea = puntos.map((p) => p.join(',')).join(' ')
  const ultimo = puntos[puntos.length - 1]
  const area = `M${puntos[0][0]},${alto} L${puntos.map((p) => p.join(',')).join(' L')} L${ultimo[0]},${alto} Z`

  return (
    <svg className="sparkline" viewBox={`0 0 ${ancho} ${alto}`} width={ancho} height={alto} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.28 }} />
          <stop offset="100%" style={{ stopColor: color, stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <polyline points={linea} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: color }} />
      <circle cx={ultimo[0]} cy={ultimo[1]} r="2.8" style={{ fill: color }} />
    </svg>
  )
}
