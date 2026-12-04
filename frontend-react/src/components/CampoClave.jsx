// =====================================================================
// VetConnect (React) - Campo de contraseña con botón Mostrar / Ocultar
// Archivo: frontend-react/src/components/CampoClave.jsx
//
// Es el mismo campo que ya usa la ventana de login de la Landing, pero
// en su propio archivo para poder usarlo también en la pantalla de
// "Nueva contraseña". Sus estilos (.campo, .campo-clave, .btn-ojo)
// están en landing.css y funcionan dentro de un contenedor ".landing".
// =====================================================================

import { useState } from 'react'

export default function CampoClave({ id, etiqueta, valor, alCambiar, placeholder, autoComplete }) {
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
