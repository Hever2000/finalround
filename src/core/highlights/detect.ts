import { areValidMarks, type Highlight, type HighlightMarks } from '@/domain/highlights';
import { COARSE, FINE, extractFeatures, percentile, type Features, type Sensitivity } from './features';

/**
 * Fraseo de «España Cañí», el estándar de competencia: la primera sección ocupa
 * unos 87 pulsos, y entre golpe y golpe hay 70 y 86, más la pausa. En pulsos,
 * sirve para cualquier tempo.
 */
const FIRST_BEATS = 87;
const SECTION_BEATS = [71, 87] as const;
/** Cuánto puede apartarse cada sección: pausas más largas, un tempo que respira. */
const TOLERANCE_BEATS = 3;
/** La introducción cambia de una grabación a otra más que las secciones. */
const INTRO_SHORTER_BEATS = 16;
const INTRO_LONGER_BEATS = 24;

/** Pulsos por minuto en los que se busca: de 45 a 70 compases. */
const TEMPO_RANGE = { min: 90, max: 140 };

/** Lo mínimo que tiene que parecerse a un remate cada uno de los tres. */
const MIN_SALIENCE = 0.4;
/** Cuántas ternas así saldrían por azar: con cortes por todos lados, alguna siempre cae bien. */
const MAX_CHANCE = 0.0025;
const MIN_FIT = 0.3;
/** Sin un pulso claro no se puede contar el fraseo. */
const MIN_PULSE = 0.22;
/** Diferencia mínima con la mejor explicación distinta. */
const MIN_MARGIN = 0.06;

/** Una sección remata con una frase de ocho pulsos. */
const PHRASE_BEATS = 8;
const MAX_STOP_BEATS = 4;
/** Por debajo de esto, respecto del golpe, la resonancia ya no se oye como parte de él. */
const RING_DB = 30;
const MAX_RING_SEC = 3;
const MIN_ANALYSIS_SEC = 60;
/** Con esta caída, la música se cortó del todo. */
const FULL_DROP_DB = 15;
const EPSILON = 1e-10;

