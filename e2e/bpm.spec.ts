import { expect, test, type Page } from '@playwright/test';
import { makeMusic, makeNoise } from '../tests/helpers/music';
import { wavFrom } from '../tests/helpers/wav';
import type { DanceId } from '../src/domain/dances';
import { chooseDance, closeSummary, importFiles, wav } from './helpers';

const RATE = 22_050;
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

const asFile = (name: string, samples: Float32Array) => ({
  name, mimeType: 'audio/wav', buffer: Buffer.from(wavFrom(samples, RATE)),
});
const song = (name: string, danceId: DanceId, bpm: number, seconds = 30) => asFile(name, makeMusic(danceId, { bpm, seconds, seed: 71 }));

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const value = (page: Page) => page.getByTestId('bpm-value');
const wdsf = (page: Page) => page.getByRole('article', { name: 'WDSF 2026' });
const wdc = (page: Page) => page.getByRole('article', { name: 'WDC' });

async function analyze(page: Page, file: ReturnType<typeof asFile>, dance?: string) {
  if (dance) await chooseDance(page, dance);
  await page.getByTestId('analyze-file').setInputFiles(file);
}

async function importSong(page: Page, file: ReturnType<typeof asFile>, dance?: string) {
  await page.goto('/library');
  await button(page, 'Importar').click();
  await importFiles(page, [file], dance);
  await closeSummary(page);
}

const pickFromLibrary = async (page: Page, title: RegExp) => {
  await button(page, 'Elegir de Mi música').click();
  await page.getByRole('dialog').getByRole('button', { name: title }).click();
};

const savedTracks = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ bpm: number; bpmSource: string; danceId: string }[]>((resolve) => {
        const open = indexedDB.open('finalround');
        open.onsuccess = () => {
          open.result.transaction('tracks').objectStore('tracks').getAll().onsuccess = (event) => {
            open.result.close();
            resolve((event.target as IDBRequest).result);
          };
        };
      }),
  );

