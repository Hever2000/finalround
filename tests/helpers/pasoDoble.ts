/**
 * Paso Doble sintético con la forma de «España Cañí»: tres secciones que rematan
 * en un golpe y un corte. Trae a propósito lo que confunde a un detector: cortes
 * menores, pasajes suaves, silencios que no son un remate, y remates sin silencio.
 */
export interface PasoOptions {
  seed?: number;
  /** Pulsos por minuto. */
  bpm?: number;
  /** Frases de cada sección, en pulsos. La última termina en el golpe. */
  sections?: readonly (readonly number[])[];
  /** Pulsos entre el golpe y la sección siguiente. */
  gapBeats?: number;
  /** Segundos que tarda en apagarse el golpe (a -60 dB). */
  ringSec?: number;
  /** El golpe se sostiene como un calderón: no hay silencio. */
  heldLevel?: number;
  /** Castañuelas o redoble durante la pausa, de 0 a 1. */
  castanets?: number;
  /** Cortes de un pulso entre frases, de 0 a 1: la probabilidad de cada uno. */
  minorBreaks?: number;
  /** Silencio total de un par de pulsos en un pasaje suave, sin remate. */
  quietStop?: boolean;
  /** Cuánto se frena el tempo en los cuatro pulsos antes del golpe. */
  ritardando?: number;
  /** Deriva lenta del tempo. */
  drift?: number;
  noise?: number;
  leadSec?: number;
  /** Lo que sigue al tercer Highlight, en pulsos. */
  codaBeats?: number;
  sampleRate?: number;
}

export const PASO_SECTIONS = [
  [8, 8, 8, 8, 4, 8, 8, 8, 8, 8, 8, 3],
  [8, 10, 8, 6, 8, 8, 8, 8, 5],
  [8, 8, 8, 8, 8, 8, 8, 8, 8, 5, 8],
] as const;

export interface PasoTruth {
  /** Instante del golpe final. */
  hitSec: number;
  /** Vuelve la música, o termina la canción. */
  resumeSec: number;
}

const CHORDS = [
  [220, 261.6, 329.6], [207.7, 246.9, 329.6], [174.6, 220, 261.6], [164.8, 207.7, 246.9],
];

/** Un ciclo de un timbre de bronces. */
const WAVE = Float32Array.from({ length: 2048 }, (_, i) => {
  const phase = (2 * Math.PI * i) / 2048;
  return Math.sin(phase) + 0.6 * Math.sin(2 * phase) + 0.4 * Math.sin(3 * phase) + 0.25 * Math.sin(5 * phase);
});

