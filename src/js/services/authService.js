import { auth, db } from "../firebase/config.js";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { loadUserCart, clearCartLocal } from "./cartService.js";
import { escaparHTML } from "./ui-utils.js";

/* --- 0. ADMINISTRADORES Y MENSAJES DE ERROR --- */
// Correos con acceso al panel de administración (deben existir en Firebase Authentication)
export const CORREOS_ADMIN = ["admin@optosalud.com"];

export function esAdmin(usuario) {
  return !!usuario?.email && CORREOS_ADMIN.includes(usuario.email.toLowerCase());
}

const MENSAJES_AUTH = {
  "auth/invalid-credential": "Correo o contraseña incorrectos (o el usuario no existe en este proyecto de Firebase).",
  "auth/invalid-login-credentials": "Correo o contraseña incorrectos (o el usuario no existe en este proyecto de Firebase).",
  "auth/user-not-found": "No existe ningún usuario con ese correo en este proyecto de Firebase.",
  "auth/wrong-password": "La contraseña es incorrecta.",
  "auth/invalid-email": "El correo no tiene un formato válido.",
  "auth/user-disabled": "Este usuario está deshabilitado en Firebase Authentication.",
  "auth/too-many-requests": "Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.",
  "auth/network-request-failed": "Error de red: no se pudo conectar con Firebase. Revisa tu conexión a internet.",
  "auth/operation-not-allowed": "El inicio de sesión con correo y contraseña no está activado en Firebase (Authentication → Método de acceso).",
  "auth/configuration-not-found": "Firebase Authentication no está activado en este proyecto (Authentication → Comenzar).",
  "auth/invalid-api-key": "La apiKey de firebaseConfig no es válida (src/js/firebase/config.js).",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "La apiKey de firebaseConfig no es válida (src/js/firebase/config.js).",
  "auth/unauthorized-domain": "Este dominio no está autorizado en Firebase (Authentication → Configuración → Dominios autorizados).",
  "auth/email-already-in-use": "Ya existe una cuenta con ese correo.",
  "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
  "permission-denied": "Permiso denegado por las reglas de Firestore.",
  "unavailable": "Error de red: Firestore no está disponible. Revisa tu conexión."
};

export function mensajeErrorAuth(err) {
  const codigo = err?.code || "";
  const mensaje = MENSAJES_AUTH[codigo] || "No se pudo iniciar sesión.";
  return codigo ? `${mensaje} [${codigo}]` : `${mensaje} ${err?.message || ""}`.trim();
}

/* --- 1. INICIAR SESIÓN --- */
export function iniciarSesion(correo, clave) {
  return signInWithEmailAndPassword(auth, correo, clave);
}

/* --- 2. REGISTRAR PACIENTE (Colección "pacientes") --- */
export async function registrarPaciente(nombre, telefono, correo, clave) {
  const userCredential = await createUserWithEmailAndPassword(auth, correo, clave);
  const usuario = userCredential.user;

  await setDoc(doc(db, "pacientes", usuario.uid), {
    uid: usuario.uid,
    nombre: nombre.trim(),
    telefono: telefono.trim(),
    email: correo.trim(),
    rol: "cliente",
    fechaRegistro: new Date().toISOString()
  });

  return usuario;
}

/* --- 3. CERRAR SESIÓN --- */
export async function cerrarSesion() {
  clearCartLocal();
  return signOut(auth);
}

/* --- 4. PROTEGER PANEL ADMINISTRATIVO --- */
export function protegerPanel(mostrarPanel, mostrarLogin) {
  onAuthStateChanged(auth, (usuario) => {
    if (usuario) mostrarPanel(usuario);
    else mostrarLogin();
  });
}

/* --- 5. SINCRONIZAR BOTONES DE SESIÓN Y CARRITO EN EL HEADER --- */
function rutaPaginaAuth(nombreArchivo) {
  const estaEnSubcarpeta = window.location.pathname.includes("/src/pages/");
  return estaEnSubcarpeta ? `./${nombreArchivo}` : `./src/pages/${nombreArchivo}`;
}

function obtenerContenedorAuth() {
  let contenedorAuth = document.getElementById("contenedor-auth");
  if (contenedorAuth) return contenedorAuth;

  const contenedorAcciones = document.querySelector(".nav__acciones");
  if (!contenedorAcciones) return null;

  contenedorAuth = document.createElement("div");
  contenedorAuth.id = "contenedor-auth";
  contenedorAuth.style.cssText = "display: flex; align-items: center; gap: 8px;";

  const btnCitaHeader = contenedorAcciones.querySelector(".btn-cita");
  if (btnCitaHeader) {
    contenedorAcciones.insertBefore(contenedorAuth, btnCitaHeader);
  } else {
    contenedorAcciones.appendChild(contenedorAuth);
  }

  return contenedorAuth;
}

export function escucharEstadoUsuario() {
  onAuthStateChanged(auth, async (usuario) => {
    const contenedorAuth = obtenerContenedorAuth();
    if (!contenedorAuth) return;

    if (usuario) {
      // ESTADO: SESIÓN ACTIVA
      try {
        await loadUserCart(usuario.uid);
      } catch (error) {
        console.warn("No se pudo cargar el carrito del paciente:", error);
      }

      let nombreMostrar = usuario.email || "Paciente";

      try {
        const docSnap = await getDoc(doc(db, "pacientes", usuario.uid));
        if (docSnap.exists() && docSnap.data().nombre) {
          nombreMostrar = docSnap.data().nombre.split(" ")[0];
        }
      } catch (error) {
        console.warn("No se pudo obtener el perfil de Firestore:", error);
      }

      contenedorAuth.innerHTML = `
        <span style="font-size: 13px; font-weight: 700; color: #0284c7;">👤 Hola, ${escaparHTML(nombreMostrar)}</span>
        <button id="btn-logout-header" type="button" style="background: #fee2e2; border: 1px solid #fca5a5; color: #ef4444; padding: 6px 10px; border-radius: 6px; font-size: 12px; font-weight: 700; cursor: pointer;">Cerrar sesión</button>
      `;

      document.getElementById("btn-logout-header")?.addEventListener("click", async () => {
        await cerrarSesion();
        window.location.reload();
      });
    } else {
      // ESTADO: SIN SESIÓN
      clearCartLocal();

      contenedorAuth.innerHTML = `
        <a href="${rutaPaginaAuth("login.html")}" style="font-size: 13px; font-weight: 700; color: #0284c7; text-decoration: none; padding: 6px 10px;">Iniciar Sesión</a>
        <a href="${rutaPaginaAuth("registro.html")}" style="background: #0284c7; color: white; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 700; text-decoration: none;">Crear Cuenta</a>
      `;
    }
  });
}
