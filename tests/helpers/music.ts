import type { DanceId } from '@/domain/dances';

/**
 * Música sintética para medir el detector. Los patrones y volúmenes se fijaron
 * antes de ver los resultados y no se ajustan para mejorar el acierto. No
 * reemplaza a una orquesta: sirve para comparar, no para prometer precisión.
 */
export interface MusicOptions {
  /** Pulsos por minuto; una función del tiempo permite derivas. */
  bpm: number | ((seconds: number) => number);
  seconds: number;
  sampleRate?: number;
  /** 0 a 1. Con 0 quedan solo armonía y melodía. */
  percussion?: number;
  /** Colchón de notas sostenidas, sin ataque marcado. */
  pad?: number;
  noise?: number;
  /** Desvío humano de cada golpe, en segundos (desvío estándar). */
  jitterSec?: number;
  /** Cuerdas de ataque lento en lugar de notas marcadas. */
  legato?: boolean;
  /** Compases iniciales sin percusión. */
  introBars?: number;
  seed?: number;
}

type Voice = 'kick' | 'snare' | 'hat' | 'click' | 'bass' | 'chord';
/** [pulso dentro del compás, instrumento, volumen] */
type Hit = [beat: number, voice: Voice, level: number];

const each = (beats: readonly number[], voice: Voice, level: number): Hit[] => beats.map((beat) => [beat, voice, level]);

export const PATTERNS: Record<DanceId, { beats: number; hits: Hit[] }> = {
  // Surdo en el 2, caja en semicorcheas.
  samba: {
    beats: 2,
    hits: [...each([0], 'kick', 0.5), ...each([1], 'kick', 0.9), ...each([0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75], 'hat', 0.3), ...each([0, 0.75, 1.5], 'snare', 0.3), ...each([0, 0.75, 1, 1.75], 'bass', 0.6)],
  },
  chaChaCha: {
    beats: 4,
    hits: [...each([0, 1, 2, 3], 'click', 0.5), ...each([0, 1, 1.5, 2, 3, 3.5], 'hat', 0.25), ...each([3, 3.5], 'kick', 0.7), ...each([1], 'snare', 0.4), ...each([0, 1.5, 3], 'bass', 0.6), ...each([0.5, 1.5, 2.5, 3.5], 'chord', 0.3)],
  },
  // Clave 3-2 repartida en un compás, bajo en 1, 2y y 4.
  rumba: {
    beats: 4,
    hits: [...each([0, 1.5, 3], 'click', 0.4), ...each([3, 3.5], 'kick', 0.6), ...each([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], 'hat', 0.2), ...each([0, 1.5, 3], 'bass', 0.6), ...each([0, 2], 'chord', 0.3)],
  },
  pasoDoble: {
    beats: 2,
    hits: [...each([0], 'kick', 0.9), ...each([1], 'kick', 0.6), ...each([0, 0.5, 0.75, 1, 1.5], 'snare', 0.35), ...each([0, 1], 'bass', 0.6), ...each([0.5, 1.5], 'chord', 0.35)],
  },
  // Swing: corcheas atresilladas y acento en 2 y 4.
  jive: {
    beats: 4,
    hits: [...each([0, 2], 'kick', 0.7), ...each([1, 3], 'snare', 0.8), ...each([0, 1, 1.667, 2, 3, 3.667], 'hat', 0.35), ...each([0, 1, 2, 3], 'bass', 0.6)],
  },
  slowWaltz: { beats: 3, hits: [...each([0], 'kick', 0.5), ...each([1, 2], 'hat', 0.25), ...each([0], 'bass', 0.8), ...each([1, 2], 'chord', 0.4)] },
  tango: {
    beats: 4,
    hits: [...each([0, 1, 2, 3], 'chord', 0.6), ...each([0, 2], 'bass', 0.8), ...each([3.5], 'snare', 0.5), ...each([0, 2], 'kick', 0.4)],
  },
  vienneseWaltz: { beats: 3, hits: [...each([0], 'kick', 0.6), ...each([0], 'bass', 0.8), ...each([1, 2], 'chord', 0.45), ...each([1, 2], 'snare', 0.15)] },
  slowFoxtrot: {
    beats: 4,
    hits: [...each([0, 2], 'bass', 0.7), ...each([0, 1, 1.667, 2, 3, 3.667], 'hat', 0.25), ...each([1, 3], 'snare', 0.2), ...each([0, 2], 'kick', 0.3), ...each([1, 3], 'chord', 0.3)],
  },
  quickstep: {
    beats: 4,
    hits: [...each([0, 2], 'kick', 0.7), ...each([1, 3], 'snare', 0.4), ...each([0, 1, 1.667, 2, 3, 3.667], 'hat', 0.3), ...each([0, 2], 'bass', 0.7), ...each([1, 3], 'chord', 0.35)],
  },
};