export interface Climax {
  frame: number;
  /** Fuerza del golpe, respecto de los ataques marcados de la canción. */
  strength: number;
  /** De 0 a 1: cuánto se parece a un remate. */
  salience: number;
  /** Cuadro en que vuelve la música. */
  resume: number;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const db = (power: number) => 10 * Math.log10(power + EPSILON);

class Sums {
  private readonly sums: Float64Array;
  constructor(values: Float32Array) {
    this.sums = new Float64Array(values.length + 1);
    for (let i = 0; i < values.length; i += 1) this.sums[i + 1] = this.sums[i]! + values[i]!;
  }
  mean(from: number, to: number): number {
    const start = Math.max(0, Math.round(from));
    const end = Math.min(this.sums.length - 1, Math.round(to));
    return end > start ? (this.sums[end]! - this.sums[start]!) / (end - start) : 0;
  }
}

/**
 * Largo de un pulso, en cuadros: la distancia a la que más se repiten los ataques.
 * `strength`: cuánto se repiten, de 0 a 1.
 */
export function findBeat({ onsets, frameSec }: Features): { frames: number; strength: number } {
  const mean = onsets.reduce((sum, value) => sum + value, 0) / onsets.length;
  const centered = onsets.map((value) => value - mean);
  const correlationAt = (lag: number) => {
    let sum = 0;
    for (let i = lag; i < centered.length; i += 1) sum += centered[i]! * centered[i - lag]!;
    return sum / (centered.length - lag);
  };
  // A cuatro pulsos la precisión es cuatro veces mayor que a uno.
  const from = Math.floor((4 * 60) / TEMPO_RANGE.max / frameSec);
  const to = Math.ceil((4 * 60) / TEMPO_RANGE.min / frameSec);
  let best = { lag: from, value: -Infinity };
  for (let lag = from; lag <= to; lag += 1) {
    const value = correlationAt(lag) + 0.5 * correlationAt(Math.round(lag / 4)) + 0.5 * correlationAt(Math.round(lag / 2));
    if (value > best.value) best = { lag, value };
  }
  return { frames: best.lag / 4, strength: Math.max(0, correlationAt(best.lag) / (correlationAt(0) || 1)) };
}

/**
 * Lugares donde la música remata y se corta. No alcanza con un silencio: tiene que
 * venir de un pasaje fuerte, terminar en un golpe y frenar el pulso.
 */
export function findClimaxes({ power, onsets }: Features, beat: number): Climax[] {
  const energy = new Sums(power);
  const loudness = Float32Array.from({ length: Math.floor(power.length / beat) }, (_, index) => energy.mean(index * beat, (index + 1) * beat));
  const typical = percentile(loudness, 0.5);
  const loud = percentile(loudness, 0.95);
  const span = Math.max(3, db(loud) - db(typical));
  const strong = percentile(onsets.filter((value, i) => isPeak(onsets, i, Math.round(beat / 5)) && value > 0), 0.75);

  const found: Climax[] = [];
  for (let frame = 0; frame < onsets.length; frame += 1) {
    if (onsets[frame]! < strong * 0.35 || !isPeak(onsets, frame, Math.round(beat / 5))) continue;
    const hit = db(energy.mean(frame, frame + beat * 0.2));
    // Dentro de la resonancia también se miden ataques, pero el volumen sigue bajando: no es música que vuelve.
    const ringing = (at: number) => {
      const level = db(energy.mean(at, at + beat * 0.2));
      return level < hit - FULL_DROP_DB && level < db(energy.mean(at - beat * 0.2, at));
    };
    let next = frame + Math.round(beat * 0.3);
    const limit = Math.min(onsets.length, frame + Math.round(beat * MAX_STOP_BEATS));
    while (next < limit && (onsets[next]! < strong * 0.45 || ringing(next))) next += 1;
    const stopBeats = (next - frame) / beat;
    if (stopBeats < 1.2) continue;
    // Tras un acorde sostenido, la vuelta se nota menos: alcanza con un ataque suave.
    for (let soft = frame + Math.round(beat * 1.2); soft < next; soft += 1) {
      if (onsets[soft]! >= strong * 0.25 && isPeak(onsets, soft, Math.round(beat / 5)) && !ringing(soft)) next = soft;
    }
    const stop = clamp((stopBeats - 0.8) / 1.2);
    const before = db(energy.mean(frame - 4 * beat, frame));
    const phrase = db(energy.mean(frame - PHRASE_BEATS * beat, frame));
    const after = db(energy.mean(next - beat * 0.5, next - beat * 0.05));
    const drop = clamp((Math.max(hit, before) - after) / FULL_DROP_DB);
    // Un corte después de un pasaje suave no es un remate, por largo que sea.
    const climax = clamp((Math.max(before, phrase) - db(typical)) / span + 0.5);
    // Un acorde sostenido (calderón) no cae, pero frena el pulso más tiempo.
    const held = clamp((stopBeats - 1.7) / 1.8);
    const salience = (0.4 * stop + 0.6 * Math.max(drop, held)) * (0.4 + 0.6 * climax);
    found.push({ frame, strength: onsets[frame]! / strong, salience, resume: next });
  }
  return keepLast(found, beat * 4);
}

function isPeak(values: Float32Array, at: number, radius: number): boolean {
  for (let i = Math.max(0, at - radius); i <= Math.min(values.length - 1, at + radius); i += 1) {
    if (values[i]! > values[at]! || (values[i] === values[at] && i < at)) return false;
  }
  return true;
}

/**
 * Un remate puede tener varios golpes separados: vale el último que siga siendo
 * claro. Uno mucho más débil es la resonancia del anterior.
 */
function keepLast(climaxes: readonly Climax[], distance: number): Climax[] {
  const groups: Climax[] = [];
  for (const climax of climaxes) {
    const last = groups.at(-1);
    if (!last || climax.frame - last.frame > distance) groups.push(climax);
    else if (climax.salience >= last.salience * 0.8 && climax.strength >= last.strength * 0.6) groups[groups.length - 1] = climax;
  }
  return groups;
}

interface Choice {
  climaxes: readonly [Climax, Climax, Climax];
  score: number;
}

/** Cuántos pulsos se aparta cada sección del fraseo conocido. */
function phrasingErrors([first, second, third]: Choice['climaxes'], beat: number): [number, number, number] {
  const intro = first.frame / beat - FIRST_BEATS;
  return [
    Math.max(0, -INTRO_SHORTER_BEATS - intro, intro - INTRO_LONGER_BEATS),
    Math.abs((second.frame - first.frame) / beat - SECTION_BEATS[0]),
    Math.abs((third.frame - second.frame) / beat - SECTION_BEATS[1]),
  ];
}

/** De 0 a 1. */
const phrasingFit = (errors: readonly number[]): number =>
  Math.exp(-errors.reduce((sum, error) => sum + error * error, 0) / (2 * TOLERANCE_BEATS ** 2));

const meanSalience = (climaxes: readonly Climax[]) => climaxes.reduce((sum, { salience }) => sum + salience, 0) / climaxes.length;

/**
 * Ternas tan buenas como esta que se esperarían si los cortes cayeran al azar
 * (criterio «a contrario»): lugares para el primero, por la probabilidad de que
 * haya otro corte igual de cerca de donde van el segundo y el tercero.
 */
function chanceOf({ climaxes }: Choice, all: readonly Climax[], beat: number, songBeats: number): number {
  const weakest = Math.min(...climaxes.map(({ salience }) => salience));
  const perBeat = all.filter(({ salience }) => salience >= weakest).length / songBeats;
  const [, second, third] = phrasingErrors(climaxes, beat);
  const near = (error: number) => Math.min(1, perBeat * 2 * Math.max(0.5, error));
  return perBeat * (INTRO_SHORTER_BEATS + INTRO_LONGER_BEATS) * near(second) * near(third);
}

/**
 * Los tres que mejor explican la estructura, no los tres cortes más marcados: a
 * segundos de un Highlight puede haber otro golpe más fuerte.
 */
function chooseThree(all: readonly Climax[], beat: number, songBeats: number): Choice['climaxes'] | null {
  const candidates = all.filter(({ salience }) => salience >= MIN_SALIENCE);
  const choices: Choice[] = [];
  for (const [i, first] of candidates.entries()) {
    for (const [j, second] of candidates.entries()) {
      for (const third of j > i ? candidates.slice(j + 1) : []) {
        const climaxes = [first, second, third] as const;
        const fit = phrasingFit(phrasingErrors(climaxes, beat));
        if (fit >= MIN_FIT) choices.push({ climaxes, score: (fit + meanSalience(climaxes)) / 2 });
      }
    }
  }
  const [best, second] = choices.toSorted((a, b) => b.score - a.score);
  if (!best || chanceOf(best, all, beat, songBeats) > MAX_CHANCE || (second && best.score - second.score < MIN_MARGIN)) return null;
  return best.climaxes;
}

/** Hasta que se apaga la resonancia o vuelve la música, lo que pase primero. */
function endOf({ frame, resume }: Climax, { power, frameSec }: Features, songFrames: number): number {
  const limit = Math.min(resume, songFrames, frame + Math.round(MAX_RING_SEC / frameSec));
  let peak = 0;
  for (let i = frame; i < Math.min(limit, frame + 15); i += 1) peak = Math.max(peak, power[i]!);
  const floor = peak * 10 ** (-RING_DB / 10);
  let last = frame + 1;
  for (let i = frame; i < limit; i += 1) if (power[i]! > floor) last = i + 1;
  return last;
}

/** Comienzo de la frase de remate: el ataque más marcado cerca de ocho pulsos antes. */
function startOf({ frame }: Climax, { onsets }: Features, beat: number): number {
  const center = frame - PHRASE_BEATS * beat;
  let best = Math.max(0, Math.round(center));
  for (let i = Math.max(0, Math.round(center - beat / 2)); i <= center + beat / 2; i += 1) if (onsets[i]! > onsets[best]!) best = i;
  return best;
}

export interface HighlightReport {
  climaxes: readonly Climax[];
  beatSec: number;
  /** Qué tan marcado es el pulso, de 0 a 1. */
  pulse: number;
  frameSec: number;
  marks: HighlightMarks | null;
}

export function inspectHighlights(samples: Float32Array, sampleRate: number, sensitivity: Sensitivity): HighlightReport {
  const features = extractFeatures(samples, sampleRate, MAX_STOP_BEATS, sensitivity);
  const { frameSec } = features;
  const { frames: beat, strength: pulse } = findBeat(features);
  const climaxes = findClimaxes(features, beat);
  const chosen = pulse < MIN_PULSE ? null : chooseThree(climaxes, beat, features.onsets.length / beat);
  const durationSec = samples.length / sampleRate;
  const songFrames = Math.floor(durationSec / frameSec);
  const marks: Highlight[] = (chosen ?? []).map((climax) => ({
    startSec: startOf(climax, features, beat) * frameSec,
    endSec: endOf(climax, features, songFrames) * frameSec,
  }));
  return { climaxes, beatSec: beat * frameSec, pulse, frameSec, marks: areValidMarks(marks, durationSec) ? marks : null };
}

/** Más separación que esta es otra respuesta, no una diferencia de medición. */
const SAME_SEC = 1;

/**
 * `null`: no hay certeza suficiente. Se escucha dos veces, con sensibilidades
 * distintas: una puede oír lo que a la otra se le escapa, pero si se contradicen
 * no se cree en ninguna.
 */
export function detectHighlights(samples: Float32Array, sampleRate: number): HighlightMarks | null {
  if (samples.length / sampleRate < MIN_ANALYSIS_SEC) return null;
  const [fine, coarse] = [FINE, COARSE].map((sensitivity) => inspectHighlights(samples, sampleRate, sensitivity).marks);
  if (!fine || !coarse) return fine ?? coarse ?? null;
  return fine.every(({ endSec }, index) => Math.abs(endSec - coarse[index]!.endSec) <= SAME_SEC) ? fine : null;
}
