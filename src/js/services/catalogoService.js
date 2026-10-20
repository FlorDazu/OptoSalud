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
  doc
} from 'firebase/firestore';

// Referencia a la colección centralizada
const coleccionRef = collection(db, "productos");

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