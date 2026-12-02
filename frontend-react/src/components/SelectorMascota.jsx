// =====================================================================
// VetConnect (React) - Selector de mascota con buscador
// Archivo: frontend-react/src/components/SelectorMascota.jsx
//
// Qué hace este archivo:
// Es el campo que se usa en los formularios para elegir una mascota
// (por ejemplo, al crear una historia clínica o una cita). En vez de una
// lista larguísima, la persona escribe parte del nombre de la mascota o
// de su propietario, y aparecen las coincidencias para elegir.
//
// Cuando ya hay una mascota elegida, muestra su tarjeta con un botón
// "Cambiar". Si "bloqueado" es true (por ejemplo, al entrar desde la ficha
// de una mascota), no deja cambiarla.
//
// Cómo se usa:
//   <SelectorMascota id="hc-mascota" mascotas={mascotas} valor={mascotaId} onCambio={setMascotaId} />
//
//   mascotas -> la lista completa de mascotas (la que devuelve /api/mascotas)
//   valor    -> el id de la mascota elegida, o null si no hay ninguna
//   onCambio -> se llama con el id de la mascota elegida (o null al tocar "Cambiar")
// =====================================================================

import { useEffect, useRef, useState } from 'react'
import { normalizar } from '../utils.js'
import { Avatar } from './Ficha.jsx'

// Cuántas coincidencias se muestran como máximo en la lista desplegable
const MAXIMO_OPCIONES = 8

function capitalizar(texto) {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : ''
}

export default function SelectorMascota({ id, mascotas, valor, onCambio, bloqueado = false }) {
  const [texto, setTexto] = useState('') // lo que se está escribiendo en el buscador
  const [abierto, setAbierto] = useState(false) // ¿está desplegada la lista de coincidencias?
  const contenedor = useRef(null)

  const elegida = mascotas.find((m) => m.id === valor)

  // La lista se cierra al tocar fuera del selector
  useEffect(() => {
    function alTocarFuera(evento) {
      if (contenedor.current && !contenedor.current.contains(evento.target)) setAbierto(false)
    }
    document.addEventListener('mousedown', alTocarFuera)
    return () => document.removeEventListener('mousedown', alTocarFuera)
  }, [])

  // ---------- Ya hay una mascota elegida: muestra su tarjeta ----------
  if (elegida) {
    return (
      <div className="selector-elegido">
        <Avatar foto={elegida.foto} nombre={elegida.nombre} tipo="mascota" />
        <div className="selector-datos">
          <strong>{elegida.nombre}</strong>
          <small>
            {capitalizar(elegida.especie)}
            {elegida.raza ? ` · ${elegida.raza}` : ''} · Propietario: {elegida.propietario.nombre_completo}
          </small>
        </div>
        {!bloqueado && (
          <button type="button" className="btn btn-secundario btn-chico" onClick={() => onCambio(null)}>
            Cambiar
          </button>
        )}
      </div>
    )
  }

  // ---------- Todavía no hay: buscador con coincidencias ----------
  // Si se escriben varias palabras, deben aparecer todas (en el nombre de la
  // mascota, su especie, su raza o los datos de su propietario)
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean)
  const opciones = mascotas
    .filter((m) => {
      const datos = normalizar(
        [m.nombre, m.especie, m.raza, m.propietario.nombre_completo, m.propietario.documento].join(' ')
      )
      return palabras.every((palabra) => datos.includes(palabra))
    })
    .slice(0, MAXIMO_OPCIONES)

  return (
    <div className="selector" ref={contenedor}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={abierto}
        autoComplete="off"
        placeholder="Busca por el nombre de la mascota o de su propietario..."
        value={texto}
        onChange={(evento) => {
          setTexto(evento.target.value)
          setAbierto(true)
        }}
        onFocus={() => setAbierto(true)}
      />

      {abierto && (
        <ul className="selector-lista" role="listbox">
          {mascotas.length === 0 ? (
            <li className="selector-vacio">Todavía no hay mascotas registradas.</li>
          ) : opciones.length === 0 ? (
            <li className="selector-vacio">No encontramos mascotas con ese nombre.</li>
          ) : (
            opciones.map((m) => (
              <li key={m.id} role="option">
                <button
                  type="button"
                  className="selector-opcion"
                  onClick={() => {
                    onCambio(m.id)
                    setTexto('')
                    setAbierto(false)
                  }}
                >
                  <Avatar foto={m.foto} nombre={m.nombre} tipo="mascota" />
                  <span>
                    <strong>{m.nombre}</strong>
                    <small>
                      {capitalizar(m.especie)}
                      {m.raza ? ` · ${m.raza}` : ''} · {m.propietario.nombre_completo}
                    </small>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
