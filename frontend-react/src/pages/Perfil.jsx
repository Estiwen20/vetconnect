// =====================================================================
// VetConnect (React) - Pantalla de perfil (HU-12)
// Archivo: frontend-react/src/pages/Perfil.jsx
//
// Qué hace este archivo:
// Es la pantalla "Mi perfil" (dirección "/perfil"). Le pide al servidor
// la información de quien tiene la sesión iniciada (GET /api/perfil) y
// la muestra en tarjetas:
//
//   - Veterinario: ve TODO lo que el administrador escribió en su
//     tarjeta (foto, nombre, documento, tarjeta profesional,
//     especialidad, correo, teléfono y horario de servicio). No tuvo que
//     escribir nada de eso: se carga solo porque su cuenta quedó
//     enlazada a la tarjeta cuando aceptó la invitación.
//   - Administrador: no tiene tarjeta, así que ve los datos de su cuenta
//     (correo, rol y desde cuándo existe).
//
// Es solo de lectura. Si un veterinario necesita corregir un dato, lo
// cambia el administrador desde la sección Veterinarios y el perfil se
// actualiza solo.
//
// El menú, la barra inferior y el aviso flotante los pone el Layout.
// Los estilos de esta pantalla están en perfil.css.
// =====================================================================

import { useCallback, useEffect, useState } from 'react'
import { api } from '../api.js'
import { Avatar, Chip, Dato } from '../components/Ficha.jsx'
import './perfil.css'

// Nombres de los días (el número 1 es lunes y el 7 es domingo, igual que
// en la base de datos)
const DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

// ---------------------------------------------------------------------
// FUNCIONES DE AYUDA
// ---------------------------------------------------------------------

// Convierte una fecha del servidor en texto bonito: "6 de diciembre de 2026"
function fechaBonita(valor) {
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return '—'
  return fecha.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })
}

// Número del día de hoy con el mismo formato de la base (1 = lunes ... 7 = domingo).
// En JavaScript el domingo es 0, por eso se cambia por 7.
function diaDeHoy() {
  const dia = new Date().getDay()
  return dia === 0 ? 7 : dia
}

// Agrupa los horarios por día para mostrarlos en una sola fila por día.
// Entrada:  [{ dia_semana: 1, hora_inicio: '08:00', hora_fin: '12:00' }, ...]
// Salida:   [{ dia: 1, rangos: ['08:00 – 12:00', '14:00 – 18:00'] }, ...]
function agruparPorDia(horarios) {
  const porDia = new Map()
  for (const h of horarios) {
    if (!porDia.has(h.dia_semana)) porDia.set(h.dia_semana, [])
    porDia.get(h.dia_semana).push(`${h.hora_inicio} – ${h.hora_fin}`)
  }
  return [...porDia.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([dia, rangos]) => ({ dia, rangos }))
}

