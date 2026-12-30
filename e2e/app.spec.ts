import { expect, test, type Page } from '@playwright/test';
import { audioPaused, audioTime, closeSummary, expectAdvancing, importFiles, newFolder, newPlaylist, mp3, wav } from './helpers';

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

const region = (page: Page) => page.getByRole('region', { name: 'Reproductor' });

/** La última importada va primero: la lista queda A, B, C. */
async function seedTango(page: Page) {
  await page.goto('/library/dance/tango');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [wav('C largo.wav', 30, 500), wav('B largo.wav', 30, 400), wav('A corto.wav', 2, 300)]);
  await closeSummary(page);
}

test('importa MP3 y WAV, informa errores por archivo y ordena por baile', async ({ page }) => {
  await page.goto('/library');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await importFiles(
    page,
    [
      mp3(),
      wav('Rumba lenta.wav', 3, 300),
      { name: 'falso.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('esto no es audio, es texto') },
      { name: 'roto.wav', mimeType: 'audio/wav', buffer: Buffer.from('RIFF0000WAVE-sin-datos-validos') },
      mp3('copia.mp3'),
    ],
    'Rumba',
  );
  await expect(page.getByText('2 canciones importadas')).toBeVisible();
  await expect(page.getByText('No es un formato de audio que la app conozca')).toBeVisible();
  await expect(page.getByText('El archivo está dañado o no se puede reproducir')).toBeVisible();
  await expect(page.getByText('Ya estaba en tu biblioteca')).toBeVisible();
  await closeSummary(page);

  await page.getByRole('link', { name: 'Rumba 2' }).click();
  await expect(page.getByText('Orquesta Sintética')).toBeVisible();
  await page.getByRole('button', { name: 'Reproducir Canción de prueba' }).click();
  await expectAdvancing(page);
  await expect(region(page)).toContainText('Canción de prueba');
});

test('avanza solo al terminar, y conserva cola y posición al recargar', async ({ page }) => {
  await seedTango(page);
  await page.getByRole('button', { name: 'Reproducir A corto' }).click();
  await expect(region(page)).toContainText('B largo', { timeout: 15_000 });
  expect(await audioPaused(page)).toBe(false);
  await expectAdvancing(page);

  await region(page).getByRole('link').click();
  await page.getByRole('slider', { name: 'Posición' }).fill('12');
  await page.getByRole('slider', { name: 'Posición' }).blur();
  await expect.poll(() => audioTime(page)).toBeGreaterThanOrEqual(12);
  await page.getByRole('button', { name: 'Más lento' }).click();
  await page.getByRole('button', { name: 'Pausar' }).click();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('B largo');
  await expect.poll(() => audioTime(page)).toBeGreaterThanOrEqual(12);
  expect(await audioPaused(page)).toBe(true);
  expect(await page.evaluate(() => document.querySelector('audio')!.playbackRate)).toBe(0.99);
  await page.getByRole('button', { name: 'Reproducir', exact: true }).click();
  await expectAdvancing(page);
});

/** Otra pestaña ocupa el almacenamiento: lo que se guarde ahora espera su turno. */
const holdStorage = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('finalround');
        open.onsuccess = () => {
          const store = open.result.transaction(['settings', 'playerState'], 'readwrite').objectStore('settings');
          const end = performance.now() + 500;
          const hold = () => {
            store.get('app').onsuccess = () => {
              resolve();
              if (performance.now() < end) hold();
              else open.result.close();
            };
          };
          hold();
        };
      }),
  );

test('lo recién elegido se conserva aunque la página se cierre antes de que termine de guardarse', async ({ page, context }) => {
  await seedTango(page);
  await page.getByRole('button', { name: 'Reproducir B largo' }).click();
  await expectAdvancing(page);
  await region(page).getByRole('button', { name: 'Pausar' }).click();
  const other = await context.newPage();
  await other.goto('/theme-init.js');

  await page.goto('/simulator');
  for (const name of ['Standard', 'Latin', 'Standard']) {
    const discipline = page.getByRole('button', { name, exact: true });
    await expect(discipline).toHaveAttribute('aria-pressed', 'false');
    await holdStorage(other);
    await discipline.click();
    await page.reload();
    await expect(discipline).toHaveAttribute('aria-pressed', 'true');
  }

  await page.goto('/player');
  for (const rate of ['0.99', '0.98', '0.97']) {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('B largo');
    await holdStorage(other);
    await page.getByRole('button', { name: 'Más lento' }).click();
    await page.reload();
    await expect(page.getByRole('slider', { name: 'Velocidad' })).toHaveValue(rate);
  }
});

