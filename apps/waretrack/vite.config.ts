import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/* Carpeta pública: '/' en local; en el proyecto único del launcher se publica en
   /modulos/waretrack/. Se toma de VITE_BASE (igual que apps/inventario) o del flag
   --base del CLI, que le gana. Siempre con barra al final. */
export default defineConfig(({ mode }) => ({
  base: (loadEnv(mode, process.cwd(), 'VITE_').VITE_BASE || '/').replace(/\/?$/, '/'),
  plugins: [react()],
  build: { chunkSizeWarningLimit: 2500 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
}) as any);
