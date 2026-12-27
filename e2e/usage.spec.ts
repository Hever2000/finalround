import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

/**
 * El contador solo funciona en la dirección publicada. Acá esa dirección se
 * responde entera con dist/: la prueba nunca llega al sitio real.
 */
const SITE = 'https://finalround.pages.dev';
const dist = (path: string) => fileURLToPath(new URL(`../dist${path}`, import.meta.url));
const NOTICE = 'con un número al azar';

test.use({ serviceWorkers: 'block' });

let sent: unknown[];

test.beforeEach(async ({ context }) => {
  sent = [];
  await context.route(`${SITE}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/usage') {
      sent.push(route.request().postDataJSON());
      await route.fulfill({ status: 204 });
      return;
    }
    const file = dist(decodeURIComponent(pathname));
    const found = existsSync(file) && statSync(file).isFile();
    await route.fulfill({ path: found ? file : dist('/index.html') });
  });
});

test('avisa una vez, cuenta, y se apaga en Ajustes', async ({ page }) => {
  await page.goto(`${SITE}/`);
  await expect(page.getByText(NOTICE)).toBeVisible();
  await expect.poll(() => sent.length).toBe(1);
  await page.getByRole('button', { name: 'Entendido' }).click();
  await expect(page.getByText(NOTICE)).toBeHidden();
  await page.reload();
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByText(NOTICE)).toBeHidden();

  await page.goto(`${SITE}/settings`);
  const toggle = page.getByRole('checkbox', { name: 'Contar esta instalación' });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await page.reload();
  await expect(toggle).not.toBeChecked();
  expect(sent).toHaveLength(1);
});

test('en otra dirección no hay aviso ni interruptor', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Acerca de FinalRound' })).toBeVisible();
  await expect(page.getByText('Uso anónimo')).toHaveCount(0);
  await expect(page.getByText(NOTICE)).toHaveCount(0);
});
