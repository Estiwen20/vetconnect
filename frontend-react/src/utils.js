// =====================================================================
// VetConnect (React) - Herramientas pequeñas compartidas
// Archivo: frontend-react/src/utils.js
//
// Qué hace este archivo:
// Guarda funciones sencillas que varias pantallas necesitan. Por ahora,
// la que sirve para los buscadores (veterinarios, mascotas, etc.).
// =====================================================================

// Pasa el texto a minúsculas y le quita las tildes, para que al buscar
// "gomez" también aparezca "Gómez", y "MEDICINA" encuentre "medicina".
export function normalizar(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}
