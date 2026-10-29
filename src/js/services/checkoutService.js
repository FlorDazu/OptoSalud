import { db, auth } from '../firebase/config.js';
import {
  collection,
  addDoc,
  doc,
  getDoc,
  serverTimestamp
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { obtenerCarrito, clearCart } from './cartService.js';
import { formatearPrecio, escaparHTML } from './ui-utils.js';

/* =====================================================
   CONFIGURACIÓN
===================================================== */
const WHATSAPP_NEGOCIO = '51938835536';
const ENVIO_DOMICILIO = 10;
const ENVIO_GRATIS_DESDE = 150;

const ETIQUETAS_PAGO = {
  yape: 'Yape / Plin',
  tarjeta: 'Tarjeta de Crédito/Débito',
  contraentrega: 'Pago Contra Entrega',
  transferencia: 'Transferencia Bancaria'
};

let items = [];
let subtotal = 0;
let costoEnvio = 0;
let total = 0;
let tipoEntrega = 'domicilio';
let metodoPago = 'yape';
let usuarioActual = null;
let enviandoPedido = false;

const $ = (id) => document.getElementById(id);

/* =====================================================
   INICIALIZACIÓN
===================================================== */
document.addEventListener('DOMContentLoaded', () => {
  const form = $('form-checkout');
  if (!form) return;

  items = obtenerCarrito();

  if (items.length === 0) {
    $('checkout-contenido').hidden = true;
    $('checkout-vacio').hidden = false;
    return;
  }

  renderResumen();
  enlazarEventos();
  prefilarCliente();
});

function enlazarEventos() {
  const entregaSeleccionada = document.querySelector('input[name="tipo-entrega"]:checked');
  if (entregaSeleccionada) tipoEntrega = entregaSeleccionada.value;

  const pagoSeleccionado = document.querySelector('input[name="metodo-pago"]:checked');
  if (pagoSeleccionado) metodoPago = pagoSeleccionado.value;

  document.querySelectorAll('input[name="tipo-entrega"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      tipoEntrega = radio.value;
      actualizarEntrega();
    });
  });

  document.querySelectorAll('input[name="metodo-pago"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      metodoPago = radio.value;
      actualizarPago();
    });
  });

  $('chk-telefono')?.addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 9);
  });

  $('chk-tarjeta-numero')?.addEventListener('input', (e) => {
    const digitos = e.target.value.replace(/\D/g, '').slice(0, 16);
    e.target.value = digitos.replace(/(\d{4})(?=\d)/g, '$1 ');
  });

  $('chk-tarjeta-exp')?.addEventListener('input', (e) => {
    const digitos = e.target.value.replace(/\D/g, '').slice(0, 4);
    e.target.value = digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
  });

  $('chk-tarjeta-cvc')?.addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
  });

  document.querySelectorAll('input[name="operacion-yape"], input[name="operacion-transferencia"]').forEach((input) => {
    input.addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/[^0-9A-Za-z-]/g, '');
    });
  });

  $('form-checkout')?.addEventListener('submit', confirmarPedido);

  actualizarEntrega();
  actualizarPago();
}

/* =====================================================
   RENDERIZADO DEL RESUMEN
===================================================== */
function renderResumen() {
  const contenedor = $('checkout-items');
  if (!contenedor) return;

  contenedor.innerHTML = items.map((item) => `
    <div class="checkout-item">
      <div>
        <strong>${escaparHTML(item.nombre)}</strong>
        <small>${item.cantidad} x ${formatearPrecio(item.precio)}</small>
      </div>
      <strong>${formatearPrecio(item.precio * item.cantidad)}</strong>
    </div>
  `).join('');

  calcularTotales();
}

function calcularTotales() {
  subtotal = items.reduce((acc, item) => acc + item.precio * item.cantidad, 0);
  costoEnvio = tipoEntrega === 'domicilio' && subtotal < ENVIO_GRATIS_DESDE
    ? ENVIO_DOMICILIO
    : 0;
  total = subtotal + costoEnvio;

  if ($('checkout-subtotal')) $('checkout-subtotal').textContent = formatearPrecio(subtotal);
  if ($('checkout-envio')) {
    $('checkout-envio').textContent = costoEnvio === 0 ? 'Gratis' : formatearPrecio(costoEnvio);
  }
  if ($('checkout-total')) $('checkout-total').textContent = formatearPrecio(total);
}

function actualizarEntrega() {
  const esDomicilio = tipoEntrega === 'domicilio';
  const campos = $('campos-domicilio');
  const infoRecojo = $('info-recojo');

  if (campos) campos.hidden = !esDomicilio;
  if (infoRecojo) infoRecojo.hidden = esDomicilio;

  calcularTotales();
}

function actualizarPago() {
  document.querySelectorAll('.pago-detalle').forEach((panel) => {
    panel.hidden = panel.dataset.pago !== metodoPago;
  });
}

