import { expect, test, type Page } from '@playwright/test';
import { audioPaused, audioTime, closeSummary, expectAdvancing, importFiles, mp3, wav } from './helpers';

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

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/**
 * Formatos distintos a propósito: mono y estéreo, cuatro frecuencias de muestreo y un MP3 de 3 s.
 * El Paso Doble dura 5 s: sin Highlights reconocibles, suena entero.
 */
async function seedLatin(page: Page) {
  await page.goto('/library');
  const songs = [
    { dance: 'Cha-Cha-Cha', file: wav('Tema cha.wav', 12, 300, 8000) },
    { dance: 'Samba', file: wav('Tema samba.wav', 12, 400, 44_100, 2) },
    { dance: 'Rumba', file: wav('Tema rumba.wav', 12, 500, 48_000, 2) },
    { dance: 'Paso Doble', file: wav('Tema paso.wav', 5, 600, 22_050) },
    { dance: 'Jive', file: mp3() },
  ];
  for (const { dance, file } of songs) {
    await button(page, 'Importar').click();
    await importFiles(page, [file], dance);
    await closeSummary(page);
  }
}

async function setTime(page: Page, label: string, value: string) {
  const field = page.getByLabel(label, { exact: true });
  await field.fill(value);
  await field.press('Enter');
}

/** El simulador está dentro de Entrenar. */
async function openFinals(page: Page) {
  await page.getByRole('link', { name: 'Entrenar' }).click();
  await page.getByRole('link', { name: /^Finales/ }).click();
}

async function configure(page: Page, { duration = '5', rest = '2' } = {}) {
  await openFinals(page);
  await setTime(page, 'Duración', duration);
  await button(page, 'Aplicar duración a todos').click();
  await setTime(page, 'Descanso entre bailes', rest);
  await button(page, 'Elegir todas al azar').click();
}

async function start(page: Page) {
  await button(page, 'Iniciar simulación').click();
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 20_000 });
}

const tempParts = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('finalround');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('renderParts').objectStore('renderParts').count();
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
        };
      }),
  );

/** Decodifica el render con el navegador, sin usar nada del código de la app. */
const analyze = (page: Page, windows: [from: number, to: number][]) =>
  page.evaluate(async (ranges) => {
    const file = await (await fetch(document.querySelector('audio')!.src)).arrayBuffer();
    const bytes = file.byteLength;
    const audio = await new OfflineAudioContext(2, 1, 44_100).decodeAudioData(file);
    const channels = [audio.getChannelData(0), audio.getChannelData(audio.numberOfChannels - 1)];
    return {
      bytes,
      frames: audio.length,
      channelCount: audio.numberOfChannels,
      windows: ranges.map(([from, to]) => {
        const parts = channels.map((data) => data.subarray(Math.round(from * 44_100), Math.round(to * 44_100)));
        let peak = 0;
        let crossings = 0;
        for (const part of parts) for (const sample of part) peak = Math.max(peak, Math.abs(sample));
        const [left] = parts;
        for (let i = 1; i < left!.length; i += 1) if (left![i - 1]! < 0 !== left![i]! < 0) crossings += 1;
        return { peak, frequency: crossings / 2 / (to - from) };
      }),
    };
  }, windows);

