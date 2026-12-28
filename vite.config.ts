import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/**
 * El preview local sirve las mismas cabeceras globales que Cloudflare Pages,
 * para que las pruebas e2e detecten una CSP demasiado estricta.
 */
function globalHeaders(): Record<string, string> {
  const lines = readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split(/\r?\n/);
  const start = lines.indexOf('/*');
  const headers: Record<string, string> = {};
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith(' ')) break;
    const separator = line.indexOf(':');
    headers[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
  return headers;
}

/**
 * Tras un despliegue, Cloudflare puede servir unos segundos el sw.js nuevo con el
 * index.html viejo. Con su huella, esa instalación falla y se reintenta después,
 * en vez de guardar un HTML que apunta a archivos que ya no existen.
 */
function htmlIntegrity(outDir: string): string {
  const html = readFileSync(resolve(outDir, 'index.html'));
  return `sha384-${createHash('sha384').update(html).digest('base64')}`;
}

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

let outDir = '';

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { target: ['es2022', 'safari16.4', 'chrome111'] },
  preview: { headers: globalHeaders() },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'out-dir',
      configResolved({ root, build }) {
        outDir = resolve(root, build.outDir);
      },
    },
    VitePWA({
      // El registro lo hace src/core/pwa/update.ts, que decide cuándo recargar.
      injectRegister: false,
      registerType: 'prompt',
      strategies: 'generateSW',
      includeAssets: ['icons/*.png', 'fonts/*.woff2', 'theme-init.js'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,jpg,mp3}'],
        globIgnores: ['assets/404.html'],
        // Corre al generar sw.js, con el index.html ya escrito.
        manifestTransforms: [
          (entries) => ({
            manifest: entries.map((entry) => (entry.url === 'index.html' ? { ...entry, integrity: htmlIntegrity(outDir) } : entry)),
          }),
        ],
        navigateFallback: '/index.html',
        // El panel de métricas lo responde el servidor.
        navigateFallbackDenylist: [/\.txt$/, /^\/metricas\/?(\?|$)/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
      },
      manifest: {
        id: '/',
        name: 'FinalRound',
        short_name: 'FinalRound',
        description: 'Ballroom training: your music by dance, on your device.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0e1633',
        theme_color: '#0e1633',
        categories: ['music', 'sports'],
        icons: [
          { src: '/icons/dancer-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/dancer-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/dancer-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    restoreMocks: true,
  },
});
