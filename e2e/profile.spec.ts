import { expect, test, type Page } from '@playwright/test';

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

const LOGO = '/icons/dancers-192.png';
const PAGES = ['/', '/library', '/library/all', '/library/dance/samba', '/training', '/training/setup', '/training/full', '/training/stats', '/simulator', '/bpm', '/settings'];

const icon = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Abrir perfil' });
const drawer = (page: Page) => page.getByRole('dialog', { name: 'Perfil', exact: true });
const editor = (page: Page) => page.getByRole('dialog', { name: 'Editar perfil' });

async function openEditor(page: Page) {
  await icon(page).click();
  await drawer(page).getByRole('button', { name: 'Editar perfil' }).click();
}

const loaded = (page: Page) => icon(page).locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0);

test('la barra inferior tiene Inicio, Música, Entrenar y BPM', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation');
  await expect(nav.getByRole('link')).toHaveText(['Inicio', 'Música', 'Entrenar', 'BPM']);
  await nav.getByRole('link', { name: 'Entrenar' }).click();
  await expect(page).toHaveURL('/training');
  await page.getByRole('link', { name: /^Finales/ }).click();
  await expect(page).toHaveURL('/simulator');
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Entrenar');
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page).toHaveURL('/training');
});

test('en cada pantalla el icono está a la izquierda del título y abre el perfil', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    const button = (await icon(page).boundingBox())!;
    const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
    expect.soft(Math.min(button.width, button.height), path).toBeGreaterThanOrEqual(44);
    expect.soft(button.x + button.width, path).toBeLessThanOrEqual(title.x);
    expect.soft(Math.abs(button.y - title.y), path).toBeLessThanOrEqual(4);
    await expect(drawer(page)).toHaveCount(0);
    await icon(page).click();
    await expect(drawer(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toHaveCount(0);
    await expect(icon(page)).toBeFocused();
  }
});

