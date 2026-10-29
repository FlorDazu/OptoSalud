import { db } from "../firebase/config.js";
import {
  collection,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  doc,
  limit,
  orderBy,
  query,
  startAfter,
  where
} from "firebase/firestore";
import {
  PAGE_SIZE_RESENAS,
  CACHE_RESENAS_TTL,
  leerCacheResenas,
  guardarCacheResenas
} from "./resenasCache.js";
import {
  crearTarjetaResena,
  ordenarResenasPorFecha
} from "./resenasRenderer.js";

const coleccionRef = collection(db, "resenas");

/* =====================================================
   RESEÑAS PÚBLICAS: PAGINACIÓN, CACHÉ Y RENDERIZADO
===================================================== */
const INDICE_RESENAS_KEY = "opto_resenas_indice_fecha";

let resenasPublicas = [];
let ultimoDocResena = null;
let hayMasResenas = true;
let resenasInicializadas = false;
let cargandoResenas = false;
let cacheResenasTimestamp = 0;
let cacheResenasHtml = "";
let indiceFechaDisponible = (() => {
  try {
    return sessionStorage.getItem(INDICE_RESENAS_KEY) !== "0";
  } catch {
    return true;
  }
})();

function actualizarBotonResenas() {
  const boton = document.getElementById("btn-cargar-mas-resenas");
  if (!boton) return;
  boton.hidden = !hayMasResenas;
  boton.disabled = cargandoResenas;
  boton.textContent = cargandoResenas ? "Cargando..." : "Cargar más reseñas";
}

function renderResenasPublicas(htmlPrevio = "") {
  const contenedor = document.getElementById("lista-resenas");
  if (!contenedor) return;

  if (resenasPublicas.length === 0) {
    contenedor.innerHTML = '<p class="vacio">Aún no hay experiencias publicadas.</p>';
    contenedor.dataset.cacheRender = "1";
    actualizarBotonResenas();
    return;
  }

  resenasPublicas = ordenarResenasPorFecha(resenasPublicas);
  const html = resenasPublicas.map(crearTarjetaResena).join("");

  if (html !== htmlPrevio) {
    contenedor.innerHTML = html;
  }

  contenedor.dataset.cacheRender = "1";
  actualizarBotonResenas();
}

function marcarIndiceFecha(disponible) {
  indiceFechaDisponible = disponible;

  try {
    if (disponible) {
      sessionStorage.removeItem(INDICE_RESENAS_KEY);
    } else {
      sessionStorage.setItem(INDICE_RESENAS_KEY, "0");
    }
  } catch {
    // sessionStorage puede no estar disponible en modo privado.
  }
}

async function consultarLoteResenas(desdeDoc = null) {
  const filtrosBase = [where("estado", "==", "aprobada")];

  if (indiceFechaDisponible) {
    try {
      const filtrosOrdenados = [
        ...filtrosBase,
        orderBy("fecha", "desc")
      ];
      if (desdeDoc) filtrosOrdenados.push(startAfter(desdeDoc));
      filtrosOrdenados.push(limit(PAGE_SIZE_RESENAS));

      const snap = await getDocs(query(coleccionRef, ...filtrosOrdenados));
      marcarIndiceFecha(true);
      return snap;
    } catch (error) {
      // Si el índice compuesto aún no está creado, se evita repetir esta
      // consulta durante la sesión y se usa el fallback sin orden.
      if (error?.code !== "failed-precondition") throw error;
      marcarIndiceFecha(false);
    }
  }

  const filtrosFallback = [...filtrosBase];
  if (desdeDoc) filtrosFallback.push(startAfter(desdeDoc));
  filtrosFallback.push(limit(PAGE_SIZE_RESENAS));

  return getDocs(query(coleccionRef, ...filtrosFallback));
}

