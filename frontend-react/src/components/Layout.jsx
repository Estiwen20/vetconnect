// =====================================================================
// VetConnect (React) - Estructura de las pantallas internas
// Archivo: frontend-react/src/components/Layout.jsx
//
// Qué hace este archivo:
// Es el equivalente en React del archivo app.js de la versión en HTML.
// Todas las pantallas internas (inicio, veterinarios, mascotas, etc.)
// comparten lo mismo: el menú lateral, la barra inferior del celular,
// las huellitas de adorno y el aviso flotante. Eso se dibuja UNA sola
// vez aquí, y la pantalla de cada sección se coloca en el lugar del
// <Outlet />.
//
// Además deja disponible el hook useAviso(), para que cualquier
// pantalla pueda mostrar un aviso flotante:
//   const mostrarAviso = useAviso()
//   mostrarAviso('Mascota registrada correctamente')
//
// También se encarga de las ALERTAS de recordatorios: al entrar a la app
// (y cada vez que se cambia de sección) consulta los recordatorios
// pendientes, pone un circulito rojo en "Recordatorios" del menú y, una
// vez por sesión, muestra un aviso flotante. Deja disponible useAlertas()
// para que otras pantallas (como Inicio) muestren el mismo resumen.
// =====================================================================

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { api, cerrarSesion, esAdmin } from '../api.js'
import { alertasRecordatorios, textoRecordatorios } from '../alertas.js'
import '../alertas.css'

// ---------------------------------------------------------------------
// AVISO FLOTANTE COMPARTIDO
// Un "contexto" es una forma de que todas las pantallas puedan usar una
// misma función sin pasársela a mano. Aquí, la función que muestra el aviso.
// ---------------------------------------------------------------------
const AvisoContexto = createContext(() => {})

export function useAviso() {
  return useContext(AvisoContexto)
}

// ---------------------------------------------------------------------
// ALERTAS COMPARTIDAS
// Misma idea que el aviso flotante: cualquier pantalla puede leer el
// resumen de alertas con  const alertas = useAlertas()
//   alertas.recordatorios -> { vencidos, hoy, proximos, total }
// ---------------------------------------------------------------------
const AlertasContexto = createContext({
  recordatorios: { vencidos: 0, hoy: 0, proximos: 0, total: 0 },
})

export function useAlertas() {
  return useContext(AlertasContexto)
}

// Clave para recordar (mientras la pestaña esté abierta) que ya se mostró
// el aviso flotante, y no repetirlo en cada cambio de sección
const CLAVE_AVISO_RECORDATORIOS = 'vc_aviso_recordatorios'

// ---------------------------------------------------------------------
// OPCIONES DEL MENÚ
//   id     -> nombre interno de la sección
//   texto  -> lo que se lee en el menú
//   ruta   -> la dirección a la que lleva
//   lista  -> true si la pantalla ya está construida. Si es false, al
//             tocarla aparece un aviso de "disponible pronto".
//   icono  -> el dibujo (SVG de línea), o "relleno" para la huella
//   soloAdmin -> (opcional) true si la opción solo la ven los administradores
// Cuando termines una sección nueva, cambia su "lista" a true.
// ---------------------------------------------------------------------
const MENU = [
  {
    id: 'inicio', texto: 'Inicio', ruta: '/inicio', lista: true,
    icono: (
      <>
        <rect x="3" y="3" width="7" height="9" rx="1" />
        <rect x="14" y="3" width="7" height="5" rx="1" />
        <rect x="14" y="12" width="7" height="9" rx="1" />
        <rect x="3" y="16" width="7" height="5" rx="1" />
      </>
    ),
  },
  {
    id: 'dashboard', texto: 'Dashboard', ruta: '/dashboard', lista: true, soloAdmin: true,
    icono: (
      <>
        <path d="M3 3v18h18" />
        <path d="M8 17v-5M13 17V7M18 17v-8" />
      </>
    ),
  },
  { id: 'mascotas', texto: 'Mascotas', ruta: '/mascotas', lista: true, relleno: true },
  {
    id: 'historias', texto: 'Historias clínicas', ruta: '/historias', lista: true,
    icono: (
      <>
        <rect x="8" y="2" width="8" height="4" rx="1" />
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
        <path d="M12 11h4M12 16h4M8 11h.01M8 16h.01" />
      </>
    ),
  },
  {
    id: 'citas', texto: 'Citas', ruta: '/citas', lista: true,
    icono: (
      <>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" />
      </>
    ),
  },
  {
    id: 'recordatorios', texto: 'Recordatorios', ruta: '/recordatorios', lista: true,
    icono: (
      <>
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </>
    ),
  },
  {
    id: 'inventario', texto: 'Inventario', ruta: '/inventario', lista: true,
    icono: (
      <>
        <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
        <path d="m8.5 8.5 7 7" />
      </>
    ),
  },
  {
    id: 'veterinarios', texto: 'Veterinarios', ruta: '/veterinarios', lista: true,
    icono: (
      <>
        <path d="M11 2v2M5 2v2" />
        <path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1" />
        <path d="M8 15a6 6 0 0 0 12 0v-3" />
        <circle cx="20" cy="10" r="2" />
      </>
    ),
  },
  // HU-12: el perfil de quien tiene la sesión iniciada
  {
    id: 'perfil', texto: 'Mi perfil', ruta: '/perfil', lista: true,
    icono: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
  },
]