/* =====================================================
   PREFILL DE DATOS DEL PACIENTE
===================================================== */
function prefilarCliente() {
  onAuthStateChanged(auth, async (usuario) => {
    usuarioActual = usuario;
    if (!usuario) return;

    if (!$('chk-nombre').value) $('chk-nombre').value = usuario.displayName || '';
    if (!$('chk-email').value) $('chk-email').value = usuario.email || '';

    try {
      const snap = await getDoc(doc(db, 'pacientes', usuario.uid));
      if (!snap.exists()) return;

      const paciente = snap.data();
      if (!$('chk-nombre').value) $('chk-nombre').value = paciente.nombre || '';
      if (!$('chk-telefono').value) {
        const telefono = String(paciente.telefono || '').replace(/\D/g, '').slice(-9);
        $('chk-telefono').value = telefono;
      }
      if (!$('chk-dni').value) $('chk-dni').value = paciente.dni || paciente.documento || '';
      if (!$('chk-email').value) $('chk-email').value = paciente.email || usuario.email || '';
    } catch (error) {
      console.warn('No se pudieron precargar los datos del paciente:', error);
    }
  });
}

/* =====================================================
   VALIDACIÓN Y CONFIRMACIÓN
===================================================== */
function mostrarError(mensaje) {
  const errorEl = $('checkout-error');
  if (!errorEl) return;
  errorEl.textContent = mensaje;
  errorEl.hidden = false;
  errorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function ocultarError() {
  const errorEl = $('checkout-error');
  if (!errorEl) return;
  errorEl.hidden = true;
  errorEl.textContent = '';
}

function validarFormulario() {
  const nombre = $('chk-nombre').value.trim();
  const telefono = $('chk-telefono').value.trim();
  const dni = $('chk-dni').value.trim();
  const email = $('chk-email').value.trim();

  if (nombre.length < 3) return 'Ingresa tu nombre completo.';
  if (!/^\d{9}$/.test(telefono)) return 'El teléfono debe tener exactamente 9 dígitos.';
  if (!/^[0-9A-Za-z]{8,12}$/.test(dni)) return 'Ingresa un DNI o CE válido (8 a 12 caracteres).';
  if (!email.includes('@')) return 'Ingresa un correo electrónico válido.';

  if (tipoEntrega === 'domicilio') {
    const departamento = $('chk-departamento').value.trim();
    const provincia = $('chk-provincia').value.trim();
    const distrito = $('chk-distrito').value.trim();
    const direccion = $('chk-direccion').value.trim();

    if (!departamento || !provincia || !distrito || !direccion) {
      return 'Completa departamento, provincia, distrito y dirección exacta.';
    }
  }

  if (metodoPago === 'yape') {
    const operacion = $('chk-operacion-yape').value.trim();
    if (!/^[0-9A-Za-z-]{6,20}$/.test(operacion)) {
      return 'Ingresa el número de operación de Yape / Plin (mínimo 6 caracteres).';
    }
  }

  if (metodoPago === 'tarjeta') {
    const numero = $('chk-tarjeta-numero').value.replace(/\s/g, '');
    const expiracion = $('chk-tarjeta-exp').value.trim();
    const cvc = $('chk-tarjeta-cvc').value.trim();

    if (!/^\d{13,19}$/.test(numero)) return 'Ingresa un número de tarjeta válido.';
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiracion)) return 'Usa el formato MM/AA para la expiración.';
    if (!/^\d{3,4}$/.test(cvc)) return 'Ingresa un CVC válido de 3 o 4 dígitos.';
  }

  if (metodoPago === 'transferencia') {
    const operacion = $('chk-operacion-transferencia').value.trim();
    if (!/^[0-9A-Za-z-]{6,30}$/.test(operacion)) {
      return 'Ingresa el número de operación de la transferencia.';
    }
  }

  return '';
}

function construirDireccionEnvio() {
  if (tipoEntrega === 'recojo') {
    return {
      texto: 'Recojo en tienda: Jr. Ica N° 586, Huancayo',
      detalle: {
        tipo: 'recojo',
        departamento: 'Junín',
        provincia: 'Huancayo',
        distrito: 'Huancayo',
        direccion: 'Jr. Ica N° 586',
        referencia: 'Recojo en tienda'
      }
    };
  }

  const detalle = {
    tipo: 'domicilio',
    departamento: $('chk-departamento').value.trim(),
    provincia: $('chk-provincia').value.trim(),
    distrito: $('chk-distrito').value.trim(),
    direccion: $('chk-direccion').value.trim(),
    referencia: $('chk-referencia').value.trim()
  };

  const referencia = detalle.referencia ? ` Ref: ${detalle.referencia}.` : '';
  return {
    texto: `${detalle.direccion}, ${detalle.distrito}, ${detalle.provincia}, ${detalle.departamento}.${referencia}`,
    detalle
  };
}

