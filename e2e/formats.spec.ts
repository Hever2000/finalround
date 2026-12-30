import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { closeSummary, expectAdvancing, importFiles, wav } from './helpers';

const fixture = (file: string, name = file) => ({
  name,
  mimeType: 'audio/mpeg',
  buffer: readFileSync(new URL(`../tests/fixtures/${file}`, import.meta.url)),
});

/**
 * Sin tipo, como llegan algunos archivos en iPhone y Android. Playwright deduce uno del
 * nombre si falta: hay que armar el archivo en la página.
 */
async function importUntyped(page: Page, { name, buffer }: ReturnType<typeof fixture>) {
  await page.getByTestId('import-files').evaluate(
    (input: HTMLInputElement, file) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0))], file.name));
      input.files = transfer.files;
      if (input.files[0]!.type !== '') throw new Error('El archivo tiene tipo');
      input.dispatchEvent(new Event('change', { bubbles: true }));
    },
    { name, base64: buffer.toString('base64') },
  );
  await expect(page.getByRole('button', { name: 'Listo' })).toBeVisible();
}

const region = (page: Page) => page.getByRole('region', { name: 'Reproductor' });

async function openImport(page: Page) {
  await page.goto('/library/dance/tango');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
}

/** Con todos los audios guardados: su tipo y cuánto duran al decodificarlos, como hacen las finales y el tempo. */
const storedAudio = (page: Page) =>
  page.evaluate(async () => {
    const open = indexedDB.open('finalround');
    const db = await new Promise<IDBDatabase>((resolve) => (open.onsuccess = () => resolve(open.result)));
    const all = db.transaction('audioFiles').objectStore('audioFiles').getAll();
    const rows = await new Promise<{ blob: Blob }[]>((resolve) => (all.onsuccess = () => resolve(all.result)));
    db.close();
    return Promise.all(
      rows.map(async ({ blob }) => ({
        type: blob.type,
        seconds: (await new OfflineAudioContext(1, 1, 22_050).decodeAudioData(await blob.arrayBuffer())).duration,
      })),
    );
  });

for (const { file, name = file, title = 'Canción de prueba', type } of [
  { file: 'tono.m4a', type: 'audio/mp4' },
  { file: 'tono.m4a', name: 'solo audio.mp4', type: 'audio/mp4' },
  { file: 'capitulos.m4a', type: 'audio/mp4' },
  { file: 'tono.aac', title: 'tono', type: 'audio/aac' },
  { file: 'tono.flac', type: 'audio/flac' },
  { file: 'tono.ogg', type: 'audio/ogg' },
  { file: 'tono.ogg', name: 'tono.oga', type: 'audio/ogg' },
  { file: 'tono.opus', type: 'audio/ogg' },
  { file: 'tono.webm', type: 'audio/webm' },
]) {
  test(`${name}: se importa sin tipo de archivo, suena y se puede decodificar`, async ({ page }) => {
    await openImport(page);
    await importUntyped(page, fixture(file, name));
    await expect(page.getByText('1 canción importada')).toBeVisible();
    await closeSummary(page);

    await page.getByRole('button', { name: `Reproducir ${title}` }).click();
    await expectAdvancing(page);
    const [audio] = await storedAudio(page);
    expect(audio!.type).toBe(type);
    expect(Math.abs(audio!.seconds - 3)).toBeLessThan(0.1);
  });
}

test('avisa por separado de un video, de uno sin duración y de uno que no se puede abrir', async ({ page }) => {
  await openImport(page);
  const damaged = fixture('tono.flac', 'cortado.flac');
  damaged.buffer = damaged.buffer.subarray(0, 60);
  await importFiles(page, [fixture('video.mp4'), fixture('video.webm'), fixture('sin-duracion.webm'), damaged]);
  await expect(page.getByText('0 canciones importadas')).toBeVisible();
  const rows = page.getByRole('dialog').getByRole('listitem');
  await expect(rows.nth(0)).toHaveText(/video\.mp4.*Es un video/);
  await expect(rows.nth(1)).toHaveText(/video\.webm.*Es un video/);
  await expect(rows.nth(2)).toHaveText(/sin-duracion\.webm.*no dice cuánto dura/);
  await expect(rows.nth(3)).toHaveText(/cortado\.flac.*un tipo de FLAC que este navegador no puede abrir/);
  expect(await storedAudio(page)).toEqual([]);
});