export function makePasoDoble({
  seed = 1, bpm = 120, sections = PASO_SECTIONS, gapBeats = 2, ringSec = 0.9, heldLevel = 0, castanets = 0, minorBreaks = 0.3,
  quietStop = false, ritardando = 0, drift = 0, noise = 0.002, leadSec = 0.4, codaBeats = 24, sampleRate = 22_050,
}: PasoOptions = {}): { samples: Float32Array<ArrayBuffer>; truth: PasoTruth[] } {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const beats = sections.flat().reduce((sum, length) => sum + length, 0) + sections.length * gapBeats + codaBeats;
  const output = new Float32Array(Math.ceil((leadSec + beats * (60 / bpm) * (1 + Math.abs(drift)) + 12) * sampleRate));
  const decay = 6.9 / ringSec;
  /** Las envolventes se multiplican muestra a muestra: calcular cada exponencial haría lentas las pruebas. */
  const brass = (at: number, frequency: number, level: number, length: number) => {
    const start = Math.round(at * sampleRate);
    const held = length * sampleRate;
    const end = Math.min(output.length - start, Math.floor((length + ringSec) * sampleRate));
    const step = (frequency * WAVE.length) / sampleRate;
    const fall = Math.exp(-decay / sampleRate);
    let gain = 0.4 * level;
    for (let i = 0; i < end; i += 1) {
      if (i >= held) gain *= fall;
      output[start + i]! += gain * Math.min(1, i / (0.015 * sampleRate)) * WAVE[Math.floor(i * step) % WAVE.length]!;
    }
  };
  const strike = (at: number, level: number, tau: number, tone: number, noisy: number) => {
    const start = Math.round(at * sampleRate);
    const end = Math.min(output.length - start, Math.floor(tau * 7 * sampleRate));
    const fall = Math.exp(-1 / (tau * sampleRate));
    let gain = level;
    for (let i = 0; i < end; i += 1) {
      const body = tone > 0 ? Math.sin((2 * Math.PI * tone * i) / sampleRate) : 0;
      output[start + i]! += gain * ((1 - noisy) * body + noisy * (random() * 2 - 1));
      gain *= fall;
    }
  };
  const drum = (at: number, level: number, tau: number, tone: number) => strike(at, level, tau, tone, 0.4);
  const cymbal = (at: number, level: number) => strike(at, level, 1.5 / decay, 0, 1);

  const truth: PasoTruth[] = [];
  let now = leadSec;
  let played = 0;
  const beatSec = () => (60 / bpm) * (1 + drift * Math.sin((2 * Math.PI * played) / 180));

  /** Un pulso de música, con corcheas y melodía. */
  const playBeat = (index: number, level: number, chord: readonly number[], length: number) => {
    drum(now, level * (index % 2 === 0 ? 0.55 : 0.4) * (0.85 + 0.3 * random()), 0.05, index % 2 === 0 ? 70 : 180);
    if (random() < 0.7) drum(now + length / 2, level * 0.22, 0.025, 260);
    brass(now, chord[0]! / 2, level * 0.3, length * 0.5);
    for (const frequency of chord) brass(now + (index % 2) * 0.004, frequency, level * 0.12, length * 0.4);
    const notes = [1, 2, 3][Math.floor(random() * 3)]!;
    for (let note = 0; note < notes; note += 1) {
      brass(now + (note * length) / notes, chord[Math.floor(random() * 3)]! * (random() < 0.5 ? 2 : 4), level * 0.22, (length / notes) * 0.8);
    }
  };

  sections.forEach((phrases, section) => {
    const quietPhrase = quietStop ? 2 + Math.floor(random() * 3) : -1;
    const levels = phrases.map(() => 0.35 + 0.4 * random());
    phrases.forEach((length, phrase) => {
      const last = phrase === phrases.length - 1;
      const closing = phrase >= phrases.length - 2;
      const chord = CHORDS[Math.floor(random() * CHORDS.length)]!;
      const broken = !closing && random() < minorBreaks;
      for (let beat = 0; beat < length; beat += 1) {
        const slow = last && beat >= length - 4 ? 1 + ritardando : 1;
        const step = beatSec() * slow;
        const stopped = (broken && beat === length - 1) || (phrase === quietPhrase && beat >= length - 2);
        // El golpe va justo después del último pulso de la frase.
        if (!stopped) playBeat(beat, closing ? 0.75 + 0.25 * random() : phrase === quietPhrase ? 0.25 : levels[phrase]!, chord, step);
        now += step;
        played += 1;
      }
    });
    const hitSec = now;
    const gap = gapBeats * beatSec();
    drum(now, 1, 0.09, 60);
    cymbal(now, 0.35);
    for (const frequency of [110, 220, 277.2, 329.6, 440, 659.2]) brass(now, frequency, 0.25, heldLevel > 0 ? gap * 0.9 : 0.12);
    if (castanets > 0) for (let at = 0.3; at < gap - 0.05; at += 0.09) drum(now + at, castanets * 0.12, 0.008, 1900);
    now += gap;
    truth.push({ hitSec, resumeSec: now });
    if (section === sections.length - 1) {
      for (let beat = 0; beat < codaBeats; beat += 1) {
        playBeat(beat, 0.5, CHORDS[0]!, beatSec());
        now += beatSec();
        played += 1;
      }
    }
  });
  const last = truth.at(-1)!;
  if (codaBeats === 0) last.resumeSec = last.hitSec + ringSec * 1.2;
  const samples = output.slice(0, Math.ceil((codaBeats > 0 ? now + ringSec : last.resumeSec) * sampleRate));
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    samples[i]! += noise * (random() * 2 - 1);
    peak = Math.max(peak, Math.abs(samples[i]!));
  }
  for (let i = 0; i < samples.length; i += 1) samples[i]! *= 0.8 / peak;
  return { samples, truth };
}
