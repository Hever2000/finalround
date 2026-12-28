import { beforeEach, expect, it, vi } from 'vitest';
import { scanCovers } from '@/core/covers';
import { addTrack, db, listPendingCovers } from '@/core/db';
import { makeTrack } from '../helpers/tracks';

const settled = () => new Promise((resolve) => setTimeout(resolve, 200));

beforeEach(() => Promise.all(db.tables.map((table) => table.clear())));

it('si el lector de etiquetas no se puede descargar, no gasta un intento y la próxima búsqueda sigue', async () => {
  vi.doMock('music-metadata', () => {
    throw new Error('Failed to fetch dynamically imported module');
  });
  await addTrack(makeTrack({ id: 'a' }), new Blob(['audio']), null);
  for (let times = 0; times < 3; times += 1) {
    scanCovers();
    await settled();
  }
  expect(await db.covers.count()).toBe(0);
  expect(await listPendingCovers()).toEqual(['a']);

  vi.doMock('music-metadata', () => ({ parseBlob: async () => ({ common: {} }), selectCover: () => null }));
  scanCovers();
  await vi.waitFor(async () => expect(await db.covers.toArray()).toEqual([{ trackId: 'a', image: null, thumb: null }]));
});
