import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addTrack, db, getAudioBlob, getTrack, listPendingHighlights, saveHighlights, startHighlights, updateTrack } from '@/core/db';
import { HighlightFinder, type HighlightFinderDeps } from '@/core/highlights/HighlightFinder';
import { detectHighlights, findClimaxes } from '@/core/highlights/detect';
import { PendingScanner } from '@/core/PendingScanner';
import { HIGHLIGHTS_VERSION, areValidMarks, needsAnalysis, type HighlightMarks } from '@/domain/highlights';
import { makePasoDoble, type PasoOptions } from '../helpers/pasoDoble';
import { marksAround, makeTrack, withMarks } from '../helpers/tracks';

const RATE = 22_050;
const marks = marksAround(80);

describe('detección', () => {
  const cases: [string, PasoOptions][] = [
    ['una grabación limpia', {}],
    ['lenta y con el tempo que respira', { bpm: 108, drift: 0.02, ritardando: 0.15, seed: 2 }],
    ['rápida, con ruido de fondo', { bpm: 128, noise: 0.01, seed: 3 }],
    ['con castañuelas en la pausa: no hay silencio', { castanets: 0.5, seed: 4 }],
    ['con el golpe sostenido como un calderón: tampoco lo hay', { heldLevel: 1, gapBeats: 3, seed: 5 }],
    ['con un silencio total antes, que no es un remate', { quietStop: true, seed: 6 }],
    ['que termina justo en el tercero', { codaBeats: 0, seed: 7 }],
  ];
  it.each(cases)('ubica los tres en %s', (_, options) => {
    const { samples, truth } = makePasoDoble(options);
    const found = detectHighlights(samples, RATE);
    expect(found).not.toBeNull();
    for (const [index, { startSec, endSec }] of found!.entries()) {
      const { hitSec, resumeSec } = truth[index]!;
      // Entero: con su golpe adentro. Y sin meterse en lo que sigue.
      expect(endSec).toBeGreaterThan(hitSec + 0.05);
      expect(endSec).toBeLessThanOrEqual(resumeSec + 0.05);
      expect(hitSec - startSec).toBeGreaterThan(2);
      expect(hitSec - startSec).toBeLessThan(6);
    }
  });

  it('un ataque débil dentro de la resonancia no es la música que vuelve', () => {
    // 100 cuadros por segundo y un pulso cada 50: el golpe cae en el 1000 y se apaga solo.
    const power = Float32Array.from({ length: 1400 }, (_, i) => (i < 1000 ? 0.02 : 0.2 * 10 ** (-(i - 1000) / 25)));
    const onsets = Float32Array.from({ length: 1400 }, (_, i) => (i <= 1000 && i % 50 === 0 ? 1 : 0));
    onsets[1040] = 0.5;
    const last = findClimaxes({ frameSec: 0.01, power, onsets }, 50).at(-1);
    expect(last?.frame).toBe(1000);
  });

  it('el volumen de la grabación no cambia nada', () => {
    const { samples } = makePasoDoble();
    expect(detectHighlights(samples.map((sample) => sample * 0.05), RATE)).toEqual(detectHighlights(samples, RATE));
  });

  it.each<[string, () => Float32Array]>([
    ['un silencio', () => new Float32Array(100 * RATE)],
    ['un tono', () => Float32Array.from({ length: 100 * RATE }, (_, i) => Math.sin(i / 10))],
    ['tres silencios en cualquier lado', () => {
      const tone = Float32Array.from({ length: 120 * RATE }, (_, i) => Math.sin(i / 10) * 0.5);
      for (const at of [20, 55, 100]) tone.fill(0, at * RATE, (at + 1.5) * RATE);
      return tone;
    }],
    ['un Paso Doble cortado antes del tercero', () => {
      const { samples, truth } = makePasoDoble();
      return samples.slice(0, Math.round((truth[2]!.hitSec - 10) * RATE));
    }],
    ['una canción con otra estructura', () => makePasoDoble({ sections: [[8, 8, 8, 8], [8, 8, 8, 8, 8, 8, 8], [8, 8, 8, 8, 8]] }).samples],
    ['una demasiado corta', () => makePasoDoble().samples.slice(0, 30 * RATE)],
  ])('no inventa marcas en %s', (_, make) => {
    expect(detectHighlights(make(), RATE)).toBeNull();
  });

  it('nunca acepta marcas desordenadas, encimadas o fuera de la canción', () => {
    expect(areValidMarks(marks, 130)).toBe(true);
    expect(areValidMarks(marks, 100)).toBe(false);
    expect(areValidMarks(marks.slice(0, 2), 130)).toBe(false);
    expect(areValidMarks([marks[1], marks[0], marks[2]], 130)).toBe(false);
    expect(areValidMarks([marks[0], { startSec: NaN, endSec: 80 }, marks[2]], 130)).toBe(false);
    expect(areValidMarks([marks[0], { startSec: 80, endSec: 80 }, marks[2]], 130)).toBe(false);
  });
});

