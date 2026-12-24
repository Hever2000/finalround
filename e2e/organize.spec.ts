import { expect, test, type Page } from '@playwright/test';
import { closeSummary, importFiles, wav } from './helpers';

/** Con LIBRARY_SHOTS=carpeta guarda una captura de cada pantalla. */
const shot = async (page: Page, name: string) => {
  if (process.env.LIBRARY_SHOTS) await page.screenshot({ path: `${process.env.LIBRARY_SHOTS}/${name}.png`, animations: 'disabled' });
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

const more = (page: Page, title: string) => page.getByRole('button', { name: `Más acciones para ${title}` }).click();

async function importFromLibrary(page: Page, names: string[]) {
  await page.goto('/library');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await importFiles(page, names.map((name, index) => wav(name, 1, 200 + index * 40)));
}

test('desde un baile vacío se agregan canciones ya importadas sin clasificar', async ({ page }) => {
  await page.goto('/library/dance/samba');
  await page.getByRole('button', { name: 'Agregar de Mi música' }).click();
  await expect(page.getByRole('dialog')).toContainText('No hay canciones sin clasificar');
  await shot(page, 'agregar-sin-canciones');
  await page.keyboard.press('Escape');

  await importFromLibrary(page, ['Mas que nada.wav', 'Magalenha.wav', 'Bailando.wav', 'Tango azul.wav']);
  await closeSummary(page);
  await page.goto('/library/dance/samba');
  await expect(page.getByRole('button', { name: 'Importar canciones' })).toBeVisible();
  await shot(page, 'baile-vacio');
  await page.getByRole('button', { name: 'Agregar de Mi música' }).click();
  const sheet = page.getByRole('dialog', { name: 'Agregar a Samba' });
  await expect(sheet.getByRole('checkbox')).toHaveCount(3);
  await expect(sheet.getByText('Tango azul')).toHaveCount(0);
  await sheet.getByLabel('Buscar por título, artista o álbum').fill('mag');
  await sheet.getByLabel(/Magalenha/).check();
  await sheet.getByRole('button', { name: 'Borrar búsqueda' }).click();
  await sheet.getByLabel(/Mas que nada/).check();
  await shot(page, 'agregar-a-samba');
  await sheet.getByRole('button', { name: 'Agregar 2 canciones' }).click();
  await expect(page.getByText('2 canciones agregadas a «Samba»')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reproducir Magalenha' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reproducir Mas que nada' })).toBeVisible();
  await shot(page, 'baile-con-canciones');

  // Con canciones en el baile, las dos opciones siguen a un toque.
  await page.getByRole('button', { name: 'Agregar de Mi música' }).click();
  await expect(sheet.getByRole('checkbox')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByLabel('Baile', { exact: true })).toHaveValue('samba');
});

test('al importar, el título decide el baile y el resumen lo muestra', async ({ page }) => {
  await page.goto('/library');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByLabel('Baile', { exact: true }).locator('option:checked')).toHaveText('Automático, según el título');
  await shot(page, 'importar');
  await page.keyboard.press('Escape');

  await importFromLibrary(page, ['03_Samba-52bpm.wav', 'ChaChaCha 30.wav', 'La muchacha.wav', 'Tango y rumba.wav', 'Samba do Brasil.wav']);
  const group = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(group('Samba').getByRole('listitem')).toHaveText(['03 Samba-52bpm', 'Samba do Brasil']);
  await expect(group('Cha-Cha-Cha').getByRole('listitem')).toHaveText(['ChaChaCha 30']);
  await expect(group('Sin baile').getByRole('listitem')).toHaveText(['La muchacha', 'Tango y rumba']);
  await shot(page, 'resumen');
  await closeSummary(page);
  await expect(page.getByRole('link', { name: 'Samba 2' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cha-Cha-Cha 1' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sin clasificar 2' })).toBeVisible();
});

test('lo que ya estaba sin clasificar se organiza por título', async ({ page }) => {
  await importFromLibrary(page, ['Uno.wav', 'Dos.wav', 'Tres.wav']);
  await closeSummary(page);
  await page.goto('/library/unclassified');
  await expect(page.getByRole('button', { name: 'Reproducir Uno' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Organizar por título' })).toHaveCount(0);
  for (const [title, renamed] of [['Uno', 'Vals vienés'], ['Dos', 'Quick Step']] as const) {
    await more(page, title);
    await page.getByRole('button', { name: 'Editar datos' }).click();
    await page.getByLabel('Título').fill(renamed);
    await page.getByRole('button', { name: 'Guardar' }).click();
  }
  await expect(page.getByText('3 canciones · 2 dicen su baile en el título')).toBeVisible();
  await shot(page, 'sin-clasificar');
  await page.getByRole('button', { name: 'Organizar por título' }).click();
  await expect(page.getByText('2 canciones fueron a su baile. 1 sigue sin clasificar.')).toBeVisible();
  await shot(page, 'organizadas');
  await expect(page.getByRole('button', { name: 'Organizar por título' })).toHaveCount(0);
  await page.goto('/library/dance/vienneseWaltz');
  await expect(page.getByRole('button', { name: 'Reproducir Vals vienés' })).toBeVisible();
  await page.goto('/library/dance/quickstep');
  await expect(page.getByRole('button', { name: 'Reproducir Quick Step' })).toBeVisible();
});

test('una playlist propia sigue pudiendo importar y agregar', async ({ page }) => {
  await importFromLibrary(page, ['Uno.wav']);
  await closeSummary(page);
  await page.getByRole('button', { name: 'Nueva playlist' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Ronda');
  await page.getByRole('button', { name: 'Crear' }).click();
  await page.getByRole('link', { name: /Ronda/ }).click();
  await page.getByRole('button', { name: 'Agregar canciones' }).click();
  await page.getByLabel(/Uno/).check();
  await page.getByRole('button', { name: 'Agregar 1 canción' }).click();
  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [wav('Jive nuevo.wav', 1, 700)]);
  await closeSummary(page);
  await expect(page.getByText('2 canciones', { exact: true })).toBeVisible();
  await page.goto('/library/dance/jive');
  await expect(page.getByRole('button', { name: 'Reproducir Jive nuevo' })).toBeVisible();
});

test('en los tres idiomas las pantallas entran en el ancho del teléfono', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await importFromLibrary(page, ['Samba.wav', 'Uno.wav']);
  await closeSummary(page);
  for (const language of ['es', 'en', 'ru']) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    for (const path of ['samba', 'jive']) {
      await page.goto(`/library/dance/${path}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await shot(page, `${path}-${language}`);
    }
  }
});
