// =====================================================================
// VetConnect (React) - Cálculo de alertas
// Archivo: frontend-react/src/alertas.js
//
// Qué hace este archivo:
// Guarda las reglas de las alertas en un solo lugar, para que el Layout
// (menú y aviso flotante) y la pantalla de Inicio usen exactamente las
// mismas. Si algún día quieres cambiar los días de anticipación, solo
// hay que tocar el número de aquí abajo.
// =====================================================================

// Con cuántos días de anticipación se avisa de algo próximo
export const DIAS_AVISO = 3

// ---------------------------------------------------------------------
// ALERTAS DE RECORDATORIOS
// Solo cuentan los recordatorios "pendiente". Cada uno trae
// "dias_restantes" (calculado por el servidor; negativo si ya pasó).
//   vencidos -> la fecha ya pasó y no se ha cumplido
//   hoy      -> son para hoy
//   proximos -> faltan de 1 a DIAS_AVISO días
// ---------------------------------------------------------------------
export function alertasRecordatorios(lista) {
  const pendientes = (lista || []).filter((r) => r.estado === 'pendiente')
  const vencidos = pendientes.filter((r) => r.dias_restantes < 0).length
  const hoy = pendientes.filter((r) => r.dias_restantes === 0).length
  const proximos = pendientes.filter(
    (r) => r.dias_restantes > 0 && r.dias_restantes <= DIAS_AVISO
  ).length
  return { vencidos, hoy, proximos, total: vencidos + hoy + proximos }
}

// Escribe "1 recordatorio" o "3 recordatorios" según el número
function plural(n, singular, plural) {
  return `${n} ${n === 1 ? singular : plural}`
}

// Frase para el aviso flotante y el panel de Inicio, por ejemplo:
// "Recordatorios: 2 vencidos, 1 para hoy, 3 próximos"
export function textoRecordatorios({ vencidos, hoy, proximos }) {
  const partes = []
  if (vencidos) partes.push(plural(vencidos, 'vencido', 'vencidos'))
  if (hoy) partes.push(`${hoy} para hoy`)
  if (proximos) partes.push(plural(proximos, 'próximo', 'próximos'))
  return 'Recordatorios: ' + partes.join(', ')
}
