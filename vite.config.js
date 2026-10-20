import { defineConfig } from 'vite';
import { resolve } from 'path';
import { fileURLToPath } from 'url';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        admin: resolve(root, 'admin.html'),
        servicios: resolve(root, 'src/pages/servicios.html'),
        productos: resolve(root, 'src/pages/productos.html'),
        nosotros: resolve(root, 'src/pages/nosotros.html'),
        resenas: resolve(root, 'src/pages/resenas.html'),
        contacto: resolve(root, 'src/pages/contacto.html'),
      },
    },
  },
});