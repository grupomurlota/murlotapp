/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, loadEnv } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { problemaDeVariables } from './scripts/revisarVariables.ts'

/**
 * Modo demostración (docs/TECNICO-PILOTO.md §10): PGlite, el cliente de demostración y el SQL que
 * construye la base local van en chunks «modo-demo-*», que solo se descargan en modo demostración.
 * El service worker no los precachea (no se bajan cuando hay Supabase real), pero los guarda la
 * primera vez que se usan (CacheFirst): después de abrir la demostración una vez, funciona sin señal.
 */
const PREFIJO_CHUNK_DEMO = 'modo-demo-'

function esModuloDemo(id: string): boolean {
  return (
    id.includes('/node_modules/@electric-sql/pglite/') ||
    // Lo pesado del modo demostración; personas.ts, funcionesDemo.ts y clienteDiferido.ts son ligeros
    // y pueden ir en el paquete principal si alguna pantalla los importa.
    /\/src\/lib\/demo\/(baseLocal|clienteDemo|consultas|authDemo|storageDemo|errores|candado|datos|azar)\.ts$/.test(id) ||
    /\/supabase\/(migrations|seed|sustituto)\/.+\.sql/.test(id)
  )
}

/**
 * Huella de lo que genera los datos inventados del modo demostración. Va a la huella de la base
 * local (src/lib/demo/baseLocal.ts): si cambia, los celulares que ya tienen la base la reconstruyen.
 * Incluye todos los src/lib/demo/datos*.ts, el generador pseudoaleatorio y el motor de tareas.
 * Si el generador empieza a usar otro módulo que cambie los datos, agrégalo aquí.
 */
const ARCHIVOS_GENERADOR_DEMO = [
  'src/lib/demo/azar.ts',
  'src/lib/dominio/incidencias.ts',
  'src/lib/dominio/informe.ts',
  'src/lib/routines/tareas.ts',
  'src/lib/routines/catalogo.ts',
  'src/lib/routines/tipos.ts',
]

function huellaGeneradorDemo(): string {
  const raiz = fileURLToPath(new URL('.', import.meta.url))
  const datos = readdirSync(`${raiz}src/lib/demo`)
    .filter((nombre) => /^datos.*\.ts$/.test(nombre) && !nombre.includes('.test.'))
    .sort()
    .map((nombre) => `src/lib/demo/${nombre}`)
  const hash = createHash('sha256')
  for (const ruta of [...datos, ...ARCHIVOS_GENERADOR_DEMO]) {
    hash.update(ruta)
    hash.update(readFileSync(`${raiz}${ruta}`, 'utf8'))
  }
  return hash.digest('hex').slice(0, 16)
}

// Antes de generar la app: sin Supabase en producción, o con la llave secreta, el build se detiene.
function detenerSiFaltanVariables(modo: string): void {
  const problema = problemaDeVariables({ ...loadEnv(modo, fileURLToPath(new URL('.', import.meta.url)), 'VITE_'), VERCEL_ENV: process.env.VERCEL_ENV })
  if (problema) throw new Error(problema)
}

export default defineConfig(({ command, mode }) => {
  if (command === 'build') detenerSiFaltanVariables(mode)
  return {
  define: {
    'import.meta.env.VITE_HUELLA_GENERADOR_DEMO': JSON.stringify(huellaGeneradorDemo()),
  },
  // PGlite trae su propio WebAssembly: Vite no debe pre-empaquetarlo en desarrollo.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  build: {
    rolldownOptions: {
      output: {
        // Un chunk es del modo demostración si solo tiene módulos de demostración, o si es la entrada
        // dinámica del cliente de demostración (solo se pide en modo demostración).
        chunkFileNames: (chunk) =>
          (chunk.facadeModuleId?.endsWith('/src/lib/demo/clienteDemo.ts') ?? false) ||
          (chunk.moduleIds.length > 0 && chunk.moduleIds.every(esModuloDemo))
            ? `assets/${PREFIJO_CHUNK_DEMO}[name]-[hash].js`
            : 'assets/[name]-[hash].js',
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        name: 'MurlotApp',
        short_name: 'MurlotApp',
        description: 'Rutinas de los centros CIIDENNA y mando de la red de Grupo Murlota.',
        lang: 'es-MX',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // Sin `orientation`: la app también gira (WCAG 1.3.4).
        background_color: '#FBFBF8',
        // Igual que en index.html: la barra de arriba es clara y el sistema pone sus íconos oscuros.
        theme_color: '#FBFBF8',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}'],
        // Lo del modo demostración no se precachea (ver arriba): se cachea al usarlo.
        globIgnores: [`**/${PREFIJO_CHUNK_DEMO}*.js`, '**/*.wasm', '**/*.data', '**/*.tar*.gz'],
        runtimeCaching: [
          {
            // Expresión literal: workbox copia la regla tal cual al service worker (no puede usar
            // constantes de este archivo). «modo-demo-» = PREFIJO_CHUNK_DEMO. Solo coincide en el mismo origen.
            urlPattern: /\/assets\/(?:modo-demo-[^/]+\.js|[^/]+\.(?:wasm|data|gz))$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'murlotapp-modo-demo',
              // Los nombres llevan hash: cada versión nueva es otra entrada; las viejas salen solas.
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        // Las llamadas a Supabase nunca se sirven desde caché: la captura sin señal vive en IndexedDB.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}', 'supabase/tests/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 60000,
  },
  }
})
