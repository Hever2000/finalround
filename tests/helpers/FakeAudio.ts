/**
 * Doble del `<audio>`: reproduce el orden de eventos del navegador, sin sonido.
 * `behaviors` decide qué hace cada URL al cargarse.
 */
export class FakeAudio extends EventTarget {
  behaviors = new Map<string, 'broken'>();
  /** Las que no figuran duran 100 segundos. */
  durations = new Map<string, number>();
  playError: DOMException | null = null;
  playCalls: string[] = [];
  preload = '';
  volume = 1;
  defaultPlaybackRate = 1;
  muted = false;
  seeking = false;
  /** Cada escritura con el audio en marcha: en iOS todas producen un corte, también las repetidas. */
  rateWritesWhilePlaying: number[] = [];
  pitchWrites = 0;
  seeks = 0;
  loads = 0;
  private rate = 1;
  private pitch = false;
  paused = true;
  ended = false;
  error: { code: number } | null = null;
  readyState = 0;
  duration = Number.NaN;
  private position = 0;
  private url = '';

  get playbackRate() {
    return this.rate;
  }
  set playbackRate(value: number) {
    if (!this.paused) this.rateWritesWhilePlaying.push(value);
    this.rate = value;
  }
  get preservesPitch() {
    return this.pitch;
  }
  set preservesPitch(value: boolean) {
    this.pitchWrites += 1;
    this.pitch = value;
  }
  get src() {
    return this.url;
  }
  set src(url: string) {
    this.url = url;
    this.load();
  }
  get currentTime() {
    return this.position;
  }
  set currentTime(value: number) {
    this.seeks += 1;
    this.position = value;
    this.ended = false;
  }
  removeAttribute() {
    this.url = '';
  }
  load() {
    this.loads += 1;
    this.paused = true;
    this.ended = false;
    this.error = null;
    this.readyState = 0;
    this.position = 0;
    this.duration = Number.NaN;
    this.playbackRate = this.defaultPlaybackRate;
    const { url } = this;
    if (!url) return;
    queueMicrotask(() => {
      if (url !== this.url) return;
      if (this.behaviors.get(url) === 'broken') {
        this.error = { code: 4 };
        this.dispatchEvent(new Event('error'));
        return;
      }
      this.readyState = 4;
      this.duration = this.durations.get(url) ?? 100;
      this.dispatchEvent(new Event('loadedmetadata'));
    });
  }
  play(): Promise<void> {
    this.playCalls.push(this.url);
    if (this.playError) return Promise.reject(this.playError);
    this.paused = false;
    this.ended = false;
    this.dispatchEvent(new Event('play'));
    return this.behaviors.get(this.url) === 'broken'
      ? Promise.reject(new DOMException('', 'NotSupportedError'))
      : Promise.resolve();
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  advanceTo(seconds: number) {
    this.position = seconds;
    this.dispatchEvent(new Event('timeupdate'));
  }
  finish() {
    this.position = this.duration;
    this.ended = true;
    this.paused = true;
    // El navegador informa la última posición con `ended` ya puesto.
    this.dispatchEvent(new Event('timeupdate'));
    this.dispatchEvent(new Event('pause'));
    this.dispatchEvent(new Event('ended'));
  }
}
