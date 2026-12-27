import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { closeSummary, importFiles, newFolder, newPlaylist, wav } from './helpers';

test.use({ hasTouch: true });

/** Con HOME_SHOTS=carpeta guarda una captura de cada pantalla. */
const shot = async (page: Page, name: string) => {
  if (process.env.HOME_SHOTS) await page.screenshot({ path: `${process.env.HOME_SHOTS}/${name}.png`, animations: 'disabled', fullPage: true });
};

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
});
test.afterEach(() => {
  expect(problems).toEqual([]);
});

const PHONE_ORDER = ['Samba', 'Vals Inglés', 'Cha-Cha-Cha', 'Tango', 'Rumba', 'Vals Vienés', 'Paso Doble', 'Slow Foxtrot', 'Jive', 'Quickstep'];
/** Los cuadros de Inicio, sin las canciones de abajo. */
const tiles = (page: Page) => page.getByRole('main').locator('a[href^="/library/dance/"], a[href^="/library/collection/"]');
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const names = (page: Page) => region(page, 'En Inicio').getByRole('listitem').locator('span.font-medium');
const edit = (page: Page) => page.getByRole('button', { name: 'Editar Inicio' }).click();
const done = (page: Page) => page.getByRole('button', { name: 'Listo' }).click();

async function setUp(page: Page) {
  await page.goto('/library');
  await newFolder(page, 'Salsa');
  await newPlaylist(page, 'Salsa', 'Básicos');
  await newFolder(page, 'Bachata');
  await newPlaylist(page, 'Bachata', 'Básicos');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await page.getByLabel('Playlist', { exact: true }).selectOption({ index: 1 });
  await importFiles(page, [wav('Llorarás.wav', 1, 300)]);
  await closeSummary(page);
}

async function drag(page: Page, name: string, target: string) {
  const from = (await page.getByRole('button', { name: `Mover ${name}`, exact: true }).boundingBox())!;
  const to = (await page.getByRole('button', { name: `Mover ${target}`, exact: true }).boundingBox())!;
  const client = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: from.x + 22, y }] });
  const start = from.y + 22;
  const end = to.y + (to.y < from.y ? 12 : 32);
  await touch('touchStart', start);
  for (let step = 1; step <= 10; step++) await touch('touchMove', start + ((end - start) * step) / 10);
  await touch('touchEnd');
}

