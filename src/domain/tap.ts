/** Una pausa más larga empieza una serie nueva. */
const RESET_AFTER_MS = 2500;
/** Más cerca que esto es un rebote del dedo, no un pulso. */
const BOUNCE_MS = 160;
const MAX_TAPS = 24;
export const MIN_TAPS = 4;
/** Cuánto puede apartarse un intervalo del habitual sin considerarse un error. */
const OUTLIER = 0.25;

/** Cada toque es un pulso de la música, no un compás. */
export function addTap(taps: readonly number[], now: number): number[] {
  const last = taps.at(-1);
  if (last === undefined || now - last > RESET_AFTER_MS) return [now];
  if (now - last < BOUNCE_MS) return [...taps];
  return [...taps, now].slice(-MAX_TAPS);
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Pulsos por minuto. Promedia los intervalos parecidos al habitual: un toque
 * salteado deja un intervalo doble, que se cuenta como dos; los demás desvíos
 * se descartan.
 */
export function tapTempo(taps: readonly number[]): number | null {
  if (taps.length < MIN_TAPS) return null;
  const intervals = taps.slice(1).map((tap, index) => tap - taps[index]!);
  const typical = median(intervals);
  const kept = intervals.flatMap((interval) => {
    const steps = Math.max(1, Math.round(interval / typical));
    const single = interval / steps;
    return steps <= 2 && Math.abs(single / typical - 1) <= OUTLIER ? Array.from({ length: steps }, () => single) : [];
  });
  if (kept.length < MIN_TAPS - 1) return null;
  return 60_000 / (kept.reduce((sum, value) => sum + value, 0) / kept.length);
}
