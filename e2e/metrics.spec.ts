import { expect, test } from '@playwright/test';

test('el panel de métricas lo responde el servidor, no la app guardada', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });
  // Control: una pantalla de la app sí sale de lo guardado.
  expect((await page.goto('/settings'))!.fromServiceWorker()).toBe(true);
  expect((await page.goto('/metricas?dias=7'))!.fromServiceWorker()).toBe(false);
});
