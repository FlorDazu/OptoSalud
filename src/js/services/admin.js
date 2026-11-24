import { db } from '../firebase/config.js';
import {
  collection, getDocs, addDoc, updateDoc, deleteDoc, doc, onSnapshot, query, orderBy
} from 'firebase/firestore';
import { escaparHTML } from './ui-utils.js';
import { iniciarSesion, cerrarSesion, protegerPanel, esAdmin, mensajeErrorAuth } from './authService.js';
import { obtenerResenas, actualizarResena, eliminarResena } from './resenasService.js';

const COL_CITAS = 'mensajes';

// Explica en pantalla por qué falló una operación de Firestore
function detalleErrorFirestore(err) {
  const codigo = (err?.code || '').replace('firestore/', '');
  const motivos = {
    'permission-denied': 'Permiso denegado: las reglas de Firestore no permiten esta acción (o la sesión no es de administrador).',
    'unauthenticated': 'No hay sesión iniciada. Vuelve a iniciar sesión.',
    'not-found': 'No se encontró la base de datos o el documento. ¿Creaste Firestore Database en este proyecto?',
    'failed-precondition': 'La base de datos de Firestore no está lista o falta un índice.',
    'invalid-argument': 'Datos no válidos (por ejemplo, una imagen pegada como texto que pesa más de 1 MB). Usa una URL de imagen.',
    'resource-exhausted': 'Se superó la cuota gratuita de Firestore por hoy.',
    'unavailable': 'Error de red: no se pudo conectar con Firestore. Revisa tu conexión.'
  };
  const motivo = motivos[codigo] || err?.message || 'Error desconocido.';
  return codigo ? `${motivo} [${codigo}]` : motivo;
}

const ESTADOS_CITA = {
  pendiente: 'Pendiente',
  confirmada: 'Confirmada',
  atendida: 'Atendida',
  cancelada: 'Cancelada',
  noasistio: 'No asistió'
};

let citas = [];
let unsubscribeUsuarios = null;
let unsubscribePedidos = null;
const productosCache = new Map();

const CATEGORIAS_PRODUCTO = [
  'Monturas',
  'Lentes de sol',
  'Lentes oftálmicas',
  'Lentes de contacto',
  'Accesorios Óptica',
  'Líquidos y Soluciones'
];

const ESTADOS_PEDIDO = ['Pendiente', 'En Proceso', 'Atendido', 'Cancelado'];