test('final completa: audio exacto, descansos mudos, canción corta y limpieza al terminar', async ({ page }) => {
  await seedLatin(page);
  await configure(page);
  await expect(page.getByTestId('slot-jive')).toContainText('Dura 0:03: el baile termina antes');
  await expect(page.getByTestId('total-time')).toHaveText('0:31');
  await start(page);
  await expect(heading(page)).toHaveText('Cha-Cha-Cha');
  await expect(page.getByText('Baile 1 de 5')).toBeVisible();
  await expect(page.getByText('Tema samba')).toBeVisible();

  // Bailes de 5 s y descansos de 2 s: empiezan en 0, 7, 14, 21 y 28.
  const starts = [0, 7, 14, 21, 28];
  const frequencies = [300, 400, 500, 600, 330];
  const edge = 1 / 44_100;
  const { windows, frames, channelCount, bytes } = await analyze(page, [
    ...starts.map((at): [number, number] => [at + 0.05, at + 1.05]),
    // Descansos completos, de la primera a la última muestra.
    ...starts.slice(0, 4).map((at): [number, number] => [at + 5, at + 7]),
    // El tema siguiente empieza justo en el límite.
    ...starts.slice(1, 4).map((at): [number, number] => [at, at + 0.01]),
    // Última muestra de los bailes que terminan con fade; el Paso Doble termina solo.
    ...starts.slice(0, 3).map((at): [number, number] => [at + 5 - edge, at + 5]),
    // El fade fijo de 5 s ocupa todo el primer baile.
    [0, 0.5], [2.5, 3], [3, 3.5], [3.5, 4], [4, 4.5], [4.5, 5],
  ]);
  const [songs, rests, onsets, lastSamples, fade] = [
    windows.slice(0, 5), windows.slice(5, 9), windows.slice(9, 12), windows.slice(12, 15), windows.slice(15),
  ];
  expect(channelCount).toBe(2);
  expect(bytes).toBe(44 + frames * 4);
  for (const [index, { frequency, peak }] of songs.entries()) {
    expect(Math.abs(frequency - frequencies[index]!)).toBeLessThan(3);
    expect(peak).toBeGreaterThan(0.1);
  }
  for (const { peak } of [...rests, ...lastSamples]) expect(peak).toBe(0);
  for (const { peak } of onsets) expect(peak).toBeGreaterThan(0.1);
  const peaks = fade.map(({ peak }) => peak);
  expect(peaks[0]).toBeCloseTo(4000 / 32_768, 2);
  // A mitad del fade, igual potencia: -3 dB.
  expect(peaks[1]).toBeCloseTo((4000 / 32_768) * Math.SQRT1_2, 2);
  for (let i = 1; i < peaks.length; i += 1) expect(peaks[i]!).toBeLessThan(peaks[i - 1]!);
  expect(peaks[5]!).toBeLessThan(0.06);
  // La canción de 3 s no se rellena ni se repite.
  expect(frames / 44_100 - 28).toBeGreaterThan(2.9);
  expect(frames / 44_100 - 28).toBeLessThan(3.2);
  expect(await tempParts(page)).toBe(5);

  // Descanso con cuenta regresiva y anuncio del baile siguiente.
  await expect(heading(page)).toHaveText('Descanso', { timeout: 10_000 });
  await expect(page.getByTestId('remaining')).toHaveText(/0:0[12]/);
  await expect(page.getByTestId('remaining')).toHaveText('0:01');
  await expect(heading(page)).toHaveText('Samba', { timeout: 5000 });
  expect(await page.evaluate(() => navigator.mediaSession.metadata?.title)).toBe('Tema samba');

  // Sigue sola hasta el final.
  for (const dance of ['Rumba', 'Paso Doble', 'Jive']) await expect(heading(page)).toHaveText(dance, { timeout: 10_000 });
  await expect(page.getByText('Es el último baile')).toBeVisible();
  await expect(heading(page)).toHaveText('Simulación completa', { timeout: 10_000 });
  await expect.poll(() => tempParts(page)).toBe(0);
  await button(page, 'Volver a la configuración').click();
  await expect(page.getByTestId('total-time')).toHaveText('0:31');
});

