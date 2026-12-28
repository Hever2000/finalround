import type { HeardSong, SoundContent, SoundSegment } from './soundContent';

/** Lo que el medidor da por comprobado. Los instantes son del reloj, en milisegundos. */
export interface MeterSink {
  /** Sonó `seconds` de tiempo real, entre `from` y `to`. */
  heard(song: HeardSong, seconds: number, from: number, to: number): void;
  /** Una reproducción: una vez por canción cargada, cuando ya se oyó lo suficiente. */
  played(song: HeardSong, at: number): void;
  finalDone(at: number): void;
}

/** Desde acá, haber puesto una canción cuenta como reproducirla. En una muy corta, la mitad. */
export const MIN_PLAY_SEC = 10;
/** Margen entre el reloj y la posición informada, por tramo sin interrupciones. */
const CLOCK_SLACK_SEC = 0.5;

/**
 * Mide cuánto sonó la música. No usa temporizadores: cuenta lo que avanzó la
 * posición del audio y, como mucho, lo que pasó en el reloj. Un salto adelanta
 * solo la posición; un corte, solo el reloj: ninguno de los dos suma. Si iOS
 * suspendió la página y la música siguió, al volver avanzaron los dos.
 *
 * Es tiempo real: una canción de 3 minutos a mitad de velocidad son 6.
 */
export class PlaybackMeter {
  private source: { readonly content: SoundContent | null } | null = null;
  private sounding = false;
  private rate = 1;
  private position = 0;
  private clock = 0;
  /** Comienzo del tramo sin pausas, saltos ni cambios de velocidad. */
  private anchor = { position: 0, clock: 0 };
  /** Ya contado de ese tramo. Comparar totales evita sumar el redondeo de cada aviso. */
  private counted = 0;
  /** Segundos de música oídos de cada tramo del archivo. */
  private readonly heard = new Map<number, number>();
  /** Instante en que se oyó lo último. */
  private heardAt: number | null = null;
  private readonly played = new Set<number>();
  /** Tramos que la persona adelantó. */
  private readonly skipped = new Set<number>();

  constructor(
    private readonly now: () => number,
    private readonly sink: MeterSink,
  ) {}

  /** Otro archivo. Empezar por la mitad es seguir una reproducción ya contada. */
  load(source: { readonly content: SoundContent | null }, startAt: number): void {
    this.source = source;
    this.reset();
    if (startAt >= MIN_PLAY_SEC) this.played.add(this.segmentAt(startAt));
    this.moveTo(startAt);
  }

  /** `sounding` y `rate` valen desde ahora; hasta acá, los anteriores. */
  update(position: number, sounding: boolean, rate: number): void {
    const now = this.now();
    if (this.sounding) this.count(position, now);
    const continues = this.sounding && sounding && rate === this.rate && position >= this.position && now >= this.clock;
    this.sounding = sounding;
    this.rate = rate;
    if (continues) {
      this.position = position;
      this.clock = now;
    } else this.moveTo(position);
  }

  /** Salto pedido por la persona. Llega después de un `update` con la posición anterior. */
  seek(to: number): void {
    const target = this.segmentAt(to);
    for (let index = this.segmentAt(this.position); index <= target; index += 1) this.skipped.add(index);
    this.moveTo(to);
  }

  /** Llegó al final. Lo que suene después, aunque sea lo mismo, es otra reproducción. */
  end(duration: number): void {
    this.update(duration, false, this.rate);
    if (this.source?.content?.isFinal && !this.missedDance) this.sink.finalDone(this.heardAt ?? this.now());
    this.reset();
  }

  unload(): void {
    this.source = null;
    this.reset();
  }

  private get segments(): readonly SoundSegment[] {
    return this.source?.content?.segments ?? [];
  }

  /** Se adelantó un baile sin haber oído al menos la mitad. */
  private get missedDance(): boolean {
    return this.segments.some(
      ({ song, startSec, endSec }, index) => song && this.skipped.has(index) && (this.heard.get(index) ?? 0) < (endSec - startSec) / 2,
    );
  }

  private reset(): void {
    this.sounding = false;
    this.heard.clear();
    this.heardAt = null;
    this.played.clear();
    this.skipped.clear();
  }

  private moveTo(position: number): void {
    const clock = this.now();
    this.position = position;
    this.clock = clock;
    this.anchor = { position, clock };
    this.counted = 0;
  }

  private count(position: number, now: number): void {
    const advanced = (position - this.anchor.position) / this.rate;
    const verified = Math.min(advanced, (now - this.anchor.clock) / 1000 + CLOCK_SLACK_SEC);
    const seconds = verified - this.counted;
    if (!(seconds > 0)) return;
    this.counted = verified;
    this.attribute(this.position, seconds, now);
  }

  /** Reparte lo que sonó entre las canciones del archivo. */
  private attribute(from: number, seconds: number, now: number): void {
    const { rate, clock, segments } = this;
    const length = seconds * rate;
    // Sonó seguido desde el último aviso: si la página estuvo congelada, `now` puede ser del día siguiente.
    const clockAt = (position: number) => Math.min(now, clock + ((position - from) / rate) * 1000);
    segments.forEach(({ song, startSec, endSec }, index) => {
      if (!song) return;
      // La duración informada de un MP3 puede quedarse corta: el último tramo no tiene fin.
      const start = Math.max(from, startSec);
      const end = Math.min(from + length, index === segments.length - 1 ? Infinity : endSec);
      if (end <= start) return;
      this.sink.heard(song, (end - start) / rate, clockAt(start), clockAt(end));
      const total = (this.heard.get(index) ?? 0) + end - start;
      this.heard.set(index, total);
      this.heardAt = clockAt(end);
      const enough = Math.min(MIN_PLAY_SEC, (endSec - startSec) / 2 || MIN_PLAY_SEC);
      if (total < enough || this.played.has(index)) return;
      this.played.add(index);
      this.sink.played(song, clockAt(end));
    });
  }

  private segmentAt(position: number): number {
    const index = this.segments.findIndex(({ endSec }) => position < endSec);
    return index === -1 ? Math.max(0, this.segments.length - 1) : index;
  }
}
