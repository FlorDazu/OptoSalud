import { auth, db } from "../firebase/config.js";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "firebase/auth";
import { doc, setDoc, getDoc } from "firebase/firestore";

/* --- 1. INICIAR SESIÓN --- */
export function iniciarSesion(correo, clave) {
  return signInWithEmailAndPassword(auth, correo, clave);
}

/* --- 2. REGISTRAR PACIENTE / USUARIO --- */
export async function registrarUsuario(nombre, telefono, correo, clave) {
  // Crear credenciales en Firebase Auth
  const userCredential = await createUserWithEmailAndPassword(auth, correo, clave);
  const usuario = userCredential.user;

  // Guardar ficha del usuario en la colección "usuarios" de Firestore
  await setDoc(doc(db, "usuarios", usuario.uid), {
    nombre: nombre,
    telefono: telefono,
    email: correo,
    rol: "cliente",
    fechaRegistro: new Date().toISOString()
  });

  return usuario;
}

/* --- 3. CERRAR SESIÓN --- */
export function cerrarSesion() {
  return signOut(auth);
}

/* --- 4. PROTEGER PANEL ADMINISTRATIVO --- */
export function protegerPanel(mostrarPanel, mostrarLogin) {
  onAuthStateChanged(auth, (usuario) => {
    if (usuario) mostrarPanel(usuario);
    else mostrarLogin();
  });
}

/* --- 5. SINCRONIZAR USUARIO LOGUEADO EN EL HEADER --- */
export function escucharEstadoUsuario() {
  onAuthStateChanged(auth, async (usuario) => {
    const btnRegistro = document.getElementById("btn-registro");
    const contenedorAcciones = document.querySelector(".nav__acciones");

    if (!contenedorAcciones) return;

    if (usuario) {
      let nombreMostrar = usuario.email;

      try {
        const docSnap = await getDoc(doc(db, "usuarios", usuario.uid));
        if (docSnap.exists() && docSnap.data().nombre) {
          nombreMostrar = docSnap.data().nombre.split(" ")[0]; // Extrae el primer nombre
        }
      } catch (error) {
        console.warn("No se pudo obtener el perfil de Firestore:", error);
      }

      if (btnRegistro) btnRegistro.style.display = "none";

      let userBadge = document.getElementById("usuario-logged");
      if (!userBadge) {
        userBadge = document.createElement("div");
        userBadge.id = "usuario-logged";
        userBadge.style.cssText = "display: flex; align-items: center; gap: 10px;";
        contenedorAcciones.appendChild(userBadge);
      }

      userBadge.innerHTML = `
        <span style="font-size: 13px; font-weight: 700; color: #0284c7;">👤 ${nombreMostrar}</span>
        <button id="btn-logout-header" style="background: transparent; border: none; color: #ef4444; font-size: 12px; font-weight: 700; cursor: pointer;">Salir</button>
      `;

      document.getElementById("btn-logout-header")?.addEventListener("click", () => {
        cerrarSesion().then(() => window.location.reload());
      });
    } else {
      const userBadge = document.getElementById("usuario-logged");
      if (userBadge) userBadge.remove();
      if (btnRegistro) btnRegistro.style.display = "inline-block";
    }
  });
}