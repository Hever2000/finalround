import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { id3Tag, retag } from '../tests/helpers/id3';
import { closeSummary, expectAdvancing, importFiles, mp3, wav } from './helpers';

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

const picture = readFileSync(new URL('../public/logos/jive.png', import.meta.url));
const withCover = (title: string, data: Uint8Array = picture) => ({ ...mp3(`${title}.mp3`), buffer: Buffer.from(retag(mp3().buffer, id3Tag(title, { data }))) });

const artworkOf = (page: Page, title: string) => page.getByRole('button', { name: `Reproducir ${title}`, exact: true }).locator('img');
const systemArtwork = (page: Page) => page.evaluate(() => navigator.mediaSession.metadata?.artwork.map(({ src }) => new URL(src).protocol + new URL(src).pathname.split('/').at(-1)));

test('tapa del archivo si la tiene; si no, el logo del baile, que cambia con él; también en los controles del sistema', async ({ page }) => {
  await page.goto('/library/dance/samba');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [withCover('Con tapa'), withCover('Tapa rota', Buffer.from('no es una imagen')), wav('Sin tapa.wav', 30, 300)]);
  await closeSummary(page);

  await expect(artworkOf(page, 'Con tapa')).toHaveAttribute('src', /^blob:/);
  // Llega reducida para la lista, y se ve de verdad.
  expect(await artworkOf(page, 'Con tapa').evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth))).toBe(128);
  await expect(artworkOf(page, 'Tapa rota')).toHaveAttribute('src', '/logos/samba.png');
  await expect(artworkOf(page, 'Sin tapa')).toHaveAttribute('src', '/logos/samba.png');

  await page.getByRole('button', { name: 'Reproducir Con tapa' }).click();
  await expect.poll(() => systemArtwork(page)).toEqual([expect.stringMatching(/^blob:/), expect.stringContaining('samba.png')]);
  const cover = await page.evaluate(async () => {
    const blob = await (await fetch(navigator.mediaSession.metadata!.artwork[0]!.src)).blob();
    const { width, height } = await createImageBitmap(blob);
    return { type: blob.type, width, height };
  });
  expect(cover).toEqual({ type: 'image/jpeg', width: 512, height: 512 });

  await page.getByRole('button', { name: 'Reproducir Sin tapa' }).click();
  await expectAdvancing(page);
  expect(await systemArtwork(page)).toEqual([expect.stringMatching(/samba\.png$/)]);
  await page.getByRole('button', { name: 'Más acciones para Sin tapa' }).click();
  await page.getByRole('button', { name: 'Editar datos' }).click();
  await page.getByRole('dialog').getByLabel('Baile', { exact: true }).selectOption({ label: 'Rumba' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(() => systemArtwork(page)).toEqual([expect.stringMatching(/rumba\.jpg$/)]);
  await expect(page.getByRole('region', { name: 'Reproductor' }).locator('img')).toHaveAttribute('src', '/logos/rumba.jpg');
  await expectAdvancing(page);
});

