import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HtmlAudioEngine } from '@/core/audio/HtmlAudioEngine';
import type { PlayerStateSnapshot } from '@/core/db';
import { PracticeRecorder } from '@/core/practice/PracticeRecorder';
import { RenderError, type RenderRequest, type RenderedSimulation } from '@/core/render';
import { countUse } from '@/core/usage';
import { dayOf } from '@/domain/calendar';
import type { DanceId } from '@/domain/dances';
import type { PlaylistOrigin } from '@/domain/folder';
import { addFinal, createRoutine, setWarmup, toggleDance, togglePlaylist, type RoutinePlan } from '@/domain/routine';
import { RATE_SETTLE_MS } from '@/domain/playbackRate';
import { createSetup, applyDurationToAll } from '@/domain/simulation';
import { buildTimeline } from '@/domain/timeline';
import type { Track } from '@/domain/track';
import type { Workout } from '@/domain/workout';
import { PlayerController } from '@/features/player/PlayerController';
import { RoutineController } from '@/features/routine/RoutineController';
import { FakeAudio } from '../helpers/FakeAudio';
import { makeTrack, withMarks } from '../helpers/tracks';

vi.mock('@/core/usage', async (original) => ({ ...(await original<typeof import('@/core/usage')>()), countUse: vi.fn() }));

