// =====================================================================
// VetConnect (React) - Componentes de las fichas
// Archivo: frontend-react/src/components/Ficha.jsx
//
// Qué hace este archivo:
// Reúne las piezas con las que se arma la tarjeta de cada veterinario
// o mascota, para que todas las listas de la app se vean igual de
// ordenadas. Los estilos están en tarjetas.css.
//
// Así se usan (ejemplo con un veterinario):
//
//   <Ficha
//     avatar={<Avatar foto={v.foto} nombre={v.nombre_completo} />}
//     titulo={v.nombre_completo}
//     subtitulo={v.especialidad}
//     etiquetas={<Chip>Activo</Chip>}
//     acciones={<button className="btn btn-secundario btn-chico">Editar</button>}
//   >
//     <Dato icono="telefono" etiqueta="Teléfono">{v.telefono}</Dato>
//   </Ficha>
// =====================================================================

import { useState } from 'react'

// ---------------------------------------------------------------------
// ÍCONOS
// Dibujos de línea que se usan al lado de cada dato. Se usan por su
// nombre:  <Icono nombre="telefono" />
// ---------------------------------------------------------------------
const TRAZOS = {
  documento: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </>
  ),
  tarjeta: (
    <>
      <circle cx="12" cy="9" r="6" />
      <path d="m8.5 14-1.5 7 5-3 5 3-1.5-7" />
    </>
  ),
  telefono: (
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />
  ),
  correo: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-10 6L2 7" />
    </>
  ),
  reloj: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  ubicacion: (
    <>
      <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  persona: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  alerta: (
    <>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
  calendario: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  peso: (
    <>
      <path d="M6 7h12l2 13H4z" />
      <circle cx="12" cy="4" r="2" />
    </>
  ),
  etiqueta: (
    <>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <path d="M7.5 7.5h.01" />
    </>
  ),
}

export function Icono({ nombre }) {
  return (
    <svg className="icono" viewBox="0 0 24 24" aria-hidden="true">
      {TRAZOS[nombre]}
    </svg>
  )
}

// ---------------------------------------------------------------------
// AVATAR (foto redonda)
//   foto    -> dirección de la foto (puede ser null)
//   nombre  -> se usa para las iniciales y como texto alternativo
//   tipo    -> 'persona' (muestra iniciales) o 'mascota' (muestra una huellita)
//   grande  -> true para la versión más grande
// Si no hay foto, o no se puede cargar, muestra las iniciales o la huellita.
// ---------------------------------------------------------------------

// Colores suaves para las iniciales; cada nombre siempre toma el mismo
const PALETA = [
  { fondo: '#e7f7ee', texto: '#0d8a47' },
  { fondo: '#e8ecfb', texto: '#4a56b8' },
  { fondo: '#f6e8fb', texto: '#8a2fa8' },
  { fondo: '#fff1dc', texto: '#a85f00' },
  { fondo: '#fdecec', texto: '#a12622' },
]

function iniciales(nombre) {
  const palabras = String(nombre ?? '').trim().split(/\s+/).filter(Boolean)
  return palabras
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('')
}

export function Avatar({ foto, nombre, tipo = 'persona', grande = false }) {
  // Si la foto no carga, se anota cuál fue para mostrar el respaldo
  const [fotoRota, setFotoRota] = useState(null)
  const verFoto = foto && fotoRota !== foto

  // Color según el nombre (suma de sus letras)
  const suma = [...String(nombre ?? '')].reduce((total, letra) => total + letra.charCodeAt(0), 0)
  const color = PALETA[suma % PALETA.length]

  return (
    <div
      className={'avatar' + (grande ? ' avatar-grande' : '')}
      style={!verFoto && tipo === 'persona' ? { background: color.fondo, color: color.texto } : undefined}
    >
      {verFoto ? (
        <img src={foto} alt={`Foto de ${nombre}`} loading="lazy" onError={() => setFotoRota(foto)} />
      ) : tipo === 'mascota' ? (
        <span className="avatar-huella" />
      ) : (
        iniciales(nombre)
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// CHIP (etiqueta de color)
//   color -> 'verde' (por defecto), 'gris', 'azul', 'morado', 'naranja' o 'rojo'
// ---------------------------------------------------------------------
export function Chip({ color = 'verde', icono, children }) {
  return (
    <span className={'chip' + (color !== 'verde' ? ` chip-${color}` : '')}>
      {icono && <Icono nombre={icono} />}
      {children}
    </span>
  )
}

// ---------------------------------------------------------------------
// DATO (ícono + etiqueta pequeña + valor)
//   icono    -> nombre del ícono
//   etiqueta -> el título pequeño (por ejemplo, "Documento")
//   ancho    -> true para que ocupe toda la fila (por defecto va en media fila)
//   alerta   -> true para resaltarlo en rojo (por ejemplo, una alergia)
// ---------------------------------------------------------------------
export function Dato({ icono, etiqueta, ancho = false, alerta = false, children }) {
  return (
    <div className={'dato' + (ancho ? ' dato-ancho' : '') + (alerta ? ' dato-alerta' : '')}>
      <Icono nombre={icono} />
      <div className="dato-contenido">
        <span className="dato-etiqueta">{etiqueta}</span>
        {children}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// FICHA (la tarjeta completa)
//   apagada   -> true para verla en gris (por ejemplo, un inhabilitado)
//   avatar    -> el <Avatar /> de la cabeza
//   titulo    -> el nombre
//   subtitulo -> una línea debajo del nombre (opcional)
//   etiquetas -> uno o varios <Chip /> debajo del subtítulo (opcional)
//   acciones  -> los botones del pie (opcional)
//   children  -> los <Dato /> del cuerpo
// ---------------------------------------------------------------------
export function Ficha({ apagada = false, avatar, titulo, subtitulo, etiquetas, acciones, children }) {
  return (
    <article className={'ficha' + (apagada ? ' apagada' : '')}>
      <div className="ficha-banda" />

      <div className="ficha-cabeza">
        {avatar}
        <div className="ficha-titulo">
          <h3>{titulo}</h3>
          {subtitulo && <p className="ficha-subtitulo">{subtitulo}</p>}
          {etiquetas && <div className="chips ficha-etiquetas">{etiquetas}</div>}
        </div>
      </div>

      <div className="ficha-cuerpo">{children}</div>

      {acciones && <div className="ficha-pie">{acciones}</div>}
    </article>
  )
}