test('pausar, saltar, volver, navegar y cancelar; la biblioteca recupera su velocidad', async ({ page }) => {
  await seedLatin(page);
  await page.getByRole('link', { name: /^Samba/ }).click();
  await button(page, 'Reproducir Tema samba').click();
  await page.getByRole('region', { name: 'Reproductor' }).getByRole('link').click();
  await button(page, 'Más lento').click();
  await configure(page, { duration: '10', rest: '3' });
  await start(page);
  expect(await page.evaluate(() => document.querySelector('audio')!.playbackRate)).toBe(1);

  await button(page, 'Pausar').click();
  expect(await audioPaused(page)).toBe(true);
  await button(page, 'Saltar al próximo baile').click();
  await expect(heading(page)).toHaveText('Samba');
  expect(await audioTime(page)).toBeCloseTo(13, 3);
  expect(await audioPaused(page)).toBe(true);
  await button(page, 'Reanudar').click();
  await expect.poll(() => audioTime(page), { timeout: 10_000 }).toBeGreaterThan(16.3);
  await button(page, 'Baile anterior').click();
  expect(await audioTime(page)).toBeLessThan(14);
  await expect(heading(page)).toHaveText('Samba');
  await button(page, 'Baile anterior').click();
  await expect(heading(page)).toHaveText('Cha-Cha-Cha');

  // Se puede recorrer la app; la barra reemplaza al mini reproductor.
  await page.getByRole('link', { name: 'Mi música' }).click();
  await expect(page.getByRole('region', { name: 'Reproductor' })).toHaveCount(0);
  const bar = page.getByRole('region', { name: 'Finales' });
  await expect(bar).toContainText('Cha-Cha-Cha');
  await expectAdvancing(page);
  await page.getByRole('link', { name: /^Samba/ }).click();
  await button(page, 'Reproducir Tema samba').click();
  await expect(page.getByRole('alert')).toContainText('Hay una simulación en curso');
  await expectAdvancing(page);
  await bar.getByRole('link').click();

  await button(page, 'Terminar final').click();
  await button(page, 'Seguir bailando').click();
  await expect(page.getByTestId('remaining')).toBeVisible();
  await button(page, 'Terminar final').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Terminar final' }).click();
  await expect(heading(page)).toHaveText('Finales');
  await expect.poll(() => tempParts(page)).toBe(0);
  await expect(page.getByRole('region', { name: 'Reproductor' })).toContainText('Tema samba');
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')!.playbackRate)).toBe(0.99);
  expect(await audioPaused(page)).toBe(true);
});

test('sin descanso, configuración guardada y uso sin conexión', async ({ page, context }) => {
  await seedLatin(page);
  await configure(page, { rest: '0' });
  const handle = button(page, 'Mover Samba');
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(page.getByText(/Samba: (tomada|posición)/)).toBeAttached();
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowUp');
  await expect(page.getByText('Samba: posición 1 de 5.')).toBeAttached();
  await page.keyboard.press('Space');
  await expect(button(page, 'Restablecer orden')).toBeVisible();
  await button(page, 'Guardar configuración').click();
  await page.getByLabel('Nombre', { exact: true }).fill('Sin pausas');
  await button(page, 'Guardar').click();
  await expect(button(page, 'Cargar «Sin pausas»')).toBeVisible();

  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  // El borrador sin guardar sobrevive a la recarga.
  await expect(button(page, 'Iniciar simulación')).toBeEnabled();
  await expect(page.getByTestId('total-time')).toHaveText('0:23');
  await button(page, 'Cargar «Sin pausas»').click();
  await expect(page.getByTestId('total-time')).toHaveText('0:23');
  await start(page);
  await expect(heading(page)).toHaveText('Samba');
  const { windows } = await analyze(page, [[5, 5.01], [5.05, 6.05]]);
  expect(windows[0]!.peak).toBeGreaterThan(0.1);
  expect(Math.abs(windows[1]!.frequency - 300)).toBeLessThan(3);
  await expect(heading(page)).toHaveText('Cha-Cha-Cha', { timeout: 10_000 });

  // Un cierre a mitad de la simulación deja temporales; al abrir se borran.
  expect(await tempParts(page)).toBe(5);
  await page.reload();
  await expect.poll(() => tempParts(page)).toBe(0);

  // La configuración avisa si una canción ya no está.
  await page.getByRole('link', { name: 'Mi música' }).click();
  await page.getByRole('link', { name: /^Rumba/ }).click();
  await button(page, 'Más acciones para Tema rumba').click();
  await button(page, 'Eliminar canción').click();
  await button(page, 'Eliminar').click();
  await openFinals(page);
  await button(page, 'Cargar «Sin pausas»').click();
  await expect(page.getByTestId('slot-rumba')).toContainText('Sin canciones');
  await expect(button(page, 'Iniciar simulación')).toBeDisabled();
  await button(page, 'Rumba: importar canciones').click();
  await expect(page.getByLabel('Baile', { exact: true })).toHaveValue('rumba');
});