test('el panel se cierra tocando afuera, con Atrás y al ir a Ajustes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Mi música' }).click();
  await icon(page).click();
  await page.mouse.click(380, 400);
  await expect(drawer(page)).toHaveCount(0);
  await expect(page).toHaveURL('/library');

  await icon(page).click();
  await expect(drawer(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(drawer(page)).toHaveCount(0);
  await page.goForward();
  await expect(page).toHaveURL('/library');
  await expect(drawer(page)).toHaveCount(0);

  await icon(page).click();
  await drawer(page).getByRole('link', { name: 'Ajustes' }).click();
  await expect(page).toHaveURL('/settings');
  await expect(drawer(page)).toHaveCount(0);
  // Abrirlo de nuevo desde Ajustes no pierde a dónde volver.
  await icon(page).click();
  await drawer(page).getByRole('link', { name: 'Ajustes' }).click();
  await expect(drawer(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page).toHaveURL('/library');
});

test('el panel informa la versión de la app', async ({ page }) => {
  await page.goto('/bpm');
  await icon(page).click();
  await drawer(page).getByRole('button', { name: 'Información de la app' }).click();
  const about = page.getByRole('dialog', { name: 'Acerca de FinalRound' });
  await expect(about).toContainText(/Versión \d+\.\d+\.\d+/);
  await page.keyboard.press('Escape');
  await expect(about).toHaveCount(0);
  await expect(drawer(page)).toBeVisible();
});

test('el nombre, la descripción y la foto quedan guardados, y quitar la foto vuelve al logo', async ({ page }) => {
  await page.goto('/');
  await expect(icon(page).locator('img')).toHaveAttribute('src', LOGO);
  await openEditor(page);
  await editor(page).getByLabel('Nombre').fill('  Ana y Luis ');
  await editor(page).getByLabel('Descripción (opcional)').fill('Latin, categoría adultos');
  await page.getByTestId('profile-photo').setInputFiles({ name: 'nota.png', mimeType: 'image/png', buffer: Buffer.from('no es una imagen') });
  await expect(editor(page).getByRole('alert')).toBeVisible();
  await page.getByTestId('profile-photo').setInputFiles('public/logos/jive.png');
  await expect(editor(page).locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(editor(page).getByRole('alert')).toHaveCount(0);
  // Hasta guardar, el resto no cambia.
  await expect(icon(page).locator('img')).toHaveAttribute('src', LOGO);
  await editor(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(editor(page)).toHaveCount(0);
  await expect(drawer(page)).toContainText('Ana y Luis');

  await page.reload();
  await expect(icon(page).locator('img')).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => loaded(page)).toBe(true);
  await icon(page).click();
  await expect(drawer(page)).toContainText('Ana y Luis');
  await expect(drawer(page)).toContainText('Latin, categoría adultos');

  // Cancelar no cambia nada.
  await drawer(page).getByRole('button', { name: 'Editar perfil' }).click();
  await expect(editor(page).getByLabel('Nombre')).toHaveValue('Ana y Luis');
  await editor(page).getByRole('button', { name: 'Quitar foto' }).click();
  await editor(page).getByRole('button', { name: 'Cancelar' }).click();
  await expect(drawer(page).locator('img')).toHaveAttribute('src', /^blob:/);

  await drawer(page).getByRole('button', { name: 'Editar perfil' }).click();
  await editor(page).getByRole('button', { name: 'Quitar foto' }).click();
  await editor(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(drawer(page).locator('img')).toHaveAttribute('src', LOGO);
  await page.reload();
  await expect(icon(page).locator('img')).toHaveAttribute('src', LOGO);
});

test('cerrar el selector de fotos sin elegir no cierra el panel ni pierde lo escrito', async ({ page }) => {
  await page.goto('/');
  await openEditor(page);
  await editor(page).getByLabel('Nombre').fill('Ana');
  // Es el evento que manda el navegador al cerrar el selector, y sube hasta el panel.
  await page.getByTestId('profile-photo').evaluate((input) => input.dispatchEvent(new Event('cancel', { bubbles: true })));
  await expect(editor(page).getByLabel('Nombre')).toHaveValue('Ana');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
});

test('si no se puede guardar el perfil, lo dice en el panel y conserva lo escrito', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await openEditor(page);
  await editor(page).getByLabel('Nombre').fill('Ana');
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (value, key) {
      if ((value as { key?: string }).key === 'profile') {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('', 'QuotaExceededError');
      }
      return key === undefined ? put.call(this, value) : put.call(this, value, key);
    };
  });
  await editor(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(editor(page).getByRole('alert')).toContainText('No se pudo guardar el perfil');
  // En una pantalla baja también se ve, sin quedar debajo de los botones.
  await expect(editor(page).getByRole('alert')).toBeInViewport({ ratio: 0.95 });
  await expect(editor(page).getByLabel('Nombre')).toHaveValue('Ana');
  await editor(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(drawer(page)).toContainText('Ana');
});

test('ningún encabezado se sale del ancho, en los tres idiomas', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const language of ['es', 'en', 'ru'] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    for (const path of PAGES) {
      await page.goto(path);
      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toBeVisible();
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), `${language} ${path}`).toBe(320);
      const [button, text] = [await page.getByRole('main').locator('button[aria-haspopup="dialog"]').boundingBox(), await title.boundingBox()];
      expect.soft(Math.abs(button!.y - text!.y), `${language} ${path}: el icono quedó en otra línea`).toBeLessThanOrEqual(4);
    }
    await page.locator('main button[aria-haspopup="dialog"]').click();
    expect.soft(await page.locator('dialog[open] > div').evaluate((panel) => panel.scrollWidth - panel.clientWidth), language).toBe(0);
  }
});

test.describe('con animaciones', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('el panel sale hacia la izquierda sin bloquear la pantalla nueva', async ({ page }) => {
    await page.goto('/library');
    await icon(page).click();
    await expect.poll(() => drawer(page).evaluate((panel) => panel.getBoundingClientRect().left)).toBe(0);
    // La salida dura 200 ms: se mira desde adentro de la página.
    const leaving = page.evaluate(
      () =>
        new Promise<{ name: string; inert: boolean }>((resolve) => {
          new MutationObserver((_, observer) => {
            const layer = document.querySelector<HTMLElement>('.sheet-exit');
            if (!layer) return;
            observer.disconnect();
            resolve({ name: getComputedStyle(layer.querySelector('.drawer')!).animationName, inert: layer.inert });
          }).observe(document.body, { childList: true });
        }),
    );
    await drawer(page).getByRole('link', { name: 'Ajustes' }).click();
    expect(await leaving).toEqual({ name: 'drawer-out', inert: true });
    await expect(page).toHaveURL('/settings');
    await expect(page.locator('.sheet-exit')).toHaveCount(0);
    await icon(page).click();
    await expect(drawer(page)).toBeVisible();
  });
});
