import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { readFileSync } from 'node:fs';

// The embedded HTML app uses the same installed dependencies as the React app.
const acuseAssets = {
  '/acuse/vendor/chart.umd.js': 'node_modules/chart.js/dist/chart.umd.js',
  '/acuse/vendor/chart.LICENSE': 'node_modules/chart.js/LICENSE.md',
};

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  /* Desarrollo sin launcher (VITE_REQUIRE_ALAS_SSO=false, p. ej. --mode test):
     se saca el <script> de alas-client.js para que la app corra con datos de
     ejemplo en vez de redirigir al launcher. En build nunca se toca. */
  const sinPlataforma = command === 'serve' && env.VITE_REQUIRE_ALAS_SSO === 'false';
  /* Carpeta pública: '/' en local; en el proyecto único se publica en
     /modulos/inventario/. Se toma de VITE_BASE o del flag --base del CLI
     (el flag le gana a este valor). Siempre con barra al final. */
  const base = (env.VITE_BASE || '/').replace(/\/?$/, '/');

  return {
    base,
    plugins: [react(), {
      name: 'acuse-local-vendor',
      configureServer(server) {
        // Este middleware corre antes que el de Vite que saca la base: la sacamos acá.
        const devBase = server.config.base.replace(/\/$/, '');
        server.middlewares.use((req, res, next) => {
          let reqPath = (req.url || '').split('?')[0];
          if (devBase && reqPath.startsWith(devBase + '/')) reqPath = reqPath.slice(devBase.length);
          const asset = acuseAssets[reqPath as keyof typeof acuseAssets];
          if (!asset) return next();
          res.setHeader('Content-Type', asset.endsWith('.js') ? 'application/javascript' : 'text/plain');
          res.end(readFileSync(path.resolve(__dirname, asset)));
        });
      },
      generateBundle() {
        for (const [url, file] of Object.entries(acuseAssets)) {
          this.emitFile({ type: 'asset', fileName: url.slice(1), source: readFileSync(path.resolve(__dirname, file)) });
        }
      },
    }, {
      name: 'alas-client-dev-demo',
      transformIndexHtml(html) {
        return sinPlataforma ? html.replace(/\s*<script src="[^"]*\/client\/alas-client\.js"[^>]*><\/script>/, '') : html;
      },
    }],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          /* Vendors aparte: tocar codigo de la app no invalida su cache, y el
             navegador los baja en paralelo con el chunk de la pantalla. */
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (/[\/]node_modules[\/](react|react-dom|scheduler|react-router|react-router-dom)[\/]/.test(id)) return 'react';
            if (id.includes('node_modules/gsap')) return 'gsap';
            if (id.includes('node_modules/lucide-react')) return 'icons';
            /* Nada de un chunk "vendor" que junte todo lo demas: ahi caen paquetes
               que importan React (por ejemplo @dnd-kit) mientras react-router, que
               esta en el chunk de React, importa de ese mismo grupo. Los dos chunks
               quedan en ciclo y el que corre primero encuentra React a medias:
               "Cannot read properties of undefined (reading 'useLayoutEffect')" y
               pantalla en blanco. El resto lo reparte Rollup, que respeta el orden. */
          },
        },
      },
    },
    server: {
      /* 8080 y no el 5173 de Vite: es el puerto en el que el launcher busca este
         modulo cuando corre en desarrollo (useModules.js). Con 5173 el apartado
         nunca abria desde el launcher local. */
      port: 8080,
      host: true,
    },
  };
});
