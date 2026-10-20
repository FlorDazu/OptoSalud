import { db } from '../firebase/config.js';
import {
  collection,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  doc
} from 'firebase/firestore';

const NOMBRE_COLECCION = "mensajes";
const coleccionRef = collection(db, NOMBRE_COLECCION);

export async function obtenerMensajes() {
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

export async function crearMensaje(datos) {
  await addDoc(coleccionRef, {
    ...datos,
    estado: datos.estado || "nuevo",
    fecha: datos.fecha || new Date().toISOString()
  });
}

export async function actualizarMensaje(id, datos) {
  const docRef = doc(db, NOMBRE_COLECCION, id);
  await updateDoc(docRef, datos);
}

export async function eliminarMensaje(id) {
  const docRef = doc(db, NOMBRE_COLECCION, id);
  await deleteDoc(docRef);
}

export function validarMensaje(datos) {
  if (!datos.nombre || datos.nombre.trim().length < 3) {
    return "El nombre debe tener al menos 3 letras.";
  }

  const soloNumeros = (datos.telefono || "").replace(/\s/g, "");
  if (!/^[0-9]{9}$/.test(soloNumeros)) {
    return "El teléfono debe contener exactamente 9 dígitos numéricos.";
  }

  if (!datos.motivo || datos.motivo === "") {
    return "Selecciona un motivo de consulta.";
  }

  if (!datos.mensaje || datos.mensaje.trim().length < 10) {
    return "El mensaje debe tener al menos 10 caracteres.";
  }

  return "";
}

export function escaparHTML(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function iniciarCrud() {
  const formulario = document.getElementById("form-contacto");
  if (!formulario || formulario.dataset.listo === "1") return;
  formulario.dataset.listo = "1";

  const btnEnviar = formulario.querySelector(".btn-enviar");

  formulario.addEventListener("submit", async function (e) {
    e.preventDefault();

    const datos = {
      nombre: document.getElementById("nombre").value.trim(),
      correo: document.getElementById("correo").value.trim(),
      telefono: document.getElementById("telefono").value.trim(),
      motivo: document.getElementById("motivo").value,
      mensaje: document.getElementById("mensaje").value.trim()
    };

    const error = validarMensaje(datos);
    if (error !== "") {
      alert(error);
      return;
    }

    if (btnEnviar) {
      btnEnviar.disabled = true;
      btnEnviar.textContent = "Enviando...";
    }

    try {
      await crearMensaje(datos);
      alert("✅ Mensaje enviado exitosamente. ¡Gracias por contactarnos!");
      formulario.reset();
    } catch (err) {
      console.error("Error al guardar mensaje:", err);
      alert("❌ Ocurrió un error al intentar enviar el mensaje.");
    } finally {
      if (btnEnviar) {
        btnEnviar.disabled = false;
        btnEnviar.textContent = "Enviar mensaje";
      }
    }
  });
}