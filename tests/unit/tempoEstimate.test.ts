import { describe, expect, it } from 'vitest';
import { combineReadings, foldNear, stabilize, type Reading } from '@/domain/tempoEstimate';

const reading = (bpm: number | null, strength = 0.3): Reading => ({ bpm, strength });
const repeat = (count: number, bpm: number | null, strength?: number) => Array.from({ length: count }, () => reading(bpm, strength));

describe('unión de tramos', () => {
  it('toma el tempo de la mayoría e ignora tramos sueltos', () => {
    const estimate = combineReadings([...repeat(9, 102), reading(82), reading(136), reading(null, 0)]);
    expect(estimate).toMatchObject({ bpm: 102, agreeing: 9, total: 12, confidence: 'medium', varies: false });
  });

  it('una lectura al doble o a la mitad es el mismo pulso', () => {
    expect(foldNear(204, 100)).toBe(102);
    expect(combineReadings([...repeat(8, 102), ...repeat(3, 204)])).toMatchObject({ bpm: 102, agreeing: 11 });
    expect(combineReadings([...repeat(3, 102), ...repeat(8, 204)])).toMatchObject({ bpm: 204, agreeing: 11 });
  });

  it('sin mayoría no inventa un número', () => {
    expect(combineReadings([])).toBeNull();
    expect(combineReadings([98, 131, 160, 112, 143, 98].map((bpm) => reading(bpm)))).toBeNull();
    expect(combineReadings(repeat(12, null, 0))).toBeNull();
  });

  it('con pocos tramos exige un pulso claro', () => {
    expect(combineReadings(repeat(1, 120, 0.05))).toBeNull();
    expect(combineReadings(repeat(1, 120, 0.4))).toMatchObject({ bpm: 120, confidence: 'low' });
    expect(combineReadings(repeat(10, 120, 0.05))).toMatchObject({ confidence: 'low' });
    expect(combineReadings(repeat(10, 120, 0.4))).toMatchObject({ confidence: 'high' });
  });

  it('acepta una deriva gradual y la informa; un salto brusco no es una deriva', () => {
    const drift = combineReadings(Array.from({ length: 10 }, (_, index) => reading(160 + index * 2)))!;
    expect(drift).toMatchObject({ varies: true, agreeing: 10, low: 160, high: 178 });
    const shuffled = [160, 178, 164, 174, 168, 162, 176, 166, 172, 170].map((bpm) => reading(bpm));
    expect(combineReadings(shuffled)?.agreeing ?? 0).toBeLessThan(10);
  });
});

describe('estabilización en vivo', () => {
  it('pasa por buscar, afinar y estable', () => {
    expect(stabilize([reading(null, 0)]).status).toBe('listening');
    expect(stabilize(repeat(2, 120)).status).toBe('settling');
    expect(stabilize(repeat(5, 120)).status).toBe('stable');
  });

  it('una lectura distinta no mueve el valor; un cambio sostenido, sí', () => {
    expect(stabilize([...repeat(7, 120), reading(90)]).estimate?.bpm).toBe(120);
    expect(stabilize([...repeat(8, 120), ...repeat(4, 100)]).estimate).toBeNull();
    expect(stabilize([...repeat(8, 120), ...repeat(6, 100)]).estimate?.bpm).toBe(100);
  });

  it('con pulso débil dice que no distingue, y nunca promete confianza alta', () => {
    expect(stabilize(repeat(8, 120, 0.06))).toEqual({ status: 'unclear', estimate: null });
    expect(stabilize(repeat(8, 120, 0.9)).estimate?.confidence).toBe('medium');
  });
});
