// ============================================
// catalogoView.js - VISTA DE MÓDULO CATÁLOGO Y STOCK
// Genera la interfaz de usuario e inicializa
// la lógica de controladores/servicios de catálogo.
// ============================================

import "../../../css/style.css";
import { iniciarCrud } from "../services/catalogoService.js"; // Ajusta la ruta a tu archivo de servicio/CRUD de catálogo

/**
 * Renderiza la interfaz del catálogo en el contenedor indicado
 * e inicializa la lógica de interacción con Firestore.
 * @param {HTMLElement} contenedor - Elemento del DOM donde se inyectará la vista.
 */
export function renderCatalogoView(contenedor = document.querySelector("#app")) {
  if (!contenedor) return;

  contenedor.innerHTML = `
    <header class="topbar">
        <h1>OptoSaluD+</h1>
        <span>Módulo de Catálogo e Inventario</span>
    </header>

    <main id="contenido" class="contenedor-principal">
        <section class="tarjeta">
            <h2>Inventario y Catálogo de Productos Ópticos</h2>
            <div class="resumen" id="resumen">
                <!-- Métricas y contadores cargados dinámicamente -->
            </div>
        </section>

        <section class="tarjeta">
            <h3 id="tituloFormulario">Formulario de Producto</h3>
            <form id="formProducto" autocomplete="off">
                <div class="fila">
                    <label for="nombre">Nombre del producto / modelo *
                        <input type="text" id="nombre" placeholder="Ej: Montura Acetato Titanium Flex" required>
                    </label>
                    <label for="sku">Código SKU *
                        <input type="text" id="sku" placeholder="OPT-MON-001" required>
                    </label>
                </div>

                <div class="fila">
                    <label for="categoria">Categoría *
                        <select id="categoria" required>
                            <option value="">Seleccione una categoría</option>
                            <option value="Monturas">Monturas</option>
                            <option value="Lunas">Lunas</option>
                            <option value="Lentes de contacto">Lentes de contacto</option>
                            <option value="Soluciones">Soluciones</option>
                        </select>
                    </label>
                    <label for="precio">Precio regular (S/) *
                        <input type="number" id="precio" min="0" step="0.01" placeholder="0.00" required>
                    </label>
                    <label for="precioOferta">Precio oferta (S/)
                        <input type="number" id="precioOferta" min="0" step="0.01" placeholder="Opcional">
                    </label>
                </div>

                <div class="fila">
                    <label for="stock">Stock disponible *
                        <input type="number" id="stock" min="0" placeholder="0" required>
                    </label>
                    <label for="stockMinimo">Stock mínimo *
                        <input type="number" id="stockMinimo" min="0" placeholder="Ej: 3" required>
                    </label>
                </div>

                <label for="descripcion">Descripción técnica
                    <textarea id="descripcion" rows="3" placeholder="Material, medidas, protección UV..."></textarea>
                </label>

                <label for="imagen">Imagen del producto (URL)
                    <input type="url" id="imagen" placeholder="https://ejemplo.com/imagen.jpg">
                </label>

                <label class="check" for="visible">
                    <input type="checkbox" id="visible" checked>
                    Mostrar en el catálogo público
                </label>

                <div class="botones">
                    <button type="submit" class="btn-principal" id="btnGuardar">Guardar producto</button>
                    <button type="button" class="btn-secundario" id="btnCancelar" hidden>Descartar</button>
                </div>
            </form>
        </section>

        <section class="tarjeta">
            <div class="fila filtros-catalogo">
                <input type="search" id="buscador" placeholder="Filtrar por nombre o SKU...">
                <select id="filtroCategoria">
                    <option value="todas">Todas las categorías</option>
                    <option value="Monturas">Monturas</option>
                    <option value="Lunas">Lunas</option>
                    <option value="Lentes de contacto">Lentes de contacto</option>
                    <option value="Soluciones">Soluciones</option>
                </select>
            </div>
            <div id="tablaProductos" class="contenedor-tabla">
                <!-- Tabla / Tarjetas de productos inyectadas dinámicamente -->
            </div>
        </section>
    </main>
  `;

  // Inicializa la lógica de eventos y conexión a base de datos tras renderizar la vista
  iniciarCrud();
}