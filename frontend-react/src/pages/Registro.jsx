// =====================================================================
// VetConnect (React) - Pantalla "Crear mi cuenta" (invitación)
// Archivo: frontend-react/src/pages/Registro.jsx
//
// Qué hace este archivo:
// Es la pantalla a la que lleva el enlace del correo de invitación
// (dirección "/registro?token=..."). Primero le pregunta al servidor si
// la invitación sirve; si sirve, muestra el correo (bloqueado, no se
// puede cambiar) y pide crear la contraseña dos veces.
//
// El rol NO se elige aquí: lo define la invitación. Quien entre sin
// invitación válida no puede crear ninguna cuenta.
//
// Es pública (no pide sesión) y usa los estilos de landing.css y
// recuperacion.css, igual que RestablecerPassword.jsx.
// =====================================================================

import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { registrarseConInvitacion, validarInvitacion } from '../api.js'
import CampoClave from '../components/CampoClave.jsx'
import './landing.css'
import './recuperacion.css'

export default function Registro() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') || '' // el que viene en el enlace del correo

  // 'validando' | 'valida' | 'invalida'
  const [estado, setEstado] = useState(token ? 'validando' : 'invalida')
  const [invitacion, setInvitacion] = useState(null) // { correo, nombre }
  const [errorInvitacion, setErrorInvitacion] = useState('')

  const [password, setPassword] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [mensaje, setMensaje] = useState(null) // { tipo: 'error' | 'exito', texto }
  const [cargando, setCargando] = useState(false)
  const [listo, setListo] = useState(false) // true cuando la cuenta ya se creó

  // Al abrir la pantalla, revisa que la invitación sea válida
  useEffect(() => {
    if (!token) return undefined
    let cancelado = false

    validarInvitacion(token)
      .then(({ ok, datos }) => {
        if (cancelado) return
        if (ok) {
          setInvitacion(datos)
          setEstado('valida')
        } else {
          setErrorInvitacion(datos.mensaje || '')
          setEstado('invalida')
        }
      })
      .catch(() => {
        if (cancelado) return
        setErrorInvitacion('No se pudo conectar con el servidor')
        setEstado('invalida')
      })

    return () => {
      cancelado = true
    }
  }, [token])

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
      const { ok, datos } = await registrarseConInvitacion(token, password)
      if (ok) {
        setListo(true)
        setMensaje({ tipo: 'exito', texto: datos.mensaje })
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
    <div className="landing">
      <main className="pagina-clave">
        <div className="acceso-modal">
          <span className="huella deco deco-verde" aria-hidden="true" />

          <div className="acceso-cabecera">
            <span className="huella" />
            <h1>VetConnect</h1>
            <p>Crea tu cuenta</p>
          </div>

          {estado === 'validando' && <p className="texto">Revisando tu invitación...</p>}

          {estado === 'invalida' && (
            <>
              <div className="mensaje error" role="alert">
                {errorInvitacion ||
                  'Este enlace está incompleto o ya no es válido. Pide a un administrador que te envíe una invitación nueva.'}
              </div>
              <button
                type="button"
                className="btn-enviar"
                onClick={() => navigate('/', { state: { abrir: 'login' } })}
              >
                Ir a iniciar sesión
              </button>
            </>
          )}

          {estado === 'valida' && listo && (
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
          )}

          {estado === 'valida' && !listo && (
            <>
              {invitacion?.nombre && <p className="texto">Hola, {invitacion.nombre}. Solo falta crear tu contraseña.</p>}

              {mensaje && (
                <div className={'mensaje ' + mensaje.tipo} role="alert">
                  {mensaje.texto}
                </div>
              )}

              <form className="formulario" onSubmit={enviar} noValidate>
                <div className="campo">
                  <label htmlFor="registro-correo">Correo electrónico</label>
                  <input id="registro-correo" type="email" value={invitacion?.correo || ''} readOnly disabled />
                </div>
                <CampoClave
                  id="registro-password"
                  etiqueta="Contraseña"
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  valor={password}
                  alCambiar={setPassword}
                />
                <CampoClave
                  id="registro-confirmar"
                  etiqueta="Repite la contraseña"
                  placeholder="Escríbela otra vez"
                  autoComplete="new-password"
                  valor={confirmar}
                  alCambiar={setConfirmar}
                />
                <button type="submit" className="btn-enviar" disabled={cargando}>
                  {cargando ? 'Creando cuenta...' : 'Crear mi cuenta'}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  )
}
