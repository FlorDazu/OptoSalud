import "../../css/style.css";
import { iniciarCrud } from "../services/resenasService.js";

export function renderResenasView() {
  iniciarCrud();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", renderResenasView);
} else {
  renderResenasView();
}