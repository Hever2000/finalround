import { expect, test, type Page } from '@playwright/test';
import { audioPaused, closeSummary, expectAdvancing, importFiles, wav } from './helpers';

const LONG = 'Samba do Brasil con un nombre larguísimo que no entra en ningún teléfono ni en la pantalla más ancha (versión extendida)';
const UNBROKEN = `Samba${'sinespacios'.repeat(9)}fin`;

const LABELS = {
  es: { region: 'Reproductor', seek: 'Posición', speed: 'Velocidad' },
  en: { region: 'Player', seek: 'Position', speed: 'Speed' },
  ru: { region: 'Плеер', seek: 'Позиция', speed: 'Скорость' },
};

async function openPlayer(page: Page, title: string) {
  await page.goto('/library/dance/samba');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [wav(`${LONG}.wav`, 30, 300), wav(`${UNBROKEN}.wav`, 30, 400)]);
  await closeSummary(page);
  await page.getByRole('button', { name: `Reproducir ${title}` }).click();
  await expectAdvancing(page);
  await page.getByRole('region', { name: 'Reproductor' }).getByRole('link').click();
  await expect(page.getByRole('slider', { name: 'Velocidad' })).toBeVisible();
}

interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}
const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 };

/** Todo el panel, sin desplazar, entre las zonas seguras y la barra inferior. */
async function expectFits(page: Page, where: string, labels: { region: string; seek: string; speed: string } = LABELS.es, insets = NO_INSETS) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const panel = page.getByRole('main').getByRole('region', { name: labels.region, exact: true });
  await expect(panel.getByRole('slider', { name: labels.seek })).toBeVisible();
  await expect(panel.getByRole('slider', { name: labels.speed })).toBeVisible();
  const report = await panel.evaluate((section, safe) => {
    const nav = [...document.querySelectorAll('nav')].find((item) => getComputedStyle(item.parentElement!).position === 'fixed');
    const navTop = nav?.getBoundingClientRect().top || innerHeight;
    const bottom = Math.min(navTop, innerHeight - safe.bottom);
    const problems: string[] = [];
    for (const element of section.querySelectorAll('button, input, h1, img')) {
      const name = element.getAttribute('aria-label') ?? element.tagName;
      const box = element.getBoundingClientRect();
      if (box.width === 0) continue; // El volumen solo se ve en pantallas anchas.
      const inside =
        box.top >= safe.top - 0.5 && box.bottom <= bottom + 0.5 && box.left >= safe.left - 0.5 && box.right <= innerWidth - safe.right + 0.5;
      if (!inside) problems.push(`${name}: ${Math.round(box.left)},${Math.round(box.top)} a ${Math.round(box.right)},${Math.round(box.bottom)}, límite ${bottom}`);
      if (element.matches('button, input')) {
        if (Math.min(box.width, box.height) < 43.5) problems.push(`${name}: mide ${box.width}x${box.height}`);
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (!element.contains(hit)) problems.push(`${name}: tapado`);
      }
    }
    const art = section.querySelector('img')!.getBoundingClientRect();
    if (Math.abs(art.width - art.height) > 1 || art.width < 96) problems.push(`tapa de ${art.width}x${art.height}`);
    return { problems, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  }, insets);
  expect.soft(report, where).toEqual({ problems: [], overflow: 0 });
}

const SIZES = [
  [320, 568], [375, 667], [393, 659], [393, 852], [440, 956],
  [667, 375], [852, 393], [852, 340],
  [768, 1024], [1024, 768], [1366, 768],
] as const;

for (const [kind, title] of [['con espacios', LONG], ['sin cortes', UNBROKEN]] as const) {
  test(`el reproductor entra entero en cada pantalla, con un título largo ${kind}`, async ({ page }) => {
    await openPlayer(page, title);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await expectFits(page, `${width}x${height}`);
    }
  });
}

test('el reproductor entra en los tres idiomas', async ({ page }) => {
  await openPlayer(page, LONG);
  for (const language of ['es', 'en', 'ru'] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.goto('/player');
    for (const [width, height] of [[320, 568], [393, 659], [852, 393]] as const) {
      await page.setViewportSize({ width, height });
      await expectFits(page, `${language} ${width}x${height}`, LABELS[language]);
    }
  }
});

test('el reproductor respeta las zonas seguras del iPhone', async ({ page }) => {
  await openPlayer(page, LONG);
  const client = await page.context().newCDPSession(page);
  for (const [width, height, insets] of [
    [393, 852, { top: 59, bottom: 34, left: 0, right: 0 }],
    [852, 393, { top: 0, bottom: 21, left: 59, right: 59 }],
  ] as const) {
    await page.setViewportSize({ width, height });
    await client.send('Emulation.setSafeAreaInsetsOverride', { insets });
    await expectFits(page, `${width}x${height}`, LABELS.es, insets);
  }
});

test('en una pantalla demasiado baja el reproductor se desplaza, sin encimar nada', async ({ page }) => {
  await openPlayer(page, LONG);
  for (const [width, height] of [[320, 400], [568, 280], [1100, 400]] as const) {
    await page.setViewportSize({ width, height });
    const [content, box] = await page.getByRole('main').getByRole('region', { name: 'Reproductor' }).evaluate((section) => [section.scrollHeight, section.clientHeight]);
    expect.soft(content, `${width}x${height}`).toBeLessThanOrEqual(box!);
    const speed = page.getByRole('slider', { name: 'Velocidad' });
    await speed.click();
    await expect(speed).toBeInViewport({ ratio: 1 });
  }
});

test('Inicio entra en el ancho del teléfono con títulos largos', async ({ page }) => {
  await openPlayer(page, UNBROKEN);
  await page.goto('/');
  await expect(page.getByRole('button', { name: `Reproducir ${LONG}` })).toBeVisible();
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 659 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('tocar un baile en Inicio abre su lista sin reproducir, y Volver regresa a Inicio', async ({ page }) => {
  await page.goto('/library/dance/samba');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [wav('Samba uno.wav', 5, 300), wav('Samba dos.wav', 5, 400)]);
  await closeSummary(page);

  await page.goto('/');
  await page.getByRole('link', { name: 'Samba: 2 canciones' }).click();
  await expect(page).toHaveURL('/library/dance/samba');
  await expect(page.getByRole('button', { name: 'Reproducir Samba uno' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Reproductor' })).toHaveCount(0);
  expect(await audioPaused(page)).toBe(true);
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page).toHaveURL('/');

  await page.getByRole('link', { name: 'Tango: Sin canciones' }).click();
  await expect(page).toHaveURL('/library/dance/tango');

  // Desde Mi música, Volver sigue yendo a Mi música.
  await page.goto('/library');
  await page.getByRole('link', { name: 'Samba 2' }).click();
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page).toHaveURL('/library');
});
