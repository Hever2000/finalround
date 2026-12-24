import { expect, test, type Page } from '@playwright/test';
import { closeSummary, expectAdvancing, importFiles, wav } from './helpers';

test.use({ hasTouch: true, contextOptions: { reducedMotion: 'no-preference' } });

async function openPlayer(page: Page) {
  await page.goto('/library/dance/samba');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [wav('Samba uno.wav', 30, 300)]);
  await closeSummary(page);
  await page.getByRole('button', { name: 'Reproducir Samba uno' }).click();
  await reopen(page);
}

async function reopen(page: Page) {
  await page.getByRole('region', { name: 'Reproductor' }).getByRole('link').click();
  await expect(page.getByRole('slider', { name: 'Velocidad' })).toBeVisible();
  // Mientras sube no recibe toques, y el comienzo de la transición no se puede esperar.
  await page.waitForTimeout(600);
}

async function drag(page: Page, x: number, from: number, to: number, stepMs: number) {
  const client = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x, y }] });
  await touch('touchStart', from);
  for (let step = 1; step <= 8; step += 1) {
    await touch('touchMove', from + ((to - from) * step) / 8);
    await page.waitForTimeout(stepMs);
  }
  await touch('touchEnd');
}

test('el reproductor se cierra arrastrándolo hacia abajo, sin cortar la música', async ({ page }) => {
  await openPlayer(page);
  await drag(page, 195, 150, 400, 20);
  await expect(page).toHaveURL('/library/dance/samba');
  expect(await page.evaluate(() => document.querySelector('main')!.style.transform)).toBe('');
  await expectAdvancing(page);

  await reopen(page);
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page).toHaveURL('/library/dance/samba');
});

test('un arrastre corto vuelve a su lugar, y la velocidad conserva su gesto', async ({ page }) => {
  await openPlayer(page);
  await drag(page, 195, 150, 210, 60);
  await expect.poll(() => page.evaluate(() => document.querySelector('main')!.getBoundingClientRect().top + window.scrollY)).toBe(0);
  const speed = (await page.getByRole('slider', { name: 'Velocidad' }).boundingBox())!;
  await drag(page, speed.x + 60, speed.y + 20, speed.y - 200, 20);
  await drag(page, speed.x + 60, speed.y + 20, speed.y + 90, 20);
  await expect(page).toHaveURL('/player');
});
