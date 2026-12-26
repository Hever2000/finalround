import { expect, test, type Page } from '@playwright/test';
import { makePasoDoble } from '../tests/helpers/pasoDoble';
import { wavFrom } from '../tests/helpers/wav';
import { closeSummary, importFiles, wav } from './helpers';

const FADE_SEC = 5;

let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems).toEqual([]));

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const slot = (page: Page) => page.getByTestId('slot-pasoDoble');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

function pasoFile(name: string) {
  const { samples, truth } = makePasoDoble({ bpm: 124 });
  return { truth, file: { name, mimeType: 'audio/wav', buffer: Buffer.from(wavFrom(samples, 22_050)) } };
}

interface StoredTrack {
  id: string;
  title: string;
  highlights?: { status: string; marks?: { startSec: number; endSec: number }[] };
}

/** Lee la base sin usar código de la app; con `forget`, la deja como antes de que existieran los Highlights. */
const readTracks = (page: Page, forget = false) =>
  page.evaluate(
    (clean) =>
      new Promise<StoredTrack[]>((resolve, reject) => {
        const open = indexedDB.open('finalround');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const transaction = open.result.transaction('tracks', 'readwrite');
          const store = transaction.objectStore('tracks');
          const all = store.getAll();
          all.onsuccess = () => {
            if (clean) for (const { highlights: _, ...track } of all.result) store.put(track);
          };
          transaction.oncomplete = () => {
            open.result.close();
            resolve(all.result);
          };
        };
      }),
    forget,
  );

const highlightsOf = async (page: Page, title: string) => (await readTracks(page)).find((track) => track.title === title)?.highlights;

async function endOf(page: Page, title: string, highlight: number): Promise<number> {
  return (await highlightsOf(page, title))!.marks![highlight - 1]!.endSec;
}

/** Volumen de lo grabado respecto de la canción original, por tramos alrededor del final del Highlight. */
const levels = (page: Page, title: string, danceStart: number, endSec: number) =>
  page.evaluate(
    async ({ name, from, end, fade }) => {
      const original = await new Promise<Blob>((resolve) => {
        const open = indexedDB.open('finalround');
        open.onsuccess = () => {
          const transaction = open.result.transaction(['tracks', 'audioFiles']);
          transaction.objectStore('tracks').getAll().onsuccess = (event) => {
            const { id } = (event.target as IDBRequest<{ id: string; title: string }[]>).result.find((track) => track.title === name)!;
            transaction.objectStore('audioFiles').get(id).onsuccess = (found) => {
              open.result.close();
              resolve((found.target as IDBRequest<{ blob: Blob }>).result.blob);
            };
          };
        };
      });
      const recording = await (await fetch(document.querySelector('audio')!.src)).blob();
      const [source, made] = (await Promise.all([original, recording].map(async (blob) =>
        (await new OfflineAudioContext(2, 1, 44_100).decodeAudioData(await blob.arrayBuffer())).getChannelData(0),
      ))) as [Float32Array, Float32Array];
      const ratio = (start: number, stop: number) => {
        let played = 0;
        let expected = 0;
        for (let i = Math.round(start * 44_100); i < Math.round(stop * 44_100); i += 1) {
          played += (made[Math.round(from * 44_100) + i] ?? 0) ** 2;
          expected += source[i]! ** 2;
        }
        return Math.sqrt(played / expected);
      };
      return {
        song: ratio(0, end - 1),
        highlight: ratio(end - 1, end - 0.001),
        fade: [0, 1, 2, 3, 4].map((second) => ratio(end + second, end + second + 1)),
        afterEnd: Math.max(...made.subarray(Math.round((from + end + fade) * 44_100) + 1, Math.round((from + end + fade + 0.9) * 44_100)).map(Math.abs)),
      };
    },
    { name: title, from: danceStart, end: endSec, fade: FADE_SEC },
  );

function expectFadeAfterHighlight({ song, highlight, fade, afterEnd }: Awaited<ReturnType<typeof levels>>) {
  expect(song).toBeCloseTo(1, 2);
  expect(highlight).toBeCloseTo(1, 2);
  for (const [second, level] of fade.entries()) expect(level).toBeLessThan(fade[second - 1] ?? 1);
  expect(fade[4]).toBeLessThan(0.25);
  expect(afterEnd).toBe(0);
}

async function add(page: Page, files: ReturnType<typeof wav>[], dance: string) {
  await button(page, 'Importar').click();
  await importFiles(page, files, dance);
  await closeSummary(page);
}

async function setTime(page: Page, label: string, value: string) {
  const field = page.getByRole('textbox', { name: label, exact: true });
  await field.fill(value);
  await field.press('Enter');
}

