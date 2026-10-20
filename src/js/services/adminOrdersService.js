import { auth, db } from '../firebase/config.js';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot, doc, updateDoc, query, orderBy } from 'firebase/firestore';

// 1. Verificación estricta de sesión de Administrador
onAuthStateChanged(auth, (user) => {
  if (!user) {
    // Si no hay usuario logueado, redirige al login
    window.location.href = './login.html';
  } else {
    // Cargar historial de pedidos si está autenticado
    cargarHistorialPedidos();
  }
});

// 2. Escuchar pedidos en tiempo real desde Firestore
function cargarHistorialPedidos() {
  const contenedor = document.getElementById('tabla-pedidos-admin');
  const refPedidos = collection(db, 'pedidos');
  const q = query(refPedidos, orderBy('fecha', 'desc'));

  onSnapshot(q, (snapshot) => {
    if (snapshot.empty) {
      contenedor.innerHTML = '<p>No hay pedidos registrados en el sistema.</p>';
      return;
    }

    contenedor.innerHTML = ''; // Limpiar contenedor

    snapshot.forEach((docSnap) => {
      const pedido = docSnap.data();
      const id = docSnap.id;

      const tarjeta = document.createElement('div');
      tarjeta.className = 'panel';
      tarjeta.style.marginBottom = '16px';

      tarjeta.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
          <strong>Pedido #${id.slice(-6).toUpperCase()}</strong>
          <span class="estado ${obtenerClaseEstado(pedido.estado)}">${pedido.estado}</span>
        </div>

        <p class="chico"><strong>Paciente / Cliente:</strong> ${pedido.clienteNombre || 'Anónimo'} (${pedido.clienteTelefono || 'Sin fono'})</p>
        <p class="chico"><strong>Detalle de Compra:</strong> ${pedido.itemsResumen || 'Lentes / Lunas por cotizar'}</p>
        <p class="chico"><strong>Total:</strong> S/ ${Number(pedido.total || 0).toFixed(2)}</p>

        <div style="margin-top: 16px; display: flex; gap: 8px; align-items: center;">
          <label style="margin:0; font-size: 12px;">Cambiar Estado:</label>
          <select class="select-estado" data-id="${id}" style="padding: 6px 10px; font-size: 13px;">
            <option value="Pendiente" ${pedido.estado === 'Pendiente' ? 'selected' : ''}>Pendiente</option>
            <option value="En Biselado" ${pedido.estado === 'En Biselado' ? 'selected' : ''}>En Biselado</option>
            <option value="Listo para Entrega" ${pedido.estado === 'Listo para Entrega' ? 'selected' : ''}>Listo para Entrega</option>
            <option value="Completado" ${pedido.estado === 'Completado' ? 'selected' : ''}>Completado / Entregado</option>
          </select>
        </div>
      `;

      contenedor.appendChild(tarjeta);
    });

    // Asignar eventos de cambio de estado
    document.querySelectorAll('.select-estado').forEach((select) => {
      select.addEventListener('change', actualizarEstadoPedido);
    });
  });
}

// 3. Actualizar estado en Firestore al cambiar el <select>
async function actualizarEstadoPedido(e) {
  const pedidoId = e.target.dataset.id;
  const nuevoEstado = e.target.value;

  try {
    const docRef = doc(db, 'pedidos', pedidoId);
    await updateDoc(docRef, { estado: nuevoEstado });
    alert(`Estado del pedido actualizado a: ${nuevoEstado}`);
  } catch (error) {
    console.error("Error al actualizar estado:", error);
    alert("No se pudo actualizar el estado.");
  }
}

function obtenerClaseEstado(estado) {
  if (estado === 'Completado') return 'icono--verde';
  if (estado === 'En Biselado') return 'tag';
  return 'estado--gris';
}