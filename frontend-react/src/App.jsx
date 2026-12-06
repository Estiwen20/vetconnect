// =====================================================================
// VetConnect (React) - Componente principal
// Archivo: frontend-react/src/App.jsx
//
// Qué hace este archivo:
// Define qué pantalla se muestra según la dirección del navegador (las
// "rutas"):
//   /        -> página de bienvenida (con inicio de sesión y registro)
//   /restablecer-password -> nueva contraseña (enlace del correo, sin sesión)
//   /registro -> crear cuenta con la invitación que envía un administrador
//   /perfil  -> mi perfil (dentro del Layout, con sesión iniciada)
//   /inicio  -> pantalla de inicio de la app, dentro del Layout (con el
//               menú lateral, la barra inferior y el aviso flotante).
//               Solo entra quien tenga sesión iniciada.
// Cada vez que construyamos una pantalla nueva (veterinarios, mascotas,
// citas...), se agrega aquí una línea <Route> dentro del grupo del Layout.
// =====================================================================

import { Routes, Route, Navigate } from 'react-router'
import { esAdmin, leerSesion } from './api.js'
import Layout from './components/Layout.jsx'
import Landing from './pages/Landing.jsx'
import Inicio from './pages/Inicio.jsx'
import Veterinarios from './pages/Veterinarios.jsx'
import Mascotas from './pages/Mascotas.jsx'
import Historias from './pages/Historias.jsx'
import Citas from './pages/Citas.jsx'
import Inventario from './pages/Inventario.jsx'
import RestablecerPassword from './pages/RestablecerPassword.jsx'
import Registro from './pages/Registro.jsx'
import Recordatorios from './pages/Recordatorios.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Perfil from './pages/Perfil.jsx' // HU-12: perfil de usuario

// ---------------------------------------------------------------------
// RUTA PROTEGIDA
// Envuelve las pantallas que solo deben verse con sesión iniciada. Si no
// hay sesión, redirige a la página de bienvenida ("/").
// ---------------------------------------------------------------------
function RutaProtegida({ children }) {
  return leerSesion() ? children : <Navigate to="/" replace />
}

// Envuelve las pantallas que solo deben ver los administradores. Si la
// persona no es administrador, la lleva al inicio. (La seguridad real está
// en el servidor, que vuelve a comprobar el rol en cada petición.)
function RutaAdmin({ children }) {
  return esAdmin() ? children : <Navigate to="/inicio" replace />
}

// ---------------------------------------------------------------------
// RUTAS
// Cada <Route> dice: "cuando la dirección sea esta, muestra esta pantalla".
// Las pantallas internas van agrupadas dentro de una ruta sin dirección
// propia que lleva el Layout y la protección de sesión: así el menú se
// escribe una sola vez para todas.
// La ruta "*" atrapa cualquier dirección que no exista y lleva a "/".
// ---------------------------------------------------------------------
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      {/* HU-10: pantalla pública a la que lleva el enlace del correo */}
      <Route path="/restablecer-password" element={<RestablecerPassword />} />
      {/* Pantalla pública a la que lleva el enlace de invitación del correo */}
      <Route path="/registro" element={<Registro />} />

      <Route
        element={
          <RutaProtegida>
            <Layout />
          </RutaProtegida>
        }
      >
        <Route path="/inicio" element={<Inicio />} />
        <Route
          path="/dashboard"
          element={
            <RutaAdmin>
              <Dashboard />
            </RutaAdmin>
          }
        />
        {/* HU-12: perfil de quien tiene la sesión iniciada */}
        <Route path="/perfil" element={<Perfil />} />
        <Route path="/veterinarios" element={<Veterinarios />} />
        <Route path="/mascotas" element={<Mascotas />} />
        <Route path="/historias" element={<Historias />} />
        <Route path="/citas" element={<Citas />} />
        <Route path="/inventario" element={<Inventario />} />
        <Route path="/recordatorios" element={<Recordatorios />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
