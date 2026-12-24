import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { estimateTempo, isSilent, windowStarts } from '@/core/bpm/detect';
import { LiveAnalyzer } from '@/core/bpm/live';
import { DANCES, type DanceId } from '@/domain/dances';
import { searchRange, toBeats, toDanceBpm } from '@/domain/tempo';
import type { LiveTempo, TempoEstimate } from '@/domain/tempoEstimate';
import { makeDrone, makeEnsembleDrone, makeMusic, makeNoise, type MusicOptions } from '../helpers/music';

/*
 * Audio sintético: mide el detector en condiciones conocidas, no promete ese
 * acierto con grabaciones. Los fallos conocidos están escritos como fallos.
 * DETECTOR_REPORT=ruta guarda la tabla de resultados.
 */
const RATE = 22_050;
const SECONDS = 40;

/** Centro del rango WDSF 2026, en compases por minuto. */
const OFFICIAL_BARS: Record<DanceId, number> = {
  samba: 51, chaChaCha: 31, rumba: 26, pasoDoble: 61, jive: 43, slowWaltz: 29, tango: 32, vienneseWaltz: 59, slowFoxtrot: 29, quickstep: 51,
};
/** Canciones fuera de reglamento, en pulsos por minuto. */
const OFF_TEMPO: Record<DanceId, number> = {
  samba: 90, chaChaCha: 108, rumba: 88, pasoDoble: 108, jive: 150, slowWaltz: 100, tango: 116, vienneseWaltz: 158, slowFoxtrot: 130, quickstep: 180,
};
const VARIANTS: Record<string, Partial<MusicOptions>> = {
  completa: {},
  'sin percusión': { percussion: 0, pad: 0.5 },
  'cuerdas lentas': { percussion: 0, pad: 0.5, legato: true },
  'ruidosa e irregular': { percussion: 0.3, pad: 0.6, noise: 0.05, jitterSec: 0.02 },
};
const KNOWN_FAILURES = new Set(['samba cuerdas lentas']);

const report: string[] = ['| Caso | Real | Medido | Error | Tramos | Confianza |', '|---|---|---|---|---|---|'];
const record = (name: string, truth: number | string, estimate: TempoEstimate | null) => {
  const error = estimate && typeof truth === 'number' ? `${(((estimate.bpm - truth) / truth) * 100).toFixed(2)} %` : '-';
  report.push(`| ${name} | ${truth} | ${estimate?.bpm.toFixed(1) ?? 'sin resultado'} | ${error} | ${estimate ? `${estimate.agreeing}/${estimate.total}` : '-'} | ${estimate?.confidence ?? '-'} |`);
};

afterAll(() => {
  if (process.env.DETECTOR_REPORT) writeFileSync(process.env.DETECTOR_REPORT, `${report.join('\n')}\n`);
});

const errorOf = (estimate: TempoEstimate | null, truth: number) => Math.abs((estimate?.bpm ?? 0) / truth - 1);

describe.each(DANCES.map(({ id }) => id))('%s', (danceId) => {
  const seed = 11 + DANCES.findIndex(({ id }) => id === danceId);
  const official = toBeats(OFFICIAL_BARS[danceId], danceId);

  it.each(Object.entries(VARIANTS))('a tempo oficial, %s', async (variant, options) => {
    const samples = makeMusic(danceId, { bpm: official, seconds: SECONDS, seed, ...options });
    const estimate = await estimateTempo(samples, RATE, searchRange(danceId));
    const name = `${danceId} ${variant}`;
    record(name, official, estimate);
    if (KNOWN_FAILURES.has(name)) expect(estimate).toBeNull();
    else expect(errorOf(estimate, official)).toBeLessThan(0.01);
  }, 30_000);

  it('fuera de reglamento, sin acercarlo al valor oficial', async () => {
    const truth = OFF_TEMPO[danceId];
    const estimate = await estimateTempo(makeMusic(danceId, { bpm: truth, seconds: SECONDS, seed }), RATE, searchRange(danceId));
    record(`${danceId} fuera de reglamento`, truth, estimate);
    expect(errorOf(estimate, truth)).toBeLessThan(0.01);
  }, 30_000);
});

