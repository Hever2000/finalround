export const MIN_RATE = 0.5;
export const MAX_RATE = 1.5;
/** Quietud que da por elegida una velocidad, si el control no se soltó antes. */
export const RATE_SETTLE_MS = 300;

/** Dentro de los límites y con dos decimales, como se muestra. */
export const toRate = (rate: number): number => Math.round(Math.max(MIN_RATE, Math.min(MAX_RATE, rate)) * 100) / 100;