/** Generador reproducible (mulberry32). */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const CHORDS = [[220, 277.2, 329.6], [146.8, 185, 220], [164.8, 207.7, 246.9], [220, 261.6, 329.6]];
const SCALE = [440, 493.9, 554.4, 587.3, 659.3, 740, 830.6];

export function makeMusic(danceId: DanceId, options: MusicOptions): Float32Array<ArrayBuffer> {
  const { seconds, sampleRate = 22_050, percussion = 1, pad = 0.15, noise = 0.005, jitterSec = 0.006, introBars = 0, legato = false, seed = 1 } = options;
  const bpmAt = typeof options.bpm === 'function' ? options.bpm : () => options.bpm as number;
  const random = randomFrom(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const output = new Float32Array(Math.floor(seconds * sampleRate));

  const add = (at: number, length: number, sample: (time: number) => number) => {
    const start = Math.floor(at * sampleRate);
    const end = Math.min(output.length, start + Math.floor(length * sampleRate));
    for (let i = Math.max(0, start); i < end; i += 1) output[i]! += sample((i - start) / sampleRate);
  };
  const tone = (at: number, length: number, frequency: number, level: number, attack: number, decay: number) =>
    add(at, length, (time) => {
      const envelope = Math.min(1, time / attack) * Math.exp(-time / decay) * Math.min(1, (length - time) / 0.02);
      const phase = 2 * Math.PI * frequency * time;
      return level * envelope * (Math.sin(phase) + 0.3 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase));
    });
  const play = (at: number, voice: Voice, level: number, chord: readonly number[], beatSec: number) => {
    if (voice === 'kick') add(at, 0.2, (time) => percussion * level * 0.6 * Math.exp(-time / 0.05) * Math.sin(2 * Math.PI * (50 + 60 * Math.exp(-time / 0.02)) * time));
    if (voice === 'snare') add(at, 0.15, (time) => percussion * level * 0.35 * Math.exp(-time / 0.04) * (random() * 2 - 1));
    if (voice === 'hat') add(at, 0.05, (time) => percussion * level * 0.2 * Math.exp(-time / 0.012) * (random() * 2 - 1));
    if (voice === 'click') add(at, 0.06, (time) => percussion * level * 0.3 * Math.exp(-time / 0.015) * Math.sin(2 * Math.PI * 1800 * time));
    if (voice === 'bass') tone(at, beatSec * 0.9, chord[0]! / 2, level * 0.25, legato ? 0.09 : 0.012, legato ? 2 : 0.35);
    if (voice === 'chord') for (const frequency of chord) tone(at, beatSec * 0.6, frequency, level * 0.1, legato ? 0.09 : 0.01, legato ? 2 : 0.2);
  };

  const { beats, hits } = PATTERNS[danceId];
  let barStart = 0;
  for (let bar = 0; barStart < seconds; bar += 1) {
    const beatSec = 60 / bpmAt(barStart);
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length]!;
    for (const [beat, voice, level] of hits) {
      const drum = voice !== 'bass' && voice !== 'chord';
      if (drum && bar < introBars) continue;
      play(barStart + beat * beatSec + gauss() * jitterSec, voice, level * (0.85 + 0.3 * random()), chord, beatSec);
    }
    if (pad > 0) for (const frequency of chord) tone(barStart, beatSec * beats * 1.02, frequency * 2, pad * 0.12, beatSec * 0.6, 60);
    // Melodía: frases con notas de largo irregular, que a veces caen fuera del pulso.
    for (let at = 0; at < beats; ) {
      const length = [0.5, 1, 1, 1.5, 2][Math.floor(random() * 5)]!;
      if (random() < 0.8) tone(barStart + at * beatSec, length * beatSec, SCALE[Math.floor(random() * SCALE.length)]!, 0.1, 0.03, 0.8);
      at += length;
    }
    barStart += beatSec * beats;
  }
  let peak = 0;
  for (let i = 0; i < output.length; i += 1) {
    output[i]! += noise * (random() * 2 - 1);
    peak = Math.max(peak, Math.abs(output[i]!));
  }
  for (let i = 0; i < output.length; i += 1) output[i]! *= 0.8 / peak;
  return output;
}

