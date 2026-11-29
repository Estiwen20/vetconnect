// =====================================================================
// VetConnect (React) - Ventana emergente reutilizable
// Archivo: frontend-react/src/components/Ventana.jsx
//
// Qué hace este archivo:
// Es la ventana emergente que usan los formularios (registrar y editar)
// y las confirmaciones (por ejemplo, "¿Inhabilitar este veterinario?").
// Se escribe una sola vez aquí y cada pantalla la usa así:
//
//   <Ventana titulo="Nuevo veterinario" onCerrar={cerrar}>
//     ...lo que va dentro de la ventana...
//   </Ventana>
//
// Se encarga de: mostrar el título, cerrarse con la tecla Esc o tocando
// fuera de la ventana, y bloquear el movimiento de la página de atrás
// mientras está abierta.
// En celular sube desde abajo; en computador aparece en el centro
// (eso lo definen los estilos de .modal en estilos.css).
// =====================================================================

import { useEffect, useRef } from 'react'

export default function Ventana({ titulo, onCerrar, children }) {
  // Guarda siempre la versión más reciente de onCerrar, sin tener que
  // volver a preparar los "oyentes" de abajo cada vez que la pantalla cambia.
  const cerrarRef = useRef(onCerrar)
  useEffect(() => {
    cerrarRef.current = onCerrar
  })

  // Mientras la ventana está abierta: se bloquea el movimiento de la
  // página de atrás y la tecla Esc la cierra. Al cerrarse se deja todo
  // como estaba (la función que devuelve useEffect "limpia").
  useEffect(() => {
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function alPulsarTecla(evento) {
      // Si hay una foto en grande abierta, la tecla Esc cierra esa foto
      // (lo hace el visor) y la ventana se queda abierta
      if (evento.key === 'Escape' && !document.querySelector('.visor-fondo')) cerrarRef.current()
    }
    document.addEventListener('keydown', alPulsarTecla)

    return () => {
      document.body.style.overflow = overflowAnterior
      document.removeEventListener('keydown', alPulsarTecla)
    }
  }, [])

  return (
    // Tocar el fondo oscuro (fuera de la ventana) la cierra
    <div
      className="modal-fondo"
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) onCerrar()
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo}>
        <h2>{titulo}</h2>
        {children}
      </div>
    </div>
  )
}
