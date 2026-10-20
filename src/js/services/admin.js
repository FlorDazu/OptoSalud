import { db } from '../firebase/config.js';
import {
  collection, getDocs, addDoc, updateDoc, deleteDoc, doc
} from 'firebase/firestore';
import { escaparHTML } from './ui-utils.js';
import { iniciarSesion, cerrarSesion, protegerPanel } from './authService.js';
import { obtenerResenas, actualizarResena, eliminarResena } from './resenasService.js';

const COL_CITAS = 'mensajes';

const ESTADOS_CITA = {
  pendiente: 'Pendiente',
  confirmada: 'Confirmada',
  atendida: 'Atendida',
  cancelada: 'Cancelada',
  noasistio: 'No asistió'
};

let citas = [];

document.addEventListener('DOMContentLoaded', () => {
  iniciarMenu();
  iniciarLogin();
  iniciarProductos();
  iniciarCitas();
  iniciarResenas();
});

/* =====================================================
   LOGIN
===================================================== */
function iniciarLogin() {
  const pantallaLogin = document.getElementById('pantalla-login');
  const panel = document.getElementById('panel-admin');
  const form = document.getElementById('form-login');
  const errorEl = document.getElementById('login-error');

  protegerPanel(
    () => {
      pantallaLogin.hidden = true;
      panel.hidden = false;
      cargarCitas();
      cargarProductos();
      cargarResenas();
    },
    () => {
      pantallaLogin.hidden = false;
      panel.hidden = true;
    }
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.textContent = '';
    try {
      await iniciarSesion(
        document.getElementById('login-correo').value.trim(),
        document.getElementById('login-clave').value
      );
      form.reset();
    } catch (err) {
      console.error('Error de login:', err);
      errorEl.textContent = 'Correo o contraseña incorrectos.';
    }
  });

  document.getElementById('btn-salir').addEventListener('click', cerrarSesion);
}

/* =====================================================
   MENÚ LATERAL
===================================================== */
function iniciarMenu() {
  const botones = document.querySelectorAll('.btn-menu');
  const vistas = document.querySelectorAll('.vista');

  botones.forEach(btn => {
    btn.addEventListener('click', () => {
      botones.forEach(b => b.classList.remove('activo'));
      vistas.forEach(v => v.classList.remove('activa'));

      btn.classList.add('activo');
      const target = document.getElementById(`vista-${btn.dataset.vista}`);
      if (target) target.classList.add('activa');
    });
  });
}

/* =====================================================
   CRUD 1: CITAS (colección "mensajes")
===================================================== */
function normalizarCita(id, d) {
  return {
    id,
    nombre: d.nombre || 'Sin nombre',
    telefono: d.telefono || '',
    correo: d.correo || '',
    motivo: d.motivo || 'Consulta',
    mensaje: d.mensaje || '',
    estado: ESTADOS_CITA[d.estado] ? d.estado : 'pendiente',
    fecha: d.fecha || d.fechaCreacion || ''
  };
}

function fechaOrden(valor) {
  if (!valor) return 0;
  if (typeof valor.toDate === 'function') return valor.toDate().getTime();
  const t = new Date(valor).getTime();
  return isNaN(t) ? 0 : t;
}

async function cargarCitas() {
  const tbody = document.getElementById('tabla-citas-body');
  if (!tbody) return;

  try {
    const snap = await getDocs(collection(db, COL_CITAS));
    citas = [];
    snap.forEach(d => citas.push(normalizarCita(d.id, d.data())));
    citas.sort((a, b) => fechaOrden(b.fecha) - fechaOrden(a.fecha));
    pintarCitas();
  } catch (err) {
    console.error('Error cargando citas:', err);
    tbody.innerHTML = '<tr><td colspan="6">Error al cargar las citas.</td></tr>';
  }
}