// ---------------------------------------------------------------------
// PEQUEÑOS COMPONENTES
// ---------------------------------------------------------------------

// Dibujo de la huella, definido una sola vez para reutilizarlo con
// <use href="#huella"> en cualquier parte de las pantallas internas
function SimboloHuella() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <symbol id="huella" viewBox="0 0 64 64">
        <ellipse cx="12" cy="29" rx="6" ry="8.5" transform="rotate(-22 12 29)" />
        <ellipse cx="25" cy="15" rx="6.5" ry="9" transform="rotate(-8 25 15)" />
        <ellipse cx="39" cy="15" rx="6.5" ry="9" transform="rotate(8 39 15)" />
        <ellipse cx="52" cy="29" rx="6" ry="8.5" transform="rotate(22 52 29)" />
        <path d="M32 31c-9 0-18 9-18 18 0 6 4.5 9 10 9 3 0 5.5-1.5 8-1.5s5 1.5 8 1.5c5.5 0 10-3 10-9 0-9-9-18-18-18z" />
      </symbol>
    </svg>
  )
}

// Ícono de una opción: la huella rellena o un dibujo de línea
function Icono({ trazos, relleno }) {
  if (relleno) {
    return (
      <svg className="icono icono-relleno" viewBox="0 0 64 64">
        <use href="#huella" />
      </svg>
    )
  }
  return (
    <svg className="icono" viewBox="0 0 24 24">
      {trazos}
    </svg>
  )
}

