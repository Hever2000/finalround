import type { LiveOutput } from '@/core/audio/live/types';

/** Doble de la salida en vivo: un reloj que avanza a mano y ningún sonido. */
export class FakeLiveOutput implements LiveOutput {
  onStopped: (() => void) | null = null;
  unlocked = false;
  unlockCalls = 0;
  loads: Blob[] = [];
  unloads = 0;
  discards = 0;
  /** Lo que tarda y cómo termina cada decodificación. */
  loading: Promise<boolean> = Promise.resolve(true);
  /** Si el contexto llega a avanzar. */
  starting: Promise<boolean> = Promise.resolve(true);
  sounding = false;
  rates: number[] = [];
  seeks: number[] = [];
  silences: boolean[] = [];
  volume = 1;
  now = 0;
  rate = 1;

  unlock(onUnlocked: () => void) {
    this.unlockCalls += 1;
    if (this.unlocked) return;
    this.unlocked = true;
    onUnlocked();
  }
  load(blob: Blob) {
    this.loads.push(blob);
    return this.loading;
  }
  unload() {
    this.unloads += 1;
  }
  start() {
    return this.starting;
  }
  play(position: number, rate: number) {
    this.sounding = true;
    this.now = position;
    this.rate = rate;
    return 0;
  }
  setRate(rate: number) {
    this.rate = rate;
    this.rates.push(rate);
  }
  seek(position: number) {
    this.seeks.push(position);
    this.now = position;
  }
  position() {
    return this.now;
  }
  setVolume(volume: number) {
    this.volume = volume;
  }
  silence(now: boolean) {
    this.sounding = false;
    this.silences.push(now);
  }
  discard() {
    this.discards += 1;
    this.unlocked = false;
  }
  advance(seconds: number) {
    this.now += seconds * this.rate;
  }
}
