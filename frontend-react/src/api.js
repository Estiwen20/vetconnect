// =====================================================================
// VetConnect (React) - Sesión y llamadas al servidor
// Archivo: frontend-react/src/api.js
//
// Qué hace este archivo:
// Reúne en un solo lugar todo lo que las pantallas necesitan para
// hablar con el servidor y recordar quién inició sesión:
//   - leerSesion / guardarSesion / cerrarSesion: manejan el "pase de
//     entrada" (token) y los datos del usuario, guardados en el navegador
//   - api(url, opciones): hace una petición al servidor enviando el
//     token (para las rutas que piden sesión iniciada)
//   - iniciarSesion, validarInvitacion y registrarseConInvitacion: rutas públicas
//   - subirFoto y quitarFoto: manejan la foto de un veterinario o de una mascota
//
// Las pantallas lo usan así:
//   import { api } from './api.js'
//   const { ok, datos } = await api('/api/veterinarios')
// =====================================================================

// Nombres con los que se guardan los datos en el navegador
// (los mismos que usaba la versión en HTML)
const CLAVE_TOKEN = 'vc_token'
const CLAVE_USUARIO = 'vc_usuario'

// ---------------------------------------------------------------------
// SESIÓN
// ---------------------------------------------------------------------

// Lee la sesión guardada. Devuelve el usuario ({ id, correo, rol }) si
// hay sesión, o null si no la hay.
export function leerSesion() {
  try {
    const token = localStorage.getItem(CLAVE_TOKEN)
    const usuario = JSON.parse(localStorage.getItem(CLAVE_USUARIO))
    return token && usuario ? usuario : null
  } catch (error) {
    return null // si los datos guardados están dañados, se ignoran
  }
}

// Guarda el token y el usuario después de iniciar sesión
export function guardarSesion(token, usuario) {
  localStorage.setItem(CLAVE_TOKEN, token)
  localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario))
}

// Borra la sesión guardada (cerrar sesión)
export function cerrarSesion() {
  localStorage.removeItem(CLAVE_TOKEN)
  localStorage.removeItem(CLAVE_USUARIO)
}

// ¿La persona con sesión iniciada es administrador? Sirve para mostrar u
// ocultar botones. La seguridad real está en el servidor, que vuelve a
// comprobar el rol en cada petición.
export function esAdmin() {
  return leerSesion()?.rol === 'administrador'
}

// ---------------------------------------------------------------------
// PETICIONES AL SERVIDOR
// ---------------------------------------------------------------------

// Función interna que hace la petición. Si "conToken" es true, envía el
// token de la sesión. Si el cuerpo (body) es un objeto, lo convierte a
// JSON automáticamente.
async function peticion(url, opciones = {}, conToken = true) {
  const headers = { 'Content-Type': 'application/json' }
  if (conToken) {
    headers['Authorization'] = 'Bearer ' + localStorage.getItem(CLAVE_TOKEN)
  }

  const body =
    opciones.body !== undefined && typeof opciones.body !== 'string'
      ? JSON.stringify(opciones.body)
      : opciones.body

  const respuesta = await fetch(url, { ...opciones, headers, body })

  // Si el servidor no responde JSON válido, usamos un objeto vacío
  const datos = await respuesta.json().catch(() => ({}))
  return { respuesta, ok: respuesta.ok, datos }
}

// Petición para las rutas que piden sesión iniciada (veterinarios,
// mascotas, etc.). Devuelve { ok: true/false, datos: lo que respondió
// el servidor }. Si el token venció (error 401), cierra la sesión y
// lleva a la página de bienvenida.
export async function api(url, opciones = {}) {
  const { respuesta, ok, datos } = await peticion(url, opciones, true)

  if (respuesta.status === 401) {
    cerrarSesion()
    window.location.replace('/')
    return { ok: false, datos: { mensaje: 'Tu sesión expiró' } }
  }

  return { ok, datos }
}

// ---------------------------------------------------------------------
// LOGIN Y REGISTRO
// Estas dos rutas son públicas: no llevan token, y un error 401 aquí
// solo significa "contraseña incorrecta", no "sesión vencida".
// ---------------------------------------------------------------------

// Inicia sesión. Si las credenciales son correctas, guarda la sesión.
export async function iniciarSesion(correo, password) {
  const { ok, datos } = await peticion(
    '/api/auth/login',
    { method: 'POST', body: { correo, password } },
    false
  )
  if (ok) guardarSesion(datos.token, datos.usuario)
  return { ok, datos }
}

// Revisa que el token de una invitación sea válido. Si lo es, devuelve
// { correo, nombre } para mostrarlos en la pantalla de registro.
export async function validarInvitacion(token) {
  const { ok, datos } = await peticion(
    '/api/auth/invitacion?token=' + encodeURIComponent(token),
    { method: 'GET' },
    false
  )
  return { ok, datos }
}

// Crea la cuenta de un veterinario con su invitación (no inicia sesión
// por sí sola). El correo y el rol los define la invitación en el servidor.
export async function registrarseConInvitacion(token, password) {
  const { ok, datos } = await peticion(
    '/api/auth/registro',
    { method: 'POST', body: { token, password } },
    false
  )
  return { ok, datos }
}

// ---------------------------------------------------------------------
// RECUPERACIÓN DE CONTRASEÑA (HU-10)
// También son rutas públicas: no llevan token.
// ---------------------------------------------------------------------

// Pide que se envíe al correo un enlace para crear una nueva contraseña.
// El servidor responde siempre lo mismo, exista o no el correo.
export async function solicitarRecuperacion(correo) {
  const { ok, datos } = await peticion(
    '/api/auth/olvide-password',
    { method: 'POST', body: { correo } },
    false
  )
  return { ok, datos }
}

// Guarda la nueva contraseña. "token" es el que venía en el enlace del correo.
export async function restablecerPassword(token, password) {
  const { ok, datos } = await peticion(
    '/api/auth/restablecer-password',
    { method: 'POST', body: { token, password } },
    false
  )
  return { ok, datos }
}

// ---------------------------------------------------------------------
// FOTOS (veterinarios y mascotas)
// ---------------------------------------------------------------------

// Sube (o reemplaza) la foto de un veterinario o de una mascota.
//   tipo    -> 'veterinarios' o 'mascotas'
//   id      -> el número del veterinario o de la mascota
//   archivo -> la imagen (un Blob o File)
// Las fotos no viajan como JSON sino como "formulario con archivo", por
// eso aquí no se usa la función api(): el navegador arma solo el tipo de
// contenido, y solo hay que enviar el token.
export async function subirFoto(tipo, id, archivo) {
  const formulario = new FormData()
  formulario.append('foto', archivo, 'foto.jpg')

  const respuesta = await fetch(`/api/fotos/${tipo}/${id}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + localStorage.getItem(CLAVE_TOKEN) },
    body: formulario,
  })

  if (respuesta.status === 401) {
    cerrarSesion()
    window.location.replace('/')
    return { ok: false, datos: { mensaje: 'Tu sesión expiró' } }
  }

  const datos = await respuesta.json().catch(() => ({}))
  return { ok: respuesta.ok, datos }
}

// Quita la foto de un veterinario o de una mascota
export function quitarFoto(tipo, id) {
  return api(`/api/fotos/${tipo}/${id}`, { method: 'DELETE' })
}