test('sonido del descanso: aplausos, una canción propia sin baile y una que se eliminó', async ({ page }) => {
  await seedLatin(page);
  await openFinals(page);
  await expect(page.getByLabel('Descanso entre bailes', { exact: true })).toHaveValue('0:10');
  await configure(page, { rest: '4' });
  const sound = page.getByTestId('rest-sound');
  await expect(sound).toContainText('Silencio');
  await sound.click();
  await button(page, 'Aplausos').click();
  await expect(sound).toContainText('Aplausos');
  // El sonido no cambia el largo de la final.
  await expect(page.getByTestId('total-time')).toHaveText('0:39');
  await start(page);
  // Descansos de 5 a 9 y de 14 a 18: suenan, bajan y terminan en cero.
  const edge = 1 / 44_100;
  const applause = await analyze(page, [[6.5, 7], [15.5, 16], [8.9, 9], [9 - edge, 9], [9.05, 10.05]]);
  const [first, second, tail, last, next] = applause.windows;
  expect(first!.peak).toBeGreaterThan(0.3);
  expect(second!.peak).toBe(first!.peak);
  expect(tail!.peak).toBeLessThan(first!.peak / 3);
  expect(last!.peak).toBe(0);
  expect(Math.abs(next!.frequency - 400)).toBeLessThan(3);
  await button(page, 'Terminar final').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Terminar final' }).click();

  // Importar desde el mismo panel, sin baile: al terminar ya se puede elegir.
  await sound.click();
  await button(page, 'Importar canciones').click();
  await importFiles(page, [wav('Mi espera.wav', 1, 700)]);
  await closeSummary(page);
  await page.getByRole('dialog').getByRole('button', { name: /Mi espera/ }).click();
  await expect(sound).toContainText('Mi espera');
  await start(page);
  const own = await analyze(page, [[5.05, 5.95], [6.1, 9], [14.05, 14.95]]);
  expect(Math.abs(own.windows[0]!.frequency - 700)).toBeLessThan(5);
  expect(own.windows[1]!.peak).toBe(0);
  expect(Math.abs(own.windows[2]!.frequency - 700)).toBeLessThan(5);
  await button(page, 'Terminar final').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Terminar final' }).click();

  // Si se elimina, lo avisa y la final se prepara igual, en silencio.
  await page.getByRole('link', { name: 'Mi música' }).click();
  await page.getByRole('link', { name: /^Todas/ }).click();
  await button(page, 'Más acciones para Mi espera').click();
  await button(page, 'Eliminar canción').click();
  await button(page, 'Eliminar').click();
  await openFinals(page);
  await expect(page.getByText('La canción elegida ya no está: el descanso va a ser en silencio.')).toBeVisible();
  await start(page);
  await expect(page.getByText(/No se pudo leer el sonido del descanso/)).toBeVisible();
  expect((await analyze(page, [[5, 9]])).windows[0]!.peak).toBe(0);
  await button(page, 'Terminar final').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Terminar final' }).click();

  await setTime(page, 'Descanso entre bailes', '0');
  await expect(sound).toHaveCount(0);
  await expect(page.getByText('Con el descanso en 0:00 no hay sonido entre bailes.')).toBeVisible();
});

