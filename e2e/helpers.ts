import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { makeWav } from '../tests/helpers/wav';

export const wav = (name: string, seconds: number, frequency: number, sampleRate?: number, channels?: number) => ({
  name,
  mimeType: 'audio/wav',
  buffer: Buffer.from(makeWav(seconds, frequency, sampleRate, channels)),
});

export const mp3 = (name = 'tono.mp3') => ({
  name,
  mimeType: 'audio/mpeg',
  buffer: readFileSync(new URL('../tests/fixtures/tono.mp3', import.meta.url)),
});

/** En el analizador: los diez bailes son botones. */
export const chooseDance = (page: Page, dance: string) => page.getByRole('button', { name: dance, exact: true }).click();

/** Con el panel de importación ya abierto. */
export async function importFiles(page: Page, files: ReturnType<typeof wav>[], dance?: string) {
  if (dance) await page.getByLabel('Baile', { exact: true }).selectOption({ label: dance });
  await page.getByTestId('import-files').setInputFiles(files);
  await expect(page.getByRole('button', { name: 'Listo' })).toBeVisible();
}

export async function closeSummary(page: Page) {
  await page.getByRole('button', { name: 'Listo' }).click();
}

/** En Música. */
export async function newFolder(page: Page, name: string) {
  await page.getByRole('button', { name: 'Nueva carpeta' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
}

export async function newPlaylist(page: Page, folder: string, name: string) {
  await page.getByRole('button', { name: `Nueva playlist en ${folder}`, exact: true }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Crear' }).click();
  await expect(page.getByRole('region', { name: folder, exact: true }).getByRole('link', { name })).toBeVisible();
}

export const audioTime = (page: Page) => page.evaluate(() => document.querySelector('audio')!.currentTime);
export const audioPaused = (page: Page) => page.evaluate(() => document.querySelector('audio')!.paused);

export async function expectAdvancing(page: Page) {
  const start = await audioTime(page);
  await expect.poll(() => audioTime(page)).toBeGreaterThan(start + 0.4);
}
