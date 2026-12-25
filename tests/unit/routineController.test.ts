import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HtmlAudioEngine } from '@/core/audio/HtmlAudioEngine';
import type { PlayerStateSnapshot } from '@/core/db';
import { PracticeRecorder } from '@/core/practice/PracticeRecorder';
import { RenderError, type RenderRequest, type RenderedSimulation } from '@/core/render';
import { dayOf } from '@/domain/calendar';
import type { DanceId } from '@/domain/dances';
import { addFinal, createRoutine, setWarmup, toggleDance, type RoutinePlan } from '@/domain/routine';
import { createSetup, applyDurationToAll } from '@/domain/simulation';
import { buildTimeline } from '@/domain/timeline';
import type { Track } from '@/domain/track';
import type { Workout } from '@/domain/workout';
import { PlayerController } from '@/features/player/PlayerController';
import { RoutineController } from '@/features/routine/RoutineController';
import { FakeAudio } from '../helpers/FakeAudio';
import { makeTrack } from '../helpers/tracks';

const settle = async () => {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

const song = (id: string, danceId: DanceId | null) => makeTrack({ id, title: id, danceId, durationSec: 100 });
const base = applyDurationToAll(createSetup('latin'), 20);
const setup = { ...base, slots: base.slots.map((slot) => ({ ...slot, trackId: `f-${slot.danceId}` })) };
const tracks: Track[] = [
  song('calor', null),
  song('tango', 'tango'),
  ...setup.slots.map(({ danceId }) => song(`f-${danceId}`, danceId)),
];

const once = (title: string) => ({ title, plays: 1 });

/** Un solo baile ocupa todo el tiempo de baile; acá hacen falta duraciones cortas. */
const lasting = (current: RoutinePlan, durationSec: number): RoutinePlan => ({
  ...current,
  blocks: current.blocks.map((block) => (block.kind === 'dance' ? { ...block, durationSec } : block)),
});

/** Calentamiento 100 s, Tango 150 s (una entera y una cortada en 50) y una final de 140 s. */
const plan: RoutinePlan = [
  (p: RoutinePlan) => toggleDance(p, 'tango', tracks),
  (p: RoutinePlan) => addFinal(p, { setup, name: null }, tracks),
  (p: RoutinePlan) => setWarmup(p, { durationSec: 100, trackIds: ['calor'] }, tracks),
  (p: RoutinePlan) => lasting(p, 150),
].reduce((current, edit) => edit(current), createRoutine());

let audio: FakeAudio;
let engine: HtmlAudioEngine;
let player: PlayerController;
let controller: RoutineController;
let recorder: PracticeRecorder;
let clock: number;
let names: Map<string, string>;
let render: ReturnType<typeof vi.fn<(request: RenderRequest, signal: AbortSignal) => Promise<RenderedSimulation>>>;
let discard: ReturnType<typeof vi.fn<() => Promise<void>>>;
let keepAwake: ReturnType<typeof vi.fn<() => () => void>>;
let allowSleep: ReturnType<typeof vi.fn<() => void>>;
let saveWorkout: ReturnType<typeof vi.fn<(workout: Workout) => Promise<void>>>;
let getBlob: ReturnType<typeof vi.fn<(id: string) => Promise<Blob | null>>>;
let mediaActions: Map<string, (details: { seekTime?: number }) => void>;
let mediaSession: { metadata: { title: string } | null };

const state = () => controller.store.getState();
const sounding = () => names.get(audio.src);
const saved = () => saveWorkout.mock.lastCall?.[0];

/** Un Blob con nombre, para saber qué suena. */
const named = (name: string, seconds: number) => Object.assign(new Blob([name]), { label: name, seconds });

beforeEach(() => {
  clock = 1_000_000;
  names = new Map();
  audio = new FakeAudio();
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    const { label = '?', seconds = 100 } = blob as Partial<ReturnType<typeof named>>;
    const url = `blob:${names.size + 1}`;
    names.set(url, label);
    audio.durations.set(url, seconds);
    return url;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  mediaActions = new Map();
  mediaSession = { metadata: null };
  vi.stubGlobal('navigator', {
    mediaSession: Object.assign(mediaSession, {
      setActionHandler: (action: string, handler: never) => mediaActions.set(action, handler),
    }),
  });
  vi.stubGlobal('MediaMetadata', function MediaMetadata(init: object) {
    return { ...init };
  });
  engine = new HtmlAudioEngine(audio as unknown as HTMLAudioElement);
  player = new PlayerController({
    engine,
    getTrack: async (id) => makeTrack({ id, title: id }),
    getBlob: async (id) => named(`cola-${id}`, 100),
    getCover: async () => null,
    loadState: async (): Promise<PlayerStateSnapshot | null> => null,
    saveState: async () => undefined,
  });
  discard = vi.fn<() => Promise<void>>(async () => undefined);
  allowSleep = vi.fn<() => void>();
  keepAwake = vi.fn<() => () => void>(() => allowSleep);
  saveWorkout = vi.fn<(workout: Workout) => Promise<void>>(async () => undefined);
  getBlob = vi.fn<(id: string) => Promise<Blob | null>>(async (id) => named(id, 100));
  render = vi.fn<(request: RenderRequest, signal: AbortSignal) => Promise<RenderedSimulation>>(async ({ songs, restSec }) => {
    const timeline = buildTimeline(songs.map(({ playsSec }) => playsSec), restSec, 1);
    const blob = named(songs.length > 1 ? 'final' : `corte-${songs[0]!.trackId}`, timeline.totalFrames);
    return { blob, timeline, channels: 2, restSoundFailed: false, discard };
  });
  recorder = new PracticeRecorder({ engine, save: saveWorkout, createId: () => 'w', now: () => clock });
  controller = new RoutineController({
    engine,
    render,
    getBlob,
    recorder,
    describe: ({ song: { title }, resting }) => ({ title: resting ? 'Descanso' : title, artist: '', album: '', artwork: [] }),
    keepScreenAwake: keepAwake,
    random: () => 0,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function start(routinePlan = plan) {
  controller.start(routinePlan, 'Martes', tracks);
  await settle();
}

/** Suena un rato. */
function play(seconds: number) {
  clock += seconds * 1000;
  audio.advanceTo(audio.currentTime + seconds);
}

/** El archivo ya preparado no se puede abrir. */
function breakFile(name: string) {
  audio.behaviors.set([...names].findLast(([, label]) => label === name)![0], 'broken');
}

/** Suena hasta el final. El elemento siguiente ya tiene que estar cargado al volver. */
function playOut() {
  clock += (audio.duration - audio.currentTime) * 1000;
  audio.finish();
}

it('prepara solo los cortes y las finales, y habilita el audio dentro del toque', async () => {
  controller.start(plan, 'Martes', tracks);
  expect(audio.playCalls).toHaveLength(1);
  expect(state().phase).toBe('preparing');
  await settle();
  expect(render.mock.calls.map(([{ songs, fadeSec, restSec }]) => [songs.length, songs[0]!.durationSec, fadeSec, restSec])).toEqual([
    [1, 50, 5, 0],
    [5, 20, 5, 10],
  ]);
  expect(state()).toMatchObject({ phase: 'running', playing: true, name: 'Martes', progress: 1 });
  expect(sounding()).toBe('calor');
  expect(audio.playbackRate).toBe(1);
});

it('pasa sola por calentamiento, canción entera, corte y final, sin esperar nada', async () => {
  await start();
  getBlob.mockClear();
  const heard = [sounding()];
  for (let item = 0; item < 3; item += 1) {
    playOut();
    // Sin `await`: el cambio ocurre dentro de `ended`.
    heard.push(sounding());
    expect(audio.paused).toBe(false);
    await settle();
  }
  expect(heard).toEqual(['calor', 'tango', 'corte-tango', 'final']);
  expect(getBlob).not.toHaveBeenCalled();
  expect(mediaSession.metadata?.title).toBe('f-chaChaCha');
  play(25);
  expect(mediaSession.metadata?.title).toBe('Descanso');
  expect(discard).not.toHaveBeenCalled();

  playOut();
  expect(state()).toMatchObject({ phase: 'finished', playing: false });
  expect(discard).toHaveBeenCalledTimes(2);
  expect(engine.activeOwner).toBe('library');
});

it('pausa y reanuda en el mismo punto; en pausa la pantalla puede apagarse', async () => {
  await start();
  play(20);
  controller.toggle();
  expect(audio.paused).toBe(true);
  expect(allowSleep).toHaveBeenCalledOnce();
  clock += 600_000;
  controller.toggle();
  expect(state()).toMatchObject({ playing: true, itemIndex: 0, currentTime: 20 });
});

it('entre una actividad y otra la pantalla no se suelta', async () => {
  await start();
  for (let item = 0; item < 3; item += 1) {
    playOut();
    await settle();
  }
  expect(sounding()).toBe('final');
  expect(keepAwake).toHaveBeenCalledOnce();
  expect(allowSleep).not.toHaveBeenCalled();
  playOut();
  expect(allowSleep).toHaveBeenCalledOnce();
});

describe('bloques', () => {
  it('saltar va al comienzo del siguiente, y en el último termina', async () => {
    await start();
    controller.skipBlock();
    await settle();
    expect(sounding()).toBe('tango');
    // Salta el bloque entero, no solo la canción.
    mediaActions.get('nexttrack')!({});
    await settle();
    expect(sounding()).toBe('final');
    expect(audio.paused).toBe(false);
    controller.skipBlock();
    expect(state()).toMatchObject({ phase: 'finished', workout: { finals: 0, completed: false } });
  });

  it('en pausa, saltar no empieza a sonar', async () => {
    await start();
    controller.toggle();
    controller.skipBlock();
    await settle();
    expect(sounding()).toBe('tango');
    expect(audio.paused).toBe(true);
    controller.toggle();
    expect(state().playing).toBe(true);
  });

  it('"anterior" vuelve al comienzo del bloque', async () => {
    await start();
    playOut();
    await settle();
    playOut();
    await settle();
    expect(sounding()).toBe('corte-tango');
    mediaActions.get('previoustrack')!({});
    await settle();
    expect(sounding()).toBe('tango');
    play(10);
    mediaActions.get('previoustrack')!({});
    expect(audio.currentTime).toBe(0);
    expect(sounding()).toBe('tango');
  });
});

describe('historial', () => {
  it('completa: suma cada baile, los de la final también; sin descansos ni calentamiento', async () => {
    await start();
    for (let item = 0; item < 4; item += 1) {
      playOut();
      await settle();
    }
    const summary = {
      totalSec: 350, finals: 1, routineName: 'Martes', completed: true,
      dances: { tango: 150, chaChaCha: 20, samba: 20, rumba: 20, pasoDoble: 20, jive: 20 },
    };
    expect(state().workout).toEqual(summary);
    expect(saved()).toEqual({
      ...summary, id: 'w', startedAt: 1_000_000, day: dayOf(1_000_000), source: 'routine',
      songs: {
        calor: once('calor'),
        // Entera y después cortada: dos veces.
        tango: { title: 'tango', plays: 2 },
        ...Object.fromEntries(setup.slots.map(({ trackId }) => [trackId, once(trackId!)])),
      },
    });
  });

  it('no cuenta pausas ni lo que se saltea, tampoco moviendo la barra del sistema', async () => {
    await start();
    controller.skipBlock();
    await settle();
    play(30);
    controller.toggle();
    clock += 300_000;
    controller.toggle();
    mediaActions.get('seekto')!({ seekTime: 80 });
    play(10);
    controller.finish();
    const { totalSec, completed, finals } = state().workout!;
    expect(totalSec).toBeGreaterThanOrEqual(40);
    expect(totalSec).toBeLessThanOrEqual(41);
    expect({ completed, finals }).toEqual({ completed: false, finals: 0 });
    // También lo corto es práctica.
    expect(saved()).toMatchObject({ totalSec, completed: false });
  });

  it('cuenta lo que sonó con la página suspendida', async () => {
    await start();
    play(95);
    expect(saved()?.totalSec).toBe(95);
  });

  it('se va guardando mientras suena, y al ocultar la app', async () => {
    await start();
    for (let step = 0; step < 14; step += 1) play(1);
    expect(saveWorkout).not.toHaveBeenCalled();
    play(1);
    expect(saved()).toMatchObject({ id: 'w', totalSec: 15, completed: false });
    for (let step = 0; step < 5; step += 1) play(1);
    expect(saveWorkout).toHaveBeenCalledOnce();
    await recorder.save();
    expect(saved()).toMatchObject({ id: 'w', totalSec: 20 });
    controller.finish();
    expect(state()).toMatchObject({ phase: 'finished', workout: { totalSec: 20, completed: false } });
    expect(discard).toHaveBeenCalledTimes(2);
  });

  it('dos entrenamientos seguidos son dos registros, y entre uno y otro la biblioteca va aparte', async () => {
    let id = 0;
    recorder = new PracticeRecorder({ engine, save: saveWorkout, createId: () => `w${(id += 1)}`, now: () => clock });
    Object.assign(controller, { deps: { ...(controller as unknown as { deps: object }).deps, recorder } });
    await start();
    play(20);
    controller.finish();
    controller.dismiss();
    player.playTracks(['a']);
    await settle();
    play(30);
    await start();
    play(40);
    controller.finish();
    const rows = new Map(saveWorkout.mock.calls.map(([row]) => [row.id, row]));
    expect([...rows.values()].map(({ source, totalSec }) => [source, totalSec])).toEqual([['routine', 20], ['library', 30], ['routine', 40]]);
  });

  it('avisa si no se pudo guardar', async () => {
    await start();
    saveWorkout.mockRejectedValue(new Error('lleno'));
    play(70);
    controller.finish();
    await settle();
    expect(state()).toMatchObject({ phase: 'finished', saveFailed: true });
  });
});

describe('fallas', () => {
  it('una canción que no se puede abrir se saltea, y avisa', async () => {
    await start();
    breakFile('tango');
    playOut();
    await settle();
    expect(sounding()).toBe('corte-tango');
    expect(state()).toMatchObject({ phase: 'running', playing: true, skipped: { song: { title: 'tango' } } });
    controller.dismissSkipped();
    expect(state().skipped).toBeNull();
  });

  it('con una sola canción salteada la rutina cuenta como completa, y al terminar se dice cuál', async () => {
    await start();
    breakFile('tango');
    for (let item = 0; item < 3; item += 1) {
      playOut();
      await settle();
    }
    expect(state()).toMatchObject({ phase: 'finished', workout: { completed: true, finals: 1 }, unplayed: [{ song: { title: 'tango' } }] });
  });

  it('si no se pudo reproducir una actividad entera, no está completa', async () => {
    await start();
    for (let item = 0; item < 2; item += 1) {
      playOut();
      await settle();
    }
    breakFile('final');
    playOut();
    await settle();
    expect(state()).toMatchObject({ phase: 'finished', workout: { completed: false, finals: 0 }, unplayed: [{ kind: 'final' }] });
    expect(saved()).toMatchObject({ completed: false });
  });

  it('en pausa, saltar a un archivo que no se abre tampoco empieza a sonar', async () => {
    await start();
    controller.toggle();
    breakFile('tango');
    controller.skipBlock();
    await settle();
    expect(sounding()).toBe('corte-tango');
    expect(audio.paused).toBe(true);
    expect(state()).toMatchObject({ phase: 'running', playing: false });
  });

  it('si no se puede abrir nada, falla y devuelve el audio', async () => {
    const onlyTango = lasting(toggleDance(createRoutine(), 'tango', tracks), 100);
    vi.spyOn(audio, 'play').mockImplementation(() => Promise.reject(new DOMException('', 'NotSupportedError')));
    await start(onlyTango);
    expect(state()).toMatchObject({ phase: 'failed', failure: { kind: 'playback' } });
    expect(engine.activeOwner).toBe('library');
  });

  it('si falta un archivo o falla un render, no empieza y borra lo preparado', async () => {
    getBlob.mockResolvedValueOnce(null);
    await start();
    expect(state()).toMatchObject({ phase: 'failed', failure: { kind: 'missing', title: 'calor' } });
    controller.dismiss();
    render.mockImplementationOnce(render.getMockImplementation()!).mockRejectedValueOnce(new RenderError({ kind: 'space' }));
    await start();
    expect(state()).toMatchObject({ phase: 'failed', failure: { kind: 'space' } });
    expect(discard).toHaveBeenCalledOnce();
  });

  it('si el navegador rechaza el inicio, queda lista y espera un toque', async () => {
    audio.playError = new DOMException('', 'NotAllowedError');
    await start();
    expect(state().phase).toBe('ready');
    audio.playError = null;
    controller.toggle();
    expect(state()).toMatchObject({ phase: 'running', playing: true });
  });

  it('cancelar mientras prepara aborta y descarta lo que llegue tarde', async () => {
    const usual = render.getMockImplementation()!;
    const late = new EventTarget();
    render.mockImplementationOnce(async (request, signal) => {
      await new Promise((resolve) => late.addEventListener('done', resolve));
      return usual(request, signal);
    });
    await start();
    expect(state().phase).toBe('preparing');
    controller.cancel();
    expect(state().phase).toBe('idle');
    expect(render.mock.calls[0]![1].aborted).toBe(true);
    late.dispatchEvent(new Event('done'));
    await settle();
    expect(discard).toHaveBeenCalledOnce();
    expect(state().phase).toBe('idle');
    expect(saveWorkout).not.toHaveBeenCalled();
  });
});

describe('convivencia', () => {
  it('la cola de la biblioteca queda como estaba, en pausa', async () => {
    player.playTracks(['a', 'b']);
    await settle();
    audio.advanceTo(30);
    await start();
    expect(player.store.getState().status).toBe('paused');
    controller.finish();
    await settle();
    const { queue, status, currentTime } = player.store.getState();
    expect(queue.items.map(({ trackId }) => trackId)).toEqual(['a', 'b']);
    expect({ status, currentTime }).toEqual({ status: 'paused', currentTime: 30 });
    expect(sounding()).toBe('cola-a');
  });

  it('no empieza con una final suelta en curso, ni con problemas sin resolver', async () => {
    controller.start(createRoutine(), null, tracks);
    expect(state().phase).toBe('idle');
    const simulation = engine.acquire('simulation', {});
    await start();
    expect(state().phase).toBe('idle');
    expect(simulation.active).toBe(true);
  });

  it('suelta los archivos que ya no hacen falta', async () => {
    await start();
    // El primero, el que sigue (que también abre el bloque siguiente).
    expect(names.size).toBe(2);
    playOut();
    await settle();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
    // Quedan listos el corte y la final.
    expect([...names.values()]).toEqual(['calor', 'tango', 'corte-tango', 'final']);
  });
});