export function makeNoise(seconds: number, sampleRate = 22_050, level = 0.3, seed = 7): Float32Array<ArrayBuffer> {
  const random = randomFrom(seed);
  return Float32Array.from({ length: Math.floor(seconds * sampleRate) }, () => level * (random() * 2 - 1));
}

/**
 * Acordes largos de senos puros, sin ritmo. Ojo: tres senos fijos producen un
 * batido regular (unas 5 veces por segundo), así que sí tiene una periodicidad.
 */
export function makeDrone(seconds: number, sampleRate = 22_050, seed = 3): Float32Array<ArrayBuffer> {
  const random = randomFrom(seed);
  const output = new Float32Array(Math.floor(seconds * sampleRate));
  for (let at = 0; at < seconds; ) {
    const length = 2.5 + random() * 5;
    const start = Math.floor(at * sampleRate);
    const frames = Math.floor((length + 1.5) * sampleRate);
    for (const frequency of CHORDS[Math.floor(random() * CHORDS.length)]!) {
      for (let i = 0; i < frames && start + i < output.length; i += 1) {
        output[start + i]! += 0.15 * Math.sin(Math.PI * (i / frames)) ** 2 * Math.sin((2 * Math.PI * frequency * i) / sampleRate);
      }
    }
    at += length;
  }
  return output;
}

/** Lo mismo con cinco voces por nota, cada una con su vibrato: sin batido regular. */
export function makeEnsembleDrone(seconds: number, sampleRate = 22_050, seed = 3): Float32Array<ArrayBuffer> {
  const random = randomFrom(seed);
  const output = new Float32Array(Math.floor(seconds * sampleRate));
  for (let at = 0; at < seconds; ) {
    const length = 2.5 + random() * 5;
    const start = Math.floor(at * sampleRate);
    const frames = Math.floor((length + 1.5) * sampleRate);
    for (const note of CHORDS[Math.floor(random() * CHORDS.length)]!) {
      for (let voice = 0; voice < 5; voice += 1) {
        const frequency = note * (1 + (random() - 0.5) * 0.012);
        const vibratoHz = 4.5 + random() * 2;
        const depth = 0.002 + random() * 0.004;
        let phase = random() * 2 * Math.PI;
        let vibrato = random() * 2 * Math.PI;
        for (let i = 0; i < frames && start + i < output.length; i += 1) {
          vibrato += (2 * Math.PI * vibratoHz) / sampleRate;
          phase += (2 * Math.PI * frequency * (1 + depth * Math.sin(vibrato))) / sampleRate;
          output[start + i]! += 0.04 * Math.sin(Math.PI * (i / frames)) ** 2 * (Math.sin(phase) + 0.4 * Math.sin(2 * phase));
        }
      }
    }
    at += length;
  }
  return output;
}
