export function inicializarMenuMovil() {
  const btnMenu = document.getElementById('btn-menu') || document.querySelector('.menu-toggle');
  const navMenu = document.getElementById('nav-menu') || document.querySelector('.nav-links');

  if (!btnMenu || !navMenu) return;

  const alternarMenu = (forzarCierre = false) => {
    if (forzarCierre) {
      navMenu.classList.remove('activo');
    } else {
      navMenu.classList.toggle('activo');
    }
    const estaActivo = navMenu.classList.contains('activo');
    btnMenu.classList.toggle('activo', estaActivo);
    btnMenu.setAttribute('aria-expanded', String(estaActivo));
  };

  btnMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    alternarMenu();
  });

  navMenu.querySelectorAll('a').forEach((enlace) => {
    enlace.addEventListener('click', () => alternarMenu(true));
  });

  document.addEventListener('click', (e) => {
    if (navMenu.classList.contains('activo') && !navMenu.contains(e.target) && !btnMenu.contains(e.target)) {
      alternarMenu(true);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navMenu.classList.contains('activo')) {
      alternarMenu(true);
    }
  });
}

export function formatearPrecio(monto = 0) {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    minimumFractionDigits: 2
  }).format(Number(monto) || 0);
}

export function formatearFecha(fechaString, incluirHora = false) {
  if (!fechaString) return 'Sin fecha';
  const fecha = new Date(fechaString);
  if (isNaN(fecha.getTime())) return 'Fecha inválida';

  const opciones = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(incluirHora && { hour: '2-digit', minute: '2-digit' })
  };

  return fecha.toLocaleDateString('es-PE', opciones);
}

export function escaparHTML(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function debounce(funcion, tiempoEspera = 300) {
  let temporizador;
  return function (...args) {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => funcion.apply(this, args), tiempoEspera);
  };
}