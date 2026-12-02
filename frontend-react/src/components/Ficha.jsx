// =====================================================================
// VetConnect (React) - Componentes de las fichas
// Archivo: frontend-react/src/components/Ficha.jsx
//
// Qué hace este archivo:
// Reúne las piezas con las que se arma la tarjeta de cada veterinario
// o mascota, para que todas las listas de la app se vean igual de
// ordenadas. Los estilos están en tarjetas.css.
//
// Las listas muestran tarjetas pequeñas (FichaCompacta): solo lo
// necesario para identificar a cada uno. Al tocar una tarjeta se abre su
// perfil completo (Perfil), y al tocar la foto, se ve en grande
// (VisorFoto), como en WhatsApp.
//
// Así se usa la ficha completa (ejemplo con un veterinario):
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

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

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
  flecha: <path d="m9 18 6-6-6-6" />,
  etiqueta: (
    <>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <path d="M7.5 7.5h.01" />
    </>
  ),
  pastilla: (
    <>
      <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
      <path d="m8.5 8.5 7 7" />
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

export function Avatar({ foto, nombre, tipo = 'persona', grande = false, ampliable = false }) {
  // Si la foto no carga, se anota cuál fue para mostrar el respaldo
  const [fotoRota, setFotoRota] = useState(null)
  const [visorAbierto, setVisorAbierto] = useState(false)
  const verFoto = foto && fotoRota !== foto

  // Color según el nombre (suma de sus letras)
  const suma = [...String(nombre ?? '')].reduce((total, letra) => total + letra.charCodeAt(0), 0)
  const color = PALETA[suma % PALETA.length]

  const circulo = (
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

  // Con "ampliable" y una foto, el círculo es un botón: al tocarlo se
  // abre la foto en grande. stopPropagation evita que el toque también
  // abra la tarjeta que lo contiene.
  if (ampliable && verFoto) {
    return (
      <>
        <button
          type="button"
          className="avatar-boton"
          aria-label={`Ver la foto de ${nombre}`}
          title="Ver foto"
          onClick={(evento) => {
            evento.stopPropagation()
            setVisorAbierto(true)
          }}
        >
          {circulo}
        </button>
        {visorAbierto && <VisorFoto foto={foto} nombre={nombre} onCerrar={() => setVisorAbierto(false)} />}
      </>
    )
  }

  return circulo
}

// ---------------------------------------------------------------------
// VISOR DE FOTO (la foto en grande, como en WhatsApp)
// Se ve sobre toda la pantalla, con el fondo oscuro. Se cierra tocando
// el fondo, con la X o con la tecla Esc.
// Se dibuja directamente en <body> (createPortal) para que ninguna
// tarjeta ni ventana pueda recortarlo o taparlo.
// ---------------------------------------------------------------------
export function VisorFoto({ foto, nombre, onCerrar }) {
  const cerrarRef = useRef(onCerrar)
  useEffect(() => {
    cerrarRef.current = onCerrar
  })

  useEffect(() => {
    function alPulsarTecla(evento) {
      if (evento.key === 'Escape') cerrarRef.current()
    }
    document.addEventListener('keydown', alPulsarTecla)
    return () => document.removeEventListener('keydown', alPulsarTecla)
  }, [])

  return createPortal(
    <div
      className="visor-fondo"
      role="dialog"
      aria-modal="true"
      aria-label={`Foto de ${nombre}`}
      onClick={(evento) => {
        evento.stopPropagation()
        onCerrar()
      }}
    >
      <button
        type="button"
        className="visor-cerrar"
        aria-label="Cerrar la foto"
        onClick={(evento) => {
          evento.stopPropagation()
          onCerrar()
        }}
      >
        &times;
      </button>
      {/* Tocar la foto misma no la cierra */}
      <img className="visor-imagen" src={foto} alt={`Foto de ${nombre}`} onClick={(evento) => evento.stopPropagation()} />
      <p className="visor-nombre">{nombre}</p>
    </div>,
    document.body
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

// ---------------------------------------------------------------------
// FICHA COMPACTA (la tarjeta pequeña de las listas)
// Muestra solo lo necesario para identificar a cada uno. Al tocarla se
// llama a onAbrir (normalmente, para abrir su perfil completo).
//   apagada    -> true para verla en gris (por ejemplo, un inhabilitado)
//   avatar     -> el <Avatar /> (conviene pasarle ampliable)
//   titulo     -> el nombre
//   subtitulo  -> una línea debajo del nombre (opcional)
//   linea      -> otra línea corta con un ícono, por ejemplo el propietario (opcional)
//   iconoLinea -> el nombre del ícono de esa línea
//   etiquetas  -> uno o varios <Chip /> (opcional)
//   onAbrir    -> qué hacer al tocar la tarjeta
// ---------------------------------------------------------------------
export function FichaCompacta({ apagada = false, avatar, titulo, subtitulo, linea, iconoLinea, etiquetas, onAbrir }) {
  return (
    <article
      className={'tarjeta-mini' + (apagada ? ' apagada' : '')}
      role="button"
      tabIndex={0}
      aria-label={`Ver la ficha de ${titulo}`}
      onClick={onAbrir}
      onKeyDown={(evento) => {
        // Con el teclado, Enter o espacio abren la tarjeta
        if (evento.target === evento.currentTarget && (evento.key === 'Enter' || evento.key === ' ')) {
          evento.preventDefault()
          onAbrir()
        }
      }}
    >
      {avatar}
      <div className="tarjeta-mini-texto">
        <h3>{titulo}</h3>
        {subtitulo && <p className="tarjeta-mini-sub">{subtitulo}</p>}
        {linea && (
          <p className="tarjeta-mini-linea">
            <Icono nombre={iconoLinea} />
            <span>{linea}</span>
          </p>
        )}
        {etiquetas && <div className="chips">{etiquetas}</div>}
      </div>
      <span className="tarjeta-mini-flecha">
        <Icono nombre="flecha" />
      </span>
    </article>
  )
}

// ---------------------------------------------------------------------
// PERFIL (la ficha completa, dentro de una ventana)
// Foto grande centrada con el nombre y las etiquetas arriba, todos los
// datos en el medio y los botones abajo.
//   avatar    -> el <Avatar grande ampliable /> de la cabeza
//   titulo    -> el nombre
//   subtitulo -> una línea debajo del nombre (opcional)
//   etiquetas -> uno o varios <Chip /> (opcional)
//   acciones  -> los botones del pie (opcional)
//   children  -> los <Dato /> del cuerpo
// ---------------------------------------------------------------------
export function Perfil({ avatar, titulo, subtitulo, etiquetas, acciones, children }) {
  return (
    <div className="perfil">
      <div className="perfil-cabeza">
        {avatar}
        <h3>{titulo}</h3>
        {subtitulo && <p className="ficha-subtitulo">{subtitulo}</p>}
        {etiquetas && <div className="chips">{etiquetas}</div>}
      </div>

      <div className="ficha-cuerpo">{children}</div>

      {acciones && <div className="perfil-pie">{acciones}</div>}
    </div>
  )
}