document.addEventListener('DOMContentLoaded', () => {
  iniciarMenu();
  iniciarLogin();
  iniciarUsuarios();
  iniciarProductos();
  iniciarCitas();
  iniciarPedidos();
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

  const btnIngresar = form.querySelector('button[type="submit"]');
  const cargando = document.getElementById('cargando-admin');

  // Si Firebase no responde en 10 s, avisar en vez de dejar la pantalla en blanco
  const avisoLento = setTimeout(() => {
    if (cargando && !cargando.hidden) {
      cargando.textContent = 'No se pudo conectar con Firebase. Revisa tu conexión y recarga la página (Ctrl + F5).';
    }
  }, 10000);
  const listo = () => { clearTimeout(avisoLento); if (cargando) cargando.hidden = true; };

  protegerPanel(
    async (usuario) => {
      listo();
      if (!esAdmin(usuario)) {
        // Sesión válida pero sin permisos (por ejemplo, un paciente)
        await cerrarSesion();
        pantallaLogin.hidden = false;
        panel.hidden = true;
        errorEl.textContent = `La cuenta ${usuario.email || ''} no tiene permisos de administrador.`;
        return;
      }
      errorEl.textContent = '';
      pantallaLogin.hidden = true;
      panel.hidden = false;
      cargarUsuarios();
      cargarCitas();
      cargarProductos();
      cargarPedidos();
      cargarResenas();
    },
    () => {
      listo();
      pantallaLogin.hidden = false;
      panel.hidden = true;
    }
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.textContent = '';
    btnIngresar.disabled = true;
    btnIngresar.textContent = 'Ingresando...';
    try {
      await iniciarSesion(
        document.getElementById('login-correo').value.trim(),
        document.getElementById('login-clave').value
      );
      form.reset();
    } catch (err) {
      console.error('Error de login:', err);
      errorEl.textContent = mensajeErrorAuth(err);
    } finally {
      btnIngresar.disabled = false;
      btnIngresar.textContent = 'Ingresar';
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
  const btnMenu = document.getElementById('btn-menu-admin');
  const menu = document.getElementById('menu-admin');

  const alternarMenu = (abrir) => {
    if (!menu || !btnMenu) return;
    const abierto = typeof abrir === 'boolean' ? abrir : !menu.classList.contains('abierto');
    menu.classList.toggle('abierto', abierto);
    btnMenu.setAttribute('aria-expanded', String(abierto));
  };

  btnMenu?.addEventListener('click', () => alternarMenu());

  botones.forEach(btn => {
    btn.addEventListener('click', () => {
      botones.forEach(b => b.classList.remove('activo'));
      vistas.forEach(v => v.classList.remove('activa'));

      btn.classList.add('activo');
      const target = document.getElementById(`vista-${btn.dataset.vista}`);
      if (target) target.classList.add('activa');

      alternarMenu(false);
    });
  });
}

/* =====================================================
   CRUD PACIENTES REGISTRADOS (Colección "pacientes")
===================================================== */
function cargarUsuarios() {
  const tbody = document.getElementById('tabla-usuarios-body');
  if (!tbody) return;

  // Consulta en tiempo real a la colección 'pacientes'
  const q = query(collection(db, 'pacientes'), orderBy('fechaRegistro', 'desc'));

  if (unsubscribeUsuarios) unsubscribeUsuarios();

  unsubscribeUsuarios = onSnapshot(q, (snapshot) => {
    if (snapshot.empty) {
      tbody.innerHTML = '<tr><td colspan="5">No hay pacientes registrados aún.</td></tr>';
      return;
    }

    let filas = '';
    snapshot.forEach(d => {
      const u = d.data();
      const id = d.id;

      let fecha = 'Reciente';
      if (u.fechaRegistro) {
        if (typeof u.fechaRegistro.toDate === 'function') {
          fecha = u.fechaRegistro.toDate().toLocaleDateString('es-PE');
        } else {
          fecha = new Date(u.fechaRegistro).toLocaleDateString('es-PE');
        }
      }

      let tel = (u.telefono || '').replace(/\D/g, '');
      if (tel.length === 9) tel = '51' + tel;

      filas += `<tr>
        <td><strong>${escaparHTML(u.nombre || 'Sin nombre')}</strong></td>
        <td>
          ${tel 
            ? `<a class="btn-link" href="https://wa.me/${tel}" target="_blank" rel="noopener">${escaparHTML(u.telefono)} 💬</a>` 
            : escaparHTML(u.telefono || '-')}
        </td>
        <td>${escaparHTML(u.email || '-')}</td>
        <td>${fecha}</td>
        <td class="acciones">
          <button class="peligro" data-accion="eliminar-usuario" data-id="${id}">🗑️ Eliminar</button>
        </td>
      </tr>`;
    });

    tbody.innerHTML = filas;
  }, (err) => {
    console.error('Error cargando lista de pacientes:', err);
    tbody.innerHTML = '<tr><td colspan="5">Error al cargar la lista de pacientes.</td></tr>';
  });
}

function iniciarUsuarios() {
  const tbody = document.getElementById('tabla-usuarios-body');
  if (!tbody) return;

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-accion="eliminar-usuario"]');
    if (!btn) return;

    if (!confirm('¿Estás seguro de eliminar este paciente del registro?')) return;

    try {
      // Elimina directamente desde la colección 'pacientes'
      await deleteDoc(doc(db, 'pacientes', btn.dataset.id));
      alert('✅ Paciente eliminado del registro');
    } catch (err) {
      console.error('Error eliminando paciente:', err);
      alert('❌ No se pudo eliminar el paciente.\n\n' + detalleErrorFirestore(err));
    }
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
      alert('❌ No se pudo cambiar el estado.\n\n' + detalleErrorFirestore(err));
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
      alert('❌ No se pudo eliminar la cita.\n\n' + detalleErrorFirestore(err));
    }
  });
}

