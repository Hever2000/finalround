import { defineConfig } from '@playwright/test';

const PORT = 4319;

/** Corre contra el build de producción: `npm run build` primero. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    locale: 'es-AR',
    viewport: { width: 390, height: 844 },
    // Durante una transición el navegador no entrega los toques: solo player-motion.spec.ts las prueba.
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
