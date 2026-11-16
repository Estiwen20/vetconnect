// =====================================================================
// VetConnect - Archivo compartido de las pantallas internas
// Archivo: frontend/js/app.js
//
// Qué hace este archivo:
// Todas las pantallas internas de la app (inicio, veterinarios, mascotas,
// citas, etc.) necesitan lo mismo: revisar que haya sesión iniciada,
// mostrar el menú lateral y la barra inferior del celular, el aviso
// flotante y el botón de cerrar sesión. En lugar de copiar todo eso en
// cada pantalla, lo hacemos UNA sola vez aquí.
//
// Cómo se usa en una pantalla:
//   <div class="app">
//     <main class="contenido"> ...lo propio de la pantalla... </main>
//   </div>
//   <script src="js/app.js" data-pagina="veterinarios"></script>
//
// El valor de data-pagina dice cuál opción del menú se marca como
// actual. Además, este archivo deja disponible un objeto llamado VC con
// herramientas que las pantallas pueden usar (VC.api, VC.mostrarAviso,
// VC.escapar, etc.).
// =====================================================================

(function () {
  'use strict';

  // Guarda cuál pantalla es (viene del atributo data-pagina del <script>)
  const pagina = document.currentScript.dataset.pagina || '';

  // ===================================================================
  // 1. SECCIONES DEL MENÚ
  // ===================================================================

  // Las secciones que ya están construidas. Cuando termines una sección
  // nueva, solo agrega su id a esta lista y el menú la activa solo.
  // Las que no estén aquí muestran un aviso de "disponible pronto".
  const SECCIONES_LISTAS = ['inicio', 'mascotas', 'veterinarios'];

  // Todas las opciones del menú, en el orden en que se muestran.
  //   id     -> nombre interno (el mismo que va en data-pagina)
  //   texto  -> lo que se lee en el menú
  //   href   -> la página a la que lleva
  //   icono  -> el dibujo (SVG de línea) o "relleno" para la huella
  const MENU = [
    {
      id: 'inicio', texto: 'Inicio', href: 'inicio.html',
      icono: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>'
    },
    { id: 'mascotas', texto: 'Mascotas', href: 'mascotas.html', relleno: true },
    {
      id: 'historias', texto: 'Historias clínicas', href: 'historias.html',
      icono: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>'
    },
    {
      id: 'citas', texto: 'Citas', href: 'citas.html',
      icono: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>'
    },
    {
      id: 'recordatorios', texto: 'Recordatorios', href: 'recordatorios.html',
      icono: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'
    },
    {
      id: 'inventario', texto: 'Inventario', href: 'inventario.html',
      icono: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>'
    },
    {
      id: 'veterinarios', texto: 'Veterinarios', href: 'veterinarios.html',
      icono: '<path d="M11 2v2M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>'
    }
  ];

  // Dibujos sueltos que se usan fuera de la lista del menú
  const ICONO_SALIR = '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>';
  const ICONO_MENU = '<path d="M4 6h16M4 12h16M4 18h16"/>';
  const ICONO_CASA = '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>';
  const ICONO_PERFIL = '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M7 20.7a5 5 0 0 1 10 0"/>';

  // Dibujo de la huella, definido una sola vez para reutilizarlo con
  // <use href="#huella"> en cualquier parte de la pantalla
  const SIMBOLO_HUELLA =
    '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' +
    '<symbol id="huella" viewBox="0 0 64 64">' +
    '<ellipse cx="12" cy="29" rx="6" ry="8.5" transform="rotate(-22 12 29)"/>' +
    '<ellipse cx="25" cy="15" rx="6.5" ry="9" transform="rotate(-8 25 15)"/>' +
    '<ellipse cx="39" cy="15" rx="6.5" ry="9" transform="rotate(8 39 15)"/>' +
    '<ellipse cx="52" cy="29" rx="6" ry="8.5" transform="rotate(22 52 29)"/>' +
    '<path d="M32 31c-9 0-18 9-18 18 0 6 4.5 9 10 9 3 0 5.5-1.5 8-1.5s5 1.5 8 1.5c5.5 0 10-3 10-9 0-9-9-18-18-18z"/>' +
    '</symbol></svg>';

  // Arma el <svg> de un ícono de línea o el de la huella rellena
  function svgIcono(trazos, relleno) {
    if (relleno) {
      return '<svg class="icono icono-relleno" viewBox="0 0 64 64"><use href="#huella"/></svg>';
    }
    return '<svg class="icono" viewBox="0 0 24 24">' + trazos + '</svg>';
  }

  // ===================================================================
  // 2. SESIÓN
  // Lee del navegador el "pase de entrada" (token) que guardó el login.
  // ===================================================================
  function leerSesion() {
    try {
      const token = localStorage.getItem('vc_token');
      const usuario = JSON.parse(localStorage.getItem('vc_usuario'));
      return token && usuario ? usuario : null;
    } catch (error) {
      return null; // si los datos guardados están dañados, se ignoran
    }
  }

  // Borra la sesión y vuelve a la página de inicio
  function cerrarSesion() {
    localStorage.removeItem('vc_token');
    localStorage.removeItem('vc_usuario');
    window.location.replace('index.html');
  }

  // ===================================================================
  // 3. HERRAMIENTAS PARA LAS PANTALLAS (objeto VC)
  // ===================================================================

  // Convierte texto "peligroso" en texto seguro antes de mostrarlo en
  // la página (por ejemplo, si alguien escribe < o > en un nombre).
  function escapar(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // Pasa el texto a minúsculas y le quita las tildes, para que al
  // buscar "gomez" también aparezca "Gómez".
  function normalizar(texto) {
    return String(texto ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  // Habla con el servidor enviando el token de la sesión.
  // Devuelve { ok: true/false, datos: lo que respondió el servidor }.
  // Si el token venció (error 401), cierra la sesión y vuelve al inicio.
  async function api(url, opciones = {}) {
    const respuesta = await fetch(url, {
      ...opciones,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + localStorage.getItem('vc_token')
      }
    });

    if (respuesta.status === 401) {
      cerrarSesion();
      return { ok: false, datos: { mensaje: 'Tu sesión expiró' } };
    }

    // Si el servidor no responde JSON válido, usamos un objeto vacío
    const datos = await respuesta.json().catch(() => ({}));
    return { ok: respuesta.ok, datos };
  }

  // Abre y cierra ventanas emergentes (y bloquea el movimiento de la
  // página de atrás mientras hay una abierta)
  function abrirVentana(ventana) {
    ventana.classList.remove('oculto');
    document.body.style.overflow = 'hidden';
  }
  function cerrarVentana(ventana) {
    ventana.classList.add('oculto');
    document.body.style.overflow = '';
  }

  // Deja todo disponible para las pantallas con el nombre VC
  window.VC = {
    usuario: leerSesion(),
    api,
    escapar,
    normalizar,
    abrirVentana,
    cerrarVentana,
    mostrarAviso: function () {}, // se reemplaza más abajo, cuando existe el aviso
    cerrarMenu: function () {}    // se reemplaza más abajo, cuando existe el menú
  };

  // Si no hay sesión iniciada, devuelve a la persona a la página de inicio
  if (!window.VC.usuario) {
    window.location.replace('index.html');
    return;
  }

  // ===================================================================
  // 4. ARMAR EL MENÚ, LA BARRA INFERIOR Y EL AVISO
  // Se insertan dentro del contenedor <div class="app"> de la pantalla.
  // ===================================================================
  const app = document.querySelector('.app');
  if (!app) return;

  // El dibujo de la huella queda disponible para toda la pantalla
  document.body.insertAdjacentHTML('afterbegin', SIMBOLO_HUELLA);

  // Huellitas decorativas de la parte de arriba (solo adorno)
  app.insertAdjacentHTML('afterbegin',
    '<div class="fondo-huellas" aria-hidden="true"><i></i><i></i><i></i></div>');

  // Las opciones del menú. Las que no están listas llevan data-pendiente
  // y muestran un aviso en vez de abrir una página que no existe.
  const opcionesMenu = MENU.map((item) => {
    const lista = SECCIONES_LISTAS.includes(item.id);
    const activa = item.id === pagina ? ' class="activa"' : '';
    const href = lista ? item.href : '#';
    const pendiente = lista ? '' : ' data-pendiente';
    return '<li><a href="' + href + '"' + activa + pendiente + '>' +
      svgIcono(item.icono, item.relleno) + item.texto + '</a></li>';
  }).join('');

  app.insertAdjacentHTML('beforeend',
    // Menú principal: barra lateral en computador, tarjeta emergente en celular
    '<nav class="menu-lateral" id="menu-lateral" aria-label="Menú principal">' +
      '<div class="menu-marca">' +
        '<svg class="icono icono-relleno" style="width:30px;height:30px" viewBox="0 0 64 64"><use href="#huella"/></svg>' +
        'VetConnect' +
      '</div>' +
      '<ul class="menu-lista">' + opcionesMenu + '</ul>' +
      '<div class="menu-huellas" aria-hidden="true"><i></i><i></i></div>' +
      '<button type="button" class="menu-salir" id="btn-salir">' +
        svgIcono(ICONO_SALIR) + 'Cerrar sesión' +
      '</button>' +
    '</nav>' +

    // Capa oscura detrás del menú emergente del celular
    '<div class="velo" id="velo"></div>' +

    // Barra inferior del celular: menú, inicio y perfil
    '<div class="barra-movil">' +
      '<button type="button" id="btn-menu" aria-label="Abrir menú" aria-expanded="false">' +
        svgIcono(ICONO_MENU) +
      '</button>' +
      '<a href="inicio.html"' + (pagina === 'inicio' ? ' class="activo"' : '') + ' aria-label="Inicio">' +
        svgIcono(ICONO_CASA) +
      '</a>' +
      '<a href="#" data-pendiente aria-label="Perfil">' +
        svgIcono(ICONO_PERFIL) +
      '</a>' +
    '</div>' +

    // Aviso flotante breve
    '<div class="toast" id="toast" role="status"></div>'
  );

  // ===================================================================
  // 5. AVISO FLOTANTE
  // Muestra un mensaje corto que desaparece solo.
  // ===================================================================
  const toast = document.getElementById('toast');
  let temporizadorAviso;

  function mostrarAviso(texto) {
    toast.textContent = texto;
    toast.classList.add('visible');
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => toast.classList.remove('visible'), 2600);
  }

  // ===================================================================
  // 6. MENÚ EMERGENTE DEL CELULAR
  // El botón de la izquierda de la barra inferior abre y cierra el menú.
  // También se cierra tocando fuera de él o con la tecla Esc.
  // (En computador el menú siempre está visible y esto no se nota.)
  // ===================================================================
  const menu = document.getElementById('menu-lateral');
  const velo = document.getElementById('velo');
  const btnMenu = document.getElementById('btn-menu');

  function abrirMenu() {
    menu.classList.add('abierto');
    velo.classList.add('visible');
    btnMenu.setAttribute('aria-expanded', 'true');
  }

  function cerrarMenu() {
    menu.classList.remove('abierto');
    velo.classList.remove('visible');
    btnMenu.setAttribute('aria-expanded', 'false');
  }

  btnMenu.addEventListener('click', () => {
    if (menu.classList.contains('abierto')) cerrarMenu();
    else abrirMenu();
  });
  velo.addEventListener('click', cerrarMenu);
  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') cerrarMenu();
  });

  // ===================================================================
  // 7. SECCIONES QUE TODAVÍA NO ESTÁN LISTAS Y CERRAR SESIÓN
  // ===================================================================
  document.querySelectorAll('[data-pendiente]').forEach((enlace) => {
    enlace.addEventListener('click', (evento) => {
      evento.preventDefault();
      cerrarMenu();
      mostrarAviso('Esta sección estará disponible pronto');
    });
  });

  document.getElementById('btn-salir').addEventListener('click', cerrarSesion);

  // Ahora que el aviso y el menú existen, se conectan al objeto VC
  window.VC.mostrarAviso = mostrarAviso;
  window.VC.cerrarMenu = cerrarMenu;

  // Ya está todo armado: muestra la pantalla. (Las pantallas que lo
  // necesitan la ocultan al principio con class="vc-carga" en <html>,
  // para que no parpadee mientras se arma el menú.)
  document.documentElement.classList.remove('vc-carga');
})();