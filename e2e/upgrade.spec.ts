import { expect, test } from '@playwright/test';
import { audioTime, expectAdvancing, wav } from './helpers';

const problems: string[] = [];

test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
});

test('una base de la 0.6.0 se abre entera: listas en carpetas, cola, rutina, calendario y estadísticas', async ({ page }) => {
  const now = new Date();
  const past = new Date(now.getFullYear(), now.getMonth() - 1, 10, 18);
  const day = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, '0')}-10`;
  // Se arma con el esquema publicado antes de abrir la app nueva. Dexie multiplica la versión por diez.
  await page.goto('/third-party-licenses.txt');
  await page.evaluate(
    async ({ audio, startedAt, today }) => {
      const stores: [name: string, keyPath: string | string[], indexes: string[]][] = [
        ['tracks', 'id', ['danceId', 'fingerprint', 'createdAt']], ['audioFiles', 'trackId', []], ['collections', 'id', ['kind', '*trackIds']],
        ['settings', 'key', []], ['playerState', 'key', []], ['simulations', 'id', ['createdAt']], ['renderParts', ['renderId', 'index'], ['renderId']],
        ['covers', 'trackId', ['tries']], ['routines', 'id', ['createdAt']], ['workouts', 'id', ['startedAt']],
      ];
      const stamp = { createdAt: 1, updatedAt: 1 };
      const track = (id: string, title: string, danceId: string | null) => ({
        id, title, artist: '', album: '', durationSec: 60, mime: 'audio/wav', sizeBytes: 100, danceId, favorite: id === 'a', bpm: null, bpmSource: null, fingerprint: id, ...stamp,
      });
      const list = (id: string, kind: string, name: string, trackIds: string[]) => ({ id, kind, name, trackIds, ...stamp });
      const bytes = Uint8Array.from(atob(audio), (char) => char.charCodeAt(0));
      const rows: Record<string, object[]> = {
        tracks: [track('a', 'Samba vieja', 'samba'), track('b', 'Tango viejo', 'tango'), track('c', 'Bachata vieja', null)],
        audioFiles: ['a', 'b', 'c'].map((trackId) => ({ trackId, blob: new Blob([bytes], { type: 'audio/wav' }) })),
        covers: ['a', 'b', 'c'].map((trackId) => ({ trackId, image: null, thumb: null })),
        collections: [list('f1', 'folder', 'Bachata', ['c']), list('p1', 'playlist', 'Ronda', ['b', 'a']), list('p2', 'playlist', 'Clase', ['c', 'a'])],
        playerState: [{
          key: 'library', currentTime: 20, rate: 1, volume: 1,
          queue: { items: [{ id: 'q1', trackId: 'b' }, { id: 'q2', trackId: 'a' }], index: 1, repeat: 'off', shuffle: false, originalOrder: null },
        }],
        routines: [{ id: 'r', name: 'Martes', ...stamp, plan: { totalSec: 1800, customTimes: false, blocks: [{ id: 'samba', kind: 'dance', danceId: 'samba', durationSec: 1800 }] } }],
        workouts: [{
          id: 'w', startedAt, day: today, source: 'routine', totalSec: 4500, dances: { samba: 2400, tango: 1500 }, finals: 2, routineName: 'Martes', completed: true,
          songs: { a: { title: 'Samba vieja', plays: 7 } },
        }],
      };
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('finalround', 70);
        request.onerror = () => reject(request.error!);
        request.onupgradeneeded = () => {
          for (const [name, keyPath, indexes] of stores) {
            const store = request.result.createObjectStore(name, { keyPath });
            for (const index of indexes) store.createIndex(index.replace('*', ''), index.replace('*', ''), { multiEntry: index.startsWith('*') });
          }
        };
        request.onsuccess = () => {
          const transaction = request.result.transaction(Object.keys(rows), 'readwrite');
          for (const [name, added] of Object.entries(rows)) for (const row of added) transaction.objectStore(name).add(row);
          transaction.onerror = () => reject(transaction.error!);
          transaction.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      });
    },
    { audio: wav('x.wav', 60, 300).buffer.toString('base64'), startedAt: past.getTime(), today: day },
  );
  // El archivo de texto no trae favicon y Chrome lo informa como error: no es de la app.
  expect(problems.splice(0).filter((text) => !text.includes('404'))).toEqual([]);

  // Inicio, igual que antes.
  await page.goto('/');
  await expect(page.getByRole('main').getByRole('link', { name: /^Samba/ })).toBeVisible();
  // La cola sigue en su canción y en su posición.
  const player = page.getByRole('region', { name: 'Reproductor' });
  await expect(player).toContainText('Samba vieja');
  await player.getByRole('button', { name: 'Reproducir' }).click();
  await expectAdvancing(page);
  expect(await audioTime(page)).toBeGreaterThanOrEqual(20);
  await player.getByRole('button', { name: 'Pausar' }).click();

  await page.goto('/library');
  const folder = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(folder('Bachata').getByRole('link', { name: 'Bachata 1' })).toBeVisible();
  await expect(folder('Mis playlists').getByRole('link', { name: 'Clase 2' })).toBeVisible();
  await folder('Mis playlists').getByRole('link', { name: 'Ronda 2' }).click();
  await expect(page.getByRole('button', { name: /^Reproducir (Tango|Samba)/ })).toHaveCount(2);
  // Ahora va por fecha de importación, pero el orden que tenía sigue guardado.
  await page.getByRole('button', { name: 'Opciones de la lista' }).click();
  await expect(page.getByRole('button', { name: 'Fecha de importación' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Mi orden' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Reproducir (Tango|Samba)/ }).first()).toHaveAccessibleName('Reproducir Tango viejo');

  await page.goto('/training/stats');
  await page.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(page.locator('[data-trained]')).toHaveText(['10']);
  await page.locator('[data-trained]').click();
  const detail = page.getByTestId('day-detail');
  await expect(detail).toContainText('1 h 15 min');
  await expect(detail.getByRole('list', { name: 'Reparto del tiempo' }).getByRole('listitem')).toHaveText([/^Latin.*40 min/, /^Standard.*25 min/]);
  await expect(detail).toContainText(/Entrenamientos completos\s*1/);
  await expect(page.getByTestId('overall').getByRole('list', { name: 'Canciones más reproducidas' })).toContainText('Samba vieja');

  await page.goto('/training/full');
  await page.getByRole('button', { name: /^Martes/ }).click();
  await expect(page.getByTestId('block-samba')).toContainText('30:00');
  await expect(page.getByRole('button', { name: 'Comenzar' })).toBeEnabled();
  expect(problems).toEqual([]);
});
