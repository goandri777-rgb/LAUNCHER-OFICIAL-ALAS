import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Identificador de esta publicación: el commit en Vercel o la hora del build en local.
// El launcher lo compara con /version.json para saber si hay una versión nueva.
const BUILD_ID = String(process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`)

// Novedades para el aviso de "versión nueva": la primera línea del mensaje del commit
// publicado, sin el prefijo técnico ("feat(waretrack): …" → "…"). El repo es público,
// así que el mensaje ya es público; no se agrega nada que no esté en GitHub.
function releaseNotes(msg) {
  const first = String(msg || '').split(/\r?\n/)[0].trim()
  const clean = first.replace(/^(feat|fix|chore|refactor|perf|style|docs|build|ci|test)(\([^)]*\))?!?:\s*/i, '')
  if (!clean || /^merge /i.test(clean)) return ''
  const text = clean.charAt(0).toUpperCase() + clean.slice(1)
  return text.length > 160 ? text.slice(0, 157).trimEnd() + '…' : text
}
const NOTES = releaseNotes(process.env.VERCEL_GIT_COMMIT_MESSAGE)

// Escribe dist/version.json con el mismo identificador que queda dentro del código.
function versionFile() {
  return {
    name: 'alas-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ build: BUILD_ID, built_at: new Date().toISOString(), notes: NOTES }),
      })
    },
  }
}

// Configuración base de Vite con plugin de React.
export default defineConfig({
  plugins: [react(), versionFile()],
  define: { __APP_BUILD__: JSON.stringify(BUILD_ID) },
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        // Librerías en archivos propios: cambian poco, así que el navegador las
        // guarda entre publicaciones y solo baja de nuevo el código del launcher.
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          motion: ['framer-motion'],
          gsap: ['gsap'],
        },
      },
    },
  },
})
