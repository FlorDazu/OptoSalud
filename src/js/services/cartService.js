import { db, auth } from '../firebase/config.js';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from 'firebase/firestore';
import { escaparHTML, formatearPrecio } from './ui-utils.js';

/* =====================================================
   CONFIGURACIÓN
===================================================== */
const CART_KEY = 'optosalud_cart';
const COL_CARRITOS = 'carritos';

const CATEGORIAS_SUGERIDAS = [
  { id: 'limpieza', etiqueta: 'Limpieza' },
  { id: 'accesorios', etiqueta: 'Accesorios' },
  { id: 'gotas', etiqueta: 'Gotas' }
];

const CATALOGO_SUGERIDO = [
  { id: 'sugerido-limpieza-1', nombre: 'Paño de microfibra premium', precio: 15, categoria: 'limpieza' },
  { id: 'sugerido-limpieza-2', nombre: 'Solución limpiadora de lentes 60 ml', precio: 22, categoria: 'limpieza' },
  { id: 'sugerido-limpieza-3', nombre: 'Kit de limpieza portátil', precio: 29, categoria: 'limpieza' },
  { id: 'sugerido-accesorio-1', nombre: 'Estuche rígido protector', precio: 25, categoria: 'accesorios' },
  { id: 'sugerido-accesorio-2', nombre: 'Cordón ajustable para gafas', precio: 12, categoria: 'accesorios' },
  { id: 'sugerido-accesorio-3', nombre: 'Almohadillas antideslizantes', precio: 18, categoria: 'accesorios' },
  { id: 'sugerido-gotas-1', nombre: 'Lágrimas artificiales 10 ml', precio: 32, categoria: 'gotas' },
  { id: 'sugerido-gotas-2', nombre: 'Solución humectante ocular', precio: 38, categoria: 'gotas' },
  { id: 'sugerido-gotas-3', nombre: 'Gotas descongestionantes', precio: 26, categoria: 'gotas' }
];

/* =====================================================
   ESTADO LOCAL
===================================================== */
let cart = leerCarritoLocal();
let sugerenciasAbiertas = false;
let categoriaSugerida = 'limpieza';
let listenersInicializados = false;

function leerCarritoLocal() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CART_KEY));
    return Array.isArray(guardado) ? guardado.map(normalizarItem).filter(Boolean) : [];
  } catch (error) {
    console.warn('No se pudo leer el carrito local:', error);
    return [];
  }
}

function normalizarItem(item) {
  if (!item) return null;
  const precio = Number(item.precio);
  const cantidad = Number(item.cantidad);
  return {
    id: String(item.id ?? Date.now()),
    nombre: String(item.nombre ?? 'Producto'),
    precio: Number.isFinite(precio) ? precio : 0,
    cantidad: Number.isFinite(cantidad) && cantidad > 0 ? cantidad : 1
  };
}

function guardarCarritoLocal() {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch (error) {
    console.warn('No se pudo guardar el carrito local:', error);
  }
}

/* =====================================================
   SINCRONIZACIÓN CON FIRESTORE
===================================================== */
async function persistirCarrito(uid = auth?.currentUser?.uid) {
  if (!uid) return;

  const totalMonto = cart.reduce((acc, item) => acc + item.precio * item.cantidad, 0);

  try {
    await setDoc(
      doc(db, COL_CARRITOS, uid),
      {
        uid,
        items: cart,
        totalMonto,
        ultimaActualizacion: serverTimestamp()
      },
      { merge: true }
    );
  } catch (error) {
    console.warn('No se pudo sincronizar el carrito con Firestore:', error);
  }
}

function saveCart() {
  guardarCarritoLocal();
  const uid = auth?.currentUser?.uid;
  if (uid) persistirCarrito(uid);
}

/**
 * Carga el carrito remoto del paciente y lo fusiona con el carrito local
 * (así los productos agregados como invitado no se pierden al iniciar sesión).
 */
export async function loadUserCart(uid) {
  if (!uid) return cart;

  try {
    const snap = await getDoc(doc(db, COL_CARRITOS, uid));
    const remotos = snap.exists() && Array.isArray(snap.data().items)
      ? snap.data().items.map(normalizarItem).filter(Boolean)
      : [];

    const fusionados = [...remotos];
    cart.forEach((local) => {
      const existente = fusionados.find((item) => item.id === local.id);
      if (existente) {
        existente.cantidad = Math.max(existente.cantidad, local.cantidad);
      } else {
        fusionados.push(local);
      }
    });

    cart = fusionados;
    guardarCarritoLocal();
    renderCart();
    await persistirCarrito(uid);
  } catch (error) {
    console.warn('No se pudo cargar el carrito del paciente:', error);
  }

  return cart;
}

