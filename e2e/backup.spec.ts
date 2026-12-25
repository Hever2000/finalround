import { expect, test } from '@playwright/test';
import { closeSummary, expectAdvancing, importFiles, mp3, wav } from './helpers';

test('la copia recupera la música y los ajustes en una app recién instalada', async ({ page, browser }) => {
  await page.goto('/library/dance/tango');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  await importFiles(page, [wav('Uno.wav', 5, 300), mp3()]);
  await closeSummary(page);
  await page.goto('/settings');
  await page.getByLabel('Tema').selectOption('light');
  await page.getByRole('button', { name: 'Crear copia' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar archivo' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^FinalRound-.*\.zip$/);
  const path = await download.path();

  // Otro contexto no comparte datos: es como reinstalar.
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const fresh = await context.newPage();
  const problems: string[] = [];
  fresh.on('pageerror', (error) => problems.push(error.message));
  await fresh.goto('/settings');
  await expect(fresh.locator('html')).toHaveAttribute('data-theme', 'dark');
  await fresh.getByTestId('backup-file').setInputFiles(path);
  await expect(fresh.getByText('Canciones agregadas: 2')).toBeVisible();
  await expect(fresh.locator('html')).toHaveAttribute('data-theme', 'light');

  // Recargar comprueba que el audio quedó en la base, y no como referencia al archivo.
  await fresh.goto('/library/dance/tango');
  await fresh.getByRole('button', { name: 'Reproducir Uno' }).click();
  await expectAdvancing(fresh);
  expect(problems).toEqual([]);
  await context.close();
});

test('un archivo que no es una copia se rechaza con una explicación', async ({ page }) => {
  await page.goto('/settings');
  await page.getByTestId('backup-file').setInputFiles({ name: 'otra.zip', mimeType: 'application/zip', buffer: Buffer.from('no es una copia de seguridad') });
  await expect(page.getByRole('alert')).toContainText('no es una copia de FinalRound');
});

test('en iPhone la copia se comparte en partes chicas, que juntas devuelven todo', async ({ browser }) => {
  const context = await browser.newContext({
    reducedMotion: 'reduce', locale: 'es-AR', viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const shared: File[] = [];
    Object.assign(window, { shared });
    Object.assign(navigator, {
      canShare: () => true,
      share: async ({ files }: { files: File[] }) => void shared.push(...files),
    });
  });
  await page.goto('/settings');
  // Tres canciones de 60 MB: dos juntas ya pasan el máximo de una parte.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('finalround');
      open.onsuccess = () => resolve(open.result);
    });
    const transaction = db.transaction(['tracks', 'audioFiles', 'covers'], 'readwrite');
    for (const id of ['a', 'b', 'c']) {
      transaction.objectStore('tracks').add({
        id, title: `Tema ${id}`, artist: '', album: '', durationSec: 180, mime: 'audio/mpeg', sizeBytes: 6e7, danceId: 'samba',
        favorite: false, bpm: null, bpmSource: null, fingerprint: id, createdAt: 1, updatedAt: 1,
      });
      transaction.objectStore('audioFiles').add({ trackId: id, blob: new Blob([new Uint8Array(6e7)], { type: 'audio/mpeg' }) });
      transaction.objectStore('covers').add({ trackId: id, image: null, thumb: null });
    }
    await new Promise((resolve) => (transaction.oncomplete = resolve));
    db.close();
  });

  await page.getByRole('button', { name: 'Crear copia' }).click();
  for (const part of [1, 2, 3]) {
    await page.getByRole('button', { name: `Guardar parte ${part} de 3` }).click();
    await expect(page.getByRole('button', { name: `Parte ${part} de 3 guardada` })).toBeVisible();
  }
  await expect(page.getByText('Partes guardadas: 3 de 3')).toBeVisible();
  const sizes = await page.evaluate(() => (window as unknown as { shared: File[] }).shared.map(({ size }) => size));
  expect(sizes).toHaveLength(3);
  expect(Math.max(...sizes)).toBeLessThan(100_000_000);

  // Vacía la biblioteca y elige las tres partes a la vez, como en Archivos.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('finalround');
      open.onsuccess = () => resolve(open.result);
    });
    const transaction = db.transaction(['tracks', 'audioFiles'], 'readwrite');
    transaction.objectStore('tracks').clear();
    transaction.objectStore('audioFiles').clear();
    await new Promise((resolve) => (transaction.oncomplete = resolve));
    db.close();
    const chosen = new DataTransfer();
    for (const file of (window as unknown as { shared: File[] }).shared) chosen.items.add(file);
    const input = document.querySelector<HTMLInputElement>('[data-testid="backup-file"]')!;
    input.files = chosen.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByText('Canciones agregadas: 3')).toBeVisible();
  await context.close();
});
