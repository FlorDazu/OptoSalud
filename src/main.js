import "./css/style.css";
import { inicializarMenuMovil } from "./js/services/ui-utils.js";
import { initCart } from "./js/services/cartService.js";
import { escucharEstadoUsuario } from "./js/services/authService.js";

/* ---------------- PRODUCTOS ---------------- */
// Se importa bajo demanda: solo index y productos.html lo necesitan.
export async function cargarProductosPublicos() {
  if (!document.getElementById("lista-productos") && !document.getElementById("panel-ofertas")) {
    return;
  }

  try {
    const { iniciarCatalogoPublico, cargarProductosDestacadosInicio } = await import(
      "./js/services/catalogService.js"
    );

    await Promise.allSettled([
      iniciarCatalogoPublico(),
      cargarProductosDestacadosInicio()
    ]);
  } catch (error) {
    console.error("Error inicializando el catálogo público:", error);
  }
}

/* ---------------- RESEÑAS ---------------- */
// Se importa bajo demanda: solo resenas.html usa este módulo.
export async function cargarResenasPublicas() {
  if (!document.getElementById("lista-resenas") && !document.getElementById("form-resena")) {
    return;
  }

  try {
    const { iniciarResenasPublicas, iniciarCrud } = await import(
      "./js/services/resenasService.js"
    );

    iniciarCrud();
    await iniciarResenasPublicas();
  } catch (error) {
    console.error("Error inicializando las reseñas públicas:", error);
  }
}

/* ---------------- INICIO DE APLICACIÓN ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  inicializarMenuMovil();
  escucharEstadoUsuario(); // Sincroniza estado de paciente en el Header y su Carrito
  initCart(); // Inicializa el drawer y listeners del Carrito
  cargarProductosPublicos();
  cargarResenasPublicas();
});