function obtenerNumeroOperacion() {
  if (metodoPago === 'yape') return $('chk-operacion-yape').value.trim();
  if (metodoPago === 'transferencia') return $('chk-operacion-transferencia').value.trim();
  if (metodoPago === 'tarjeta') {
    const numero = $('chk-tarjeta-numero').value.replace(/\s/g, '');
    return numero ? `Tarjeta ****${numero.slice(-4)}` : '';
  }
  return '';
}

async function confirmarPedido(e) {
  e.preventDefault();
  if (enviandoPedido) return;
  ocultarError();

  if (items.length === 0) {
    mostrarError('Tu carrito está vacío.');
    return;
  }

  const errorValidacion = validarFormulario();
  if (errorValidacion) {
    mostrarError(errorValidacion);
    return;
  }

  enviandoPedido = true;
  const boton = $('btn-confirmar-pedido');
  if (boton) {
    boton.disabled = true;
    boton.textContent = 'Guardando pedido...';
  }

  const direccion = construirDireccionEnvio();
  const numeroOperacion = obtenerNumeroOperacion();

  const pedido = {
    clienteUid: usuarioActual ? usuarioActual.uid : 'anonimo',
    clienteNombre: $('chk-nombre').value.trim(),
    clienteTelefono: $('chk-telefono').value.trim(),
    clienteEmail: $('chk-email').value.trim(),
    clienteDni: $('chk-dni').value.trim(),
    direccionEnvio: direccion.texto,
    direccionDetalle: direccion.detalle,
    tipoEntrega,
    metodoPago: ETIQUETAS_PAGO[metodoPago],
    numeroOperacion,
    items: items.map((item) => ({ ...item })),
    itemsResumen: items.map((item) => `${item.nombre} (x${item.cantidad})`).join(', '),
    costoEnvio,
    total,
    estado: 'Pendiente',
    fecha: serverTimestamp()
  };

  try {
    const docRef = await addDoc(collection(db, 'pedidos'), pedido);
    await clearCart();
    mostrarExito(docRef.id, pedido);
  } catch (error) {
    console.error('Error al confirmar el pedido:', error);
    enviandoPedido = false;
    mostrarError('No se pudo registrar el pedido. Revisa tu conexión e inténtalo nuevamente.');
    if (boton) {
      boton.disabled = false;
      boton.textContent = 'Confirmar Pedido';
    }
  }
}

/* =====================================================
   PANTALLA DE ÉXITO Y WHATSAPP
===================================================== */
function mostrarExito(pedidoId, pedido) {
  $('checkout-contenido').hidden = true;
  const exito = $('checkout-exito');
  exito.hidden = false;

  $('exito-pedido-id').textContent = `#${pedidoId.slice(0, 8).toUpperCase()}`;

  $('exito-resumen').innerHTML = `
    <div class="checkout-resumen__linea">
      <span>Cliente</span>
      <strong>${escaparHTML(pedido.clienteNombre)}</strong>
    </div>
    <div class="checkout-resumen__linea">
      <span>Entrega</span>
      <strong>${pedido.tipoEntrega === 'recojo' ? 'Recojo en tienda' : 'Envío a domicilio'}</strong>
    </div>
    <div class="checkout-resumen__linea">
      <span>Método de pago</span>
      <strong>${escaparHTML(pedido.metodoPago)}</strong>
    </div>
    <div class="checkout-resumen__linea">
      <span>Productos</span>
      <strong>${pedido.items.reduce((acc, item) => acc + item.cantidad, 0)}</strong>
    </div>
    <div class="checkout-resumen__linea checkout-resumen__linea--total">
      <span>Total del pedido</span>
      <strong>${formatearPrecio(pedido.total)}</strong>
    </div>
  `;

  const mensaje = [
    `Hola OptoSaluD+, envío el comprobante de mi pedido #${pedidoId.slice(0, 8).toUpperCase()}.`,
    '',
    `Cliente: ${pedido.clienteNombre}`,
    `Teléfono: ${pedido.clienteTelefono}`,
    `Correo: ${pedido.clienteEmail}`,
    `Entrega: ${pedido.direccionEnvio}`,
    `Método de pago: ${pedido.metodoPago}`,
    pedido.numeroOperacion ? `N° de operación: ${pedido.numeroOperacion}` : '',
    '',
    'Productos:',
    ...pedido.items.map((item) => `- ${item.cantidad} x ${item.nombre} (${formatearPrecio(item.precio * item.cantidad)})`),
    '',
    `Costo de envío: ${pedido.costoEnvio === 0 ? 'Gratis' : formatearPrecio(pedido.costoEnvio)}`,
    `Total: ${formatearPrecio(pedido.total)}`
  ].filter(Boolean).join('\n');

  const whatsapp = $('btn-whatsapp-pedido');
  whatsapp.href = `https://wa.me/${WHATSAPP_NEGOCIO}?text=${encodeURIComponent(mensaje)}`;

  window.scrollTo({ top: 0, behavior: 'smooth' });
}