test('funciona sin conexión después de la primera carga', async ({ page, context }) => {
  await seedTango(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Reproducir B largo' }).click();
  await expectAdvancing(page);
  // Ruta profunda y módulo de carga diferida, también desde el caché.
  await page.goto('/library/all');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await importFiles(page, [mp3()], 'Jive');
  await expect(page.getByText('1 canción importada')).toBeVisible();
  await closeSummary(page);
  await expect(page.getByText('Canción de prueba')).toBeVisible();
});

test('una playlist: crear, agregar, ordenar con teclado, cambiar nombre y eliminar sin perder temas', async ({ page }) => {
  await seedTango(page);
  await page.goto('/library');
  await newFolder(page, 'Shows');
  await newPlaylist(page, 'Shows', 'Coreo');
  await page.getByRole('link', { name: /Coreo/ }).click();
  await page.getByRole('button', { name: 'Agregar canciones' }).click();
  await page.getByLabel(/A corto/).check();
  await page.getByLabel(/B largo/).check();
  await page.getByRole('button', { name: 'Agregar 2 canciones' }).click();

  const rows = page.getByRole('button', { name: /^Reproducir [AB] / });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveAccessibleName('Reproducir A corto');
  const handle = page.getByRole('button', { name: 'Mover A corto' });
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(page.getByText(/A corto: tomada|A corto: posición/)).toBeAttached();
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByText('A corto: posición 2 de 2.')).toBeAttached();
  await page.keyboard.press('Space');
  await expect(rows.first()).toHaveAccessibleName('Reproducir B largo');

  // Moverla dejó la playlist con su orden: se puede volver a la fecha sin perderlo.
  const sort = page.getByRole('group', { name: 'Ordenar canciones' });
  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await expect(sort.getByRole('button', { name: 'Mi orden' })).toHaveAttribute('aria-pressed', 'true');
  await sort.getByRole('button', { name: 'Fecha de importación' }).click();
  await expect(sort.getByRole('button', { name: 'Fecha de importación' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(rows.first()).toHaveAccessibleName('Reproducir A corto');
  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await sort.getByRole('button', { name: 'Mi orden' }).click();
  await page.keyboard.press('Escape');
  await expect(rows.first()).toHaveAccessibleName('Reproducir B largo');
  await page.reload();
  await expect(rows.first()).toHaveAccessibleName('Reproducir B largo');

  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await page.getByRole('button', { name: 'Editar nombre y portada' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Final');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Final');

  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await page.getByRole('button', { name: 'Eliminar playlist' }).click();
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shows');
  await expect(page.getByText('Todavía no hay playlists')).toBeVisible();
  await page.goto('/library');
  await expect(page.getByRole('link', { name: 'Todas las canciones 3' })).toBeVisible();
});

test('editar, marcar favorita, encolar y eliminar', async ({ page }) => {
  await seedTango(page);
  const more = (title: string) => page.getByRole('button', { name: `Más acciones para ${title}` }).click();
  await more('A corto');
  await page.getByRole('button', { name: 'Marcar como favorita' }).click();
  await more('A corto');
  await page.getByRole('button', { name: 'Editar datos' }).click();
  await page.getByLabel('Título').fill('Milonga');
  await page.getByLabel('Baile', { exact: true }).selectOption({ label: 'Samba' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('2 canciones', { exact: true })).toBeVisible();
  await page.goto('/library/favorites');
  await expect(page.getByText('Milonga')).toBeVisible();

  await page.goto('/library/dance/tango');
  await page.getByRole('button', { name: 'Reproducir B largo' }).click();
  await more('C largo');
  await page.getByRole('button', { name: 'Reproducir a continuación' }).click();
  await more('B largo');
  await page.getByRole('button', { name: 'Eliminar canción' }).click();
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(region(page)).toContainText('C largo');
  await expect(page.getByRole('button', { name: 'Reproducir B largo' })).toHaveCount(0);
  await expectAdvancing(page);
});

test('un tema sin audio se saltea con aviso', async ({ page }) => {
  await seedTango(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('finalround');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const transaction = open.result.transaction(['tracks', 'audioFiles'], 'readwrite');
          transaction.objectStore('tracks').getAll().onsuccess = (event) => {
            const tracks = (event.target as IDBRequest<{ id: string; title: string }[]>).result;
            transaction.objectStore('audioFiles').delete(tracks.find(({ title }) => title === 'A corto')!.id);
          };
          transaction.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
  );
  await page.getByRole('button', { name: 'Reproducir A corto' }).click();
  await expect(page.getByRole('alert')).toContainText('Falta el audio de «A corto»');
  await expect(region(page)).toContainText('B largo');
  await expectAdvancing(page);
});

test('idioma y tema se cambian y persisten', async ({ page }) => {
  await page.goto('/settings');
  await page.getByLabel('Tema').selectOption('light');
  await page.getByLabel('Idioma').selectOption('ru');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Настройки');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Настройки');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
});

test('es instalable: manifest e iconos válidos', async ({ page }) => {
  await page.goto('/');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/' });
  for (const icon of manifest.icons) {
    const response = await page.request.get(icon.src);
    expect(response.headers()['content-type']).toBe('image/png');
  }
  const client = await page.context().newCDPSession(page);
  const { installabilityErrors } = await client.send('Page.getInstallabilityErrors');
  // Playwright usa un perfil incógnito, que nunca permite instalar.
  expect(installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== 'in-incognito')).toEqual([]);
});

test('selección múltiple: cambiar el baile y agregar a una lista nueva', async ({ page }) => {
  await seedTango(page);
  await page.getByRole('button', { name: 'Seleccionar' }).click();
  await expect(page.getByRole('button', { name: 'Cambiar baile' })).toBeDisabled();
  await page.getByLabel(/A corto/).check();
  await page.getByLabel(/C largo/).check();
  await expect(page.getByText('2 seleccionadas')).toBeVisible();
  await page.getByRole('button', { name: 'Cambiar baile' }).click();
  await page.getByRole('dialog').getByLabel('Baile', { exact: true }).selectOption({ label: 'Jive' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Baile cambiado en 2 canciones')).toBeVisible();
  await expect(page.getByText('1 canción', { exact: true })).toBeVisible();

  await page.goto('/library/all');
  await page.getByRole('button', { name: 'Seleccionar' }).click();
  await page.getByRole('button', { name: 'Todas', exact: true }).click();
  await page.getByRole('button', { name: 'Agregar a lista' }).click();
  await page.getByRole('button', { name: 'Nueva playlist' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Ronda');
  // Sin carpetas todavía, se crea una con la playlist.
  await expect(page.getByRole('button', { name: 'Crear' })).toBeDisabled();
  await page.getByLabel('Nombre de la carpeta').fill('Práctica');
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByText('3 canciones agregadas a «Ronda»')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reproducir A corto' })).toBeVisible();
  await page.goto('/library');
  await expect(page.getByRole('region', { name: 'Práctica' }).getByRole('link', { name: 'Ronda 3' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Jive 2' })).toBeVisible();
});

test('editar la canción que suena actualiza los controles del sistema', async ({ page }) => {
  await seedTango(page);
  await page.getByRole('button', { name: 'Reproducir B largo' }).click();
  await expectAdvancing(page);
  await page.getByRole('button', { name: 'Más acciones para B largo' }).click();
  await page.getByRole('button', { name: 'Editar datos' }).click();
  await page.getByLabel('Título').fill('Por una cabeza');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(() => page.evaluate(() => navigator.mediaSession.metadata?.title)).toBe('Por una cabeza');
  await expect(region(page)).toContainText('Por una cabeza');
  await expectAdvancing(page);
});