describe('casos difíciles', () => {
  it('no se queda con la introducción', async () => {
    const samples = makeMusic('quickstep', { bpm: 204, seconds: SECONDS, introBars: 12, seed: 31 });
    const estimate = await estimateTempo(samples, RATE, searchRange('quickstep'));
    record('quickstep con introducción sin percusión', 204, estimate);
    expect(errorOf(estimate, 204)).toBeLessThan(0.01);
  }, 30_000);

  it('informa una deriva de tempo en lugar de esconderla', async () => {
    const samples = makeMusic('jive', { bpm: (seconds) => 162 + seconds * 0.4, seconds: SECONDS, seed: 32 });
    const estimate = (await estimateTempo(samples, RATE, searchRange('jive')))!;
    record('jive que acelera de 162 a 178', '162-178', estimate);
    expect(estimate.varies).toBe(true);
    expect(estimate.low).toBeGreaterThan(160);
    expect(estimate.high).toBeLessThan(180);
  }, 30_000);

  it('muy lejos del tempo del baile responde otra octava: por eso se puede corregir a mano', async () => {
    const estimate = await estimateTempo(makeMusic('rumba', { bpm: 70, seconds: SECONDS, seed: 33 }), RATE, searchRange('rumba'));
    record('rumba a 70, lejos de su rango', 70, estimate);
    expect(errorOf(estimate, 140)).toBeLessThan(0.01);
  }, 30_000);

  it('con el baile elegido, el vals se lee en su octava', async () => {
    const estimate = await estimateTempo(makeMusic('slowWaltz', { bpm: 87, seconds: SECONDS, seed: 34 }), RATE, searchRange('slowWaltz'));
    expect(toDanceBpm(estimate!.bpm, 'slowWaltz')).toBe(29);
  }, 30_000);
});

describe('sin pulso', () => {
  it('silencio y audio muy corto no dan resultado', async () => {
    expect(isSilent(new Float32Array(1000))).toBe(true);
    expect(await estimateTempo(new Float32Array(RATE * 30), RATE, searchRange('tango'))).toBeNull();
    expect(await estimateTempo(makeMusic('tango', { bpm: 128, seconds: 4 }), RATE, searchRange('tango'))).toBeNull();
  });

  it('ruido y acordes sin ritmo no dan resultado', async () => {
    for (let seed = 40; seed < 46; seed += 1) {
      for (const [name, samples] of [['ruido', makeNoise(SECONDS, RATE, 0.3, seed)], ['acordes sin ritmo', makeEnsembleDrone(SECONDS, RATE, seed)]] as const) {
        const estimate = await estimateTempo(samples, RATE, searchRange(DANCES[seed - 40]!.id));
        record(`${name} (${seed - 39})`, 'ninguno', estimate);
        expect(estimate, `${name} ${seed}`).toBeNull();
      }
    }
  }, 60_000);

  it('fallo conocido: un trémolo regular se puede confundir con un pulso, incluso con confianza alta', async () => {
    let mistaken = 0;
    for (let seed = 40; seed < 46; seed += 1) {
      const estimate = await estimateTempo(makeDrone(SECONDS, RATE, seed), RATE, searchRange(DANCES[seed - 40]!.id));
      record(`trémolo sin ritmo (${seed - 39})`, 'ninguno', estimate);
      if (estimate) mistaken += 1;
    }
    expect(mistaken).toBeGreaterThan(0);
    report.push(`| trémolo: falsos positivos | - | ${mistaken} de 6 | - | - | - |`);
  }, 60_000);
});

async function listen(samples: Float32Array<ArrayBuffer>, danceId: DanceId) {
  const analyzer = new LiveAnalyzer(RATE, searchRange(danceId));
  let last: LiveTempo | null = null;
  let stableAt: number | null = null;
  for (let from = 0; from < samples.length; from += 2048) {
    const tempo = await analyzer.push(samples.slice(from, from + 2048));
    last = tempo ?? last;
    if (tempo?.status === 'stable') stableAt ??= from / RATE;
  }
  return { last, stableAt };
}

describe('en vivo', () => {
  it('se estabiliza en unos 10 segundos y sigue un cambio de canción', async () => {
    const first = makeMusic('chaChaCha', { bpm: 124, seconds: 20, seed: 51 });
    const second = makeMusic('chaChaCha', { bpm: 110, seconds: 30, seed: 52 });
    const { last, stableAt } = await listen(first, 'chaChaCha');
    expect(stableAt).toBeLessThan(13);
    expect(errorOf(last!.estimate, 124)).toBeLessThan(0.01);
    const both = new Float32Array(first.length + second.length);
    both.set(first);
    both.set(second, first.length);
    expect(errorOf((await listen(both, 'chaChaCha')).last!.estimate, 110)).toBeLessThan(0.01);
  }, 30_000);

  it('con ruido dice que no distingue un pulso', async () => {
    const { last, stableAt } = await listen(makeNoise(30, RATE, 0.3, 61), 'tango');
    expect(last).toEqual({ status: 'unclear', estimate: null });
    expect(stableAt).toBeNull();
  }, 30_000);
});

it('reparte los tramos por toda la canción', () => {
  expect(windowStarts(8)).toEqual([0]);
  expect(windowStarts(12)).toEqual([0]);
  const starts = windowStarts(200);
  expect(starts).toHaveLength(12);
  expect(starts[0]).toBe(0);
  expect(starts.at(-1)).toBe(188);
});
