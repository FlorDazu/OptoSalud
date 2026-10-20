import { iniciarSesion, cerrarSesion, protegerPanel } from "./authService.js";

const pantallaLogin = document.getElementById("pantalla-login");
const panel = document.getElementById("panel-admin");
const form = document.getElementById("form-login");
const errorEl = document.getElementById("login-error");

protegerPanel(
  () => {
    pantallaLogin.hidden = true;
    panel.hidden = false;
  },
  () => {
    pantallaLogin.hidden = false;
    panel.hidden = true;
  }
);

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorEl.textContent = "";
  try {
    await iniciarSesion(
      document.getElementById("login-correo").value.trim(),
      document.getElementById("login-clave").value
    );
    form.reset();
  } catch (err) {
    console.error("Error de login:", err);
    errorEl.textContent = "Correo o contraseña incorrectos.";
  }
});

document.getElementById("btn-salir").addEventListener("click", cerrarSesion);