test('un audio que este navegador no abre se avisa y no traba la cola', async ({ page }) => {
  await openImport(page);
  // La última importada va primero: la lista queda A, B, C.
  await importFiles(page, [wav('C largo.wav', 30, 500), wav('B ajeno.wav', 5, 400), wav('A corto.wav', 2, 300)]);
  await closeSummary(page);
  // Como queda al restaurar la copia de un teléfono que sí lo abría.
  await page.evaluate(async () => {
    const open = indexedDB.open('finalround');
    const db = await new Promise<IDBDatabase>((resolve) => (open.onsuccess = () => resolve(open.result)));
    const write = db.transaction(['tracks', 'audioFiles'], 'readwrite');
    const all = write.objectStore('tracks').getAll();
    all.onsuccess = () => {
      const track = (all.result as { id: string; title: string }[]).find(({ title }) => title === 'B ajeno')!;
      write.objectStore('tracks').put({ ...track, mime: 'audio/ogg' });
      write.objectStore('audioFiles').put({ trackId: track.id, blob: new Blob(['no se abre'], { type: 'audio/ogg' }) });
    };
    await new Promise((resolve) => (write.oncomplete = resolve));
    db.close();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Reproducir A corto' }).click();
  await expect(region(page)).toContainText('C largo', { timeout: 15_000 });
  await expect(page.getByRole('alert')).toContainText('No se puede reproducir «B ajeno». Puede que este navegador no abra ese archivo OGG');
  await expectAdvancing(page);
});

test('el analizador de tempo tampoco acepta un video', async ({ page }) => {
  await page.goto('/bpm');
  await page.getByRole('button', { name: 'Tango', exact: true }).click();
  await page.getByTestId('analyze-file').setInputFiles(fixture('video.mp4'));
  await expect(page.getByRole('alert')).toContainText('El archivo es un video');
});

test('una final se prepara con cinco formatos distintos, y suenan todos', async ({ page }) => {
  await page.goto('/library');
  for (const [dance, file] of [
    ['Samba', 'tono.m4a'], ['Cha-Cha-Cha', 'tono.aac'], ['Rumba', 'tono.flac'], ['Paso Doble', 'tono.opus'], ['Jive', 'tono.webm'],
  ] as const) {
    await page.getByRole('button', { name: 'Importar', exact: true }).click();
    await importFiles(page, [fixture(file)], dance);
    await closeSummary(page);
  }
  await page.getByRole('link', { name: 'Entrenar' }).click();
  await page.getByRole('link', { name: /^Finales/ }).click();
  for (const [label, value] of [['Duración', '5'], ['Descanso entre bailes', '2']] as const) {
    await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByLabel(label, { exact: true }).press('Enter');
    if (label === 'Duración') await page.getByRole('button', { name: 'Aplicar duración a todos' }).click();
  }
  await page.getByRole('button', { name: 'Elegir todas al azar' }).click();
  await page.getByRole('button', { name: 'Iniciar simulación' }).click();
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 20_000 });

  // Cada audio dura 3 s y después hay 2 s de descanso: se mide el medio de cada uno.
  const peaks = await page.evaluate(async () => {
    const file = await (await fetch(document.querySelector('audio')!.src)).arrayBuffer();
    const samples = (await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(file)).getChannelData(0);
    const peak = (from: number, to: number) =>
      samples.subarray(from * 44_100, to * 44_100).reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    return { songs: [1, 6, 11, 16, 21].map((at) => peak(at, at + 1)), rests: [3.5, 8.5, 13.5, 18.5].map((at) => peak(at, at + 1)) };
  });
  for (const peak of peaks.songs) expect(peak).toBeGreaterThan(0.05);
  for (const peak of peaks.rests) expect(peak).toBeLessThan(0.001);
});
