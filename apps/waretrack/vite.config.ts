import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/* alas-client.js (sesión del launcher) solo va en el build publicado. En desarrollo se saca para abrir sin sesión y sin
   pedirle nada a la API; con VITE_REQUIRE_ALAS_SSO=true se deja, para probar con la sesión del launcher. */
const ALAS_CLIENT = /\s*<script src="[^"]*\/client\/alas-client\.js"[^>]*><\/script>/;

/* Carpeta pública: '/' en local; en el proyecto único del launcher se publica en
   /modulos/waretrack/. Se toma de VITE_BASE (igual que apps/inventario) o del flag
   --base del CLI, que le gana. Siempre con barra al final. */
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const sinPlataforma = command === 'serve' && env.VITE_REQUIRE_ALAS_SSO !== 'true';
  return {
    base: (env.VITE_BASE || '/').replace(/\/?$/, '/'),
    plugins: [react(), sinPlataforma && { name: 'wt-sin-plataforma', transformIndexHtml: (html: string) => html.replace(ALAS_CLIENT, '') }].filter(Boolean),
    build: { chunkSizeWarningLimit: 2500 },
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  };
}) as any;