// ---------------------------------------------------------------------
// COMPONENTE PRINCIPAL
// ---------------------------------------------------------------------
export default function Layout() {
  const navigate = useNavigate()
  const ubicacion = useLocation()

  // Alertas de recordatorios (vencidos, de hoy y próximos)
  const [recordatorios, setRecordatorios] = useState({ vencidos: 0, hoy: 0, proximos: 0, total: 0 })

  // ¿Está abierto el menú emergente del celular?
  const [menuAbierto, setMenuAbierto] = useState(false)

  // El aviso flotante: su texto y si se está viendo
  const [aviso, setAviso] = useState({ texto: '', visible: false })
  const temporizador = useRef(null)

  const cerrarMenu = () => setMenuAbierto(false)

  // Muestra un aviso breve que desaparece solo a los pocos segundos
  const mostrarAviso = useCallback((texto) => {
    setAviso({ texto, visible: true })
    clearTimeout(temporizador.current)
    temporizador.current = setTimeout(() => {
      setAviso((anterior) => ({ ...anterior, visible: false }))
    }, Math.max(2600, texto.length * 55)) // los avisos largos se quedan más tiempo
  }, [])

  // Consulta los recordatorios al entrar y cada vez que se cambia de
  // sección, así el circulito del menú se actualiza solo después de marcar
  // un recordatorio como cumplido. El aviso flotante sale una sola vez.
  useEffect(() => {
    let sigueAbierto = true
    async function revisar() {
      try {
        const { ok, datos } = await api('/api/recordatorios')
        if (!sigueAbierto || !ok || !Array.isArray(datos)) return
        const resumen = alertasRecordatorios(datos)
        setRecordatorios(resumen)
        if (resumen.total > 0 && !sessionStorage.getItem(CLAVE_AVISO_RECORDATORIOS)) {
          sessionStorage.setItem(CLAVE_AVISO_RECORDATORIOS, '1')
          mostrarAviso(textoRecordatorios(resumen))
        }
      } catch (error) {
        // Si falla, simplemente no se muestran alertas
      }
    }
    revisar()
    return () => {
      sigueAbierto = false
    }
  }, [ubicacion.pathname, mostrarAviso])

  // Con la tecla Esc se cierra el menú emergente del celular.
  // (useEffect se ejecuta al aparecer el componente; la función que
  // devuelve se ejecuta al desaparecer, para "limpiar".)
  useEffect(() => {
    function alPulsarTecla(evento) {
      if (evento.key === 'Escape') setMenuAbierto(false)
    }
    document.addEventListener('keydown', alPulsarTecla)
    return () => document.removeEventListener('keydown', alPulsarTecla)
  }, [])

  // Para las secciones que todavía no están listas
  function avisarPendiente(evento) {
    evento.preventDefault()
    cerrarMenu()
    mostrarAviso('Esta sección estará disponible pronto')
  }

  function salir() {
    sessionStorage.removeItem(CLAVE_AVISO_RECORDATORIOS) // al volver a entrar, avisa de nuevo
    cerrarSesion()
    navigate('/')
  }

  return (
    <AvisoContexto.Provider value={mostrarAviso}>
      <AlertasContexto.Provider value={{ recordatorios }}>
      <SimboloHuella />

      <div className="app">
        {/* Huellitas decorativas de la parte de arriba (solo adorno) */}
        <div className="fondo-huellas" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>

        {/* MENÚ PRINCIPAL: barra lateral en computador, tarjeta emergente en celular */}
        <nav
          className={'menu-lateral' + (menuAbierto ? ' abierto' : '')}
          id="menu-lateral"
          aria-label="Menú principal"
        >
          <div className="menu-marca">
            <svg className="icono icono-relleno" style={{ width: 30, height: 30 }} viewBox="0 0 64 64">
              <use href="#huella" />
            </svg>
            VetConnect
          </div>

          <ul className="menu-lista">
            {/* Las opciones marcadas como "soloAdmin" solo se muestran a administradores */}
            {MENU.filter((item) => !item.soloAdmin || esAdmin()).map((item) => (
              <li key={item.id}>
                {item.lista ? (
                  // NavLink marca solo cuál es la sección actual (clase "activa")
                  <NavLink
                    to={item.ruta}
                    className={({ isActive }) => (isActive ? 'activa' : undefined)}
                    onClick={cerrarMenu}
                  >
                    <Icono trazos={item.icono} relleno={item.relleno} />
                    {item.texto}
                    {/* Circulito rojo: hay recordatorios que atender */}
                    {item.id === 'recordatorios' && recordatorios.total > 0 && (
                      <span
                        className="insignia"
                        aria-label={`${recordatorios.total} recordatorios por atender`}
                      >
                        {recordatorios.total}
                      </span>
                    )}
                  </NavLink>
                ) : (
                  <a href="#" onClick={avisarPendiente}>
                    <Icono trazos={item.icono} relleno={item.relleno} />
                    {item.texto}
                  </a>
                )}
              </li>
            ))}
          </ul>

          {/* Espacio libre del menú lateral con huellitas (solo computador) */}
          <div className="menu-huellas" aria-hidden="true">
            <i />
            <i />
          </div>

          <button type="button" className="menu-salir" onClick={salir}>
            <svg className="icono" viewBox="0 0 24 24">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5" />
              <path d="M21 12H9" />
            </svg>
            Cerrar sesión
          </button>
        </nav>

        {/* Capa oscura detrás del menú emergente del celular: al tocarla se cierra */}
        <div className={'velo' + (menuAbierto ? ' visible' : '')} onClick={cerrarMenu} />

        {/* AQUÍ SE DIBUJA LA PANTALLA DE CADA SECCIÓN (inicio, veterinarios...) */}
        <Outlet />

        {/* BARRA INFERIOR DEL CELULAR: menú, inicio y perfil (en computador no se ve) */}
        <div className="barra-movil">
          <button
            type="button"
            aria-label="Abrir menú"
            aria-expanded={menuAbierto}
            onClick={() => setMenuAbierto(!menuAbierto)}
          >
            <svg className="icono" viewBox="0 0 24 24">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <NavLink
            to="/inicio"
            aria-label="Inicio"
            className={({ isActive }) => (isActive ? 'activo' : undefined)}
          >
            <svg className="icono" viewBox="0 0 24 24">
              <path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <path d="M9 22V12h6v10" />
            </svg>
          </NavLink>

          {/* Perfil: lleva a la pantalla "Mi perfil" (se marca como activo al estar en ella) */}
          <NavLink
            to="/perfil"
            aria-label="Perfil"
            className={({ isActive }) => (isActive ? 'activo' : undefined)}
            onClick={cerrarMenu}
          >
            <svg className="icono" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <circle cx="12" cy="10" r="3" />
              <path d="M7 20.7a5 5 0 0 1 10 0" />
            </svg>
          </NavLink>
        </div>

        {/* AVISO FLOTANTE */}
        <div className={'toast' + (aviso.visible ? ' visible' : '')} role="status">
          {aviso.texto}
        </div>
      </div>
      </AlertasContexto.Provider>
    </AvisoContexto.Provider>
  )
}
