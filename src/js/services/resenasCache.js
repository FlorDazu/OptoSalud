export const PAGE_SIZE_RESENAS = 4;
export const CACHE_RESENAS_KEY = "opto_resenas_cache_v2";
export const CACHE_RESENAS_TTL = 60 * 1000;

export function leerCacheResenas() {
  try {
    const crudo = localStorage.getItem(CACHE_RESENAS_KEY);
    if (!crudo) return { items: [], timestamp: 0, html: "" };

    const datos = JSON.parse(crudo);
    const items = Array.isArray(datos) ? datos : datos?.items;

    return {
      items: Array.isArray(items) ? items.filter((resena) => resena && resena.id) : [],
      timestamp: Number(datos?.timestamp) || 0,
      html: typeof datos?.html === "string" ? datos.html : ""
    };
  } catch (error) {
    console.warn("No se pudo leer la caché de reseñas:", error);
    return { items: [], timestamp: 0, html: "" };
  }
}

export function guardarCacheResenas(items, html = "") {
  try {
    const timestamp = Date.now();
    localStorage.setItem(
      CACHE_RESENAS_KEY,
      JSON.stringify({ items, timestamp, html })
    );
    return timestamp;
  } catch (error) {
    console.warn("No se pudo guardar la caché de reseñas:", error);
    return 0;
  }
}
