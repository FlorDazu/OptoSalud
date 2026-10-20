import "./css/style.css";
import { db } from "./js/firebase/config.js";
import { collection, getDocs, query, where } from "firebase/firestore";
import { inicializarMenuMovil, formatearPrecio, escaparHTML } from "./js/services/ui-utils.js";
import { iniciarCrud } from "./js/services/resenasService.js";
import { initCart, addToCart } from "./js/services/cartService.js";
import logoFallback from "./assets/LogoOptoSalud.png";

/* ---------------- PRODUCTOS ---------------- */
function normalizarCategoria(texto) {
  const t = String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (t.includes("montura")) return "monturas";
  if (t.includes("luna")) return "lunas";
  if (t.includes("contacto")) return "contacto";
  return "otros";
}

export async function cargarProductosPublicos() {
  const contenedor = document.getElementById("lista-productos");
  if (!contenedor) return;

  const contador = document.getElementById("contador-productos");
  const buscador = document.getElementById("buscador");
  const botones = document.querySelectorAll(".filtro");

  const catalogo = [];
  let categoriaActiva = "todos";

  function tarjeta(p) {
    const imagenUrl = p.imagen ? escaparHTML(p.imagen) : logoFallback;
    const regular = Number(p.precio) || 0;
    const oferta = Number(p.precioOferta) || 0;
    const hayOferta = oferta > 0 && oferta < regular;
    const precioVenta = hayOferta ? oferta : regular;
    const agotado = Number(p.stock || 0) <= 0;

    const precioHTML = hayOferta
      ? `<span>Oferta:</span> <s>${formatearPrecio(regular)}</s> <strong>${formatearPrecio(oferta)}</strong>`
      : `<span>Precio regular:</span> <strong>${formatearPrecio(regular)}</strong>`;

    return `
      <article class="producto" data-categoria="${normalizarCategoria(p.categoria)}">
        <div class="producto__foto">
          <span class="tag">${escaparHTML(p.categoria || "Óptica")}</span>
          <span class="stock">${agotado ? "● Agotado" : "● En stock"}</span>
          <img src="${imagenUrl}" alt="${escaparHTML(p.nombre)}" loading="lazy"
               onerror="this.onerror=null;this.src='${logoFallback}'">
        </div>
        <div class="producto__info">
          <h3>${escaparHTML(p.nombre)}</h3>
          <p>${escaparHTML(p.descripcion || "")}</p>
          <div class="producto__precio">${precioHTML}</div>
          <div class="producto__botones" style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button class="btn btn--azul btn-agregar-carrito" 
                    data-id="${escaparHTML(p.id)}"
                    data-nombre="${escaparHTML(p.nombre)}"
                    data-precio="${precioVenta}"
                    ${agotado ? "disabled style='opacity:0.6; cursor:not-allowed;'" : ""}>
              ${agotado ? "Agotado" : "Añadir al Carrito 🛒"}
            </button>
            <a href="./contacto.html#cita" class="btn btn--borde">Consultar</a>
          </div>
        </div>
      </article>
    `;
  }

  function pintar() {
    const texto = buscador ? buscador.value.toLowerCase().trim() : "";
    const lista = catalogo.filter((p) => {
      const okCat =
        categoriaActiva === "todos" ||
        normalizarCategoria(p.categoria) === categoriaActiva;
      const okTexto =
        (p.nombre || "").toLowerCase().includes(texto) ||
        (p.descripcion || "").toLowerCase().includes(texto) ||
        (p.sku || "").toLowerCase().includes(texto);
      return okCat && okTexto;
    });

    if (contador) contador.textContent = lista.length;
    contenedor.innerHTML = lista.length
      ? lista.map(tarjeta).join("")
      : `<p class="vacio">No hay productos que coincidan.</p>`;
  }

  // Delegación de eventos para agregar productos al carrito
  contenedor.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-agregar-carrito");
    if (btn && !btn.disabled) {
      const producto = {
        id: btn.dataset.id,
        nombre: btn.dataset.nombre,
        precio: parseFloat(btn.dataset.precio)
      };
      addToCart(producto);
    }
  });

  try {
    const q = query(collection(db, "productos"), where("visible", "==", true));
    const snap = await getDocs(q);
    snap.forEach((d) => catalogo.push({ id: d.id, ...d.data() }));
    pintar();
  } catch (err) {
    console.error("Error cargando catálogo público:", err);
    contenedor.innerHTML = `<p class="error">Ocurrió un error al cargar el catálogo de productos.</p>`;
    return;
  }

  if (buscador) buscador.addEventListener("input", pintar);
  botones.forEach((btn) => {
    btn.addEventListener("click", () => {
      botones.forEach((b) => b.classList.remove("activo"));
      btn.classList.add("activo");
      categoriaActiva = btn.dataset.categoria;
      pintar();
    });
  });
}

/* ---------------- RESEÑAS ---------------- */
function obtenerIniciales(nombre) {
  const partes = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "??";
  const primera = partes[0][0] || "";
  const segunda = partes.length > 1 ? partes[1][0] : "";
  return (primera + segunda).toUpperCase();
}

function formatearFecha(iso) {
  if (!iso) return "";
  const f = new Date(iso);
  if (isNaN(f)) return "";
  return f.toLocaleDateString("es-PE", { day: "2-digit", month: "long", year: "numeric" });
}

export async function cargarResenasPublicas() {
  const contenedor = document.getElementById("lista-resenas");
  if (!contenedor) return;

  try {
    const coleccionRef = collection(db, "resenas");
    const q = query(coleccionRef, where("estado", "==", "aprobada"));
    const snap = await getDocs(q);

    if (snap.empty) return;

    const lista = [];
    snap.forEach((d) => lista.push({ id: d.id, ...d.data() }));
    lista.sort((a, b) => new Date(b.fecha || 0) - new Date(a.fecha || 0));

    let html = "";
    lista.forEach((r) => {
      const num = Math.min(5, Math.max(1, Number(r.calificacion || r.estrellas) || 5));
      const estrellas = "★".repeat(num) + "☆".repeat(5 - num);

      const respuestaHTML = r.respuesta
        ? `<div class="respuesta-oficial">
             <strong>OptoSaluD+ responde:</strong>
             <p>${escaparHTML(r.respuesta)}</p>
           </div>`
        : "";

      html += `
        <article class="resena">
          <div class="resena__nota">
            <span class="estrellas" aria-label="Calificación: ${num} de 5 estrellas">${estrellas}</span>
            <small>${num}/5</small>
          </div>
          <p class="resena__texto">"${escaparHTML(r.comentario)}"</p>
          <div class="resena__autor">
            <span class="avatar">${escaparHTML(obtenerIniciales(r.nombre))}</span>
            <div>
              <strong>${escaparHTML(r.nombre)}</strong>
              <small>${escaparHTML(formatearFecha(r.fecha))}</small>
            </div>
          </div>
          ${respuestaHTML}
        </article>
      `;
    });

    contenedor.innerHTML = html;
  } catch (err) {
    console.error("Error cargando reseñas públicas:", err);
  }
}

/* ---------------- INICIO DE APLICACIÓN ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  inicializarMenuMovil();
  initCart(); // Inicializa el drawer y listeners del Carrito
  cargarProductosPublicos();
  cargarResenasPublicas();
  iniciarCrud(); // Activa el formulario de reseñas (si existe en la página)
});