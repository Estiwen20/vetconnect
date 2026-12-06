// =====================================================================
// VetConnect - Ruta del dashboard (HU-12)
// Archivo: backend/routes/dashboard.js
//
// Qué hace este archivo:
// Calcula los números del dashboard con los datos que ya maneja el
// sistema (no guarda nada ni inventa datos):
//   GET /api/dashboard               -> el resumen del mes actual
//   GET /api/dashboard?mes=2026-11   -> el resumen de ese mes
//
// Qué devuelve:
//   - citas: cuántas del mes están programadas, completadas (atendidas)
//     y canceladas (por la fecha de la cita)
//   - historias: cuántas historias clínicas se registraron en el mes
//     (por la fecha de atención)
//   - medicamentos_mas_recetados: los 5 medicamentos con más unidades
//     recetadas en las historias clínicas del mes
//   - inventario: medicamentos activos, agotados, por vencer y vencidos,
//     con la lista de los que necesitan atención
//   - tendencia: mes por mes (los 6 meses que terminan en el mes pedido)
//     las citas programadas, completadas y canceladas y las historias
//     clínicas, para dibujar la gráfica de evolución
//
// Detalles importantes:
//   - Los números se calculan en el momento de cada consulta: si se
//     registra un medicamento, una cita o una historia, aparece solo
//     la próxima vez que se abre el dashboard.
//   - El ranking cuenta lo RECETADO: un medicamento nuevo entra al
//     ranking cuando se receta por primera vez. Solo cuentan las recetas
//     hechas desde que el inventario descuenta las unidades (las más
//     antiguas no guardaron cantidad).
//   - En el inventario solo cuentan los medicamentos ACTIVOS. Un
//     medicamento agotado no se avisa como "por vencer" ni "vencido",
//     porque ya no queda nada que pueda vencerse.
//   - "Por vencer" = vence dentro de los próximos 30 días (el mismo
//     plazo que usa la pantalla de Inventario).
//   - "Hoy" es la fecha del servidor, igual que en los recordatorios.
//   - Solo pueden verlo los ADMINISTRADORES: se exige sesión iniciada
//     (verificarToken) y rol de administrador (soloAdmin). Un
//     veterinario recibe un error 403 aunque conozca la dirección.
// =====================================================================

const express = require('express');
const pool = require('../db');
const verificarToken = require('../middleware/verificarToken');
const soloAdmin = require('../middleware/soloAdmin');

const router = express.Router();

// Los "porteros": todas las rutas de este archivo piden sesión iniciada
// y que la persona sea administrador
router.use(verificarToken, soloAdmin);

// Con cuántos días de anticipación se avisa que un medicamento va a vencer
const DIAS_POR_VENCER = 30;
// Cuántos medicamentos salen en el ranking y cuántos en cada lista de alertas
const TOP_RANKING = 5;
const MAX_LISTA = 10;
// Cuántos meses (contando el elegido) muestra la gráfica de evolución
const MESES_TENDENCIA = 6;

