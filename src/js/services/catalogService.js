// ============================================
// crud.js - SERVICIO Y CRUD DE CATÁLOGO ÓPTICO
// 1. Conexión centralizada a Firebase
// 2. Acceso a datos (Firestore)
// 3. Lógica de negocio y validaciones
// 4. Presentación e interacción UI
// ============================================

import { db } from '../firebase/config.js'; // Ajusta la ruta a tu firebase.js
import {
  collection,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  doc,
  limit,
  query
} from 'firebase/firestore';
import { addToCart } from './cartService.js';
import { formatearPrecio } from './ui-utils.js';
import logoFallback from '../../assets/LogoOptoSalud.png';

// Referencia a la colección centralizada
const coleccionRef = collection(db, "productos");

/* ============================================
   CATÁLOGO PÚBLICO: VITRINA, PAGINACIÓN Y CACHÉ
   ============================================ */
const PAGE_SIZE = 10;
const CACHE_KEY = 'opto_catalog_cache_v2';
const CACHE_TTL = 60 * 1000;
const CATEGORIA_TODAS = 'todos';

let catalogoPublico = [];
let paginaActualCatalogo = 1;
let catalogoInicializado = false;
let categoriaCatalogo = CATEGORIA_TODAS;
let textoBusquedaCatalogo = '';
let temporizadorBusqueda = null;
let cacheCatalogoTimestamp = 0;

/**
 * Convierte cualquier variante antigua de categoría en una de las
 * categorías oficiales del catálogo.
 */
function categoriaCanonica(valor) {
  const texto = String(valor || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (texto.includes('montura')) return 'Monturas';
  if (texto.includes('contacto')) return 'Lentes de contacto';
  if (texto.includes('liquido') || texto.includes('solucion')) return 'Líquidos y Soluciones';
  if (texto.includes('accesorio')) return 'Accesorios Óptica';
  if (texto.includes('oftalmic') || texto.includes('luna')) return 'Lentes oftálmicas';
  if (texto.includes('sol')) return 'Lentes de sol';
  return 'Otros';
}

function leerCacheCatalogo() {
  try {
    const datos = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    const items = Array.isArray(datos) ? datos : datos?.items;
    cacheCatalogoTimestamp = Number(datos?.timestamp) || 0;
    return Array.isArray(items) ? items.filter((p) => p && p.id && p.nombre) : [];
  } catch (error) {
    console.warn('No se pudo leer la caché del catálogo:', error);
    return [];
  }
}

function guardarCacheCatalogo() {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ items: catalogoPublico, timestamp: Date.now() })
    );
    cacheCatalogoTimestamp = Date.now();
  } catch (error) {
    console.warn('No se pudo guardar la caché del catálogo:', error);
  }
}

function productoDesdeDoc(docSnap) {
  return { id: docSnap.id, ...docSnap.data() };
}

function crearTarjetaCatalogo(producto) {
  const regular = Number(producto.precio) || 0;
  const oferta = Number(producto.precioOferta) || 0;
  const hayOferta = oferta > 0 && oferta < regular;
  const precioVenta = hayOferta ? oferta : regular;
  const agotado = Number(producto.stock || 0) <= 0;
  const imagen = producto.imagen ? escaparHTML(producto.imagen) : logoFallback;

  return `
    <article class="producto" data-categoria="${escaparHTML(categoriaCanonica(producto.categoria))}">
      <div class="producto__foto">
        <span class="tag">${escaparHTML(producto.categoria || 'Óptica')}</span>
        <span class="stock">${agotado ? '● Agotado' : '● En stock'}</span>
        <img src="${imagen}" alt="${escaparHTML(producto.nombre)}"
             loading="lazy" decoding="async"
             onerror="this.onerror=null;this.src='${logoFallback}'">
      </div>
      <div class="producto__info">
        <h3>${escaparHTML(producto.nombre)}</h3>
        <p>${escaparHTML(producto.descripcion || '')}</p>
        <div class="producto__precio">
          <div>
            ${hayOferta ? `<small class="precio-anterior">${formatearPrecio(regular)}</small>` : ''}
            <strong>${formatearPrecio(precioVenta)}</strong>
          </div>
          ${hayOferta ? '<span class="estado">Oferta</span>' : ''}
        </div>
        <div class="producto__botones">
          <button type="button" class="btn btn--azul btn-agregar-carrito"
                  data-id="${escaparHTML(producto.id)}"
                  data-nombre="${escaparHTML(producto.nombre)}"
                  data-precio="${precioVenta}"
                  ${agotado ? 'disabled' : ''}>
            ${agotado ? 'Agotado' : 'Añadir al Carrito 🛒'}
          </button>
          <a href="./contacto.html#cita" class="btn btn--borde">Consultar</a>
        </div>
      </div>
    </article>
  `;
}

