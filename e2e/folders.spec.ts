import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { closeSummary, expectAdvancing, importFiles, newFolder, newPlaylist, wav } from './helpers';

/** Con FOLDER_SHOTS=carpeta guarda una captura de cada pantalla. */
const shot = async (page: Page, name: string) => {
  if (process.env.FOLDER_SHOTS) await page.screenshot({ path: `${process.env.FOLDER_SHOTS}/${name}.png`, animations: 'disabled' });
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

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const folderNames = (page: Page) => page.getByRole('main').locator('section h2').allInnerTexts();
const open = (page: Page, name: string) => page.getByRole('main').getByRole('link', { name, exact: true }).click();
const image = { name: 'portada.png', mimeType: 'image/png', buffer: readFileSync(new URL('../public/logos/samba.png', import.meta.url)) };

async function importSongs(page: Page, names: string[]) {
  await page.goto('/library');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await importFiles(page, names.map((name, index) => wav(`${name}.wav`, 20, 200 + index * 40)));
  await closeSummary(page);
}

test('carpetas propias al nivel de Latin y Standard: crear, ordenar, renombrar y eliminar', async ({ page }) => {
  await page.goto('/library');
  await shot(page, 'musica-sin-carpetas');
  for (const name of ['Tango', 'Salsa', 'Bachata']) await newFolder(page, name);
  expect(await folderNames(page)).toEqual(['Latin', 'Standard', 'Tango', 'Salsa', 'Bachata']);
  // Las dos de siempre no tienen ninguna acción propia.
  for (const name of ['Latin', 'Standard']) await expect(region(page, name).getByRole('button')).toHaveCount(0);

  await page.getByRole('button', { name: 'Ordenar carpetas' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ordenar carpetas' });
  await expect(sheet.getByRole('listitem')).toHaveText(['Tango', 'Salsa', 'Bachata']);
  await shot(page, 'ordenar-carpetas');
  const from = (await sheet.getByRole('button', { name: 'Mover Bachata' }).boundingBox())!;
  const to = (await sheet.getByRole('button', { name: 'Mover Tango' }).boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 10, { steps: 10 });
  await page.mouse.up();
  await expect(sheet.getByRole('listitem')).toHaveText(['Bachata', 'Tango', 'Salsa']);
  await page.keyboard.press('Escape');

  // Con el mismo nombre que un baile: es otra cosa, y no cambia el baile.
  await open(page, 'Tango');
  // Primero la pantalla: en Música, cada carpeta vacía dice lo mismo.
  await expect(page).toHaveURL(/\/library\/folder\//);
  await expect(title(page)).toHaveText('Tango');
  await expect(page.getByText('Todavía no hay playlists')).toBeVisible();
  await page.goBack();
  await region(page, 'Tango').getByRole('link', { name: 'Tango' }).click();
  await page.getByRole('button', { name: 'Opciones de la carpeta' }).click();
  await page.getByRole('button', { name: 'Cambiar nombre' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Tango salón');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(title(page)).toHaveText('Tango salón');

  await page.reload();
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(region(page, 'Tango salón')).toBeVisible();
  expect(await folderNames(page)).toEqual(['Latin', 'Standard', 'Bachata', 'Tango salón', 'Salsa']);
  await region(page, 'Bachata').getByRole('link', { name: 'Bachata' }).click();
  await page.getByRole('button', { name: 'Opciones de la carpeta' }).click();
  await page.getByRole('button', { name: 'Eliminar carpeta' }).click();
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(page).toHaveURL('/library');
  await expect(region(page, 'Tango salón')).toBeVisible();
  expect(await folderNames(page)).toEqual(['Latin', 'Standard', 'Tango salón', 'Salsa']);
});

test('playlists: agregar, portada, ordenar, mover y eliminar la carpeta sin perder canciones', async ({ page }) => {
  await importSongs(page, ['La cumparsita', 'Poema', 'Bahía Blanca']);
  await newFolder(page, 'Milongas');
  await newFolder(page, 'Salsa');
  await newPlaylist(page, 'Milongas', 'Clásicos');

  // Desde la canción: la playlist aparece bajo su carpeta.
  await page.goto('/library/all');
  await page.getByRole('button', { name: 'Más acciones para Poema' }).click();
  await page.getByRole('button', { name: 'Agregar a una playlist' }).click();
  await shot(page, 'agregar-a-playlist');
  await region(page, 'Milongas').getByRole('button', { name: 'Clásicos' }).click();
  await expect(page.getByText('1 canción agregada a «Clásicos»')).toBeVisible();
  // Y se puede crear otra ahí mismo, eligiendo la carpeta.
  await page.getByRole('button', { name: 'Más acciones para La cumparsita' }).click();
  await page.getByRole('button', { name: 'Agregar a una playlist' }).click();
  await page.getByRole('button', { name: 'Nueva playlist' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Para practicar giros');
  await expect(page.getByLabel('Carpeta', { exact: true }).locator('option')).toHaveText(['Milongas', 'Salsa', 'Nueva carpeta']);
  await shot(page, 'nueva-playlist');
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByText('1 canción agregada a «Para practicar giros»')).toBeVisible();

  await page.goto('/library');
  await region(page, 'Milongas').getByRole('link', { name: 'Clásicos 1' }).click();
  // En Música también hay portadas grises: una por playlist.
  await expect(title(page)).toHaveText('Clásicos');
  await expect(page.getByRole('main').locator('.artwork-empty')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reproducir Poema' })).toBeVisible();
  await shot(page, 'playlist-gris');
  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await shot(page, 'playlist-opciones');
  await page.getByRole('button', { name: 'Editar nombre y portada' }).click();
  await page.getByTestId('playlist-cover').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('no es una imagen') });
  await expect(page.getByRole('alert')).toHaveText('No se pudo abrir esa imagen. Probá con otra.');
  await page.getByTestId('playlist-cover').setInputFiles(image);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /^blob:/);
  await shot(page, 'editar-playlist');
  await page.getByRole('button', { name: 'Guardar' }).click();
  const cover = page.getByRole('main').locator('header img[src^="blob:"]');
  await expect(cover).toBeVisible();
  await page.reload();
  await expect.poll(() => cover.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  await shot(page, 'playlist-portada');

  // Ordenar dentro de la carpeta, con teclado.
  await open(page, 'Milongas');
  await expect(title(page)).toHaveText('Milongas');
  const rows = page.getByRole('main').getByRole('listitem').getByRole('link');
  await expect(rows).toHaveText([/Clásicos/, /Para practicar giros/]);
  await shot(page, 'carpeta');
  await page.getByRole('button', { name: 'Mover Clásicos' }).focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByText('Clásicos: posición 2 de 2.')).toBeAttached();
  await page.keyboard.press('Space');
  await expect(rows).toHaveText([/Para practicar giros/, /Clásicos/]);

  // Mover a otra carpeta: «Volver» lleva a la nueva.
  await rows.filter({ hasText: 'Clásicos' }).click();
  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await page.getByRole('button', { name: 'Mover a otra carpeta' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Salsa' })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Milongas' })).toHaveCount(0);
  await shot(page, 'mover');
  await page.getByRole('dialog').getByRole('button', { name: 'Salsa' }).click();
  await expect(page.getByText('Ahora está en «Salsa»')).toBeVisible();
  await page.getByRole('button', { name: 'Reproducir Poema' }).click();
  await expectAdvancing(page);
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(title(page)).toHaveText('Salsa');

  await page.reload();
  await page.getByRole('button', { name: 'Opciones de la carpeta' }).click();
  await page.getByRole('button', { name: 'Eliminar carpeta' }).click();
  await expect(page.getByRole('dialog')).toContainText('También se elimina 1 playlist.');
  await shot(page, 'eliminar-carpeta');
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(page).toHaveURL('/library');
  await expect(region(page, 'Milongas').getByRole('link', { name: 'Para practicar giros 1' })).toBeVisible();
  await expect(region(page, 'Salsa')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Todas las canciones 3' })).toBeVisible();
});

test('importar directo a una playlist, elegida por carpeta', async ({ page }) => {
  await page.goto('/library');
  await newFolder(page, 'Bachata');
  await newPlaylist(page, 'Bachata', 'Básicos');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByLabel('Playlist', { exact: true }).locator('optgroup')).toHaveAttribute('label', 'Bachata');
  await page.getByLabel('Playlist', { exact: true }).selectOption({ label: 'Básicos' });
  await importFiles(page, [wav('Obsesión.wav', 1, 300)]);
  await closeSummary(page);
  await expect(page.getByRole('link', { name: 'Básicos 1' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sin clasificar 0' })).toBeVisible();
});

test('en los tres idiomas y los dos temas, Música, la carpeta y la playlist entran en el teléfono', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await importSongs(page, ['Milonga sentimental']);
  const long = 'Tango salón y milonga traspié para el campeonato metropolitano';
  await newFolder(page, long);
  await newPlaylist(page, long, 'Playlist con un nombre larguísimo que no entra en el renglón');
  await newFolder(page, 'Hip-Hop');
  // Con una canción: aparecen los botones de reproducir.
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await page.getByLabel('Playlist', { exact: true }).selectOption({ index: 1 });
  await importFiles(page, [wav('Desde el alma.wav', 1, 500)]);
  await closeSummary(page);
  await region(page, long).getByRole('listitem').getByRole('link').click();
  await expect(page).toHaveURL(/\/collection\//);
  const playlist = page.url();
  await page.getByRole('link', { name: 'Volver' }).click();
  await region(page, long).getByRole('link', { name: long, exact: true }).click();
  await expect(page).toHaveURL(/\/folder\//);
  const folder = page.url();
  for (const [language, theme] of [['es', 'dark'], ['en', 'light'], ['ru', 'dark'], ['ru', 'light']] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.locator('select').filter({ has: page.locator('option[value="light"]') }).selectOption(theme);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const [name, url] of [['musica', '/library'], ['carpeta', folder], ['playlist', playlist]] as const) {
      await page.goto(url);
      await expect(title(page)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} ${language}`).toBeLessThanOrEqual(0);
      if (name === 'playlist') {
        for (const width of [360, 390]) {
          await page.setViewportSize({ width, height: 667 });
          const tops = await page.getByRole('main').locator('header button').evaluateAll((buttons) => buttons.slice(-4).map((element) => element.getBoundingClientRect().top + element.clientHeight / 2));
          expect(tops).toHaveLength(4);
          expect(Math.max(...tops) - Math.min(...tops), `${language} ${width}`).toBeLessThan(2);
        }
        await page.setViewportSize({ width: 375, height: 667 });
      }
      if (process.env.FOLDER_SHOTS) await page.screenshot({ path: `${process.env.FOLDER_SHOTS}/${name}-${language}-${theme}.png`, animations: 'disabled', fullPage: true });
    }
  }
});