/* =====================================================
   LIMPIEZA
===================================================== */
/** Limpia únicamente el carrito local (al cerrar sesión o navegar como invitado). */
export function clearCartLocal() {
  cart = [];
  try {
    localStorage.removeItem(CART_KEY);
  } catch (error) {
    console.warn('No se pudo limpiar el carrito local:', error);
  }
  renderCart();
}

/** Limpia el carrito local y el documento remoto (tras procesar una compra). */
export async function clearCart() {
  const uid = auth?.currentUser?.uid;

  if (uid) {
    try {
      await setDoc(
        doc(db, COL_CARRITOS, uid),
        {
          uid,
          items: [],
          totalMonto: 0,
          ultimaActualizacion: serverTimestamp()
        },
        { merge: true }
      );
    } catch (error) {
      console.warn('No se pudo vaciar el carrito en Firestore:', error);
    }
  }

  clearCartLocal();
}

/* =====================================================
   OPERACIONES DEL CARRITO
===================================================== */
export function addToCart(product) {
  const item = normalizarItem({
    id: product.id || Date.now(),
    nombre: product.nombre,
    precio: product.precio,
    cantidad: 1
  });

  const existente = cart.find((x) => x.id === item.id);
  if (existente) {
    existente.cantidad += 1;
  } else {
    cart.push(item);
  }

  saveCart();
  renderCart();
  openCart();
}

export function removeFromCart(id) {
  cart = cart.filter((item) => item.id !== String(id));
  saveCart();
  renderCart();
}

/** Devuelve una copia de los ítems actuales del carrito. */
export function obtenerCarrito() {
  return cart.map((item) => ({ ...item }));
}

/** Devuelve el monto total de los productos del carrito. */
export function obtenerTotalCarrito() {
  return cart.reduce((acc, item) => acc + item.precio * item.cantidad, 0);
}

/* =====================================================
   RENDERIZADO
===================================================== */
function obtenerElementos() {
  return {
    drawer: document.getElementById('cart-drawer'),
    items: document.getElementById('cart-items'),
    count: document.getElementById('cart-count'),
    total: document.getElementById('cart-total-price'),
    checkout: document.getElementById('btn-checkout'),
    sugerencias: document.getElementById('cart-sugerencias')
  };
}

function renderCart() {
  const els = obtenerElementos();
  if (!els.items) return;

  const totalItems = cart.reduce((acc, item) => acc + item.cantidad, 0);
  const totalPrice = cart.reduce((acc, item) => acc + item.precio * item.cantidad, 0);

  if (els.count) els.count.textContent = totalItems;
  if (els.total) els.total.textContent = formatearPrecio(totalPrice);

  if (cart.length === 0) {
    els.items.innerHTML = '<p class="cart-vacio">Tu carrito está vacío.</p>';
    if (els.checkout) els.checkout.disabled = true;
  } else {
    if (els.checkout) els.checkout.disabled = false;

    els.items.innerHTML = cart.map((item) => `
      <div class="cart-item">
        <div>
          <strong class="cart-item__nombre">${escaparHTML(item.nombre)}</strong>
          <small class="cart-item__detalle">${formatearPrecio(item.precio)} x ${item.cantidad}</small>
        </div>
        <div class="cart-item__acciones">
          <strong class="cart-item__subtotal">${formatearPrecio(item.precio * item.cantidad)}</strong>
          <button class="btn-eliminar-item" data-id="${escaparHTML(item.id)}" title="Eliminar del carrito" aria-label="Eliminar ${escaparHTML(item.nombre)}">&times;</button>
        </div>
      </div>
    `).join('');

    els.items.querySelectorAll('.btn-eliminar-item').forEach((btn) => {
      btn.addEventListener('click', () => removeFromCart(btn.dataset.id));
    });
  }

  renderSugerencias(els.sugerencias);
}

/**
 * Acordeón de productos sugeridos dentro del drawer del carrito.
 * Incluye filtro por pestañas y botones "+ Añadir".
 */
