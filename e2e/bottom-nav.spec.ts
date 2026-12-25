import { expect, test } from '@playwright/test';

const TOP = 59;
const BOTTOM = 34;
const PAGES = ['/', '/library', '/library/all', '/library/favorites', '/library/unclassified', '/library/dance/samba', '/training', '/training/setup', '/training/full', '/training/stats', '/simulator', '/bpm', '/settings', '/player'];

/**
 * El corrimiento es de iOS y Chromium no lo reproduce: con la app instalada, si la
 * página es más baja que la pantalla, iOS achica el área visible y sube lo fijo.
 * Acá se comprueba lo que lo evita: que ninguna página quede más baja.
 */
test('la barra inferior queda en el mismo lugar en todas las páginas, y ninguna es más baja que la pantalla', async ({ page }) => {
  const client = await page.context().newCDPSession(page);
  for (const [width, height] of [[320, 568], [393, 852]] as const) {
    await page.setViewportSize({ width, height });
    await client.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: TOP, bottom: BOTTOM, left: 0, right: 0 } });
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
      const report = await page.evaluate(() => {
        const root = document.documentElement;
        const nav = document.querySelector('.bottom-nav')!;
        const content = document.querySelector('main')!.getBoundingClientRect().height;
        const place = () => [nav.getBoundingClientRect().bottom, nav.querySelector('a')!.getBoundingClientRect().bottom];
        const start = place();
        window.scrollTo(0, root.scrollHeight);
        return { start, end: place(), short: root.getBoundingClientRect().height < innerHeight, extraScroll: root.scrollHeight > Math.max(innerHeight, Math.ceil(content)) };
      });
      const place = [height, height - BOTTOM];
      expect.soft(report, `${path} en ${width}x${height}`).toEqual({ start: place, end: place, short: false, extraScroll: false });
    }
  }
});