async function chooseHighlight(page: Page, order: string) {
  await slot(page).getByRole('button', { name: /^Paso Doble: (Paso|elegir canción|Elegir canción)/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Duración', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: order, exact: true }).click();
  await expect(dialog.getByRole('button', { name: order, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
}

async function seed(page: Page) {
  const one = pasoFile('Paso uno.wav');
  await page.goto('/library');
  for (const [index, dance] of ['Cha-Cha-Cha', 'Samba', 'Rumba', 'Jive'].entries()) await add(page, [wav(`Tema ${dance}.wav`, 12, 300 + index * 50)], dance);
  await add(page, [one.file], 'Paso Doble');
  return one;
}

/** Cha, Samba y Rumba de 5 s con descansos de 1: el Paso Doble empieza en 18. */
const PASO_START = 18;
async function configure(page: Page) {
  await page.goto('/simulator');
  await setTime(page, 'Duración', '5');
  await button(page, 'Aplicar duración a todos').click();
  await setTime(page, 'Descanso entre bailes', '1');
  await button(page, 'Elegir todas al azar').click();
}

test('al importar encuentra los tres; se elige cuál, y el fade llega recién cuando terminó', async ({ page }) => {
  const { truth } = await seed(page);
  await expect.poll(async () => (await highlightsOf(page, 'Paso uno'))?.status, { timeout: 20_000 }).toBe('found');
  const { marks } = (await highlightsOf(page, 'Paso uno'))!;
  for (const [index, { hitSec, resumeSec }] of truth.entries()) {
    expect(marks![index]!.endSec).toBeGreaterThan(hitSec);
    expect(marks![index]!.endSec).toBeLessThanOrEqual(resumeSec + 0.05);
  }

  await configure(page);
  await expect(slot(page)).toContainText('Hasta el 2.º Highlight');
  await chooseHighlight(page, '1.º');
  await expect(slot(page)).toContainText('Hasta el 1.º Highlight');
  // Es de la final: sigue después de recargar.
  await page.reload();
  await expect(slot(page)).toContainText('Hasta el 1.º Highlight');

  await button(page, 'Iniciar simulación').click();
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 20_000 });
  const endSec = await endOf(page, 'Paso uno', 1);
  expectFadeAfterHighlight(await levels(page, 'Paso uno', PASO_START, endSec));
  for (let skip = 0; skip < 3; skip += 1) await button(page, 'Saltar al próximo baile').click();
  await expect(heading(page)).toHaveText('Paso Doble');
  // Termina solo y sigue con el descanso y el próximo baile.
  await page.evaluate((at) => (document.querySelector('audio')!.currentTime = at), PASO_START + endSec + FADE_SEC - 1);
  await expect(heading(page)).toHaveText('Jive', { timeout: 10_000 });
});

test('una canción que ya estaba importada se analiza sola al abrir la app', async ({ page }) => {
  await seed(page);
  await expect.poll(async () => (await highlightsOf(page, 'Paso uno'))?.status, { timeout: 20_000 }).toBe('found');
  const before = await highlightsOf(page, 'Paso uno');
  await readTracks(page, true);
  await page.reload();
  await expect.poll(() => highlightsOf(page, 'Paso uno'), { timeout: 20_000 }).toEqual(before);
  // Los demás bailes no se analizan.
  expect(await highlightsOf(page, 'Tema Samba')).toBeUndefined();
});

test('una canción sin Highlights reconocibles lo avisa, y la final se puede hacer igual', async ({ page }) => {
  await page.goto('/library');
  await add(page, [wav('Tono.wav', 100, 440)], 'Paso Doble');
  await page.goto('/simulator');
  await button(page, 'Paso Doble: elegir al azar').click();
  await expect(slot(page)).toContainText('No se reconocen sus Highlights: termina a los 1:30', { timeout: 20_000 });
  expect((await highlightsOf(page, 'Tono'))?.marks).toBeUndefined();
});

test('en una rutina, la final usa el Highlight elegido', async ({ page }) => {
  await seed(page);
  await configure(page);
  await chooseHighlight(page, '3.º');
  await page.goto('/training/setup');
  await page.getByRole('button', { name: /^Samba: / }).click();
  await page.getByRole('group', { name: 'Cantidad de finales' }).getByRole('button', { name: '1' }).click();
  await button(page, 'Generar rutina').click();
  await button(page, 'Comenzar').click();
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 30_000 });
  await button(page, 'Saltar a la próxima actividad').click();
  await expect(heading(page)).toHaveText('Cha-Cha-Cha', { timeout: 20_000 });
  expectFadeAfterHighlight(await levels(page, 'Paso uno', PASO_START, await endOf(page, 'Paso uno', 3)));
});

test('el selector entra en 320 px en los tres idiomas', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [language, order, label] of [['es', '2.º', 'Termina después del Highlight'], ['en', '2nd', 'Ends after the Highlight'], ['ru', '2-й', 'Заканчивается после хайлайта']] as const) {
    await page.goto('/settings');
    await page.locator('select').filter({ has: page.locator('option[value="ru"]') }).selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.goto('/simulator');
    await slot(page).getByRole('button').nth(1).click();
    const group = page.getByRole('dialog').getByRole('group', { name: label });
    await expect(group.getByRole('button', { name: order, exact: true })).toHaveAttribute('aria-pressed', 'true');
    const box = (await group.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await page.screenshot({ path: `test-results/highlight-${language}.png` });
  }
});