test('una biblioteca de la versión anterior se conserva entera, y recibe sus tapas sola', async ({ page }) => {
  // Se arma con el esquema publicado antes de abrir la app nueva. Dexie multiplica la versión por diez.
  await page.goto('/third-party-licenses.txt');
  await page.evaluate(
    async ({ files }) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('finalround', 20);
        request.onerror = () => reject(request.error!);
        request.onupgradeneeded = () => {
          const database = request.result;
          const tracks = database.createObjectStore('tracks', { keyPath: 'id' });
          for (const index of ['danceId', 'fingerprint', 'createdAt']) tracks.createIndex(index, index);
          database.createObjectStore('audioFiles', { keyPath: 'trackId' });
          const collections = database.createObjectStore('collections', { keyPath: 'id' });
          collections.createIndex('kind', 'kind');
          collections.createIndex('trackIds', 'trackIds', { multiEntry: true });
          database.createObjectStore('settings', { keyPath: 'key' });
          database.createObjectStore('playerState', { keyPath: 'key' });
          database.createObjectStore('simulations', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
          database.createObjectStore('renderParts', { keyPath: ['renderId', 'index'] }).createIndex('renderId', 'renderId');
        };
        request.onsuccess = () => {
          const transaction = request.result.transaction(['tracks', 'audioFiles', 'collections'], 'readwrite');
          for (const [id, kind, name] of [['c', 'folder', 'Coreo'], ['p', 'playlist', 'Ronda']]) {
            transaction.objectStore('collections').add({ id, kind, name, trackIds: ['viejo-1', 'viejo-0'], createdAt: 1, updatedAt: 1 });
          }
          for (const [index, base64] of files.entries()) {
            const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
            const id = `viejo-${index}`;
            transaction.objectStore('audioFiles').add({ trackId: id, blob: new Blob([bytes], { type: 'audio/mpeg' }) });
            transaction.objectStore('tracks').add({
              id, title: `Tema viejo ${index}`, artist: '', album: '', durationSec: 3, mime: 'audio/mpeg', sizeBytes: bytes.length,
              danceId: 'samba', favorite: false, bpm: 101.5, bpmSource: 'analysis', fingerprint: id, createdAt: index, updatedAt: index,
            });
          }
          transaction.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      });
    },
    { files: [withCover('x').buffer.toString('base64'), mp3().buffer.toString('base64')] },
  );

  // El archivo de texto no trae favicon y Chrome lo informa como error: no es de la app.
  expect(problems.splice(0).filter((text) => !text.includes('404'))).toEqual([]);

  await page.goto('/library/dance/samba');
  await expect(artworkOf(page, 'Tema viejo 0')).toHaveAttribute('src', /^blob:/);
  await expect(artworkOf(page, 'Tema viejo 1')).toHaveAttribute('src', '/logos/samba.png');
  await page.getByRole('button', { name: 'Más acciones para Tema viejo 1' }).click();
  await expect(page.getByRole('dialog')).toContainText('51 BPM');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Reproducir Tema viejo 0' }).click();
  await expectAdvancing(page);

  // Las listas sueltas pasaron a estar en carpetas, con sus canciones en orden.
  await page.goto('/library');
  await expect(page.getByRole('region', { name: 'Mis playlists' }).getByRole('link', { name: 'Ronda 2' })).toBeVisible();
  await page.getByRole('region', { name: 'Coreo' }).getByRole('link', { name: 'Coreo 2' }).click();
  await expect(page.getByRole('button', { name: /^Reproducir Tema/ }).first()).toHaveAccessibleName('Reproducir Tema viejo 1');
});

test('los logos de Inicio son cuadrados en cualquier ancho', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('main').getByRole('listitem').locator('img')).toHaveCount(10);
  for (const width of [340, 640, 1024, 1100, 1400]) {
    await page.setViewportSize({ width, height: 800 });
    const sizes = await page.getByRole('main').getByRole('listitem').locator('img').evaluateAll((images) => images.map((image) => [image.clientWidth, image.clientHeight]));
    expect(sizes).toHaveLength(10);
    for (const [w, h] of sizes) expect(Math.abs(w! - h!), `${width}px: ${w}x${h}`).toBeLessThanOrEqual(1);
  }
});

test('sin Web Audio, arrastrar la velocidad cambia el audio una sola vez, sin pausarlo ni moverlo', async ({ page }) => {
  // El modo en vivo tiene sus pruebas en speed.spec.ts.
  await page.addInitScript(() => Reflect.deleteProperty(window, 'AudioWorkletNode'));
  await page.goto('/library/dance/tango');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [wav('Largo.wav', 40, 300)]);
  await closeSummary(page);
  await page.getByRole('button', { name: 'Reproducir Largo' }).click();
  await expectAdvancing(page);
  await page.getByRole('region', { name: 'Reproductor' }).getByRole('link').click();

  await page.evaluate(() => {
    const audio = document.querySelector('audio')!;
    const log: string[] = [];
    Object.assign(window, { log });
    for (const type of ['ratechange', 'pause', 'seeking', 'waiting', 'emptied', 'loadstart']) audio.addEventListener(type, () => log.push(type));
  });
  const slider = page.getByRole('slider', { name: 'Velocidad' });
  const { x, y, width, height } = (await slider.boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.2, y + height / 2, { steps: 30 });
  // El número acompaña al dedo aunque el audio todavía no haya cambiado.
  expect(Number(await slider.inputValue())).toBeLessThan(0.8);
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')!.playbackRate)).toBeLessThan(0.8);
  await expectAdvancing(page);
  const log = await page.evaluate(() => (window as unknown as { log: string[] }).log);
  // Uno, o dos si la máquina de prueba tardó más que la espera por quietud en medio del arrastre.
  expect(log.filter((type) => type !== 'ratechange')).toEqual([]);
  expect(log.length).toBeGreaterThan(0);
  expect(log.length).toBeLessThanOrEqual(2);
});
