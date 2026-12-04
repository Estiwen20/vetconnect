// =====================================================================
// VetConnect (React) - Página de bienvenida
// Archivo: frontend-react/src/pages/Landing.jsx
//
// Qué hace este archivo:
// Es la página de entrada de la app (dirección "/"). Tiene:
//   1. Una barra superior con los botones "Iniciar sesión" y "Registrarse"
//   2. Un bloque grande de bienvenida con el logo
//   3. Una sección con lo que ofrece la app
//   4. Una guía rápida para empezar
//   5. Una banda final y el pie de página
//   6. Una ventana emergente con los formularios de inicio de sesión y
//      registro, conectada a las rutas de /api/auth
//
// Si ya hay una sesión iniciada, los botones llevan directo a la app.
// Los estilos están en landing.css (todos empiezan con ".landing").
// =====================================================================

import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { leerSesion, iniciarSesion, registrarse } from '../api.js'
import FormRecuperar from '../components/FormRecuperar.jsx' // HU-10
import './landing.css'

// ---------------------------------------------------------------------
// DATOS DE LA PÁGINA
// Las tarjetas de "qué ofrece" y los pasos de la guía se escriben como
// listas, y más abajo se dibujan recorriéndolas con .map(). Así, para
// cambiar un texto o agregar una tarjeta, solo se edita la lista.
// ---------------------------------------------------------------------
const FUNCIONES = [
  {
    titulo: 'Mascotas y propietarios',
    texto: 'Registra a cada mascota con su dueño, raza, peso y alergias, y encuéntrala en segundos.',
    icono: <span className="huella" />,
  },
  {
    titulo: 'Historias clínicas',
    texto: 'Cada atención se guarda en el historial de la mascota, con diagnóstico, tratamiento y medicamentos, sin borrar lo anterior.',
    icono: (
      <svg className="icono" viewBox="0 0 24 24">
        <rect x="8" y="2" width="8" height="4" rx="1" />
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
        <path d="M12 11h4M12 16h4M8 11h.01M8 16h.01" />
      </svg>
    ),
  },
  {
    titulo: 'Agenda de citas',
    texto: 'Agenda por veterinario y recibe un aviso cuando una cita se cruza con otra.',
    icono: (
      <svg className="icono" viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" />
      </svg>
    ),
  },
  {
    titulo: 'Recordatorios',
    texto: 'Programa las vacunas y los controles de cada mascota y mira cuáles están próximos.',
    icono: (
      <svg className="icono" viewBox="0 0 24 24">
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
    ),
  },
  {
    titulo: 'Inventario de medicamentos',
    texto: 'Lleva el control de lo que hay disponible y detecta cuáles medicamentos se agotaron.',
    icono: (
      <svg className="icono" viewBox="0 0 24 24">
        <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
        <path d="m8.5 8.5 7 7" />
      </svg>
    ),
  },
  {
    titulo: 'Gestión de veterinarios',
    texto: 'Registra al personal con su horario, edita sus datos o inhabilítalo sin perder su historial.',
    icono: (
      <svg className="icono" viewBox="0 0 24 24">
        <path d="M11 2v2M5 2v2" />
        <path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1" />
        <path d="M8 15a6 6 0 0 0 12 0v-3" />
        <circle cx="20" cy="10" r="2" />
      </svg>
    ),
  },
]

const PASOS = [
  { titulo: 'Crea tu cuenta', texto: 'Regístrate con tu correo y elige tu rol.' },
  { titulo: 'Registra a tu equipo', texto: 'Agrega a los veterinarios con su horario de servicio.' },
  { titulo: 'Guarda propietarios y mascotas', texto: 'Anota los datos de cada dueño y de sus mascotas.' },
  { titulo: 'Agenda y atiende', texto: 'Programa citas y guarda cada atención en la historia clínica.' },
]

// Posición, tamaño y giro de las huellitas decorativas de cada sección
const DECO_HERO = [
  { top: '7%', left: '3%', size: 70, giro: -18 },
  { top: '60%', left: '9%', size: 46, giro: 14 },
  { top: '10%', left: '46%', size: 54, giro: 22 },
  { bottom: '20%', left: '42%', size: 80, giro: -12 },
  { top: '9%', right: '4%', size: 90, giro: 16 },
  { bottom: '16%', right: '3%', size: 56, giro: -24 },
]
const DECO_OFRECE = [
  { top: '6%', left: '2%', size: 84, giro: -14 },
  { top: '12%', right: '3%', size: 64, giro: 20 },
  { bottom: '5%', left: '6%', size: 56, giro: 18 },
  { bottom: '4%', right: '7%', size: 90, giro: -20 },
]
const DECO_CTA = [
  { top: '-10px', left: '3%', size: 90, giro: -16 },
  { bottom: '-14px', left: '16%', size: 60, giro: 20 },
  { top: '-6px', right: '14%', size: 56, giro: 14 },
  { bottom: '-18px', right: '3%', size: 96, giro: -22 },
]

