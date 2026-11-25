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
// La tarjeta de "Mascotas registradas" ya muestra el número real, pedido
// al servidor. Las demás muestran un guion (—) hasta que construyamos
// sus módulos (historias clínicas, citas e inventario).
//
// El menú, la barra inferior y el aviso flotante los pone el Layout.
// Los estilos de esta pantalla están en inicio.css.
// =====================================================================

import { useEffect, useState } from 'react'
import { api } from '../api.js'
import './inicio.css'

// ---------------------------------------------------------------------
// TARJETA DE RESUMEN
// Un número grande con su descripción y un ícono de color.
//   color    -> 'azul', 'morado', 'naranja' o 'rojo'
//   icono    -> el dibujo que va dentro del cuadrito de color
//   valor    -> el número (o "—" si todavía no hay dato)
//   etiqueta -> lo que significa el número
// ---------------------------------------------------------------------
function TarjetaResumen({ color, icono, valor, etiqueta }) {
  return (
    <div className="resumen">
      {/* El puntico se ve en celular y el cuadro con ícono en computador */}
      <span className={`punto c-${color}`} />
      <div className={`icono-caja c-${color}`}>{icono}</div>
      <div className="numero">{valor}</div>
      <div className="etiqueta">{etiqueta}</div>
    </div>
  )
}

// ---------------------------------------------------------------------
// PANTALLA DE INICIO
// ---------------------------------------------------------------------
export default function Inicio() {
  // Número de mascotas registradas. null = todavía no se sabe (se ve "—")
  const [totalMascotas, setTotalMascotas] = useState(null)

  // Al abrir la pantalla, pide las mascotas al servidor para contarlas.
  // (useEffect con [] al final se ejecuta una sola vez, al aparecer la pantalla.)
  useEffect(() => {
    let sigueAbierta = true // evita actualizar la pantalla si ya se salió de ella

    async function cargarResumen() {
      try {
        const { ok, datos } = await api('/api/mascotas')
        if (sigueAbierta && ok) setTotalMascotas(datos.length)
      } catch (error) {
        // Si falla, la tarjeta se queda con el guion y no pasa nada
      }
    }
    cargarResumen()

    return () => {
      sigueAbierta = false
    }
  }, [])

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
            valor={totalMascotas ?? '—'}
            etiqueta="Mascotas registradas"
            icono={
              <svg className="icono icono-relleno" viewBox="0 0 64 64">
                <use href="#huella" />
              </svg>
            }
          />
          <TarjetaResumen
            color="morado"
            valor="—"
            etiqueta="Historias clínicas"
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
            valor="—"
            etiqueta="Citas de hoy"
            icono={
              <svg className="icono" viewBox="0 0 24 24">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
              </svg>
            }
          />
          <TarjetaResumen
            color="rojo"
            valor="—"
            etiqueta="Medicamentos en inventario"
            icono={
              <svg className="icono" viewBox="0 0 24 24">
                <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
                <path d="m8.5 8.5 7 7" />
              </svg>
            }
          />
        </section>

        <div className="aviso">
          Estamos construyendo VetConnect paso a paso. Las secciones que todavía no están listas
          aparecen en el menú, pero aún no se pueden abrir.
        </div>
      </main>
    </>
  )
}