/* =====================================================
   CRUD 2: PRODUCTOS
===================================================== */
function normalizarCategoriaAdmin(categoria) {
  const valor = String(categoria || '').trim();
  if (CATEGORIAS_PRODUCTO.includes(valor)) return valor;

  const texto = valor
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (texto.includes('montura')) return 'Monturas';
  if (texto.includes('contacto')) return 'Lentes de contacto';
  if (texto.includes('liquido') || texto.includes('solucion')) return 'Líquidos y Soluciones';
  if (texto.includes('accesorio')) return 'Accesorios Óptica';
  if (texto.includes('oftalmic')) return 'Lentes oftálmicas';
  if (texto.includes('sol')) return 'Lentes de sol';
  if (texto.includes('luna')) return 'Lentes oftálmicas';
  return '';
}

async function cargarProductos() {
  const tbody = document.getElementById('tabla-catalogo-body');
  if (!tbody) return;

  try {
    const snap = await getDocs(collection(db, 'productos'));
    productosCache.clear();

    if (snap.empty) {
      tbody.innerHTML = '<tr><td colspan="5">No hay productos en catálogo.</td></tr>';
      return;
    }

    let filas = '';
    snap.forEach(d => {
      const data = d.data();
      productosCache.set(d.id, data);

      const precio = Number(data.precio || 0).toFixed(2);
      const stock = Number(data.stock) || 0;
      filas += `<tr>
        <td>${escaparHTML(data.nombre || 'Sin nombre')}</td>
        <td>${escaparHTML(data.categoria || 'General')}</td>
        <td>S/ ${precio}</td>
        <td>${stock}</td>
        <td class="acciones">
          <button class="btn-editar-prod" data-id="${d.id}">✏️ Editar</button>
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
  if (!formProd || !tbody) return;

  const prodId = document.getElementById('prod-id');
  const prodNombre = document.getElementById('prod-nombre');
  const prodCategoria = document.getElementById('prod-categoria');
  const prodPrecio = document.getElementById('prod-precio');
  const prodStock = document.getElementById('prod-stock');
  const prodImagen = document.getElementById('prod-imagen');
  const btnGuardar = formProd.querySelector('button[type="submit"]');
  const btnCancelar = document.getElementById('btn-cancelar-edicion');

  function limpiarFormularioProducto() {
    formProd.reset();
    if (prodId) prodId.value = '';
    if (btnGuardar) btnGuardar.textContent = 'Guardar Producto';
    if (btnCancelar) btnCancelar.style.display = 'none';
  }

  formProd.addEventListener('submit', async (e) => {
    e.preventDefault();

    const id = prodId ? prodId.value.trim() : '';
    const nombre = prodNombre.value.trim();
    const categoria = prodCategoria.value;
    const precio = parseFloat(prodPrecio.value);
    const stock = parseInt(prodStock.value, 10) || 0;
    const imagen = prodImagen.value.trim() || '/src/assets/LogoOptoSalud.png';

    if (!CATEGORIAS_PRODUCTO.includes(categoria)) {
      alert('Selecciona una categoría válida para el producto.');
      return;
    }

    const productoActual = id ? productosCache.get(id) : null;
    const datos = {
      nombre,
      categoria,
      precio: Number.isFinite(precio) ? precio : 0,
      stock,
      imagen,
      visible: productoActual ? productoActual.visible !== false : true
    };

    try {
      if (id) {
        await updateDoc(doc(db, 'productos', id), {
          ...datos,
          ultimaActualizacion: new Date()
        });
        alert('✅ Producto actualizado exitosamente');
      } else {
        await addDoc(collection(db, 'productos'), {
          ...datos,
          fechaCreacion: new Date()
        });
        alert('✅ Producto agregado exitosamente');
      }

      limpiarFormularioProducto();
      await cargarProductos();
    } catch (err) {
      console.error('Error al guardar el producto:', err);
      alert('❌ Error al intentar guardar el producto.\n\n' + detalleErrorFirestore(err));
    }
  });

  btnCancelar?.addEventListener('click', limpiarFormularioProducto);

  tbody.addEventListener('click', async (e) => {
    const btnEditar = e.target.closest('.btn-editar-prod');
    if (btnEditar) {
      const producto = productosCache.get(btnEditar.dataset.id);
      if (!producto) return;

      if (prodId) prodId.value = btnEditar.dataset.id;
      prodNombre.value = producto.nombre || '';
      prodCategoria.value = normalizarCategoriaAdmin(producto.categoria);
      prodPrecio.value = producto.precio ?? '';
      prodStock.value = producto.stock ?? 0;
      prodImagen.value = producto.imagen || '';

      if (btnGuardar) btnGuardar.textContent = 'Actualizar Producto';
      if (btnCancelar) btnCancelar.style.display = 'inline-block';

      formProd.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const btnEliminar = e.target.closest('button[data-accion="eliminar-producto"]');
    if (!btnEliminar) return;
    if (!confirm('¿Estás seguro de eliminar este producto?')) return;

    try {
      await deleteDoc(doc(db, 'productos', btnEliminar.dataset.id));
      if (prodId && prodId.value === btnEliminar.dataset.id) {
        limpiarFormularioProducto();
      }
      await cargarProductos();
    } catch (err) {
      console.error('Error al eliminar producto:', err);
      alert('❌ Ocurrió un error al intentar eliminar el producto.\n\n' + detalleErrorFirestore(err));
    }
  });
}

/* =====================================================
   PEDIDOS (colección "pedidos")
===================================================== */
function fechaPedido(valor) {
  if (!valor) return null;
  if (typeof valor.toDate === 'function') return valor.toDate();
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function formatearFechaPedido(valor) {
  const fecha = fechaPedido(valor);
  if (!fecha) return 'Sin fecha';
  return fecha.toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function telefonoPedido(telefono) {
  let tel = String(telefono || '').replace(/\D/g, '');
  if (tel.length === 9) tel = '51' + tel;
  return tel;
}

function resumenProductosPedido(pedido) {
  const items = Array.isArray(pedido.items) ? pedido.items : [];

  if (items.length === 0) {
    return escaparHTML(pedido.itemsResumen || 'Sin productos');
  }

  return items.map(item => {
    const cantidad = Number(item.cantidad) || 1;
    return `<div>${escaparHTML(item.nombre || 'Producto')} <small>x${cantidad}</small></div>`;
  }).join('');
}

function tipoEntregaPedido(pedido) {
  const tipo = pedido.tipoEntrega
    || (pedido.direccionEnvio && typeof pedido.direccionEnvio === 'object'
      ? pedido.direccionEnvio.tipo
      : '');

  if (tipo === 'recojo') return 'Recojo en tienda';
  if (tipo === 'domicilio') return 'Envío a domicilio';
  return 'No especificado';
}

function direccionPedido(pedido) {
  const direccion = pedido.direccionEnvio;

  if (typeof direccion === 'string' && direccion.trim()) {
    return direccion.trim();
  }

  if (direccion && typeof direccion === 'object') {
    const partes = [
      direccion.direccion,
      direccion.distrito,
      direccion.provincia,
      direccion.departamento
    ].filter(Boolean);

    if (partes.length > 0) {
      const referencia = direccion.referencia ? ` (Ref: ${direccion.referencia})` : '';
      return `${partes.join(', ')}${referencia}`;
    }
  }

  return 'Sin dirección registrada';
}

function cargarPedidos() {
  const tbody = document.getElementById('tabla-pedidos-body');
  if (!tbody) return;

  if (unsubscribePedidos) unsubscribePedidos();

  const q = query(collection(db, 'pedidos'), orderBy('fecha', 'desc'));

  unsubscribePedidos = onSnapshot(q, (snapshot) => {
    if (snapshot.empty) {
      tbody.innerHTML = '<tr><td colspan="6">No hay pedidos registrados aún.</td></tr>';
      return;
    }

    tbody.innerHTML = snapshot.docs.map(d => {
      const pedido = d.data();
      const estado = ESTADOS_PEDIDO.includes(pedido.estado) ? pedido.estado : 'Pendiente';
      const total = Number(pedido.total) || 0;
      const costoEnvio = Number(pedido.costoEnvio) || 0;
      const tel = telefonoPedido(pedido.clienteTelefono);
      const estadoClase = estado.toLowerCase().replace(/\s+/g, '-');
      const operacion = pedido.numeroOperacion
        ? `<br><small>Op.: ${escaparHTML(pedido.numeroOperacion)}</small>`
        : '';

      const opciones = ESTADOS_PEDIDO.map(opcion => `
        <option value="${opcion}" ${opcion === estado ? 'selected' : ''}>${opcion}</option>
      `).join('');

      return `<tr>
        <td>
          <strong>${escaparHTML(pedido.clienteNombre || 'Paciente Web')}</strong><br>
          <small>${escaparHTML(pedido.clienteEmail || 'sin_email')}</small><br>
          ${tel
            ? `<a class="btn-link" href="https://wa.me/${tel}" target="_blank" rel="noopener">${escaparHTML(pedido.clienteTelefono)} 💬</a>`
            : escaparHTML(pedido.clienteTelefono || 'Sin número')}
          ${pedido.clienteDni ? `<br><small>DNI/CE: ${escaparHTML(pedido.clienteDni)}</small>` : ''}
          <br><small><strong>Entrega:</strong> ${escaparHTML(tipoEntregaPedido(pedido))}</small>
          <br><small>${escaparHTML(direccionPedido(pedido))}</small>
          <br><small><strong>Pago:</strong> ${escaparHTML(pedido.metodoPago || 'No especificado')}</small>${operacion}
        </td>
        <td>${resumenProductosPedido(pedido)}</td>
        <td>
          <strong>S/ ${total.toFixed(2)}</strong><br>
          <small>Envío: ${costoEnvio === 0 ? 'Gratis' : `S/ ${costoEnvio.toFixed(2)}`}</small>
        </td>
        <td>${escaparHTML(formatearFechaPedido(pedido.fecha))}</td>
        <td>
          <span class="badge badge--${estadoClase}">${escaparHTML(estado)}</span><br>
          <select class="cambiar-estado cambiar-estado-pedido" data-id="${d.id}">${opciones}</select>
        </td>
        <td class="acciones">
          <button class="peligro" data-accion="eliminar-pedido" data-id="${d.id}">🗑️ Eliminar</button>
        </td>
      </tr>`;
    }).join('');
  }, (err) => {
    console.error('Error cargando pedidos:', err);
    tbody.innerHTML = '<tr><td colspan="6">Error al cargar los pedidos.</td></tr>';
  });
}

function iniciarPedidos() {
  const tbody = document.getElementById('tabla-pedidos-body');
  if (!tbody) return;

  tbody.addEventListener('change', async (e) => {
    const selector = e.target.closest('.cambiar-estado-pedido');
    if (!selector) return;

    try {
      await updateDoc(doc(db, 'pedidos', selector.dataset.id), {
        estado: selector.value,
        actualizadoEn: new Date()
      });
    } catch (err) {
      console.error('Error actualizando el estado del pedido:', err);
      alert('❌ No se pudo actualizar el estado del pedido.\n\n' + detalleErrorFirestore(err));
    }
  });

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-accion="eliminar-pedido"]');
    if (!btn) return;
    if (!confirm('¿Eliminar este pedido definitivamente?')) return;

    try {
      await deleteDoc(doc(db, 'pedidos', btn.dataset.id));
    } catch (err) {
      console.error('Error eliminando el pedido:', err);
      alert('❌ No se pudo eliminar el pedido.\n\n' + detalleErrorFirestore(err));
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
      alert('❌ No se pudo completar la acción. Revisa tu sesión y las reglas de Firestore.\n\n' + detalleErrorFirestore(err));
    }
  });
}