// ---------------------------------------------------------------------
// PEQUEÑOS COMPONENTES
// ---------------------------------------------------------------------

// Huellita decorativa de fondo. "color" puede ser "blanca" o "verde".
function Deco({ color, size, giro, top, left, right, bottom }) {
  const estilo = { top, left, right, bottom, width: size, height: size, transform: `rotate(${giro}deg)` }
  return <span className={`huella deco deco-${color}`} style={estilo} aria-hidden="true" />
}

// Palomita de la lista de ventajas
function Check() {
  return (
    <svg className="icono" viewBox="0 0 24 24">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

// Campo de contraseña con su botón "Mostrar / Ocultar"
function CampoClave({ id, etiqueta, valor, alCambiar, placeholder, autoComplete }) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="campo-clave">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          placeholder={placeholder}
          autoComplete={autoComplete}
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
        />
        <button type="button" className="btn-ojo" onClick={() => setVisible(!visible)}>
          {visible ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// VENTANA EMERGENTE: INICIO DE SESIÓN Y REGISTRO
// Solo existe mientras está abierta. Cuando se cierra, React la quita y
// al abrirla de nuevo empieza limpia, sin datos de la vez anterior.
//   pestanaInicial -> 'login' o 'registro'
//   onCerrar       -> función que cierra la ventana
// ---------------------------------------------------------------------
function ModalAcceso({ pestanaInicial, onCerrar }) {
  const navigate = useNavigate()

  const [pestana, setPestana] = useState(pestanaInicial)
  const [mensaje, setMensaje] = useState(null) // { tipo: 'error' | 'exito', texto }
  const [cargando, setCargando] = useState(false)

  // Datos de cada formulario
  const [loginCorreo, setLoginCorreo] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [registroCorreo, setRegistroCorreo] = useState('')
  const [registroPassword, setRegistroPassword] = useState('')
  const [registroRol, setRegistroRol] = useState('veterinario')

  // Mientras la ventana está abierta: se bloquea el movimiento de la
  // página de atrás y la tecla Esc la cierra. Al cerrarse se deja todo
  // como estaba (la función que devuelve useEffect "limpia").
  useEffect(() => {
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function alPulsarTecla(evento) {
      if (evento.key === 'Escape') onCerrar()
    }
    document.addEventListener('keydown', alPulsarTecla)

    return () => {
      document.body.style.overflow = overflowAnterior
      document.removeEventListener('keydown', alPulsarTecla)
    }
  }, [onCerrar])

  // Cambia entre la pestaña de login y la de registro
  function cambiarPestana(cual) {
    setPestana(cual)
    setMensaje(null)
  }

  // INICIAR SESIÓN: manda correo y contraseña al servidor. Si son
  // correctos, la sesión queda guardada y se pasa a la app. Si no,
  // muestra el mensaje de error que mande el servidor.
  async function enviarLogin(evento) {
    evento.preventDefault() // evita que la página se recargue
    setMensaje(null)
    setCargando(true)

    try {
      const { ok, datos } = await iniciarSesion(loginCorreo, loginPassword)
      if (ok) {
        navigate('/inicio')
      } else {
        setMensaje({ tipo: 'error', texto: datos.mensaje || 'No se pudo iniciar sesión' })
      }
    } catch (error) {
      setMensaje({ tipo: 'error', texto: 'No se pudo conectar con el servidor' })
    } finally {
      setCargando(false)
    }
  }

  // CREAR CUENTA: manda correo, contraseña y rol. Si sale bien, pasa a
  // la pestaña de login con el correo ya escrito para que solo pongas la clave.
  async function enviarRegistro(evento) {
    evento.preventDefault()
    setMensaje(null)
    setCargando(true)

    try {
      const { ok, datos } = await registrarse(registroCorreo, registroPassword, registroRol)
      if (ok) {
        setLoginCorreo(registroCorreo.trim())
        setLoginPassword('')
        setRegistroCorreo('')
        setRegistroPassword('')
        setPestana('login')
        setMensaje({ tipo: 'exito', texto: 'Cuenta creada. Ya puedes iniciar sesión.' })
      } else {
        setMensaje({ tipo: 'error', texto: datos.mensaje || 'No se pudo crear la cuenta' })
      }
    } catch (error) {
      setMensaje({ tipo: 'error', texto: 'No se pudo conectar con el servidor' })
    } finally {
      setCargando(false)
    }
  }

  return (
    // Tocar el fondo oscuro (fuera de la ventana) la cierra
    <div
      className="acceso-fondo visible"
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) onCerrar()
      }}
    >
      <div className="acceso-modal" role="dialog" aria-modal="true" aria-labelledby="modal-titulo">
        <button type="button" className="acceso-cerrar" onClick={onCerrar} aria-label="Cerrar">
          &times;
        </button>

        {/* Huella decorativa de la esquina */}
        <span className="huella deco deco-verde" aria-hidden="true" />

        <div className="acceso-cabecera">
          <span className="huella" />
          <h2 id="modal-titulo">VetConnect</h2>
          <p>Todo en un solo lugar</p>
        </div>

        {/* Pestañas para cambiar entre los dos formularios */}
        <div className="pestanas">
          <button
            type="button"
            className={pestana === 'login' ? 'activa' : undefined}
            onClick={() => cambiarPestana('login')}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            className={pestana === 'registro' ? 'activa' : undefined}
            onClick={() => cambiarPestana('registro')}
          >
            Crear cuenta
          </button>
        </div>

        {/* Aquí aparecen los mensajes de error o éxito */}
        {mensaje && (
          <div className={'mensaje ' + mensaje.tipo} role="alert">
            {mensaje.texto}
          </div>
        )}

        {pestana === 'recuperar' ? (
          // HU-10: pide el correo para enviar el enlace de recuperación
          <FormRecuperar correoInicial={loginCorreo} onVolver={() => cambiarPestana('login')} />
        ) : pestana === 'login' ? (
          // "noValidate" apaga los avisos del navegador para que se vean
          // los mensajes en español que manda nuestro servidor
          <form className="formulario" onSubmit={enviarLogin} noValidate>
            <div className="campo">
              <label htmlFor="login-correo">Correo electrónico</label>
              <input
                id="login-correo"
                type="email"
                placeholder="correo@ejemplo.com"
                autoComplete="email"
                autoFocus
                value={loginCorreo}
                onChange={(e) => setLoginCorreo(e.target.value)}
              />
            </div>
            <CampoClave
              id="login-password"
              etiqueta="Contraseña"
              placeholder="Tu contraseña"
              autoComplete="current-password"
              valor={loginPassword}
              alCambiar={setLoginPassword}
            />
            <button type="submit" className="btn-enviar" disabled={cargando}>
              {cargando ? 'Entrando...' : 'Entrar'}
            </button>
            {/* HU-10: lleva al formulario de recuperación */}
            <button type="button" className="enlace-texto" onClick={() => cambiarPestana('recuperar')}>
              ¿Olvidaste tu contraseña?
            </button>
          </form>
        ) : (
          <form className="formulario" onSubmit={enviarRegistro} noValidate>
            <div className="campo">
              <label htmlFor="registro-correo">Correo electrónico</label>
              <input
                id="registro-correo"
                type="email"
                placeholder="correo@ejemplo.com"
                autoComplete="email"
                autoFocus
                value={registroCorreo}
                onChange={(e) => setRegistroCorreo(e.target.value)}
              />
            </div>
            <CampoClave
              id="registro-password"
              etiqueta="Contraseña"
              placeholder="Mínimo 6 caracteres"
              autoComplete="new-password"
              valor={registroPassword}
              alCambiar={setRegistroPassword}
            />
            <div className="campo">
              <label htmlFor="registro-rol">Rol</label>
              <select id="registro-rol" value={registroRol} onChange={(e) => setRegistroRol(e.target.value)}>
                <option value="veterinario">Veterinario</option>
                <option value="administrador">Administrador</option>
              </select>
            </div>
            <button type="submit" className="btn-enviar" disabled={cargando}>
              {cargando ? 'Creando cuenta...' : 'Crear cuenta'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// PÁGINA DE BIENVENIDA
// ---------------------------------------------------------------------
export default function Landing() {
  const navigate = useNavigate()
  const usuario = leerSesion() // null si no hay sesión iniciada

  // Cuál pestaña de la ventana está abierta: 'login', 'registro' o null (cerrada)
  // HU-10: si se llega desde la pantalla "Nueva contraseña", la ventana
  // puede abrirse sola (state.abrir = 'login' o 'recuperar')
  const ubicacion = useLocation()
  const [modal, setModal] = useState(ubicacion.state?.abrir ?? null)
  const cerrarModal = useCallback(() => setModal(null), [])

  // Abre la ventana de acceso. Si ya hay una sesión iniciada, en vez de
  // la ventana lleva directo a la app.
  function abrir(pestana) {
    if (usuario) navigate('/inicio')
    else setModal(pestana)
  }

  return (
    <div className="landing">
      {/* ===========================================================
          BARRA SUPERIOR
          =========================================================== */}
      <header className="barra-superior">
        <div className="barra-contenido">
          <a href="#" className="marca-barra" aria-label="VetConnect, ir al inicio">
            <span className="huella" />
            VetConnect
          </a>

          {/* Enlaces que bajan a cada sección (se esconden en celular) */}
          <nav className="enlaces">
            <a href="#ofrece">Qué ofrece</a>
            <a href="#guia">Cómo empezar</a>
          </nav>

          {/* Botones de acceso. Con sesión iniciada, el primero pasa a
              decir "Mi sesión" y "Registrarse" desaparece. */}
          <div className="barra-botones">
            <button type="button" className="btn btn-borde" onClick={() => abrir('login')}>
              {usuario ? 'Mi sesión' : 'Iniciar sesión'}
            </button>
            {!usuario && (
              <button
                type="button"
                id="btn-barra-registro"
                className="btn btn-verde"
                onClick={() => abrir('registro')}
              >
                Registrarse
              </button>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* ===========================================================
            BLOQUE DE BIENVENIDA
            =========================================================== */}
        <section className="hero">
          {DECO_HERO.map((d, i) => (
            <Deco key={i} color="blanca" {...d} />
          ))}

          <div className="hero-contenido">
            <div>
              <span className="etiqueta">Para veterinarias y su equipo</span>
              <h1>La gestión de tu veterinaria, en un solo lugar</h1>
              <p className="texto">
                VetConnect reemplaza las carpetas y los papeles: historias clínicas, citas,
                recordatorios, inventario y personal, organizados y siempre a la mano.
              </p>
              <div className="hero-botones">
                <button type="button" className="btn btn-blanco btn-grande" onClick={() => abrir('registro')}>
                  Crear cuenta
                </button>
                <button type="button" className="btn btn-borde-blanco btn-grande" onClick={() => abrir('login')}>
                  Iniciar sesión
                </button>
              </div>
              <ul className="ventajas">
                <li><Check />Sin papeleo</li>
                <li><Check />Historias clínicas digitales</li>
                <li><Check />Computador, tablet y celular</li>
              </ul>
            </div>

            {/* Logo de la app (archivo public/img/logo.png) */}
            <div className="hero-logo">
              <img src="/img/logo.png" alt="Logo de VetConnect: todo en un solo lugar" />
            </div>
          </div>
        </section>

        {/* ===========================================================
            QUÉ OFRECE: una tarjeta por cada módulo de la app
            =========================================================== */}
        <section className="seccion seccion-suave" id="ofrece">
          {DECO_OFRECE.map((d, i) => (
            <Deco key={i} color="verde" {...d} />
          ))}

          <div className="contenedor">
            <div className="encabezado-seccion">
              <p className="sobretitulo">Qué ofrece</p>
              <h2>Todo lo que necesita tu veterinaria</h2>
              <p>Cada parte del trabajo diario, ordenada en una sola app.</p>
            </div>

            <div className="rejilla-funciones">
              {FUNCIONES.map((f) => (
                <article className="funcion" key={f.titulo}>
                  <div className="icono-caja">{f.icono}</div>
                  <h3>{f.titulo}</h3>
                  <p>{f.texto}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ===========================================================
            GUÍA RÁPIDA
            =========================================================== */}
        <section className="seccion" id="guia">
          <div className="contenedor">
            <div className="encabezado-seccion">
              <p className="sobretitulo">Guía rápida</p>
              <h2>Empieza en cuatro pasos</h2>
              <p>Este es el orden recomendado para dejar tu veterinaria funcionando.</p>
            </div>

            <div className="pasos">
              {PASOS.map((p, i) => (
                <div className="paso" key={p.titulo}>
                  <div className="numero">{i + 1}</div>
                  <h3>{p.titulo}</h3>
                  <p>{p.texto}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===========================================================
            BANDA FINAL
            =========================================================== */}
        <section className="seccion-cta">
          <div className="cta-caja">
            {DECO_CTA.map((d, i) => (
              <Deco key={i} color="blanca" {...d} />
            ))}

            <h2>¿Listo para dejar el papel?</h2>
            <p>Crea tu cuenta y empieza a organizar tu veterinaria hoy.</p>
            <div className="hero-botones">
              <button type="button" className="btn btn-blanco btn-grande" onClick={() => abrir('registro')}>
                Registrarse
              </button>
              <button type="button" className="btn btn-borde-blanco btn-grande" onClick={() => abrir('login')}>
                Iniciar sesión
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="pie">© 2026 VetConnect · Todo en un solo lugar</footer>

      {/* Ventana de inicio de sesión y registro (solo existe mientras está abierta) */}
      {modal && <ModalAcceso pestanaInicial={modal} onCerrar={cerrarModal} />}
    </div>
  )
}
