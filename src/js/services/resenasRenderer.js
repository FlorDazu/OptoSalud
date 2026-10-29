export function fechaResena(valor) {
  if (!valor) return null;

  if (typeof valor.toDate === "function") return valor.toDate();

  if (typeof valor === "object" && typeof valor.seconds === "number") {
    return new Date(valor.seconds * 1000);
  }

  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

export function formatearFechaResena(valor) {
  const fecha = fechaResena(valor);
  if (!fecha) return "";
  return fecha.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

export function obtenerInicialesResena(nombre) {
  const partes = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "??";
  const primera = partes[0][0] || "";
  const segunda = partes.length > 1 ? partes[1][0] : "";
  return (primera + segunda).toUpperCase();
}

export function escaparHTML(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function ordenarResenasPorFecha(resenas) {
  return [...resenas].sort((a, b) => {
    const fechaA = fechaResena(a.fecha);
    const fechaB = fechaResena(b.fecha);
    return (fechaB ? fechaB.getTime() : 0) - (fechaA ? fechaA.getTime() : 0);
  });
}

export function crearTarjetaResena(resena) {
  const num = Math.min(5, Math.max(1, Number(resena.calificacion || resena.estrellas) || 5));
  const estrellas = "★".repeat(num) + "☆".repeat(5 - num);

  const respuestaHTML = resena.respuesta
    ? `<div class="respuesta-oficial">
         <strong>OptoSaluD+ responde:</strong>
         <p>${escaparHTML(resena.respuesta)}</p>
       </div>`
    : "";

  return `
    <article class="resena">
      <div class="resena__nota">
        <span class="estrellas" aria-label="Calificación: ${num} de 5 estrellas">${estrellas}</span>
        <small>${num}/5</small>
      </div>
      <p class="resena__texto">"${escaparHTML(resena.comentario)}"</p>
      <div class="resena__autor">
        <span class="avatar">${escaparHTML(obtenerInicialesResena(resena.nombre))}</span>
        <div>
          <strong>${escaparHTML(resena.nombre)}</strong>
          <small>${escaparHTML(formatearFechaResena(resena.fecha))}</small>
        </div>
      </div>
      ${respuestaHTML}
    </article>
  `;
}