// ---------------------------------------------------------------------
// TARJETA DE ENCABEZADO
// La parte de arriba: franja verde, foto grande, nombre y etiquetas.
// Sirve igual para veterinarios y administradores.
// ---------------------------------------------------------------------
function Encabezado({ foto, nombre, subtitulo, etiquetas }) {
  return (
    <section className="perfil-hero">
      <div className="perfil-hero-banda" aria-hidden="true" />
      <div className="perfil-hero-cuerpo">
        <Avatar foto={foto} nombre={nombre} grande ampliable />
        <h2>{nombre}</h2>
        {subtitulo && <p className="perfil-hero-sub">{subtitulo}</p>}
        <div className="chips perfil-hero-chips">{etiquetas}</div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------
// TARJETA DEL HORARIO DE SERVICIO
// Una fila por día. El día de hoy sale resaltado con la etiqueta "Hoy".
// ---------------------------------------------------------------------
function TarjetaHorario({ horarios }) {
  const dias = agruparPorDia(horarios)
  const hoy = diaDeHoy()

  return (
    <section className="tarjeta-app perfil-tarjeta">
      <h3 className="titulo-tarjeta">Horario de servicio</h3>

      {dias.length === 0 ? (
        <p className="perfil-vacio">Todavía no tienes un horario registrado.</p>
      ) : (
        <ul className="perfil-horario">
          {dias.map(({ dia, rangos }) => (
            <li key={dia} className={dia === hoy ? 'es-hoy' : undefined}>
              <span className="perfil-dia">
                {DIAS[dia]}
                {dia === hoy && <em>Hoy</em>}
              </span>
              <span className="perfil-rangos">
                {rangos.map((rango) => (
                  <span key={rango} className="perfil-rango">
                    {rango}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------
// COMPONENTE PRINCIPAL
// ---------------------------------------------------------------------
export default function Perfil() {
  // 'cargando' | 'listo' | 'error'
  const [estado, setEstado] = useState('cargando')
  const [perfil, setPerfil] = useState(null) // { usuario, veterinario }
  const [mensajeError, setMensajeError] = useState('')

  // Pide el perfil al servidor. Está en useCallback para poder volver a
  // llamarla desde el botón "Reintentar" sin que React la recree cada vez.
  const cargar = useCallback(async () => {
    setEstado('cargando')
    try {
      const { ok, datos } = await api('/api/perfil')
      if (ok) {
        setPerfil(datos)
        setEstado('listo')
      } else {
        setMensajeError(datos.mensaje || 'No se pudo cargar tu perfil')
        setEstado('error')
      }
    } catch (error) {
      setMensajeError('No se pudo conectar con el servidor')
      setEstado('error')
    }
  }, [])

  // Al abrir la pantalla, carga el perfil (una sola vez)
  useEffect(() => {
    cargar()
  }, [cargar])

  // ---------- Qué se dibuja según el estado ----------
  let contenido

  if (estado === 'cargando') {
    contenido = (
      <section className="tarjeta-app">
        <div className="vacio">Cargando tu perfil...</div>
      </section>
    )
  } else if (estado === 'error') {
    contenido = (
      <section className="tarjeta-app">
        <div className="vacio">{mensajeError}</div>
        <button type="button" className="btn btn-principal perfil-reintentar" onClick={cargar}>
          Reintentar
        </button>
      </section>
    )
  } else if (perfil.veterinario) {
    // ----- VETERINARIO: se muestra lo que el admin escribió en su tarjeta -----
    const v = perfil.veterinario
    contenido = (
      <>
        <Encabezado
          foto={v.foto}
          nombre={v.nombre_completo}
          subtitulo={v.especialidad}
          etiquetas={
            <>
              <Chip color={v.activo ? 'verde' : 'gris'}>{v.activo ? 'Activo' : 'Inhabilitado'}</Chip>
              <Chip color="azul">Veterinario</Chip>
            </>
          }
        />

        <section className="tarjeta-app perfil-tarjeta">
          <h3 className="titulo-tarjeta">Mi información</h3>
          <div className="ficha-cuerpo perfil-datos">
            <Dato icono="documento" etiqueta="Documento">{v.documento}</Dato>
            <Dato icono="tarjeta" etiqueta="Tarjeta profesional">{v.tarjeta_profesional}</Dato>
            <Dato icono="etiqueta" etiqueta="Especialidad">{v.especialidad}</Dato>
            <Dato icono="telefono" etiqueta="Teléfono">{v.telefono || 'Sin teléfono registrado'}</Dato>
            <Dato icono="correo" etiqueta="Correo electrónico" ancho>{v.correo || perfil.usuario.correo}</Dato>
            <Dato icono="calendario" etiqueta="Miembro desde" ancho>{fechaBonita(perfil.usuario.creado_en)}</Dato>
          </div>
        </section>

        <TarjetaHorario horarios={v.horarios} />

        <p className="perfil-nota">
          Si algún dato no está bien, pídele al administrador que lo corrija desde la sección Veterinarios.
        </p>
      </>
    )
  } else {
    // ----- ADMINISTRADOR: no tiene tarjeta, solo los datos de su cuenta -----
    const u = perfil.usuario
    contenido = (
      <>
        <Encabezado
          foto={null}
          nombre="Administrador"
          subtitulo={u.correo}
          etiquetas={<Chip color="morado">Administrador</Chip>}
        />

        <section className="tarjeta-app perfil-tarjeta">
          <h3 className="titulo-tarjeta">Mi cuenta</h3>
          <div className="ficha-cuerpo perfil-datos">
            <Dato icono="correo" etiqueta="Correo electrónico" ancho>{u.correo}</Dato>
            <Dato icono="persona" etiqueta="Rol">Administrador</Dato>
            <Dato icono="calendario" etiqueta="Cuenta creada">{fechaBonita(u.creado_en)}</Dato>
          </div>
        </section>
      </>
    )
  }

  return (
    <main className="contenido pagina-perfil">
      <header className="encabezado-pagina">
        <h1>Mi perfil</h1>
        <p>Tu información en VetConnect</p>
      </header>

      {contenido}
    </main>
  )
}
