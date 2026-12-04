// =====================================================================
// VetConnect (React) - Formulario "¿Olvidaste tu contraseña?"
// Archivo: frontend-react/src/components/FormRecuperar.jsx
//
// Qué hace este archivo:
// Es la vista que aparece dentro de la ventana de acceso (la de la
// Landing) cuando tocas "¿Olvidaste tu contraseña?". Pide el correo y
// le dice al servidor que envíe el enlace de recuperación.
//
//   correoInicial -> el correo que ya se había escrito en el login
//   onVolver      -> función que regresa al formulario de iniciar sesión
// =====================================================================

import { useState } from 'react'
import { solicitarRecuperacion } from '../api.js'
import '../pages/recuperacion.css'

export default function FormRecuperar({ correoInicial = '', onVolver }) {
  const [correo, setCorreo] = useState(correoInicial)
  const [mensaje, setMensaje] = useState(null) // { tipo: 'error' | 'exito', texto }
  const [cargando, setCargando] = useState(false)
  const [enviado, setEnviado] = useState(false)

  async function enviar(evento) {
    evento.preventDefault()
    setMensaje(null)
    setCargando(true)

    try {
      const { ok, datos } = await solicitarRecuperacion(correo)
      if (ok) {
        setEnviado(true)
        setMensaje({ tipo: 'exito', texto: datos.mensaje })
      } else {
        setMensaje({ tipo: 'error', texto: datos.mensaje || 'No se pudo enviar el correo' })
      }
    } catch (error) {
      setMensaje({ tipo: 'error', texto: 'No se pudo conectar con el servidor' })
    } finally {
      setCargando(false)
    }
  }

  return (
    <>
      <div className="recuperar-intro">
        <h3>Recupera tu contraseña</h3>
        <p>Escribe tu correo y te enviaremos un enlace para crear una nueva.</p>
      </div>

      {mensaje && (
        <div className={'mensaje ' + mensaje.tipo} role="alert">
          {mensaje.texto}
        </div>
      )}

      {enviado ? (
        // Ya se envió: se ofrece reenviar por si no llegó
        <button
          type="button"
          className="btn-enviar btn-secundario"
          onClick={() => {
            setEnviado(false)
            setMensaje(null)
          }}
        >
          Enviar de nuevo
        </button>
      ) : (
        <form className="formulario" onSubmit={enviar} noValidate>
          <div className="campo">
            <label htmlFor="recuperar-correo">Correo electrónico</label>
            <input
              id="recuperar-correo"
              type="email"
              placeholder="correo@ejemplo.com"
              autoComplete="email"
              autoFocus
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-enviar" disabled={cargando}>
            {cargando ? 'Enviando...' : 'Enviar enlace'}
          </button>
        </form>
      )}

      <button type="button" className="enlace-texto" onClick={onVolver}>
        Volver a iniciar sesión
      </button>
    </>
  )
}
