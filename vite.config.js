import { defineConfig } from 'vite';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// Vite carga este archivo como ESM: __dirname no existe de forma nativa.
const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  build: {
    target: 'esnext',
    minify: 'terser',
    cssCodeSplit: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin.html'),
        productos: resolve(__dirname, 'src/pages/productos.html'),
        checkout: resolve(__dirname, 'src/pages/checkout.html'),
        contacto: resolve(__dirname, 'src/pages/contacto.html'),
        login: resolve(__dirname, 'src/pages/login.html'),
        nosotros: resolve(__dirname, 'src/pages/nosotros.html'),
        registro: resolve(__dirname, 'src/pages/registro.html'),
        resenas: resolve(__dirname, 'src/pages/resenas.html'),
        servicios: resolve(__dirname, 'src/pages/servicios.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/firebase')) {
            return 'firebase-vendor';
          }
        }
      }
    }
  }
});