test('sin cambios, Inicio es el de siempre; ocultar, agregar, volver atrás y recargar', async ({ page }) => {
  await setUp(page);
  await page.goto('/');
  await expect(region(page, 'Latin').getByRole('link')).toHaveCount(5);
  await expect(region(page, 'Standard').getByRole('link')).toHaveCount(5);
  await expect(tiles(page)).toHaveCount(10);
  await shot(page, 'inicio-original');

  await edit(page);
  await expect(page.getByRole('button', { name: 'Listo' })).toBeFocused();
  await expect(names(page)).toHaveText(PHONE_ORDER);
  await expect(page.getByRole('button', { name: 'Restablecer' })).toHaveCount(0);
  await shot(page, 'editar-original');
  await page.getByRole('button', { name: 'Ocultar Jive' }).click();
  await page.getByRole('button', { name: 'Ocultar Quickstep' }).click();
  // Dos se llaman igual: se distinguen por la carpeta.
  await region(page, 'Ocultas').getByRole('list', { name: 'Salsa' }).getByRole('button', { name: 'Mostrar Básicos, Salsa' }).click();
  await page.getByRole('button', { name: 'Mostrar Básicos, Bachata' }).click();
  await expect(names(page)).toHaveText([...PHONE_ORDER.slice(0, 8), 'Básicos', 'Básicos']);
  await expect(region(page, 'Ocultas').getByRole('listitem')).toHaveText(['Jive', 'Quickstep']);
  await shot(page, 'editar-elegido');
  await done(page);
  await expect(page.getByRole('button', { name: 'Editar Inicio' })).toBeFocused();
  await expect(tiles(page)).toHaveText([...PHONE_ORDER.slice(0, 8), 'Básicos', 'Básicos']);

  await page.reload();
  await expect(tiles(page)).toHaveText([...PHONE_ORDER.slice(0, 8), 'Básicos', 'Básicos']);
  await shot(page, 'inicio-elegido');
  // Ocultar no borra nada, y «Volver» regresa a Inicio.
  await page.getByRole('link', { name: 'Básicos, Salsa: 1 canción' }).click();
  await expect(page.getByRole('button', { name: 'Reproducir Llorarás' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/library');
  await expect(page.getByRole('link', { name: 'Jive 0' })).toBeVisible();

  await page.goto('/');
  await edit(page);
  await page.getByRole('button', { name: 'Restablecer' }).click();
  await expect(names(page)).toHaveText(PHONE_ORDER);
  await done(page);
  await expect(region(page, 'Latin').getByRole('link')).toHaveCount(5);
  await expect(tiles(page)).toHaveCount(10);
});

test('ordenar con el dedo y con el teclado', async ({ page }) => {
  await setUp(page);
  await page.goto('/');
  await edit(page);
  await page.getByRole('button', { name: 'Mostrar Básicos, Salsa' }).click();
  await expect(names(page)).toHaveCount(11);
  await drag(page, 'Rumba', 'Samba');
  await expect(names(page).first()).toHaveText('Rumba');
  await expect(names(page).nth(1)).toHaveText('Samba');

  await page.getByRole('button', { name: 'Mover Básicos, Salsa' }).focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowUp');
  await expect(page.getByText('Básicos, Salsa: posición 10 de 11.')).toBeAttached();
  await page.keyboard.press('Space');
  await expect(names(page).nth(9)).toHaveText('Básicos');
  const order = ['Rumba', 'Samba', 'Vals Inglés', 'Cha-Cha-Cha', 'Tango', 'Vals Vienés', 'Paso Doble', 'Slow Foxtrot', 'Jive', 'Básicos', 'Quickstep'];
  await expect(names(page)).toHaveText(order);
  await page.reload();
  await expect(tiles(page)).toHaveText(order);
});

test('desde el menú de la playlist, y al eliminarla deja Inicio', async ({ page }) => {
  await setUp(page);
  await region(page, 'Salsa').getByRole('link', { name: /Básicos/ }).click();
  const options = page.getByRole('button', { name: 'Opciones de la lista' });
  await options.click();
  await page.getByRole('button', { name: 'Mostrar en Inicio' }).click();
  await expect(page.getByText('Ya está en Inicio')).toBeVisible();
  await options.click();
  await expect(page.getByRole('button', { name: 'Quitar de Inicio' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await expect(tiles(page)).toHaveText([...PHONE_ORDER, 'Básicos']);

  await page.getByRole('link', { name: 'Básicos, Salsa: 1 canción' }).click();
  await options.click();
  await page.getByRole('button', { name: 'Eliminar playlist' }).click();
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(page).toHaveURL(/\/library\/folder\//);
  await page.goto('/');
  await expect(tiles(page)).toHaveText(PHONE_ORDER);
});

test('sin nada elegido no queda un hueco, y las canciones siguen abajo', async ({ page }) => {
  await setUp(page);
  await page.goto('/');
  await edit(page);
  for (const name of PHONE_ORDER) await page.getByRole('button', { name: `Ocultar ${name}`, exact: true }).click();
  await expect(names(page)).toHaveCount(0);
  await done(page);
  await expect(page.getByText('No elegiste nada para mostrar acá.')).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reproducir Llorarás' })).toBeInViewport();
  await shot(page, 'inicio-vacio');
});

test('en los tres idiomas y los dos temas entra en 360 px y en pantallas anchas', async ({ page }) => {
  await setUp(page);
  await newPlaylist(page, 'Salsa', 'Playlist con un nombre larguísimo que no entra en el cuadro');
  await region(page, 'Bachata').getByRole('link', { name: /Básicos/ }).click();
  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await page.getByRole('button', { name: 'Editar nombre y portada' }).click();
  const image = { name: 'portada.png', mimeType: 'image/png', buffer: readFileSync(new URL('../public/logos/samba.png', import.meta.url)) };
  await page.getByTestId('playlist-cover').setInputFiles(image);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('main').locator('header img[src^="blob:"]')).toBeVisible();
  await page.goto('/');
  await edit(page);
  await page.getByRole('button', { name: 'Ocultar Jive' }).click();
  for (const list of ['Salsa', 'Bachata']) {
    const show = region(page, 'Ocultas').getByRole('list', { name: list }).getByRole('button');
    for (let left = await show.count(); left > 0; left--) {
      await show.first().click();
      await expect(show).toHaveCount(left - 1);
    }
  }
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  for (const [language, theme, label] of [['es', 'dark', 'Editar Inicio'], ['en', 'light', 'Edit Home'], ['ru', 'light', 'Настроить главную']] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.locator('select').filter({ has: page.locator('option[value="light"]') }).selectOption(theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      await expect(tiles(page)).toHaveCount(12);
      expect(await overflow(), `${language} ${width}`).toBeLessThanOrEqual(0);
      await shot(page, `inicio-${language}-${theme}-${width}`);
      await page.getByRole('button', { name: label }).click();
      await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveCount(2);
      expect(await overflow(), `editar ${language} ${width}`).toBeLessThanOrEqual(0);
      await shot(page, `editar-${language}-${theme}-${width}`);
    }
  }
});
