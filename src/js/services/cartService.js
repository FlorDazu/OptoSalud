import { db, auth } from '../firebase/config.js';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

// Estado global del carrito sincronizado con el navegador
let cart = JSON.parse(localStorage.getItem('optosalud_cart')) || [];

// Referencias a elementos del DOM
const cartToggleBtn = document.getElementById('cart-toggle');
const cartDrawer = document.getElementById('cart-drawer');
const cartCloseBtn = document.getElementById('cart-close');
const cartOverlay = document.getElementById('cart-overlay');
const cartItemsContainer = document.getElementById('cart-items');
const cartCountEl = document.getElementById('cart-count');
const cartTotalPriceEl = document.getElementById('cart-total-price');
const btnCheckout = document.getElementById('btn-checkout');

// --- 1. INICIALIZAR EVENTOS DEL CARRITO ---
export function initCart() {
  if (cartToggleBtn) cartToggleBtn.addEventListener('click', openCart);
  if (cartCloseBtn) cartCloseBtn.addEventListener('click', closeCart);
  if (cartOverlay) cartOverlay.addEventListener('click', closeCart);
  if (btnCheckout) btnCheckout.addEventListener('click', procesarPedido);

  renderCart();
}

// --- 2. AGREGAR PRODUCTOS AL CARRITO ---
export function addToCart(product) {
  const existing = cart.find(item => item.id === product.id);
  if (existing) {
    existing.cantidad += 1;
  } else {
    cart.push({
      id: String(product.id || Date.now()),
      nombre: product.nombre,
      precio: Number(product.precio),
      cantidad: 1
    });
  }
  saveCart();
  renderCart();
  openCart();
}

// --- 3. ELIMINAR UN PRODUCTO DEL CARRITO ---
export function removeFromCart(id) {
  cart = cart.filter(item => item.id !== String(id));
  saveCart();
  renderCart();
}

function saveCart() {
  localStorage.setItem('optosalud_cart', JSON.stringify(cart));
}

// --- 4. RENDERIZAR VISTA EN EL DRAWER LATERAL ---
function renderCart() {
  if (!cartItemsContainer) return;

  const totalItems = cart.reduce((acc, item) => acc + item.cantidad, 0);
  const totalPrice = cart.reduce((acc, item) => acc + (item.precio * item.cantidad), 0);

  if (cartCountEl) cartCountEl.textContent = totalItems;
  if (cartTotalPriceEl) cartTotalPriceEl.textContent = `S/ ${totalPrice.toFixed(2)}`;

  if (cart.length === 0) {
    cartItemsContainer.innerHTML = '<p style="text-align:center; color:#64748b; padding:20px 0;">Tu carrito está vacío.</p>';
    if (btnCheckout) btnCheckout.disabled = true;
    return;
  }

  if (btnCheckout) btnCheckout.disabled = false;

  cartItemsContainer.innerHTML = cart.map(item => `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding:12px 0;">
      <div>
        <strong style="display:block; font-size:14px; color:#0f172a;">${item.nombre}</strong>
        <small style="color:#64748b;">S/ ${item.precio.toFixed(2)} x ${item.cantidad}</small>
      </div>
      <div style="display:flex; align-items:center; gap:12px;">
        <strong style="font-size:14px; color:#0284c7;">S/ ${(item.precio * item.cantidad).toFixed(2)}</strong>
        <button class="btn-eliminar-item" data-id="${item.id}" title="Eliminar del carrito" style="background:none; border:none; color:#ef4444; cursor:pointer; font-size:18px; font-weight:bold;">&times;</button>
      </div>
    </div>
  `).join('');

  // Asignar listeners a cada botón de borrado
  cartItemsContainer.querySelectorAll('.btn-eliminar-item').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const itemId = e.target.dataset.id;
      removeFromCart(itemId);
    });
  });
}

function openCart() {
  if (cartDrawer) cartDrawer.classList.add('active');
}

function closeCart() {
  if (cartDrawer) cartDrawer.classList.remove('active');
}

// --- 5. ENVIAR EL PEDIDO A FIRESTORE ---
async function procesarPedido() {
  if (cart.length === 0) return;

  const user = auth?.currentUser;
  let clienteNombre = '';
  let clienteTelefono = '';

  if (user) {
    clienteNombre = user.displayName || user.email;
    clienteTelefono = prompt("Confirma tu número de WhatsApp para la entrega:") || "Sin número";
  } else {
    clienteNombre = prompt("Ingresa tu Nombre Completo para la atención:") || "Paciente Web";
    clienteTelefono = prompt("Ingresa tu número de WhatsApp para confirmar tu pedido:") || "Sin número";
  }

  if (!clienteNombre) return;

  btnCheckout.disabled = true;
  btnCheckout.textContent = "Procesando...";

  try {
    const total = cart.reduce((acc, item) => acc + (item.precio * item.cantidad), 0);
    const itemsResumen = cart.map(i => `${i.nombre} (x${i.cantidad})`).join(', ');

    await addDoc(collection(db, 'pedidos'), {
      clienteUid: user ? user.uid : 'anonimo',
      clienteEmail: user ? user.email : 'sin_email',
      clienteNombre,
      clienteTelefono,
      items: cart,
      itemsResumen,
      total,
      estado: 'Pendiente',
      fecha: serverTimestamp()
    });

    alert("¡Pedido registrado exitosamente! La clínica procederá a coordinar tu atención por WhatsApp.");
    cart = [];
    saveCart();
    renderCart();
    closeCart();
  } catch (error) {
    console.error("Error al procesar el pedido:", error);
    alert("Ocurrió un error al registrar la orden. Por favor inténtalo de nuevo.");
  } finally {
    btnCheckout.disabled = false;
    btnCheckout.textContent = "Procesar Pedido";
  }
}