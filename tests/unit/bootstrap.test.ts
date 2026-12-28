// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { bootstrap } from '@/app/bootstrap';
import { onBackupRestored } from '@/core/backup';
import { db, loadPlayerState, savePlayerState } from '@/core/db';
import { scanHighlights } from '@/core/highlights';

vi.mock('@/core/backup', async (original) => ({ ...(await original<typeof import('@/core/backup')>()), onBackupRestored: vi.fn() }));
vi.mock('@/core/highlights', async (original) => ({ ...(await original<typeof import('@/core/highlights')>()), scanHighlights: vi.fn() }));

test('un arranque que no pudo leer lo guardado no borra la cola al recargar', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const queue = { items: [{ id: 'q1', trackId: 'a' }], index: 0, repeat: 'all' as const, shuffle: false, originalOrder: null };
  await savePlayerState({ queue, currentTime: 42, rate: 0.9, volume: 1 });
  vi.spyOn(db.settings, 'get').mockRejectedValueOnce(new Error('Connection to Indexed Database server lost'));
  expect(await bootstrap()).toBe(false);
  window.dispatchEvent(new Event('pagehide'));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(await loadPlayerState()).toMatchObject({ queue, currentTime: 42, rate: 0.9 });
});

test('al restaurar una copia se buscan los momentos de los Paso Dobles que trajo', async () => {
  vi.mocked(onBackupRestored).mockClear();
  await bootstrap();
  vi.mocked(scanHighlights).mockClear();
  for (const [restored] of vi.mocked(onBackupRestored).mock.calls) restored();
  expect(scanHighlights).toHaveBeenCalledOnce();
});