const add = (id: string, danceId: 'pasoDoble' | 'samba' | null = 'pasoDoble') =>
  addTrack(makeTrack({ id, danceId, fingerprint: id }), new Blob([id]), null);
const stored = async (id: string) => (await getTrack(id))?.highlights;

const setUp = (overrides: Partial<HighlightFinderDeps> = {}) => {
  const detect = vi.fn(async (): Promise<HighlightMarks | null> => marks);
  const finder = new HighlightFinder({
    getTrack, getAudio: getAudioBlob, start: startHighlights, save: saveHighlights,
    decode: async () => new Float32Array(1), detect, ...overrides,
  });
  const scanner = new PendingScanner({
    listPending: listPendingHighlights,
    check: (id) => finder.find(id).then(() => undefined, () => undefined),
    pause: async () => undefined,
  });
  return { finder, scanner, detect };
};

describe('análisis de la biblioteca', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it('analiza los Paso Doble nuevos y los que ya estaban, y ningún otro baile', async () => {
    for (const id of ['viejo', 'otro']) await add(id);
    await add('samba', 'samba');
    await add('sin-baile', null);
    const { scanner, detect } = setUp();
    await scanner.scan();
    await add('nuevo');
    await scanner.scan();
    expect(detect).toHaveBeenCalledTimes(3);
    for (const id of ['viejo', 'otro', 'nuevo']) expect(await stored(id)).toEqual({ status: 'found', version: HIGHLIGHTS_VERSION, marks });
    expect(await stored('samba')).toBeUndefined();
    // Al reabrir la app no queda nada por hacer.
    expect(await listPendingHighlights()).toEqual([]);
  });

  it('un tema que pasa a ser Paso Doble queda pendiente', async () => {
    await add('a', null);
    expect(await listPendingHighlights()).toEqual([]);
    await updateTrack('a', { danceId: 'pasoDoble' });
    expect(await listPendingHighlights()).toEqual(['a']);
  });

  it('sin certeza lo anota, sin marcas, y no insiste', async () => {
    await add('a');
    const { finder, scanner, detect } = setUp({ detect: vi.fn(async () => null) });
    expect(await finder.find('a')).toBeNull();
    expect(await stored('a')).toEqual({ status: 'unclear', version: HIGHLIGHTS_VERSION });
    await scanner.scan();
    expect(detect).not.toHaveBeenCalled();
    expect(await listPendingHighlights()).toEqual([]);
  });

  it('un archivo que no se puede leer no frena a los demás', async () => {
    for (const id of ['a-roto', 'b']) await add(id);
    const { scanner } = setUp({
      decode: async (audio) => {
        if ((await audio.text()) === 'a-roto') throw new DOMException('', 'EncodingError');
        return new Float32Array(1);
      },
    });
    await scanner.scan();
    expect((await stored('a-roto'))?.status).toBe('unclear');
    expect((await stored('b'))?.status).toBe('found');
  });

  it('si el análisis se corta, reintenta una vez más y después se rinde', async () => {
    await add('a');
    const { finder } = setUp({ detect: async () => Promise.reject(new Error('sin memoria')) });
    await expect(finder.find('a')).rejects.toThrow('sin memoria');
    expect(await stored('a')).toMatchObject({ status: 'started', tries: 1 });
    expect(await listPendingHighlights()).toEqual(['a']);
    await expect(finder.find('a')).rejects.toThrow();
    expect(await listPendingHighlights()).toEqual([]);
    expect(await finder.find('a')).toBeNull();
  });

  it('un detector más nuevo vuelve a analizar lo guardado', () => {
    const version = HIGHLIGHTS_VERSION - 1;
    expect(needsAnalysis({ status: 'found', version, marks })).toBe(true);
    expect(needsAnalysis({ status: 'unclear', version })).toBe(true);
    expect(needsAnalysis({ status: 'started', version, tries: 9 })).toBe(true);
    expect(needsAnalysis(withMarks(makeTrack(), 80).highlights)).toBe(false);
  });

  it('dos pedidos a la vez comparten el análisis, y lo guardado no se repite', async () => {
    await add('a');
    const { finder, detect } = setUp();
    expect(await Promise.all([finder.find('a'), finder.find('a')])).toEqual([marks, marks]);
    expect(await finder.find('a')).toEqual(marks);
    expect(detect).toHaveBeenCalledOnce();
  });

  it('una canción borrada mientras se analiza no reaparece', async () => {
    await add('a');
    const { finder } = setUp({
      detect: async () => {
        await db.tracks.delete('a');
        return marks;
      },
    });
    await finder.find('a');
    expect(await db.tracks.count()).toBe(0);
    expect(await finder.find('no-existe')).toBeNull();
  });
});
