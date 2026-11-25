// =====================================================================
// VetConnect (React) - Campo para elegir una foto
// Archivo: frontend-react/src/components/CampoFoto.jsx
//
// Qué hace este archivo:
// Es el recuadro que se pone en los formularios (veterinarios y, más
// adelante, mascotas) para elegir la foto. Muestra una vista previa
// redonda, un botón para elegir o cambiar la foto, y otro para quitarla.
//
// Antes de que la foto se suba, la reduce sola (máximo 900 píxeles de
// lado, en JPG). Así una foto de 8 MB tomada con el celular pasa a pesar
// unos 100 KB, se sube rápido y nunca supera el límite del servidor.
//
// IMPORTANTE: este componente NO sube nada. Solo le avisa al formulario
// qué eligió la persona, y el formulario sube la foto cuando guarda el
// veterinario o la mascota.
//
// Cómo se usa:
//   <CampoFoto fotoActual={veterinario?.foto} onCambio={setFoto} />
//
// onCambio recibe un objeto { archivo, quitar }:
//   archivo -> la foto nueva (lista para subir), o null si no eligió ninguna
//   quitar  -> true si pidió quitar la foto que ya tenía
// =====================================================================

import { useEffect, useRef, useState } from 'react'
import { Icono } from './Ficha.jsx'

// Lado máximo de la foto ya reducida, en píxeles
const LADO_MAXIMO = 900

// Reduce una imagen y la convierte a JPG. Devuelve la imagen lista (un Blob).
// Si el archivo no es una imagen que el navegador pueda leer, lanza un error.
async function reducirImagen(archivo) {
  // El navegador "abre" la imagen (y la gira bien si venía de un celular)
  const imagen = await createImageBitmap(archivo)

  // Calcula el tamaño nuevo, sin agrandar nunca la imagen
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height))
  const ancho = Math.round(imagen.width * escala)
  const alto = Math.round(imagen.height * escala)

  // La dibuja en un lienzo del tamaño nuevo. Se pinta antes un fondo
  // blanco, para que las partes transparentes de un PNG no queden negras.
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = alto
  const contexto = lienzo.getContext('2d')
  contexto.fillStyle = '#ffffff'
  contexto.fillRect(0, 0, ancho, alto)
  contexto.drawImage(imagen, 0, 0, ancho, alto)
  if (imagen.close) imagen.close()

  // Del lienzo saca un JPG de buena calidad
  return new Promise((resolver, rechazar) => {
    lienzo.toBlob(
      (blob) => (blob ? resolver(blob) : rechazar(new Error('No se pudo preparar la foto'))),
      'image/jpeg',
      0.85
    )
  })
}

export default function CampoFoto({ fotoActual = null, tipo = 'persona', onCambio }) {
  const [vista, setVista] = useState(null) // dirección temporal de la foto recién elegida
  const [quitada, setQuitada] = useState(false) // true si pidió quitar la foto que ya tenía
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState('')
  const entrada = useRef(null) // el campo de archivo (está escondido; se abre con el botón)

  // Libera de la memoria la vista previa anterior cuando cambia, y al
  // cerrar el formulario (la función que devuelve useEffect "limpia").
  useEffect(() => {
    return () => {
      if (vista) URL.revokeObjectURL(vista)
    }
  }, [vista])

  // La foto que se muestra: la recién elegida, o la que ya tenía (si no la quitó)
  const mostrada = vista ?? (quitada ? null : fotoActual)

  // Se ejecuta cuando la persona elige un archivo
  async function elegir(evento) {
    const archivo = evento.target.files[0]
    evento.target.value = '' // permite volver a elegir el mismo archivo después
    if (!archivo) return

    setError('')
    if (!archivo.type.startsWith('image/')) {
      setError('Ese archivo no es una imagen. Elige una foto JPG, PNG o WEBP.')
      return
    }

    setProcesando(true)
    try {
      const blob = await reducirImagen(archivo)
      setVista(URL.createObjectURL(blob))
      setQuitada(false)
      onCambio({ archivo: blob, quitar: false })
    } catch (e) {
      setError('No se pudo leer esa imagen. Prueba con otra foto.')
    } finally {
      setProcesando(false)
    }
  }

  // Quita la foto: descarta la recién elegida y, si ya tenía una guardada,
  // marca que se debe borrar al guardar
  function quitar() {
    setVista(null)
    setError('')
    if (fotoActual) {
      setQuitada(true)
      onCambio({ archivo: null, quitar: true })
    } else {
      onCambio({ archivo: null, quitar: false })
    }
  }

  // Arrepentirse de quitar la foto guardada
  function deshacer() {
    setQuitada(false)
    onCambio({ archivo: null, quitar: false })
  }

  // El texto de ayuda de abajo cambia según lo que esté pasando
  let ayuda = 'Elige una foto de tu equipo o celular. Se ajusta sola antes de subirla.'
  let claseAyuda = ''
  if (procesando) {
    ayuda = 'Preparando la foto...'
  } else if (error) {
    ayuda = error
    claseAyuda = ' error'
  } else if (vista) {
    ayuda = 'Foto lista: se guardará cuando toques Guardar.'
    claseAyuda = ' exito'
  } else if (quitada) {
    ayuda = 'La foto se quitará cuando toques Guardar.'
  }

  return (
    <div className="campo-foto">
      {/* Vista previa redonda */}
      <div className="avatar avatar-grande">
        {mostrada ? (
          <img src={mostrada} alt="Vista previa de la foto" />
        ) : tipo === 'mascota' ? (
          <span className="avatar-huella" />
        ) : (
          <Icono nombre="persona" />
        )}
      </div>

      <div className="campo-foto-info">
        <p className="campo-foto-titulo">Foto (opcional)</p>

        <div className="campo-foto-botones">
          <button
            type="button"
            className="btn btn-secundario btn-chico"
            disabled={procesando}
            onClick={() => entrada.current.click()}
          >
            {mostrada ? 'Cambiar foto' : 'Elegir foto'}
          </button>

          {mostrada && (
            <button type="button" className="btn btn-peligro btn-chico" onClick={quitar}>
              Quitar
            </button>
          )}

          {quitada && !vista && (
            <button type="button" className="btn btn-secundario btn-chico" onClick={deshacer}>
              Deshacer
            </button>
          )}
        </div>

        <p className={'campo-foto-ayuda' + claseAyuda}>{ayuda}</p>

        {/* Campo de archivo escondido: se abre con el botón de arriba */}
        <input ref={entrada} type="file" accept="image/*" hidden onChange={elegir} />
      </div>
    </div>
  )
}