function pintarCitas() {
  const tbody = document.getElementById('tabla-citas-body');
  const texto = document.getElementById('citas-buscar').value.trim().toLowerCase();
  const estado = document.getElementById('citas-estado').value;

  const filtradas = citas.filter(c => {
    const okTexto = !texto ||
      c.nombre.toLowerCase().includes(texto) ||
      c.telefono.toLowerCase().includes(texto);
    const okEstado = !estado || c.estado === estado;
    return okTexto && okEstado;
  });

  if (citas.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6">No hay citas registradas.</td></tr>';
    return;
  }
  if (filtradas.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6">No hay citas con esos filtros.</td></tr>';
    return;
  }

  tbody.innerHTML = filtradas.map(c => {
    const opciones = Object.entries(ESTADOS_CITA)
      .map(([v, t]) => `<option value="${v}" ${c.estado === v ? 'selected' : ''}>${t}</option>`)
      .join('');

    let tel = c.telefono.replace(/\D/g, '');
    if (tel.length === 9) tel = '51' + tel;
    const msg = encodeURIComponent(
      `Hola ${c.nombre}, te escribimos de OptoSaluD+ sobre tu cita (${c.motivo}).`
    );

    return `<tr>
      <td>${escaparHTML(c.nombre)}</td>
      <td>${escaparHTML(c.telefono || '-')} / ${escaparHTML(c.correo || '-')}</td>
      <td>${escaparHTML(c.motivo)}</td>
      <td>${escaparHTML(c.mensaje)}</td>
      <td>
        <span class="badge badge--${c.estado}">${ESTADOS_CITA[c.estado]}</span><br>
        <select class="cambiar-estado" data-id="${c.id}">${opciones}</select>
      </td>
      <td class="acciones">
        ${tel ? `<a class="btn-link" href="https://wa.me/${tel}?text=${msg}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        <button class="peligro" data-accion="eliminar-cita" data-id="${c.id}">🗑️ Eliminar</button>
      </td>
    </tr>`;
  }).join('');
}

function iniciarCitas() {
  const tbody = document.getElementById('tabla-citas-body');

  document.getElementById('form-filtro-citas').addEventListener('submit', (e) => {
    e.preventDefault();
    pintarCitas();
  });
  document.getElementById('citas-estado').addEventListener('change', pintarCitas);

  tbody.addEventListener('change', async (e) => {
    const sel = e.target.closest('.cambiar-estado');
    if (!sel) return;
    try {
      await updateDoc(doc(db, COL_CITAS, sel.dataset.id), { estado: sel.value });
      const c = citas.find(x => x.id === sel.dataset.id);
      if (c) c.estado = sel.value;
      pintarCitas();
    } catch (err) {
      console.error('Error cambiando estado:', err);
      alert('❌ No se pudo cambiar el estado.');
    }
  });

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-accion="eliminar-cita"]');
    if (!btn) return;
    if (!confirm('¿Eliminar esta cita?')) return;
    try {
      await deleteDoc(doc(db, COL_CITAS, btn.dataset.id));
      citas = citas.filter(c => c.id !== btn.dataset.id);
      pintarCitas();
    } catch (err) {
      console.error('Error eliminando cita:', err);
      alert('❌ No se pudo eliminar la cita.');
    }
  });
}

/* =====================================================
   CRUD 2: PRODUCTOS
===================================================== */
async function cargarProductos() {
  const tbody = document.getElementById('tabla-catalogo-body');
  if (!tbody) return;

  try {
    const snap = await getDocs(collection(db, 'productos'));
    if (snap.empty) {
      tbody.innerHTML = '<tr><td colspan="5">No hay productos en catálogo.</td></tr>';
      return;
    }

    let filas = '';
    snap.forEach(d => {
      const data = d.data();
      const precio = Number(data.precio || 0).toFixed(2);
      const stock = Number(data.stock) || 0;
      filas += `<tr>
        <td>${escaparHTML(data.nombre || 'Sin nombre')}</td>
        <td>${escaparHTML(data.categoria || 'General')}</td>
        <td>S/ ${precio}</td>
        <td>${stock}</td>
        <td class="acciones">
          <button class="peligro" data-accion="eliminar-producto" data-id="${d.id}">🗑️ Eliminar</button>
        </td>
      </tr>`;
    });
    tbody.innerHTML = filas;
  } catch (err) {
    console.error('Error cargando productos:', err);
    tbody.innerHTML = '<tr><td colspan="5">Error al cargar los productos.</td></tr>';
  }
}

function iniciarProductos() {
  const formProd = document.getElementById('form-nuevo-producto');
  const tbody = document.getElementById('tabla-catalogo-body');

  formProd.addEventListener('submit', async (e) => {
    e.preventDefault();

    const nombre = document.getElementById('prod-nombre').value.trim();
    const categoria = document.getElementById('prod-categoria').value.trim();
    const precio = parseFloat(document.getElementById('prod-precio').value);
    const stock = parseInt(document.getElementById('prod-stock').value, 10) || 0;
    const imagen = document.getElementById('prod-imagen').value.trim() || '/src/assets/LogoOptoSalud.png';

    try {
      await addDoc(collection(db, 'productos'), {
        nombre,
        categoria,
        precio,
        stock,
        imagen,
        visible: true,
        fechaCreacion: new Date()
      });
      alert('✅ Producto agregado exitosamente');
      formProd.reset();
      cargarProductos();
    } catch (err) {
      console.error('Error al guardar el producto:', err);
      alert('❌ Error al intentar guardar el producto.');
    }
  });

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-accion="eliminar-producto"]');
    if (!btn) return;
    if (!confirm('¿Estás seguro de eliminar este producto?')) return;
    try {
      await deleteDoc(doc(db, 'productos', btn.dataset.id));
      cargarProductos();
    } catch (err) {
      console.error('Error al eliminar producto:', err);
      alert('❌ Ocurrió un error al intentar eliminar el producto.');
    }
  });
}

/* =====================================================
   CRUD 3: RESEÑAS (aprobar / publicar / responder)
===================================================== */
async function cargarResenas() {
  const tbody = document.getElementById('tabla-resenas-body');
  if (!tbody) return;

  try {
    const lista = await obtenerResenas();
    if (lista.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5">No hay reseñas registradas.</td></tr>';
      return;
    }

    tbody.innerHTML = lista.map(r => {
      const publicada = r.estado === 'aprobada';
      const num = Math.min(5, Math.max(0, Number(r.calificacion || r.estrellas) || 0));
      return `<tr>
        <td>${escaparHTML(r.nombre || 'Anónimo')}</td>
        <td>${escaparHTML(r.comentario || '')}
          ${r.respuesta ? `<br><small><b>Respuesta:</b> ${escaparHTML(r.respuesta)}</small>` : ''}
        </td>
        <td>${'★'.repeat(num)}${'☆'.repeat(5 - num)}</td>
        <td><span class="badge badge--${publicada ? 'aprobada' : 'pendiente'}">${publicada ? 'Publicada' : 'Pendiente'}</span></td>
        <td class="acciones">
          ${publicada
            ? `<button data-accion="ocultar-resena" data-id="${r.id}">Ocultar</button>`
            : `<button class="exito" data-accion="publicar-resena" data-id="${r.id}">Publicar</button>`}
          <button data-accion="responder-resena" data-id="${r.id}">Responder</button>
          <button class="peligro" data-accion="eliminar-resena" data-id="${r.id}">🗑️ Eliminar</button>
        </td>
      </tr>`;
    }).join('');
  } catch (err) {
    console.error('Error cargando reseñas:', err);
    tbody.innerHTML = '<tr><td colspan="5">Error al cargar las reseñas.</td></tr>';
  }
}

function iniciarResenas() {
  const tbody = document.getElementById('tabla-resenas-body');

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-accion]');
    if (!btn) return;
    const { accion, id } = btn.dataset;

    try {
      if (accion === 'publicar-resena') {
        await actualizarResena(id, { estado: 'aprobada' });
      } else if (accion === 'ocultar-resena') {
        await actualizarResena(id, { estado: 'pendiente' });
      } else if (accion === 'responder-resena') {
        const texto = prompt('Escribe la respuesta oficial de OptoSaluD+:');
        if (texto === null) return;
        await actualizarResena(id, { respuesta: texto.trim() });
      } else if (accion === 'eliminar-resena') {
        if (!confirm('¿Eliminar esta reseña definitivamente?')) return;
        await eliminarResena(id);
      } else {
        return;
      }
      cargarResenas();
    } catch (err) {
      console.error('Error en acción de reseña:', err);
      alert('❌ No se pudo completar la acción. Revisa tu sesión y las reglas de Firestore.');
    }
  });
}