function renderSugerencias(contenedor) {
  if (!contenedor) return;

  const tabs = CATEGORIAS_SUGERIDAS.map((cat) => `
    <button
      type="button"
      class="cart-sugerencias__tab ${cat.id === categoriaSugerida ? 'activa' : ''}"
      data-categoria="${cat.id}"
      role="tab"
      aria-selected="${cat.id === categoriaSugerida}">
      ${cat.etiqueta}
    </button>
  `).join('');

  const productos = CATALOGO_SUGERIDO.filter((p) => p.categoria === categoriaSugerida);

  const lista = productos.map((p) => `
    <div class="cart-sugerencia">
      <div>
        <strong>${escaparHTML(p.nombre)}</strong>
        <small>${formatearPrecio(p.precio)}</small>
      </div>
      <button
        type="button"
        class="cart-sugerencia__agregar"
        data-accion="agregar-sugerido"
        data-id="${escaparHTML(p.id)}">
        + Añadir
      </button>
    </div>
  `).join('');

  contenedor.innerHTML = `
    <div class="cart-sugerencias__caja">
      <button
        type="button"
        class="cart-sugerencias__toggle"
        id="cart-sugerencias-toggle"
        aria-expanded="${sugerenciasAbiertas}"
        aria-controls="cart-sugerencias-panel">
        <span>Productos sugeridos</span>
        <span class="cart-sugerencias__flecha ${sugerenciasAbiertas ? 'abierta' : ''}" aria-hidden="true">▼</span>
      </button>

      <div class="cart-sugerencias__panel" id="cart-sugerencias-panel" ${sugerenciasAbiertas ? '' : 'hidden'}>
        <div class="cart-sugerencias__tabs" role="tablist">
          ${tabs}
        </div>
        <div class="cart-sugerencias__lista">
          ${lista}
        </div>
      </div>
    </div>
  `;

  if (contenedor.dataset.inicializado === 'true') return;
  contenedor.dataset.inicializado = 'true';

  contenedor.addEventListener('click', (e) => {
    const toggle = e.target.closest('#cart-sugerencias-toggle');
    if (toggle) {
      sugerenciasAbiertas = !sugerenciasAbiertas;
      renderSugerencias(contenedor);
      return;
    }

    const tab = e.target.closest('.cart-sugerencias__tab');
    if (tab) {
      categoriaSugerida = tab.dataset.categoria;
      renderSugerencias(contenedor);
      return;
    }

    const agregar = e.target.closest('[data-accion="agregar-sugerido"]');
    if (agregar) {
      const producto = CATALOGO_SUGERIDO.find((p) => p.id === agregar.dataset.id);
      if (producto) addToCart(producto);
    }
  });
}

/* =====================================================
   DRAWER
===================================================== */
export function openCart() {
  document.getElementById('cart-drawer')?.classList.add('active');
}

export function closeCart() {
  document.getElementById('cart-drawer')?.classList.remove('active');
}

/* =====================================================
   INICIALIZACIÓN
===================================================== */
/**
 * Garantiza que el header y el drawer del carrito existan en todas las
 * páginas que cargan main.js (el index ya los trae en su HTML).
 */
function ensureCartMarkup() {
  if (!document.getElementById('cart-toggle')) {
    const acciones = document.querySelector('.nav__acciones');
    if (acciones) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'cart-toggle';
      btn.className = 'nav__cart-btn';
      btn.setAttribute('aria-label', 'Ver carrito de compras');
      btn.innerHTML = '🛒 <span class="cart-count" id="cart-count">0</span>';

      const referencia = document.getElementById('contenedor-auth')
        || acciones.querySelector('.btn-cita')
        || null;
      acciones.insertBefore(btn, referencia);
    }
  }

  if (!document.getElementById('cart-drawer')) {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="cart-drawer" id="cart-drawer">
        <div class="cart-drawer__overlay" id="cart-overlay"></div>
        <div class="cart-drawer__content">
          <div class="cart-drawer__header">
            <h3>Tu Carrito 🛒</h3>
            <button class="cart-drawer__close" id="cart-close" type="button" aria-label="Cerrar carrito">&times;</button>
          </div>

          <div class="cart-drawer__items" id="cart-items"></div>
          <div class="cart-drawer__sugerencias" id="cart-sugerencias"></div>

          <div class="cart-drawer__footer">
            <div class="cart-total">
              <span>Total estimado:</span>
              <strong id="cart-total-price">S/ 0.00</strong>
            </div>
            <button class="btn btn--azul" id="btn-checkout" type="button" disabled style="width: 100%;">
              Procesar Compra
            </button>
          </div>
        </div>
      </div>
    `);
  }
}

export function initCart() {
  ensureCartMarkup();

  if (!listenersInicializados) {
    document.getElementById('cart-toggle')?.addEventListener('click', openCart);
    document.getElementById('cart-close')?.addEventListener('click', closeCart);
    document.getElementById('cart-overlay')?.addEventListener('click', closeCart);
    document.getElementById('btn-checkout')?.addEventListener('click', procesarPedido);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeCart();
    });

    listenersInicializados = true;
  }

  renderCart();
}

/* =====================================================
   CHECKOUT
===================================================== */
function rutaCheckout() {
  const estaEnSubcarpeta = window.location.pathname.includes('/src/pages/');
  return estaEnSubcarpeta ? './checkout.html' : './src/pages/checkout.html';
}

/**
 * El botón "Procesar Compra" deriva al checkout dedicado, donde se
 * completan los datos de envío, pago y confirmación del pedido.
 */
export function procesarPedido() {
  if (cart.length === 0) return;
  closeCart();
  window.location.href = rutaCheckout();
}