test('canción de la biblioteca: un solo número, comparado con WDSF 2026 y WDC a la vez, y guardado', async ({ page }) => {
  // Aunque ya rija otra edición, se compara con la elegida.
  await page.clock.setFixedTime(new Date(2027, 5, 1));
  await importSong(page, song('Samba lenta.wav', 'samba', 96), 'Samba');
  await page.getByRole('link', { name: 'Analizador BPM' }).click();
  await pickFromLibrary(page, /Samba lenta/);

  // 96 pulsos por minuto en 2/4 son 48.
  await expect(value(page)).toHaveText('≈48 BPM', { timeout: 20_000 });
  await expect(button(page, 'Samba')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Confianza estimada: alta.')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/\b(96|192|Mitad)\b/);

  await expect(wdsf(page)).toContainText('50 a 52 BPM');
  await expect(wdsf(page)).toContainText('Por debajo del rango');
  await expect(wdsf(page)).toContainText('2 BPM por debajo del mínimo');
  await expect(wdc(page)).toContainText('Referencia: 48 BPM');
  await expect(wdc(page)).toContainText('Coincide');
  await expect(wdc(page)).toContainText('June 2025, a través de extractos');
  await expect(wdc(page).getByRole('link', { name: 'Abrir reglamento de WDC' })).toHaveAttribute('href', /^https:\/\/www\.wdcdance\.com\//);
  await expect(page.getByText('WDSF 2027')).toHaveCount(0);

  await button(page, 'Guardar en la canción').click();
  await expect(page.getByText('Samba lenta: 48 BPM')).toBeVisible();
  await page.goto('/library/dance/samba');
  await button(page, 'Más acciones para Samba lenta').click();
  await expect(page.getByRole('dialog')).toContainText('48 BPM');
});

test('una canción sin baile pregunta cuál es antes de medir, y lo recuerda al guardar', async ({ page }) => {
  await importSong(page, song('Tema suelto.wav', 'slowWaltz', 87));
  await page.getByRole('link', { name: 'Analizador BPM' }).click();
  await pickFromLibrary(page, /Tema suelto/);
  await expect(page.getByRole('heading', { name: '¿Qué baile es «Tema suelto»?' })).toBeVisible();
  await expect(value(page)).toHaveCount(0);
  await chooseDance(page, 'Vals Inglés');
  // Sin saber el baile se leía al doble.
  await expect(value(page)).toHaveText('≈29 BPM', { timeout: 20_000 });
  await expect(wdsf(page)).toContainText('Dentro del rango');
  await expect(wdc(page)).toContainText('+1 BPM');
  await expect(page.getByText('al guardar queda como Vals Inglés')).toBeVisible();
  await button(page, 'Guardar en la canción').click();
  await expect(page.getByText('Tema suelto: 29 BPM, Vals Inglés')).toBeVisible();
  const [track] = await savedTracks(page);
  expect(track).toMatchObject({ bpmSource: 'analysis', danceId: 'slowWaltz' });
  // Se guarda el dato crudo, en pulsos.
  expect(track!.bpm).toBeCloseTo(87, 0);
});

test('archivo suelto: corregir con un entero, y solo se guarda si se pide', async ({ page }) => {
  await page.goto('/bpm');
  await analyze(page, song('Tango suelto.wav', 'tango', 126), 'Tango');
  // 126 / 4 = 31,5.
  await expect(value(page)).toHaveText(/^≈3[12] BPM$/, { timeout: 20_000 });
  await button(page, 'Corregir a mano').click();
  const field = page.getByRole('textbox', { name: 'BPM' });
  for (const wrong of ['400', '31,5', '9']) {
    await field.fill(wrong);
    await expect(button(page, 'Usar este valor')).toBeDisabled();
  }
  await field.fill('34');
  await button(page, 'Usar este valor').click();
  await expect(value(page)).toHaveText('34 BPM');
  await expect(page.getByText('Valor corregido a mano.')).toBeVisible();
  await expect(wdsf(page)).toContainText('1 BPM por encima del máximo');
  await expect(wdc(page)).toContainText('+2 BPM');

  expect(await savedTracks(page)).toEqual([]);
  await button(page, 'Agregar a Mi música').click();
  await expect(page.getByText('agregada a Mi música con su BPM')).toBeVisible();
  expect(await savedTracks(page)).toMatchObject([{ bpm: 136, bpmSource: 'manual', danceId: 'tango' }]);
  await expect(button(page, 'Guardar en la canción')).toBeVisible();
});

test('lo que no se puede medir se dice, sin inventar un número; y se puede cancelar', async ({ page }) => {
  await page.goto('/bpm');
  await chooseDance(page, 'Rumba');
  const alert = page.getByRole('alert');
  const cases = [
    { file: asFile('ruido.wav', makeNoise(30)), text: 'No encontramos un pulso regular' },
    { file: asFile('silencio.wav', new Float32Array(RATE * 20)), text: 'No encontramos un pulso regular' },
    { file: wav('corto.wav', 3, 300), text: 'menos de 6 segundos' },
    { file: { name: 'texto.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('esto no es audio, es texto') }, text: 'no es de un formato de audio que la app conozca' },
    { file: { name: 'roto.wav', mimeType: 'audio/wav', buffer: Buffer.from('RIFF0000WAVE-sin-datos-validos') }, text: 'está dañado' },
  ];
  for (const { file, text } of cases) {
    await analyze(page, file);
    await expect(page.getByTestId('analyzed-title')).toHaveText(file.name, { timeout: 20_000 });
    await expect(alert).toContainText('No se pudo determinar el tempo');
    await expect(alert).toContainText(text);
    await expect(value(page)).toHaveCount(0);
  }

  await analyze(page, asFile('larga.wav', makeNoise(400)));
  await expect(page.getByRole('status').filter({ hasText: /Leyendo|Analizando/ })).toBeVisible();
  await button(page, 'Cancelar').click();
  await expect(button(page, 'Elegir de Mi música')).toBeVisible();
  await expect(alert).toHaveCount(0);
  // Después de cancelar se puede analizar otra.
  await analyze(page, song('tango.wav', 'tango', 128, 20), 'Tango');
  await expect(value(page)).toHaveText('≈32 BPM', { timeout: 20_000 });
});

test('a mano: cada toque es un pulso, con o sin baile; puntero, teclado y empezar de nuevo', async ({ page }) => {
  await page.goto('/bpm');
  await button(page, 'A mano').click();

  // La hora de cada toque la pone el navegador: con eventos propios el intervalo es exacto.
  const tapEvery = (milliseconds: number, times: number) =>
    page.evaluate(
      ({ milliseconds: interval, times: total }) => {
        const pad = [...document.querySelectorAll('button')].find((element) => element.textContent?.startsWith('Marcá'))!;
        const start = performance.now();
        for (let i = 0; i < total; i += 1) {
          const event = new PointerEvent('pointerdown', { bubbles: true, button: 0 });
          Object.defineProperty(event, 'timeStamp', { value: start + i * interval });
          pad.dispatchEvent(event);
        }
      },
      { milliseconds, times },
    );
  await tapEvery(500, 2);
  await expect(page.getByText('Faltan 2 toques')).toBeVisible();
  await button(page, 'Empezar de nuevo').click();
  await tapEvery(480, 8);
  // 125 pulsos por minuto: sin baile se divide por 4.
  await expect(value(page)).toHaveText('≈31 BPM');
  await expect(page.getByText('Elegí un baile para comparar')).toBeVisible();
  await chooseDance(page, 'Vals Inglés');
  await expect(value(page)).toHaveText('≈42 BPM');
  await chooseDance(page, 'Paso Doble');
  // 62,5 redondea hacia arriba.
  await expect(value(page)).toHaveText('≈63 BPM');
  await expect(wdsf(page)).toContainText('1 BPM por encima del máximo');
  // A mano el baile es opcional: tocarlo de nuevo lo quita.
  await chooseDance(page, 'Paso Doble');
  await expect(value(page)).toHaveText('≈31 BPM');

  // Toques reales: un clic cuenta una vez, y el teclado también sirve.
  await button(page, 'Empezar de nuevo').click();
  const pad = button(page, 'Marcá cada pulso');
  await pad.click();
  await expect(page.getByText('Faltan 3 toques')).toBeVisible();
  await page.waitForTimeout(400);
  await pad.press('Enter');
  await expect(page.getByText('Faltan 2 toques')).toBeVisible();
  await page.waitForTimeout(400);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Space');
  await expect(page.getByText('Falta 1 toque')).toBeVisible();
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await expect(value(page)).toBeVisible();
});

test('analiza un archivo sin conexión, aunque nunca se haya abierto el analizador', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto('/bpm');
  await analyze(page, song('jive.wav', 'jive', 172, 20), 'Jive');
  await expect(value(page)).toHaveText('≈43 BPM', { timeout: 20_000 });
  await expect(wdsf(page)).toContainText('Dentro del rango');
});

for (const [language, dance, tabs] of [
  ['es', 'Rumba', ['Micrófono', 'A mano']],
  ['en', 'Rumba', ['Microphone', 'By hand']],
  ['ru', 'Румба', ['Микрофон', 'Вручную']],
] as const) {
  test(`el analizador entra en un teléfono angosto (${language})`, async ({ page }) => {
    await page.setViewportSize({ width: 340, height: 700 });
    await page.goto('/settings');
    await page.locator('select').first().selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.goto('/bpm');
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.getByTestId('analyze-file').setInputFiles(song('Un nombre de archivo larguísimo_que_no_entra_en_la_pantalla.wav', 'rumba', 104, 20));
    expect(await overflow()).toBeLessThanOrEqual(0);
    await chooseDance(page, dance);
    await expect(value(page)).toHaveText('≈26 BPM', { timeout: 20_000 });
    expect(await overflow()).toBeLessThanOrEqual(0);
    for (const tab of tabs) {
      await button(page, tab).click();
      expect(await overflow()).toBeLessThanOrEqual(0);
    }
  });
}