// ---------------------------------------------------------------------
// GET /api/dashboard
// Recibe (opcional) ?mes=AAAA-MM. Sin mes, usa el mes actual.
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    // 1. Mes actual según la fecha del servidor
    const actual = await pool.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM') AS mes");
    const mesActual = actual.rows[0].mes;

    // 2. Mes pedido: debe verse como AAAA-MM (mes del 01 al 12)
    let mes = mesActual;
    if (req.query.mes !== undefined) {
      mes = String(req.query.mes);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
        return res.status(400).json({ mensaje: 'El mes debe tener el formato AAAA-MM (por ejemplo, 2026-11)' });
      }
    }
    const desde = `${mes}-01`; // primer día del mes; el rango llega hasta el mes siguiente

    // 3. Todas las consultas a la vez (son independientes entre sí)
    const [citas, historias, ranking, resumenInventario, agotados, vencimientos, tendencia] = await Promise.all([
      // Citas del mes, contadas por estado
      pool.query(
        `SELECT estado, COUNT(*)::int AS total
         FROM citas
         WHERE fecha >= $1::date AND fecha < ($1::date + INTERVAL '1 month')
         GROUP BY estado`,
        [desde]
      ),

      // Historias clínicas del mes
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM historias_clinicas
         WHERE fecha_atencion >= $1::date AND fecha_atencion < ($1::date + INTERVAL '1 month')`,
        [desde]
      ),

      // Medicamentos más recetados del mes (por unidades entregadas)
      pool.query(
        `SELECT m.id, m.nombre, m.unidad_medida,
                SUM(r.cantidad_descontada)::int AS unidades,
                COUNT(*)::int AS recetas
         FROM medicamentos_recetados r
         JOIN historias_clinicas h ON h.id = r.historia_clinica_id
         JOIN medicamentos m ON m.id = r.medicamento_id
         WHERE h.fecha_atencion >= $1::date AND h.fecha_atencion < ($1::date + INTERVAL '1 month')
         GROUP BY m.id, m.nombre, m.unidad_medida
         ORDER BY unidades DESC, recetas DESC, m.nombre
         LIMIT ${TOP_RANKING}`,
        [desde]
      ),

      // Números del inventario (solo medicamentos activos)
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE activo)::int AS activos,
                COUNT(*) FILTER (WHERE activo AND cantidad_disponible = 0)::int AS agotados,
                COUNT(*) FILTER (WHERE activo AND cantidad_disponible > 0
                                   AND fecha_vencimiento < CURRENT_DATE)::int AS vencidos,
                COUNT(*) FILTER (WHERE activo AND cantidad_disponible > 0
                                   AND fecha_vencimiento >= CURRENT_DATE
                                   AND fecha_vencimiento <= CURRENT_DATE + ${DIAS_POR_VENCER})::int AS por_vencer
         FROM medicamentos`
      ),

      // Lista de agotados
      pool.query(
        `SELECT id, nombre
         FROM medicamentos
         WHERE activo AND cantidad_disponible = 0
         ORDER BY nombre
         LIMIT ${MAX_LISTA}`
      ),

      // Lista de vencidos y por vencer (con unidades), los más urgentes primero
      pool.query(
        `SELECT id, nombre, cantidad_disponible, unidad_medida,
                to_char(fecha_vencimiento, 'YYYY-MM-DD') AS fecha_vencimiento,
                (fecha_vencimiento - CURRENT_DATE)::int AS dias_restantes
         FROM medicamentos
         WHERE activo AND cantidad_disponible > 0
           AND fecha_vencimiento <= CURRENT_DATE + ${DIAS_POR_VENCER}
         ORDER BY fecha_vencimiento, nombre
         LIMIT ${MAX_LISTA}`
      ),

      // Evolución mes por mes: una fila por cada mes, del más antiguo al elegido
      pool.query(
        `SELECT to_char(m, 'YYYY-MM') AS mes,
                (SELECT COUNT(*)::int FROM citas
                  WHERE estado = 'programada' AND fecha >= m AND fecha < m + INTERVAL '1 month') AS programadas,
                (SELECT COUNT(*)::int FROM citas
                  WHERE estado = 'completada' AND fecha >= m AND fecha < m + INTERVAL '1 month') AS completadas,
                (SELECT COUNT(*)::int FROM citas
                  WHERE estado = 'cancelada' AND fecha >= m AND fecha < m + INTERVAL '1 month') AS canceladas,
                (SELECT COUNT(*)::int FROM historias_clinicas
                  WHERE fecha_atencion >= m AND fecha_atencion < m + INTERVAL '1 month') AS historias
         FROM generate_series(
                ($1::date - INTERVAL '${MESES_TENDENCIA - 1} months')::date,
                $1::date,
                INTERVAL '1 month'
              ) AS m
         ORDER BY m`,
        [desde]
      ),
    ]);

    // 4. Arma las citas: cada estado en su casilla (0 si no hay ninguna)
    const porEstado = { programada: 0, completada: 0, cancelada: 0 };
    for (const fila of citas.rows) {
      porEstado[fila.estado] = fila.total;
    }

    res.json({
      mes,
      mes_actual: mesActual,
      citas: {
        programadas: porEstado.programada,
        completadas: porEstado.completada,
        canceladas: porEstado.cancelada,
      },
      historias: historias.rows[0].total,
      tendencia: tendencia.rows,
      medicamentos_mas_recetados: ranking.rows,
      inventario: {
        ...resumenInventario.rows[0],
        dias_por_vencer: DIAS_POR_VENCER,
        lista_agotados: agotados.rows,
        lista_vencimientos: vencimientos.rows,
      },
    });
  } catch (err) {
    console.error('Error al calcular el dashboard:', err.message);
    res.status(500).json({ mensaje: 'Error del servidor al calcular el dashboard' });
  }
});

module.exports = router;
