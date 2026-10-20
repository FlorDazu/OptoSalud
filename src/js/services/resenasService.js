import { db } from "../firebase/config.js";
import {
  collection,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  doc
} from "firebase/firestore";

const coleccionRef = collection(db, "resenas");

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

export function escaparHTML(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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