async function cargarLoteResenas({ reemplazar = false } = {}) {
  if (cargandoResenas) return;
  cargandoResenas = true;
  actualizarBotonResenas();

  try {
    const snap = await consultarLoteResenas(reemplazar ? null : ultimoDocResena);
    const nuevos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    if (reemplazar) resenasPublicas = [];

    const ids = new Set(resenasPublicas.map((r) => r.id));
    nuevos.forEach((resena) => {
      if (!ids.has(resena.id)) {
        resenasPublicas.push(resena);
        ids.add(resena.id);
      }
    });

    ultimoDocResena = snap.docs.length
      ? snap.docs[snap.docs.length - 1]
      : ultimoDocResena;
    hayMasResenas = snap.size === PAGE_SIZE_RESENAS;

    renderResenasPublicas(
      reemplazar && document.getElementById("lista-resenas")?.dataset.cacheRender === "1"
        ? cacheResenasHtml
        : ""
    );

    const primeraPagina = resenasPublicas.slice(0, PAGE_SIZE_RESENAS);
    const primeraPaginaHtml = primeraPagina.map(crearTarjetaResena).join("");
    cacheResenasHtml = primeraPaginaHtml;
    cacheResenasTimestamp = guardarCacheResenas(
      primeraPagina,
      primeraPaginaHtml
    );
  } catch (error) {
    console.error("Error cargando reseñas públicas:", error);
    if (resenasPublicas.length === 0) {
      const contenedor = document.getElementById("lista-resenas");
      if (contenedor) {
        contenedor.innerHTML = '<p class="vacio">No se pudieron cargar las reseñas.</p>';
      }
    }
    hayMasResenas = false;
  } finally {
    cargandoResenas = false;
    actualizarBotonResenas();
  }
}

/**
 * Carga las reseñas aprobadas en lotes de 4. La primera página se pinta
 * desde localStorage para que el regreso a la página sea instantáneo.
 */
export async function iniciarResenasPublicas() {
  const contenedor = document.getElementById("lista-resenas");
  if (!contenedor || resenasInicializadas) return;
  resenasInicializadas = true;

  const { items: cache, timestamp, html } = leerCacheResenas();
  cacheResenasTimestamp = timestamp;
  cacheResenasHtml = html;
  if (cache.length > 0) {
    resenasPublicas = ordenarResenasPorFecha(cache).slice(0, PAGE_SIZE_RESENAS);
    hayMasResenas = cache.length >= PAGE_SIZE_RESENAS;

    const cacheYaPintada =
      cache.length <= PAGE_SIZE_RESENAS
      && contenedor.dataset.cacheRender === "1";

    if (cacheYaPintada) {
      actualizarBotonResenas();
    } else {
      renderResenasPublicas();
    }

    // Si no hay más páginas conocidas y la caché es reciente, se evita
    // una lectura innecesaria a Firestore.
    if (
      cache.length < PAGE_SIZE_RESENAS
      && Date.now() - cacheResenasTimestamp < CACHE_RESENAS_TTL
    ) {
      return;
    }
  }

  document
    .getElementById("btn-cargar-mas-resenas")
    ?.addEventListener("click", () => cargarLoteResenas());

  await cargarLoteResenas({ reemplazar: true });
}

/* ---------------- CRUD ---------------- */

export async function obtenerResenas() {
  const consulta = await getDocs(coleccionRef);
  const lista = [];
  consulta.forEach((documento) => {
    lista.push({ id: documento.id, ...documento.data() });
  });

  lista.sort((a, b) => {
    const fechaA = new Date(a.fecha || 0);
    const fechaB = new Date(b.fecha || 0);
    return fechaB - fechaA;
  });

  return lista;
}

export async function crearResena(datos) {
  await addDoc(coleccionRef, {
    ...datos,
    estado: datos.estado || "pendiente",
    respuesta: datos.respuesta || "",
    fecha: datos.fecha || new Date().toISOString()
  });
}

export async function actualizarResena(id, datos) {
  const docRef = doc(db, "resenas", id);
  await updateDoc(docRef, datos);
}

export async function eliminarResena(id) {
  const docRef = doc(db, "resenas", id);
  await deleteDoc(docRef);
}

/* ---------------- UTILIDADES ---------------- */

export function validarResena(datos) {
  if (!datos.nombre || datos.nombre.trim().length < 3) {
    return "El nombre debe tener al menos 3 letras.";
  }
  if (isNaN(datos.calificacion) || datos.calificacion < 1 || datos.calificacion > 5) {
    return "La calificación debe estar entre 1 y 5 estrellas.";
  }
  if (!datos.comentario || datos.comentario.trim().length < 10) {
    return "El comentario debe tener al menos 10 caracteres.";
  }
  return "";
}