test('ni la pantalla vacía ni un título largo desbordan el ancho del teléfono', async ({ page }) => {
  const overflow = () =>
    page.evaluate(() => {
      const right = Math.max(...[...document.querySelectorAll('main button, main input')].map((element) => element.getBoundingClientRect().right));
      return right - window.innerWidth;
    });
  await page.goto('/simulator');
  await expect(button(page, 'Rumba: importar canciones')).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await button(page, 'Rumba: importar canciones').click();
  await importFiles(page, [wav(`${'Una rumba con un nombre larguísimo '.repeat(4)}.wav`, 12, 300)]);
  await closeSummary(page);
  await button(page, 'Rumba: elegir al azar').click();
  await expect(page.getByTestId('slot-rumba')).toContainText('larguísimo');
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test('elegir a mano, con búsqueda, y nombrar la canción que no se puede leer', async ({ page }) => {
  await seedLatin(page);
  await button(page, 'Importar').click();
  await importFiles(page, [wav('Otra rumba.wav', 12, 700)], 'Rumba');
  await closeSummary(page);
  await configure(page);
  await page.getByTestId('slot-rumba').getByRole('button', { name: /^Rumba: (Tema|Otra)/ }).click();
  await page.getByLabel('Buscar por título, artista o álbum').fill('otra');
  await expect(page.getByRole('dialog').getByText('Tema rumba')).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: /Otra rumba/ }).click();
  await expect(page.getByTestId('slot-rumba')).toContainText('Otra rumba');
  await button(page, 'Rumba: elegir al azar').click();
  await expect(page.getByTestId('slot-rumba')).toContainText('Tema rumba');

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('finalround');
        open.onsuccess = () => {
          const transaction = open.result.transaction(['tracks', 'audioFiles'], 'readwrite');
          transaction.objectStore('tracks').getAll().onsuccess = (event) => {
            const tracks = (event.target as IDBRequest<{ id: string; title: string }[]>).result;
            const { id } = tracks.find(({ title }) => title === 'Tema rumba')!;
            transaction.objectStore('audioFiles').put({ trackId: id, blob: new Blob(['roto']) });
          };
          transaction.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
  );
  await button(page, 'Iniciar simulación').click();
  await expect(page.getByRole('alert')).toContainText('No se puede leer «Tema rumba»');
  await expect.poll(() => tempParts(page)).toBe(0);
  await expect(button(page, 'Iniciar simulación')).toBeEnabled();
});

test('final completa de Standard, con el borrador recuperado después de recargar', async ({ page }) => {
  await page.goto('/library');
  const dances = ['Vals Inglés', 'Tango', 'Vals Vienés', 'Slow Foxtrot', 'Quickstep'];
  for (const [index, dance] of dances.entries()) {
    await button(page, 'Importar').click();
    await importFiles(page, [wav(`Tema ${dance}.wav`, 8, 300 + index * 100)], dance);
    await closeSummary(page);
  }
  await openFinals(page);
  await button(page, 'Standard').click();
  await setTime(page, 'Duración', '5');
  await button(page, 'Aplicar duración a todos').click();
  await setTime(page, 'Descanso entre bailes', '1');
  await button(page, 'Elegir todas al azar').click();
  await expect(page.getByTestId('total-time')).toHaveText('0:29');

  await page.reload();
  await expect(button(page, 'Standard')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('total-time')).toHaveText('0:29');
  await expect(page.getByTestId('slot-tango')).toContainText('Tema Tango');

  await start(page);
  const starts = [0, 6, 12, 18, 24];
  const { windows, frames } = await analyze(page, starts.map((at) => [at + 0.05, at + 1.05]));
  expect(frames).toBe(29 * 44_100);
  for (const [index, { frequency }] of windows.entries()) expect(Math.abs(frequency - (300 + index * 100))).toBeLessThan(3);
  for (const dance of dances) await expect(heading(page)).toHaveText(dance, { timeout: 10_000 });
  await expect(heading(page)).toHaveText('Simulación completa', { timeout: 10_000 });
  await expect.poll(() => tempParts(page)).toBe(0);
});
