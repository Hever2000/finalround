import { describe, expect, it } from 'vitest';
import { DANCES, type DanceId } from '@/domain/dances';
import { WDC, WDSF, compareWithRange, compareWithReference } from '@/domain/regulations';
import { addTap, tapTempo } from '@/domain/tap';
import { interpretFor, parseDanceBpm, savedDanceBpm, searchRange, toBeats, toDanceBpm } from '@/domain/tempo';

/** Pulsos por compás, escritos a mano para no repetir el código que se prueba. */
const DIVISOR: Record<DanceId, number> = {
  samba: 2, chaChaCha: 4, rumba: 4, pasoDoble: 2, jive: 4, slowWaltz: 3, tango: 4, vienneseWaltz: 3, slowFoxtrot: 4, quickstep: 4,
};

describe('el BPM que se muestra', () => {
  it('es siempre entero, y la mitad exacta redondea hacia arriba', () => {
    expect(toDanceBpm(120, 'tango')).toBe(30);
    expect(toDanceBpm(121.96, 'tango')).toBe(30);
    expect(toDanceBpm(122, 'tango')).toBe(31);
    expect(toDanceBpm(103, 'samba')).toBe(52);
    expect(toDanceBpm(88.5, 'slowWaltz')).toBe(30);
    // 94,5 / 3 da 31,5; con el error binario de una medición también tiene que subir.
    expect(toDanceBpm(94.49999999999999, 'slowWaltz')).toBe(32);
  });

  it('divide por los pulsos de cada baile, y por 4 si no hay ninguno', () => {
    for (const { id } of DANCES) {
      expect(toDanceBpm(30 * DIVISOR[id], id), id).toBe(30);
      expect(toBeats(30, id), id).toBe(30 * DIVISOR[id]);
    }
    expect(toDanceBpm(174, null)).toBe(44);
  });

  it('lo guardado en pulsos se ve bien sin migrarlo, y sigue al baile si cambia', () => {
    const saved = { bpm: 101.5, bpmSource: 'manual' } as const;
    expect(savedDanceBpm({ ...saved, danceId: 'samba' })).toBe(51);
    expect(savedDanceBpm({ ...saved, danceId: 'jive' })).toBe(25);
    expect(savedDanceBpm({ ...saved, danceId: null })).toBe(25);
    // Analizado antes de elegir el baile: el vals había quedado al doble.
    expect(savedDanceBpm({ bpm: 174, bpmSource: 'analysis', danceId: 'slowWaltz' })).toBe(29);
    expect(savedDanceBpm({ bpm: null, bpmSource: null, danceId: 'samba' })).toBeNull();
  });

  it('a mano se acepta solo un entero posible', () => {
    expect(parseDanceBpm(' 31 ')).toBe(31);
    for (const text of ['', 'abc', '9', '101', '-30', '1e1', '30,5', '30.5']) expect(parseDanceBpm(text), text).toBeNull();
  });
});

describe('octava', () => {
  it('lleva la medición a la del baile, sin tocar la que ya está en ella', () => {
    expect(interpretFor(174, 'slowWaltz')).toBe(87);
    expect(interpretFor(102, 'quickstep')).toBe(204);
    expect(interpretFor(90, 'samba')).toBe(90);
    // Una rumba a 70 está demasiado lejos y se lee al doble: queda la corrección a mano.
    expect(interpretFor(70, 'rumba')).toBe(140);
  });

  it('todo rango de búsqueda abarca una octava e incluye los reglamentos', () => {
    for (const { id } of DANCES) {
      const { min, max } = searchRange(id);
      expect(max / min).toBeGreaterThanOrEqual(2);
      for (const bpm of [WDSF.tempos[id].min, WDSF.tempos[id].max, WDC.tempos[id].value]) {
        expect(toBeats(bpm, id)).toBeGreaterThan(min);
        expect(toBeats(bpm, id)).toBeLessThan(max);
      }
    }
  });
});

describe('reglamentos', () => {
  it('son los valores de WDSF 2026 y de WDC', () => {
    const values = DANCES.map(({ id }) => [id, WDSF.tempos[id].min, WDSF.tempos[id].max, WDC.tempos[id].value]);
    expect(values).toEqual([
      ['samba', 50, 52, 48], ['chaChaCha', 30, 32, 30], ['rumba', 25, 27, 24], ['pasoDoble', 60, 62, 56], ['jive', 42, 44, 42],
      ['slowWaltz', 28, 30, 28], ['tango', 31, 33, 32], ['vienneseWaltz', 58, 60, 60], ['slowFoxtrot', 28, 30, 28], ['quickstep', 50, 52, 50],
    ]);
    expect(WDSF).toMatchObject({ name: 'WDSF 2026', verification: 'verified' });
    expect(WDC).toMatchObject({ name: 'WDC', edition: 'June 2025', verification: 'indirect' });
  });

  it('WDSF: posición y distancia al límite más cercano, sin tolerancia', () => {
    const samba = WDSF.tempos.samba;
    expect(compareWithRange(48, samba)).toEqual({ position: 'below', nearest: 'min', difference: 2 });
    expect(compareWithRange(50, samba)).toEqual({ position: 'inside', nearest: 'min', difference: 0 });
    expect(compareWithRange(51, samba)).toEqual({ position: 'inside', nearest: 'both', difference: 1 });
    expect(compareWithRange(52, samba)).toEqual({ position: 'inside', nearest: 'max', difference: 0 });
    expect(compareWithRange(55, samba)).toEqual({ position: 'above', nearest: 'max', difference: 3 });
  });

  it('WDC: solo la diferencia, con signo', () => {
    expect([48, 51, 46].map((bpm) => compareWithReference(bpm, WDC.tempos.samba))).toEqual([0, 3, -2]);
  });

  it('se compara lo que se ve: 99,6 pulsos se muestran como 50 y están dentro', () => {
    expect(compareWithRange(toDanceBpm(99.6, 'samba'), WDSF.tempos.samba).position).toBe('inside');
  });
});

const tapAt = (times: readonly number[]) => times.reduce<number[]>((taps, time) => addTap(taps, time), []);

describe('tempo a mano', () => {
  it('necesita cuatro toques y promedia los intervalos', () => {
    expect(tapTempo(tapAt([0, 500, 1000]))).toBeNull();
    expect(tapTempo(tapAt([0, 510, 990, 1500, 2000]))).toBeCloseTo(120, 5);
  });

  it('cada toque es un pulso: el baile decide por cuánto se divide', () => {
    const beats = tapTempo(tapAt([0, 500, 1000, 1500]))!;
    expect(([null, 'tango', 'slowWaltz', 'samba'] as const).map((id) => toDanceBpm(beats, id))).toEqual([30, 30, 40, 60]);
  });

  it('cuenta un toque salteado y descarta uno a destiempo', () => {
    expect(tapTempo(tapAt([0, 500, 1000, 2000, 2500, 3000]))).toBeCloseTo(120, 5);
    // El toque de 1300 cae en cualquier lado; los intervalos vecinos se ignoran.
    expect(tapTempo(tapAt([0, 500, 1000, 1300, 2000, 2500, 3000, 3500]))).toBeCloseTo(120, 5);
  });

  it('ignora rebotes y empieza de cero después de una pausa', () => {
    expect(tapAt([0, 500, 560, 1000])).toEqual([0, 500, 1000]);
    expect(tapAt([0, 500, 1000, 4000])).toEqual([4000]);
  });
});
