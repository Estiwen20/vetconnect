// =====================================================================
// VetConnect (React) - Pantalla "Nueva contraseña" (HU-10)
// Archivo: frontend-react/src/pages/RestablecerPassword.jsx
//
// Qué hace este archivo:
// Es la pantalla a la que lleva el enlace del correo de recuperación
// (dirección "/restablecer-password?token=..."). Pide la nueva
// contraseña dos veces y se la manda al servidor junto con el token.
//
// Es pública (no pide sesión) y se adapta a computador y celular.
// Usa los estilos de landing.css (por eso va dentro de ".landing") y
// de recuperacion.css.
// =====================================================================

import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { restablecerPassword } from '../api.js'
import CampoClave from '../components/CampoClave.jsx'
import './landing.css'
import './recuperacion.css'

export default function RestablecerPassword() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') || '' // el que viene en el enlace del correo

  const [password, setPassword] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [mensaje, setMensaje] = useState(null) // { tipo: 'error' | 'exito', texto }
  const [cargando, setCargando] = useState(false)
  const [listo, setListo] = useState(false) // true cuando la contraseña ya cambió
  const [enlaceInvalido, setEnlaceInvalido] = useState(false)

  async function enviar(evento) {
    evento.preventDefault()
    setMensaje(null)

    // Revisiones rápidas antes de molestar al servidor
    if (password.length < 6) {
      setMensaje({ tipo: 'error', texto: 'La contraseña debe tener al menos 6 caracteres' })
      return
    }
    if (password !== confirmar) {
      setMensaje({ tipo: 'error', texto: 'Las contraseñas no coinciden' })
      return
    }

    setCargando(true)
    try {
      const { ok, datos } = await restablecerPassword(token, password)
      if (ok) {
        setListo(true)
        setMensaje({ tipo: 'exito', texto: datos.mensaje })
      } else {
        // Un error 400 por enlace vencido o ya usado: se ofrece pedir otro
        if (/enlace/i.test(datos.mensaje || '')) setEnlaceInvalido(true)
        setMensaje({ tipo: 'error', texto: datos.mensaje || 'No se pudo cambiar la contraseña' })
      }
    } catch (error) {
      setMensaje({ tipo: 'error', texto: 'No se pudo conectar con el servidor' })
    } finally {
      setCargando(false)
    }
  }

  // Si alguien entra a esta dirección sin el token, no hay nada que hacer
  const sinToken = !token

  return (
    <div className="landing">
      <main className="pagina-clave">
        <div className="acceso-modal">
          <span className="huella deco deco-verde" aria-hidden="true" />

          <div className="acceso-cabecera">
            <span className="huella" />
            <h1>VetConnect</h1>
            <p>Crea tu nueva contraseña</p>
          </div>

          {sinToken ? (
            <>
              <div className="mensaje error" role="alert">
                Este enlace está incompleto. Abre el enlace completo que te enviamos al correo
                o solicita uno nuevo.
              </div>
              <Link to="/" state={{ abrir: 'recuperar' }} className="btn-enviar como-enlace">
                Solicitar un enlace nuevo
              </Link>
            </>
          ) : listo ? (
            <>
              {mensaje && (
                <div className={'mensaje ' + mensaje.tipo} role="status">
                  {mensaje.texto}
                </div>
              )}
              <button
                type="button"
                className="btn-enviar"
                onClick={() => navigate('/', { state: { abrir: 'login' } })}
              >
                Iniciar sesión
              </button>
            </>
          ) : (
            <>
              {mensaje && (
                <div className={'mensaje ' + mensaje.tipo} role="alert">
                  {mensaje.texto}
                </div>
              )}

              <form className="formulario" onSubmit={enviar} noValidate>
                <CampoClave
                  id="nueva-password"
                  etiqueta="Nueva contraseña"
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  valor={password}
                  alCambiar={setPassword}
                />
                <CampoClave
                  id="confirmar-password"
                  etiqueta="Repite la contraseña"
                  placeholder="Escríbela otra vez"
                  autoComplete="new-password"
                  valor={confirmar}
                  alCambiar={setConfirmar}
                />
                <button type="submit" className="btn-enviar" disabled={cargando}>
                  {cargando ? 'Guardando...' : 'Guardar contraseña'}
                </button>
              </form>

              {enlaceInvalido && (
                <Link to="/" state={{ abrir: 'recuperar' }} className="enlace-texto">
                  Solicitar un enlace nuevo
                </Link>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