function crearTarjetaDestacada(producto) {
  const regular = Number(producto.precio) || 0;
  const oferta = Number(producto.precioOferta) || 0;
  const hayOferta = oferta > 0 && oferta < regular;
  const precioVenta = hayOferta ? oferta : regular;
  const agotado = Number(producto.stock || 0) <= 0;
  const imagen = producto.imagen ? escaparHTML(producto.imagen) : logoFallback;

  return `
    <article class="producto producto--destacado">
      <div class="producto__foto">
        <span class="tag ${hayOferta ? 'tag--oferta' : ''}">${hayOferta ? 'Oferta' : escaparHTML(producto.categoria || 'Nuevo')}</span>
        <img src="${imagen}" alt="${escaparHTML(producto.nombre)}"
             loading="lazy" decoding="async"
             onerror="this.onerror=null;this.src='${logoFallback}'">
      </div>
      <div class="producto__info">
        <h3>${escaparHTML(producto.nombre)}</h3>
        <small>${escaparHTML(producto.descripcion || producto.categoria || 'Producto óptico')}</small>
      </div>
      <div class="producto__precio">
        <div>
          ${hayOferta ? `<small class="precio-anterior">${formatearPrecio(regular)}</small>` : ''}
          <strong>${formatearPrecio(precioVenta)}</strong>
        </div>
        ${hayOferta ? `<span class="estado">-${Math.round((1 - oferta / regular) * 100)}%</span>` : ''}
      </div>
      <div class="producto__botones">
        <button type="button" class="btn btn--azul btn-agregar-carrito"
                data-id="${escaparHTML(producto.id)}"
                data-nombre="${escaparHTML(producto.nombre)}"
                data-precio="${precioVenta}"
                ${agotado ? 'disabled' : ''}>
          ${agotado ? 'Agotado' : 'Añadir al Carrito 🛒'}
        </button>
      </div>
    </article>
  `;
}

function obtenerCatalogoFiltrado() {
  return catalogoPublico.filter((producto) => {
    const coincideCategoria = categoriaCatalogo === CATEGORIA_TODAS
      || categoriaCanonica(producto.categoria) === categoriaCatalogo;
    const coincideTexto = !textoBusquedaCatalogo
      || String(producto.nombre || '').toLowerCase().includes(textoBusquedaCatalogo)
      || String(producto.descripcion || '').toLowerCase().includes(textoBusquedaCatalogo)
      || String(producto.sku || '').toLowerCase().includes(textoBusquedaCatalogo);
    return coincideCategoria && coincideTexto;
  });
}

function obtenerPaginasVisibles(totalPaginas, paginaActual) {
  if (totalPaginas <= 7) {
    return Array.from({ length: totalPaginas }, (_, indice) => indice + 1);
  }

  const paginas = [...new Set([
    1,
    totalPaginas,
    paginaActual - 1,
    paginaActual,
    paginaActual + 1
  ])]
    .filter((pagina) => pagina >= 1 && pagina <= totalPaginas)
    .sort((a, b) => a - b);

  const resultado = [];
  paginas.forEach((pagina, indice) => {
    if (indice > 0 && pagina - paginas[indice - 1] > 1) {
      resultado.push('...');
    }
    resultado.push(pagina);
  });

  return resultado;
}

function crearItemPaginacion({ etiqueta, pagina = null, activo = false, deshabilitado = false, ariaLabel = '' }) {
  const clases = `page-item${activo ? ' active' : ''}${deshabilitado ? ' disabled' : ''}`;
  const aria = ariaLabel ? ` aria-label="${ariaLabel}"` : '';

  if (pagina === null || activo || deshabilitado) {
    const current = activo ? ' aria-current="page"' : '';
    return `<li class="${clases}"><span class="page-link"${current}${aria}>${etiqueta}</span></li>`;
  }

  return `<li class="${clases}"><a class="page-link" href="#productos" data-page="${pagina}"${aria}>${etiqueta}</a></li>`;
}

