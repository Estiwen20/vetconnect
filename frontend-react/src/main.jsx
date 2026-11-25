// =====================================================================
// VetConnect (React) - Punto de arranque
// Archivo: frontend-react/src/main.jsx
//
// Qué hace este archivo:
// Es lo primero que se ejecuta. Le dice a React que dibuje la app
// dentro del <div id="root"> de index.html, y deja todo preparado:
//   - carga los estilos de VetConnect (estilos.css)
//   - activa el sistema de rutas (BrowserRouter), que permite tener
//     varias pantallas con su propia dirección (/inicio, /veterinarios...)
//     sin recargar la página
// =====================================================================

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'

// Los estilos de toda la app (los mismos que ya usabas)
import './estilos.css'
import './tarjetas.css'

import App from './App.jsx'

// Busca el <div id="root"> y dibuja ahí la app.
// StrictMode solo ayuda a encontrar errores mientras desarrollas;
// no cambia cómo se ve ni se comporta la app.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