export function calcularPromedio(resenas) {
  const aprobadas = resenas.filter((r) => r.estado === "aprobada");
  if (aprobadas.length === 0) return "0.0";

  const suma = aprobadas.reduce((acc, r) => acc + (Number(r.calificacion) || 0), 0);
  return (suma / aprobadas.length).toFixed(1);
}

export { escaparHTML } from "./resenasRenderer.js";

/* ---------------- FORMULARIO PÚBLICO ---------------- */

export function iniciarCrud() {
  const formulario = document.getElementById("form-resena");
  if (!formulario || formulario.dataset.listo === "1") return;
  formulario.dataset.listo = "1";

  // Busca cada campo por id, por name o por tipo (así no se rompe si cambia el id)
  const campoNombre = formulario.querySelector('#nombre, [name="nombre"], input[type="text"]');
  const campoComentario = formulario.querySelector('#comentario, [name="comentario"], textarea');
  const campoEstrellas = formulario.querySelector('#estrellas, [name="estrellas"], [name="calificacion"]');
  const campoPermiso = formulario.querySelector('#autorizo, [name="autorizo"], input[type="checkbox"]');
  const botonesEstrella = formulario.querySelectorAll("[data-valor]");

  if (!campoNombre || !campoComentario) {
    console.error("Faltan campos en el formulario de reseñas:", {
      nombre: !!campoNombre,
      comentario: !!campoComentario
    });
    return;
  }

  /* ----- Estrellas ----- */
  function pintarEstrellas(valor) {
    botonesEstrella.forEach((boton) => {
      const activa = Number(boton.dataset.valor) <= valor;
      boton.classList.toggle("activa", activa);
      boton.setAttribute("aria-pressed", String(Number(boton.dataset.valor) === valor));
    });
  }

  function leerCalificacion() {
    if (campoEstrellas && campoEstrellas.value !== "") return Number(campoEstrellas.value);
    const marcada = formulario.querySelector('input[type="radio"]:checked');
    return marcada ? Number(marcada.value) : 5;
  }

  if (botonesEstrella.length > 0 && campoEstrellas) {
    pintarEstrellas(Number(campoEstrellas.value) || 5);
    botonesEstrella.forEach((boton) => {
      boton.addEventListener("click", () => {
        campoEstrellas.value = boton.dataset.valor;
        pintarEstrellas(Number(boton.dataset.valor));
      });
    });
  }

  /* ----- Envío ----- */
  const btnEnviar = formulario.querySelector('button[type="submit"]');
  const textoBoton = btnEnviar ? btnEnviar.textContent : "";

  formulario.addEventListener("submit", async function (e) {
    e.preventDefault();

    // Evita envíos dobles
    if (btnEnviar && btnEnviar.disabled) return;

    const datos = {
      nombre: campoNombre.value.trim(),
      calificacion: leerCalificacion(),
      comentario: campoComentario.value.trim()
    };

    const error = validarResena(datos);
    if (error !== "") {
      alert(error);
      return;
    }

    if (campoPermiso && !campoPermiso.checked) {
      alert("Debes autorizar la publicación para enviar tu reseña.");
      return;
    }

    if (btnEnviar) {
      btnEnviar.disabled = true;
      btnEnviar.textContent = "Enviando...";
    }

    try {
      await crearResena(datos);
      alert("✅ ¡Gracias por tu opinión! Tu reseña pasará por un proceso de moderación.");
      formulario.reset();
      if (campoEstrellas) campoEstrellas.value = "5";
      pintarEstrellas(5);
    } catch (err) {
      console.error("Error al guardar reseña:", err);

      if (err && err.code === "permission-denied") {
        alert("❌ No tienes permiso para guardar la reseña. Revisa las reglas de Firestore.");
      } else {
        alert("❌ Ocurrió un error al intentar guardar la reseña.");
      }
    } finally {
      if (btnEnviar) {
        btnEnviar.disabled = false;
        btnEnviar.textContent = textoBoton;
      }
    }
  });
}