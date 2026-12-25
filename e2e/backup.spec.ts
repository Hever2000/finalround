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