const settle = async () => {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

const song = (id: string, danceId: DanceId | null) => makeTrack({ id, title: id, danceId, durationSec: 100 });
const base = applyDurationToAll(createSetup('latin'), 20);
const setup = { ...base, slots: base.slots.map((slot) => ({ ...slot, trackId: `f-${slot.danceId}` })) };
const tracks: Track[] = [
  song('calor', null),
  song('tango', 'tango'),
  // El 2.º Highlight termina a los 15 s: con el fade, 20 como los demás.
  ...setup.slots.map(({ danceId }) => (danceId === 'pasoDoble' ? withMarks(song(`f-${danceId}`, danceId), 15) : song(`f-${danceId}`, danceId))),
];

const once = (title: string) => ({ title, plays: 1 });

/** Un solo baile ocupa todo el tiempo de baile; acá hacen falta duraciones cortas. */
const lasting = (current: RoutinePlan, durationSec: number): RoutinePlan => ({
  ...current,
  blocks: current.blocks.map((block) => (block.kind === 'dance' || block.kind === 'playlist' ? { ...block, durationSec } : block)),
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
    getOrigin: async () => undefined,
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
    now: () => clock,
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
  audio.advanceTo(audio.currentTime + seconds * audio.playbackRate);
}

/** El archivo ya preparado no se puede abrir. */
function breakFile(name: string) {
  audio.behaviors.set([...names].findLast(([, label]) => label === name)![0], 'broken');
}

/** Suena hasta el final. El elemento siguiente ya tiene que estar cargado al volver. */
function playOut() {
  clock += ((audio.duration - audio.currentTime) / audio.playbackRate) * 1000;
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

it('pausa y reanuda la música en el mismo punto, con la pantalla encendida', async () => {
  await start();
  play(20);
  controller.toggle();
  expect(audio.paused).toBe(true);
  expect(allowSleep).not.toHaveBeenCalled();
  clock += 30_000;
  controller.toggle();
  expect(state()).toMatchObject({ playing: true, itemIndex: 0, currentTime: 20, blockElapsedSec: 50 });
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

/** Dos ritmos con tres canciones de 100 s cada uno. */
const danceTracks = (['samba', 'chaChaCha'] as const).flatMap((id) => [1, 2, 3].map((n) => song(`${id}-${n}`, id)));
const twoDances = (seconds: number): RoutinePlan =>
  lasting(toggleDance(toggleDance(createRoutine(), 'samba', danceTracks), 'chaChaCha', danceTracks), seconds);
const startDances = async (seconds: number) => {
  controller.start(twoDances(seconds), null, danceTracks);
  await settle();
};
/** Música programada desde lo que suena hasta el final de la actividad. */
const musicLeft = () => {
  const { run, itemIndex, currentTime } = state();
  const block = run.items[itemIndex]!.block;
  return run.items.slice(itemIndex).reduce((sum, item) => sum + (item.block === block ? item.seconds : 0), 0) - currentTime;
};
const left = () => state().run.blockSec[state().run.items[state().itemIndex]!.block]! - state().blockElapsedSec;
const current = () => state().run.items[state().itemIndex]!;

describe('el tiempo sigue aunque la música no', () => {
  it('en pausa corre, y al reanudar la música vuelve a terminar justo', async () => {
    await startDances(300);
    play(20);
    controller.toggle();
    clock += 60_000;
    controller.toggle();
    await settle();
    expect(left()).toBe(220);
    expect(musicLeft()).toBeCloseTo(220);
    for (let songs = 0; current().block === 0; songs += 1) {
      expect(songs).toBeLessThan(5);
      playOut();
      await settle();
    }
    expect(clock).toBe(1_000_000 + 300_000);
    expect(state().run.blockSec).toEqual([300, 300]);
  });

  it('si el tiempo se cumple en pausa, lo que sigue empieza solo y con música', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      await startDances(100);
      play(20);
      controller.toggle();
      clock += 79_000;
      vi.advanceTimersByTime(500);
      expect(state()).toMatchObject({ playing: false, itemIndex: 0, blockElapsedSec: 99 });
      clock += 2000;
      vi.advanceTimersByTime(500);
      expect(sounding()).toMatch(/^chaChaCha/);
      expect(state()).toMatchObject({ playing: true, blockElapsedSec: 0 });
      controller.finish();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('si la app estuvo suspendida, el toque de reanudar arranca lo que sigue', async () => {
    await startDances(100);
    controller.toggle();
    clock += 600_000;
    controller.toggle();
    expect(current().block).toBe(1);
    expect(state()).toMatchObject({ playing: true, blockElapsedSec: 0 });
  });

  it('si la canción ya no entra, pasa cerca del final a la que termina con fade', async () => {
    await startDances(100);
    play(20);
    controller.toggle();
    clock += 40_000;
    controller.toggle();
    await settle();
    // Quedan 40 s: la canción termina en 60.
    expect(render.mock.lastCall![0].songs[0]!.playsSec).toBe(60);
    const before = sounding();
    expect(before).not.toMatch(/^corte/);
    play(33);
    expect(sounding()).toBe(`corte-${before}`);
    await settle();
    expect(state()).toMatchObject({ playing: true, currentTime: 53 });
    playOut();
    await settle();
    expect(current().block).toBe(1);
    expect(clock).toBe(1_000_000 + 100_000);
  });

  it('sin poder grabar el fade, corta igual al cumplirse el tiempo', async () => {
    await startDances(100);
    render.mockRejectedValue(new RenderError({ kind: 'space' }));
    controller.toggle();
    clock += 40_000;
    controller.toggle();
    await settle();
    play(59);
    expect(current().block).toBe(0);
    play(1);
    expect(current().block).toBe(1);
    expect(state()).toMatchObject({ phase: 'running', playing: true });
  });

  it('un archivo más largo que lo anotado al importar no estira la actividad: termina con fade', async () => {
    getBlob.mockImplementation(async (id) => named(id, 160));
    await startDances(100);
    const before = sounding();
    play(1);
    await settle();
    expect(render.mock.lastCall![0].songs[0]!.playsSec).toBe(100);
    play(92);
    expect(sounding()).toBe(`corte-${before}`);
    await settle();
    playOut();
    await settle();
    expect(current().block).toBe(1);
    expect(clock).toBe(1_000_000 + 100_000);
  });

  it('si el tiempo se cumplió con la app suspendida, termina sin buscar archivos ya soltados', async () => {
    const createSource = vi.spyOn(engine, 'createSource');
    controller.start(lasting(toggleDance(createRoutine(), 'samba', danceTracks), 300), null, danceTracks);
    await settle();
    clock += 3_600_000;
    audio.finish();
    expect(state().phase).toBe('finished');
    expect(createSource.mock.calls.every(([blob]) => blob instanceof Blob)).toBe(true);
  });

  it('en una final la pausa frena todo', async () => {
    await start(plan);
    controller.skipBlock();
    controller.skipBlock();
    await settle();
    expect(sounding()).toBe('final');
    play(10);
    controller.toggle();
    expect(allowSleep).toHaveBeenCalledOnce();
    clock += 600_000;
    controller.toggle();
    expect(state()).toMatchObject({ playing: true, currentTime: 10 });
    expect(sounding()).toBe('final');
  });
});

const speed = async (rate: number) => {
  controller.setRate(rate);
  controller.commitRate();
  await settle();
};

describe('velocidad', () => {
  it.each([1.25, 0.8])('a %f el ritmo dura lo mismo y la música se ajusta', async (rate) => {
    await startDances(300);
    play(20);
    await speed(rate);
    expect(audio.playbackRate).toBe(rate);
    expect(left()).toBe(280);
    expect(musicLeft() / rate).toBeCloseTo(280);
    for (let songs = 0; current().block === 0; songs += 1) {
      expect(songs).toBeLessThan(6);
      expect(audio.playbackRate).toBe(rate);
      playOut();
      await settle();
    }
    expect(clock).toBeCloseTo(1_000_000 + 300_000, -1);
    // El próximo ritmo empieza normal.
    expect(state().rate).toBe(1);
    expect(audio.playbackRate).toBe(1);
  });

  it('un arrastre se aplica una vez, y no toca las finales', async () => {
    await start();
    for (const rate of [1.1, 1.2, 1.3]) controller.setRate(rate);
    expect(audio.playbackRate).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, RATE_SETTLE_MS + 60));
    expect(audio.rateWritesWhilePlaying).toEqual([1.3]);
    controller.skipBlock();
    controller.skipBlock();
    controller.setRate(1.4);
    controller.commitRate();
    expect(state().rate).toBe(1);
    expect(audio.playbackRate).toBe(1);
  });
});

const heardId = () => {
  const item = current();
  return item.kind === 'song' ? item.song.trackId : null;
};

describe('cambiar de canción', () => {
  it('al azar pone otra del mismo ritmo, sin repetir hasta agotarlas, y el ritmo dura lo mismo', async () => {
    await startDances(300);
    const heard = [heardId()];
    for (let change = 0; change < 2; change += 1) {
      play(10);
      await controller.changeSong(danceTracks);
      heard.push(heardId());
    }
    await settle();
    expect(new Set(heard)).toEqual(new Set(['samba-1', 'samba-2', 'samba-3']));
    expect(sounding()).toBe(heard[2]);
    expect(state()).toMatchObject({ playing: true, currentTime: 0 });
    expect(musicLeft()).toBeCloseTo(280);
    for (let songs = 0; current().block === 0; songs += 1) {
      expect(songs).toBeLessThan(6);
      playOut();
      await settle();
    }
    expect(clock).toBe(1_000_000 + 300_000);
  });

  it('a mano pone la elegida, aunque se haya importado recién; si ya iba a sonar, se adelanta', async () => {
    await startDances(300);
    await controller.changeSong([...danceTracks, song('nueva', 'samba')], 'nueva');
    await settle();
    expect(sounding()).toBe('nueva');
    const next = state().run.items[state().itemIndex + 1]!;
    const id = next.kind === 'song' ? next.song.trackId : '';
    await controller.changeSong(danceTracks, id);
    expect(sounding()).toBe(id);
    expect(musicLeft()).toBeLessThanOrEqual(300);
    await settle();
    expect(musicLeft()).toBeCloseTo(300);
  });

  it('en pausa cambia y sigue en pausa', async () => {
    await startDances(300);
    controller.toggle();
    await controller.changeSong(danceTracks);
    expect(heardId()).not.toBe('samba-1');
    expect(audio.paused).toBe(true);
    controller.toggle();
    expect(state()).toMatchObject({ playing: true, currentTime: 0 });
  });

  it('conserva la velocidad, y una canción más larga que el tiempo termina con fade', async () => {
    await startDances(100);
    await speed(1.25);
    play(60);
    await controller.changeSong(danceTracks);
    await settle();
    expect(audio.playbackRate).toBe(1.25);
    // Quedan 40 s a 1,25: 50 de música.
    expect(render.mock.lastCall![0].songs[0]!.playsSec).toBe(50);
  });

  it('si la elegida no se puede leer, avisa y la actual sigue; al azar prueba con otra', async () => {
    await startDances(100);
    const before = sounding();
    const others = ['samba-1', 'samba-2', 'samba-3'].filter((id) => id !== heardId());
    getBlob.mockImplementation(async (id) => (id === others[0] ? null : named(id, 100)));
    await controller.changeSong(danceTracks, others[0]);
    expect(sounding()).toBe(before);
    expect(state()).toMatchObject({ playing: true, skipped: { song: { trackId: others[0] } } });
    await controller.changeSong(danceTracks);
    expect(sounding()).toBe(others[1]);
    expect(state().skipped).toBeNull();
  });

  it('si el ritmo cambió mientras se leía, o es una final, no hace nada', async () => {
    await startDances(100);
    const change = controller.changeSong(danceTracks);
    controller.skipBlock();
    await change;
    expect(sounding()).toMatch(/^chaChaCha/);
    controller.finish();
    controller.dismiss();
    await start();
    controller.skipBlock();
    controller.skipBlock();
    await controller.changeSong(tracks);
    expect(sounding()).toBe('final');
  });

  it('sin otra canción, sigue la que está', async () => {
    await start();
    play(10);
    await controller.changeSong(tracks);
    expect(sounding()).toBe('calor');
    expect(audio.currentTime).toBe(10);
  });
});

describe('tiempo de lo salteado', () => {
  it('se suma al próximo ritmo, que empieza en el acto y tiene canciones para llenarlo', async () => {
    await startDances(300);
    play(60);
    controller.skipBlock();
    expect(sounding()).toMatch(/^chaChaCha/);
    expect(audio.paused).toBe(false);
    expect(state().run.blockSec).toEqual([60, 540]);
    await settle();
    expect(musicLeft()).toBeCloseTo(540);
    for (let songs = 0; state().phase === 'running'; songs += 1) {
      expect(songs).toBeLessThan(8);
      playOut();
      await settle();
    }
    expect(state().phase).toBe('finished');
    expect(clock).toBe(1_000_000 + 600_000);
    expect(state().workout).toMatchObject({ totalSec: 600, completed: false });
  });

  it('una canción que estaba cortada suena entera si ahora entra', async () => {
    await startDances(60);
    controller.skipBlock();
    expect(sounding()).toMatch(/^chaChaCha/);
    expect(state().run.blockSec).toEqual([0, 120]);
    await settle();
    expect(musicLeft()).toBeCloseTo(120);
  });

  it('en pausa también cuenta lo que ya pasó', async () => {
    await startDances(300);
    controller.toggle();
    clock += 100_000;
    controller.skipBlock();
    expect(state().run.blockSec).toEqual([100, 500]);
    expect(audio.paused).toBe(true);
  });

  it('saltar o volver mientras se prepara la canción que sigue no deja la música en pausa', async () => {
    // Duran menos que lo anotado: al terminar la primera falta música, y grabarla no termina nunca.
    getBlob.mockImplementation(async (id) => named(id, 60));
    await startDances(100);
    render.mockImplementation(() => new Promise(() => undefined));
    const first = sounding();
    playOut();
    expect(audio.paused).toBe(true);
    controller.restartBlock();
    expect(sounding()).toBe(first);
    expect(state()).toMatchObject({ playing: true, blockElapsedSec: 0 });
    await settle();
    playOut();
    expect(audio.paused).toBe(true);
    controller.skipBlock();
    expect(sounding()).toMatch(/^chaChaCha/);
    expect(audio.paused).toBe(false);
  });

  it('reproducir mientras se prepara la canción que sigue no repite la que terminó', async () => {
    getBlob.mockImplementation(async (id) => named(id, 60));
    await startDances(100);
    const prepare = render.getMockImplementation()!;
    const pending: (() => void)[] = [];
    render.mockImplementation(async (request, signal) => {
      await new Promise<void>((resolve) => void pending.push(resolve));
      return prepare(request, signal);
    });
    playOut();
    await settle();
    const { length } = audio.playCalls;
    controller.toggle();
    expect(audio.playCalls).toHaveLength(length);
    pending.forEach((resolve) => resolve());
    await settle();
    expect(state()).toMatchObject({ playing: true, itemIndex: 1 });
    expect(current().block).toBe(0);
  });

  it('una canción borrada mientras tanto no lo frena', async () => {
    await startDances(100);
    const opening = state().run.items.find(({ block }) => block === 1)!;
    const used = opening.kind === 'song' ? opening.song.trackId : '';
    const gone = danceTracks.find(({ id, danceId }) => danceId === 'chaChaCha' && id !== used)!.id;
    getBlob.mockImplementation(async (id) => (id === gone ? null : named(id, 100)));
    controller.skipBlock();
    await settle();
    expect(musicLeft()).toBeCloseTo(200);
    expect(state().run.items.some((item) => item.kind === 'song' && item.block === 1 && item.song.trackId === gone)).toBe(false);
  });

  it('borra todas las grabaciones al terminar, también las de los reajustes', async () => {
    await startDances(250);
    for (const rate of [1.2, 0.7, 1.4]) await speed(rate);
    controller.skipBlock();
    controller.finish();
    await settle();
    const made = await Promise.allSettled(render.mock.results.map(({ value }) => value));
    expect(discard).toHaveBeenCalledTimes(made.length);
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
      totalSec: 350, finals: 1, routineName: 'Martes', completed: true, folders: {},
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
    clock += 30_000;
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

describe('playlists propias', () => {
  const origin: PlaylistOrigin = { folderId: 'f', folderName: 'Shows', playlist: { id: 'p', name: 'Gala' } };
  const library = [song('g1', null), song('g2', null), song('g-samba', 'samba'), song('tango', 'tango')];
  const gala = (ids: string[], initial = createRoutine()) => togglePlaylist(initial, origin, ids, library);
  const startWith = async (routinePlan: RoutinePlan) => {
    controller.start(routinePlan, null, library);
    await settle();
  };

  it('suma una sola vez a su carpeta y su playlist, y una Samba también a su baile', async () => {
    await startWith(lasting(gala(['g-samba']), 100));
    playOut();
    await settle();
    const expected = {
      totalSec: 100, dances: { samba: 100 },
      folders: { f: { name: 'Shows', seconds: 100, dances: { samba: 100 }, playlists: { p: { name: 'Gala', seconds: 100 } } } },
    };
    expect(state()).toMatchObject({ phase: 'finished', workout: { ...expected, completed: true } });
    expect(saved()).toMatchObject({ ...expected, source: 'routine' });
    expect(new Set(saveWorkout.mock.calls.map(([{ id }]) => id)).size).toBe(1);
  });

  it('sin baile, solo a la carpeta; el ritmo que sigue, solo a su baile', async () => {
    await startWith(lasting(toggleDance(gala(['g1']), 'tango', library), 100));
    playOut();
    await settle();
    expect(sounding()).toBe('tango');
    playOut();
    await settle();
    expect(saved()).toMatchObject({ totalSec: 200, dances: { tango: 100 }, folders: { f: { seconds: 100, dances: {} } } });
  });

  it('cambiar la canción y la velocidad sigue contando para la playlist, y no sale de ella', async () => {
    await startWith(lasting(gala(['g1', 'g2']), 300));
    const first = sounding();
    play(10);
    // Se borró la playlist en Música: las canciones siguen, y la rutina también.
    await controller.changeSong(library);
    await settle();
    expect([first, sounding()].toSorted()).toEqual(['g1', 'g2']);
    controller.setRate(1.2);
    controller.commitRate();
    play(20);
    await settle();
    expect(audio.playbackRate).toBe(1.2);
    controller.finish();
    await settle();
    const { folders, totalSec } = saved()!;
    expect(totalSec).toBeGreaterThanOrEqual(30);
    expect(folders.f).toMatchObject({ seconds: totalSec, playlists: { p: { name: 'Gala', seconds: totalSec } } });
  });

  it('saltear un ritmo le pasa el tiempo a la playlist', async () => {
    await startWith(lasting(gala(['g1', 'g2'], toggleDance(createRoutine(), 'tango', library)), 200));
    play(50);
    controller.skipBlock();
    expect(state().run.blockSec).toEqual([50, 350]);
    expect(['g1', 'g2']).toContain(sounding());
  });

  it('en el calentamiento no suma a ninguna carpeta', async () => {
    await startWith(lasting(setWarmup(gala(['g1']), { durationSec: 100, trackIds: ['g2'] }, library), 100));
    playOut();
    await settle();
    playOut();
    await settle();
    expect(saved()).toMatchObject({ totalSec: 200, folders: { f: { seconds: 100 } } });
  });
});

const counted = () => vi.mocked(countUse).mock.calls.map(([name]) => name);

describe('conteo de uso', () => {
  beforeEach(() => vi.mocked(countUse).mockClear());

  it('empezado cuando suena, y terminado solo de punta a punta', async () => {
    controller.start(plan, null, tracks);
    controller.cancel();
    await settle();
    expect(counted()).toEqual([]);

    await start();
    controller.finish();
    expect(counted()).toEqual(['routine']);

    controller.dismiss();
    await start();
    for (let item = 0; item < 4; item += 1) {
      playOut();
      await settle();
    }
    expect(state().phase).toBe('finished');
    expect(counted()).toEqual(['routine', 'routine', 'routineDone']);
  });

  it('cambiar la velocidad pide contar una vez por entrada', async () => {
    await start();
    controller.setRate(0.9);
    expect(countUse).toHaveBeenLastCalledWith('speed', { oncePerOpen: true });
    player.setRate(0.9);
    expect(counted()).toEqual(['routine', 'speed', 'speed']);
  });
});