function renderPaginacion(totalPaginas, paginaActual) {
  const lista = document.getElementById('paginacion-catalogo');
  if (!lista) return;

  const nav = lista.closest('nav');
  if (nav) nav.hidden = totalPaginas <= 1;

  if (totalPaginas <= 1) {
    lista.innerHTML = '';
    return;
  }

  const items = [
    crearItemPaginacion({
      etiqueta: 'Anterior',
      pagina: paginaActual - 1,
      deshabilitado: paginaActual === 1,
      ariaLabel: 'Página anterior'
    })
  ];

  obtenerPaginasVisibles(totalPaginas, paginaActual).forEach((pagina) => {
    if (pagina === '...') {
      items.push('<li class="page-item disabled"><span class="page-link">…</span></li>');
      return;
    }

    items.push(crearItemPaginacion({
      etiqueta: pagina,
      pagina,
      activo: pagina === paginaActual,
      ariaLabel: `Página ${pagina}`
    }));
  });

  items.push(crearItemPaginacion({
    etiqueta: 'Siguiente',
    pagina: paginaActual + 1,
    deshabilitado: paginaActual === totalPaginas,
    ariaLabel: 'Página siguiente'
  }));

  lista.innerHTML = items.join('');
}

function renderCatalogo({ reiniciarPagina = false, desplazar = false } = {}) {
  const contenedor = document.getElementById('lista-productos');
  if (!contenedor) return;

  if (reiniciarPagina) paginaActualCatalogo = 1;

  const lista = obtenerCatalogoFiltrado();
  const totalProductos = lista.length;
  const totalPaginas = Math.max(1, Math.ceil(totalProductos / PAGE_SIZE));

  if (paginaActualCatalogo > totalPaginas) {
    paginaActualCatalogo = totalPaginas;
  }

  const inicio = (paginaActualCatalogo - 1) * PAGE_SIZE;
  const productosPagina = lista.slice(inicio, inicio + PAGE_SIZE);
  const fin = Math.min(inicio + PAGE_SIZE, totalProductos);

  const contador = document.getElementById('contador-productos');
  const rango = document.getElementById('rango-productos');
  if (contador) contador.textContent = totalProductos;
  if (rango) rango.textContent = totalProductos > 0 ? `${inicio + 1}–${fin}` : '0';

  contenedor.innerHTML = productosPagina.length
    ? productosPagina.map(crearTarjetaCatalogo).join('')
    : '<p class="vacio">No hay productos que coincidan.</p>';

  renderPaginacion(totalPaginas, paginaActualCatalogo);

  if (desplazar) {
    document.getElementById('productos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function enlazarPaginacionCatalogo() {
  const lista = document.getElementById('paginacion-catalogo');
  if (!lista || lista.dataset.bound === 'true') return;
  lista.dataset.bound = 'true';

  lista.addEventListener('click', (evento) => {
    const enlace = evento.target.closest('a[data-page]');
    if (!enlace) return;

    evento.preventDefault();
    const pagina = Number(enlace.dataset.page);
    if (!Number.isInteger(pagina) || pagina < 1 || pagina === paginaActualCatalogo) return;

    paginaActualCatalogo = pagina;
    renderCatalogo({ desplazar: true });
  });
}

function enlazarAgregarAlCarrito(contenedor) {
  if (!contenedor || contenedor.dataset.cartBound === 'true') return;
  contenedor.dataset.cartBound = 'true';

  contenedor.addEventListener('click', (e) => {
    const boton = e.target.closest('.btn-agregar-carrito');
    if (!boton || boton.disabled) return;

    addToCart({
      id: boton.dataset.id,
      nombre: boton.dataset.nombre,
      precio: parseFloat(boton.dataset.precio)
    });
  });
}

async function cargarCatalogoPublico() {
  const contenedor = document.getElementById('lista-productos');
  if (!contenedor) return;

  try {
    // El catálogo se consulta una sola vez y se pagina en memoria. Así los
    // cambios de página y los filtros son instantáneos y no repiten lecturas.
    const snap = await getDocs(collection(db, 'productos'));
    catalogoPublico = snap.docs
      .filter((documento) => documento.data().visible !== false)
      .map(productoDesdeDoc);

    guardarCacheCatalogo();
    renderCatalogo();
  } catch (error) {
    console.error('Error cargando el catálogo público:', error);
    if (catalogoPublico.length === 0) {
      contenedor.innerHTML = '<p class="error">Ocurrió un error al cargar el catálogo de productos.</p>';
    }
  }
}

/**
 * Inicializa el catálogo de productos.html:
 * - pinta la caché local al instante;
 * - consulta el catálogo una sola vez y lo revalida en segundo plano;
 * - pagina en memoria de 10 en 10 con controles numerados;
 * - filtra por texto y categoría sin nuevas consultas.
 */
export async function iniciarCatalogoPublico() {
  const contenedor = document.getElementById('lista-productos');
  if (!contenedor || catalogoInicializado) return;

  catalogoInicializado = true;
  enlazarAgregarAlCarrito(contenedor);
  enlazarPaginacionCatalogo();

  const cache = leerCacheCatalogo();
  if (cache.length > 0) {
    catalogoPublico = cache;
    renderCatalogo();
  }

  const buscador = document.getElementById('buscador');
  if (buscador) {
    buscador.addEventListener('input', () => {
      clearTimeout(temporizadorBusqueda);
      temporizadorBusqueda = setTimeout(() => {
        textoBusquedaCatalogo = buscador.value.toLowerCase().trim();
        renderCatalogo({ reiniciarPagina: true });
      }, 180);
    });
  }

  const botones = document.querySelectorAll('#productos .filtro');
  botones.forEach((boton) => {
    boton.addEventListener('click', () => {
      botones.forEach((b) => b.classList.remove('activo'));
      boton.classList.add('activo');
      categoriaCatalogo = boton.dataset.categoria || CATEGORIA_TODAS;
      renderCatalogo({ reiniciarPagina: true });
    });
  });

  // Si la caché es reciente, no se repite la lectura a Firestore.
  if (cache.length > 0 && Date.now() - cacheCatalogoTimestamp < CACHE_TTL) {
    return;
  }

  await cargarCatalogoPublico();
}

/**
 * Dinamiza la vitrina "Lo mejor para tus ojos" de index.html.
 */
export async function cargarProductosDestacadosInicio() {
  const contenedor = document.getElementById('panel-ofertas');
  if (!contenedor) return;

  try {
    const snap = await getDocs(query(collection(db, 'productos'), limit(8)));
    const destacados = snap.docs
      .map(productoDesdeDoc)
      .filter((producto) => producto.visible !== false)
      .slice(0, 4);

    if (destacados.length === 0) return;

    contenedor.innerHTML = destacados.map(crearTarjetaDestacada).join('');
    enlazarAgregarAlCarrito(contenedor);
  } catch (error) {
    // Si Firestore falla se conserva la vitrina estática de respaldo.
    console.warn('No se pudieron cargar los productos destacados:', error);
  }
}

// ============================================
// 2. ACCESO A DATOS (Firestore)
// ============================================

// READ: Obtener todos los productos
export async function obtenerProductos() {
  const consulta = await getDocs(coleccionRef);
  const lista = [];
  consulta.forEach((documento) => {
    lista.push({ id: documento.id, ...documento.data() });
  });
  return lista;
}

// CREATE: Crear un nuevo producto
export async function crearProducto(datos) {
  await addDoc(coleccionRef, {
    ...datos,
    fechaCreacion: new Date()
  });
}

// UPDATE: Actualizar datos de un producto
export async function actualizarProducto(id, datos) {
  const docRef = doc(db, "productos", id);
  await updateDoc(docRef, datos);
}

// DELETE: Eliminar un producto por ID
export async function eliminarProducto(id) {
  const docRef = doc(db, "productos", id);
  await deleteDoc(docRef);
}

// ============================================
// 3. LÓGICA DE NEGOCIO Y VALIDACIONES
// ============================================

export function validarProducto(datos, productos, idEditando) {
  if (!datos.nombre || datos.nombre.trim().length < 3) {
    return "El nombre debe tener al menos 3 letras.";
  }
  if (isNaN(datos.precio) || datos.precio <= 0) {
    return "El precio regular debe ser un número mayor a 0.";
  }
  if (datos.precioOferta > 0 && datos.precioOferta >= datos.precio) {
    return "El precio de oferta debe ser menor al precio regular.";
  }
  if (datos.stock < 0 || datos.stockMinimo < 0) {
    return "El stock no puede ser un valor negativo.";
  }

  // Regla: SKU único (salvo para el mismo producto que se está editando)
  const repetido = productos.some((p) => {
    return p.sku && p.sku.toLowerCase() === datos.sku.trim().toLowerCase() && p.id !== idEditando;
  });

  if (repetido) {
    return "Ya existe un producto con el código SKU ingresado.";
  }

  return "";
}

export function tieneStockBajo(producto) {
  return Number(producto.stock || 0) <= Number(producto.stockMinimo || 0);
}

export function escaparHTML(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ============================================
// 4. PRESENTACIÓN Y CONTROLADOR DE PANTALLA
// ============================================

export function iniciarCrud() {
  let productos = [];
  let idEditando = null;

  // Selección de elementos del DOM
  const formulario = document.getElementById("formProducto");
  const tabla = document.getElementById("tablaProductos");
  const resumen = document.getElementById("resumen");

  // Si los elementos clave no existen en la vista actual, detiene la ejecución limpia
  if (!formulario || !tabla) return;

  const inputNombre = document.getElementById("nombre");
  const inputSku = document.getElementById("sku");
  const inputCategoria = document.getElementById("categoria");
  const inputPrecio = document.getElementById("precio");
  const inputPrecioOferta = document.getElementById("precioOferta");
  const inputStock = document.getElementById("stock");
  const inputStockMinimo = document.getElementById("stockMinimo");
  const inputDescripcion = document.getElementById("descripcion");
  const inputImagen = document.getElementById("imagen");
  const inputVisible = document.getElementById("visible");
  const btnGuardar = document.getElementById("btnGuardar");
  const btnCancelar = document.getElementById("btnCancelar");
  const tituloFormulario = document.getElementById("tituloFormulario");
  const buscador = document.getElementById("buscador");
  const filtroCategoria = document.getElementById("filtroCategoria");

  // Carga e inicialización de datos
  async function cargarProductos() {
    try {
      productos = await obtenerProductos();
      mostrarResumen();
      mostrarTabla();
    } catch (error) {
      console.error("Error al cargar productos:", error);
      tabla.innerHTML = `<p class="vacio">No se pudieron cargar los productos desde la base de datos.</p>`;
    }
  }

  // Actualización de indicadores del inventario
  function mostrarResumen() {
    if (!resumen) return;

    let valorInventario = 0;
    let stockBajo = 0;

    productos.forEach((p) => {
      valorInventario += (Number(p.precio) || 0) * (Number(p.stock) || 0);
      if (tieneStockBajo(p)) stockBajo++;
    });

    resumen.innerHTML = `
      <div><strong>${productos.length}</strong><span>Productos registrados</span></div>
      <div><strong>S/ ${valorInventario.toFixed(2)}</strong><span>Valor del inventario</span></div>
      <div><strong>${stockBajo}</strong><span>Stock bajo / agotado</span></div>
    `;
  }

  // Renderizado dinámico de la tabla
  function mostrarTabla() {
    const texto = buscador ? buscador.value.toLowerCase().trim() : "";
    const categoria = filtroCategoria ? filtroCategoria.value : "todas";

    const visibles = productos.filter((p) => {
      const coincideTexto =
        (p.nombre || "").toLowerCase().includes(texto) ||
        (p.sku || "").toLowerCase().includes(texto);
      const coincideCategoria = categoria === "todas" || p.categoria === categoria;
      return coincideTexto && coincideCategoria;
    });

    if (visibles.length === 0) {
      tabla.innerHTML = `<p class="vacio">No se encontraron productos coincidentes.</p>`;
      return;
    }

    let filas = "";
    visibles.forEach((p) => {
      const precioFormateado = (Number(p.precio) || 0).toFixed(2);
      const precioOfertaFormateado = p.precioOferta ? (Number(p.precioOferta)).toFixed(2) : null;

      const precio = precioOfertaFormateado
        ? `<s>S/ ${precioFormateado}</s> <strong>S/ ${precioOfertaFormateado}</strong>`
        : `S/ ${precioFormateado}`;

      const imagen = p.imagen
        ? `<img src="${escaparHTML(p.imagen)}" alt="${escaparHTML(p.nombre)}" class="miniatura">`
        : `<img src="/src/assets/LogoOptoSalud.png" alt="OptoSaluD+" class="miniatura">`;

      let estado = "Activo";
      if (!p.visible) estado = "Oculto";
      if (tieneStockBajo(p)) estado = "Stock bajo";

      filas += `
        <tr>
          <td>${imagen}</td>
          <td>${escaparHTML(p.sku || "N/A")}</td>
          <td><strong>${escaparHTML(p.nombre)}</strong></td>
          <td>${escaparHTML(p.categoria || "General")}</td>
          <td>${precio}</td>
          <td>${p.stock}</td>
          <td><span class="etiqueta etiqueta--${estado.toLowerCase().replace(" ", "-")}">${estado}</span></td>
          <td>
            <button class="btn-secundario" data-accion="editar" data-id="${p.id}">✏️ Editar</button>
            <button class="btn-peligro" data-accion="eliminar" data-id="${p.id}">🗑️ Eliminar</button>
          </td>
        </tr>
      `;
    });

    tabla.innerHTML = `
      <div class="tabla-scroll">
        <table>
          <thead>
            <tr>
              <th>Imagen</th>
              <th>SKU</th>
              <th>Producto</th>
              <th>Categoría</th>
              <th>Precio</th>
              <th>Stock</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>${filas}</tbody>
        </table>
      </div>
    `;
  }

  // Reinicio de campos del formulario
  function limpiarFormulario() {
    idEditando = null;
    formulario.reset();
    if (inputVisible) inputVisible.checked = true;
    if (btnGuardar) btnGuardar.textContent = "Guardar producto";
    if (tituloFormulario) tituloFormulario.textContent = "Formulario de Producto";
  }

  if (btnCancelar) {
    btnCancelar.addEventListener("click", limpiarFormulario);
  }

  // Evento: Guardar o actualizar
  formulario.addEventListener("submit", async function (e) {
    e.preventDefault();

    const datos = {
      nombre: inputNombre.value.trim(),
      sku: inputSku.value.trim(),
      categoria: inputCategoria.value,
      precio: Number(inputPrecio.value),
      precioOferta: Number(inputPrecioOferta.value) || 0,
      stock: Number(inputStock.value),
      stockMinimo: Number(inputStockMinimo.value),
      descripcion: inputDescripcion ? inputDescripcion.value.trim() : "",
      imagen: inputImagen ? inputImagen.value.trim() : "",
      visible: inputVisible ? inputVisible.checked : true
    };

    const error = validarProducto(datos, productos, idEditando);
    if (error !== "") {
      alert(error);
      return;
    }

    try {
      if (idEditando === null) {
        await crearProducto(datos);
        alert("✅ Producto registrado exitosamente");
      } else {
        await actualizarProducto(idEditando, datos);
        alert("✅ Producto actualizado exitosamente");
      }
      limpiarFormulario();
      await cargarProductos();
    } catch (err) {
      console.error("Error al guardar producto:", err);
      alert("❌ No se pudo completar la operación.");
    }
  });

  // Evento: Acciones de la tabla (Editar / Eliminar)
  tabla.addEventListener("click", async function (e) {
    const boton = e.target.closest("button");
    if (!boton) return;

    const accion = boton.dataset.accion;
    const id = boton.dataset.id;
    const producto = productos.find((p) => p.id === id);

    if (accion === "editar" && producto) {
      idEditando = id;
      inputNombre.value = producto.nombre || "";
      inputSku.value = producto.sku || "";
      inputCategoria.value = producto.categoria || "";
      inputPrecio.value = producto.precio || "";
      inputPrecioOferta.value = producto.precioOferta || "";
      inputStock.value = producto.stock || 0;
      inputStockMinimo.value = producto.stockMinimo || 0;
      if (inputDescripcion) inputDescripcion.value = producto.descripcion || "";
      if (inputImagen) inputImagen.value = producto.imagen || "";
      if (inputVisible) inputVisible.checked = producto.visible !== false;

      if (btnGuardar) btnGuardar.textContent = "Guardar cambios";
      if (tituloFormulario) tituloFormulario.textContent = "Editar producto";
      formulario.scrollIntoView({ behavior: "smooth" });
    }

    if (accion === "eliminar") {
      if (!confirm("¿Seguro que deseas eliminar este producto del catálogo?")) return;
      try {
        await eliminarProducto(id);
        await cargarProductos();
      } catch (err) {
        console.error("Error al eliminar producto:", err);
        alert("❌ No se pudo eliminar el producto.");
      }
    }
  });

  // Eventos de filtro y búsqueda
  if (buscador) buscador.addEventListener("input", mostrarTabla);
  if (filtroCategoria) filtroCategoria.addEventListener("change", mostrarTabla);

  // Inicialización de la vista
  cargarProductos();
}