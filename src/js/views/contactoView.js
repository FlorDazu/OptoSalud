import "../../css/style.css";
import { iniciarCrud } from "../services/contactoService.js";

export function renderContactoView() {
  iniciarCrud();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", renderContactoView);
} else {
  renderContactoView();
}