import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HtmlAudioEngine } from '@/core/audio/HtmlAudioEngine';
import {
  addToCollection,
  createCollection,
  createFolder,
  db,
  deleteCollection,
  editCollection,
  getOrigin,
  moveCollection,
  onPlaylistsChanged,
  renameFolder,
  type PlayerStateSnapshot,
} from '@/core/db';
import { PracticeRecorder } from '@/core/practice/PracticeRecorder';
import type { DanceId } from '@/domain/dances';
import { buildTimeline } from '@/domain/timeline';
import type { Workout } from '@/domain/workout';
import { PlayerController, type PlayerDeps } from '@/features/player/PlayerController';
import { SimulationController } from '@/features/simulator/SimulationController';
import { FakeAudio } from '../helpers/FakeAudio';
import { makeTrack } from '../helpers/tracks';

/**
 * El registro con el motor de audio y los reproductores de verdad: solo son
 * falsos el `<audio>` y el reloj.
 */
const settle = async () => {
  for (let turn = 0; turn < 4; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

const DANCE_OF: Record<string, DanceId> = { sam: 'samba', cha: 'chaChaCha', tan: 'tango' };

let audio: FakeAudio;
let player: PlayerController;
let playerDeps: PlayerDeps;
let simulator: SimulationController;
let recorder: PracticeRecorder;
let clock: number;
/** Como la base: una fila por id. */
let rows: Map<string, Workout>;
let save: ReturnType<typeof vi.fn<(workout: Workout) => Promise<void>>>;
let mediaActions: Map<string, (details: { seekTime?: number }) => void>;

const total = () => [...rows.values()].reduce((sum, { totalSec }) => sum + totalSec, 0);
const only = () => {
  expect(rows.size).toBe(1);
  return [...rows.values()][0]!;
};

beforeEach(() => {
  clock = new Date(2026, 11, 25, 18).getTime();
  rows = new Map();
  let url = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${(url += 1)}`);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  mediaActions = new Map();
  vi.stubGlobal('navigator', {
    mediaSession: { setActionHandler: (action: string, handler: never) => mediaActions.set(action, handler) },
  });
  vi.stubGlobal('MediaMetadata', function MediaMetadata(init: object) {
    return { ...init };
  });
  audio = new FakeAudio();
  const engine = new HtmlAudioEngine(audio as unknown as HTMLAudioElement);
  save = vi.fn<(workout: Workout) => Promise<void>>(async (workout) => void rows.set(workout.id, workout));
  let id = 0;
  recorder = new PracticeRecorder({ engine, save, createId: () => `r${(id += 1)}`, now: () => clock });
  playerDeps = {
    engine,
    getTrack: async (trackId) => makeTrack({ id: trackId, title: `Tema ${trackId}`, danceId: DANCE_OF[trackId] ?? null, durationSec: 100 }),
    getBlob: async (trackId) => new Blob([trackId]),
    getCover: async () => null,
    getOrigin: async () => undefined,
    loadState: async (): Promise<PlayerStateSnapshot | null> => null,
    saveState: async () => undefined,
  };
  player = new PlayerController(playerDeps);
  // 0-30 samba, 30-35 descanso, 35-65 rumba, 65-70 descanso, 70-100 jive.
  const timeline = buildTimeline([3000, 3000, 3000], 500, 100);
  simulator = new SimulationController({
    engine,
    render: async () => ({ blob: new Blob(['wav']), timeline, channels: 2, restSoundFailed: false, discard: async () => undefined }),
    describe: () => ({ title: '', artist: '', album: '', artwork: [] }),
    keepScreenAwake: () => () => undefined,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Suena un rato, con los avisos que da el navegador. */
function play(seconds: number, rate = 1) {
  for (let step = 0; step < seconds * 4; step += 1) {
    clock += 250;
    audio.advanceTo(audio.currentTime + rate / 4);
  }
}

function playOut() {
  clock += (audio.duration - audio.currentTime) * 1000;
  audio.finish();
}

async function listen(...ids: string[]) {
  player.playTracks(ids);
  await settle();
}

const song = (danceId: DanceId) => ({ trackId: `f-${danceId}`, danceId, title: danceId, artist: '', durationSec: 30, playsSec: 30 });

async function startFinal() {
  simulator.start({ songs: [song('samba'), song('rumba'), song('jive')], fadeSec: 2, restSec: 5, restSound: { kind: 'silence' } });
  await settle();
}

describe('Música', () => {
  it('suma el tiempo al baile de la canción, y una reproducción', async () => {
    await listen('sam');
    play(40);
    await recorder.save();
    expect(only()).toEqual({
      id: 'r1', startedAt: clock - 40_000, day: '2026-12-25', source: 'library', totalSec: 40, dances: { samba: 40 },
      folders: {}, songs: { sam: { title: 'Tema sam', plays: 1 } }, finals: 0, routineName: null, completed: false,
    });
  });

  it('en pausa no suma, ni al volver', async () => {
    await listen('sam');
    play(20);
    audio.pause();
    clock += 3_600_000;
    await recorder.save();
    expect(only().totalSec).toBe(20);
    void audio.play();
    play(20);
    await recorder.save();
    expect(only()).toMatchObject({ totalSec: 40, songs: { sam: { plays: 1 } } });
  });

  it('adelantar no suma lo salteado, tampoco desde la pantalla bloqueada', async () => {
    await listen('sam');
    play(5);
    player.seek(50);
    play(5);
    mediaActions.get('seekto')!({ seekTime: 90 });
    play(5);
    await recorder.save();
    expect(only().totalSec).toBe(15);
  });

  it('un salto de posición que no pidió nadie no suma', async () => {
    await listen('sam');
    play(10);
    clock += 250;
    audio.advanceTo(80);
    await recorder.save();
    expect(only().totalSec).toBeLessThanOrEqual(11);
  });

  it('en segundo plano sin avisos: si siguió sonando cuenta, si se cortó no', async () => {
    await listen('sam');
    play(10);
    clock += 60_000;
    audio.advanceTo(70);
    await recorder.save();
    expect(only().totalSec).toBe(70);
    // iOS suspendió la app con el audio: pasó una hora y la posición no se movió.
    clock += 3_600_000;
    audio.advanceTo(70);
    audio.pause();
    await recorder.save();
    expect(only().totalSec).toBe(70);
  });

  it('a otra velocidad cuenta el tiempo real', async () => {
    await listen('sam');
    player.setRate(0.5);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(audio.playbackRate).toBe(0.5);
    play(40, 0.5);
    await recorder.save();
    expect(only().totalSec).toBe(40);
  });

  it('al encadenar canciones cuenta cada una en su baile', async () => {
    await listen('sam', 'cha', 'otra');
    playOut();
    await settle();
    playOut();
    await settle();
    play(30);
    await recorder.save();
    // La que no tiene baile suma solo al total.
    expect(only()).toMatchObject({ totalSec: 230, dances: { samba: 100, chaChaCha: 100 } });
    expect(Object.values(only().songs).map(({ plays }) => plays)).toEqual([1, 1, 1]);
  });

  it('pasar rápido no es reproducir, y repetir cuenta de nuevo', async () => {
    await listen('sam', 'cha');
    play(4);
    player.next();
    await settle();
    playOut();
    await settle();
    await listen('cha');
    play(12);
    await recorder.save();
    expect(only().songs).toEqual({ cha: { title: 'Tema cha', plays: 2 } });
    expect(only().totalSec).toBe(116);
  });
});

describe('Finales', () => {
  it('reparte por baile, deja afuera los descansos y cuenta la final', async () => {
    await startFinal();
    play(50);
    playOut();
    await settle();
    expect(only()).toMatchObject({ source: 'simulation', totalSec: 90, dances: { samba: 30, rumba: 30, jive: 30 }, finals: 1 });
    expect(Object.keys(only().songs)).toEqual(['f-samba', 'f-rumba', 'f-jive']);
  });

  it('dejada por la mitad suma el tiempo, no la final', async () => {
    await startFinal();
    play(33);
    simulator.cancel();
    await settle();
    expect(only()).toMatchObject({ totalSec: 30, dances: { samba: 30 }, finals: 0 });
  });

  it('llegar al final salteando un baile no la completa', async () => {
    await startFinal();
    play(10);
    mediaActions.get('seekto')!({ seekTime: 70 });
    playOut();
    await settle();
    expect(only()).toMatchObject({ totalSec: 40, dances: { samba: 10, jive: 30 }, finals: 0 });
  });

  it('interrumpe la biblioteca: cada una suma lo suyo y nada dos veces', async () => {
    await listen('tan');
    play(20);
    await startFinal();
    play(30);
    simulator.cancel();
    await settle();
    void audio.play();
    play(10);
    await recorder.save();
    expect([...rows.values()].map(({ source, totalSec }) => [source, totalSec])).toEqual([['library', 30], ['simulation', 30]]);
    // Al volver sigue la misma reproducción.
    expect(rows.get('r1')!.songs.tan!.plays).toBe(1);
  });
});

describe('guardado', () => {
  it('se guarda solo cada 15 segundos y al pausar, siempre en la misma fila', async () => {
    await listen('sam');
    play(14);
    expect(save).not.toHaveBeenCalled();
    play(1);
    expect(save).toHaveBeenCalledOnce();
    play(3);
    audio.pause();
    await settle();
    expect(only().totalSec).toBe(18);
  });

  it('una canción que cruza la medianoche suma a los dos días', async () => {
    clock = new Date(2026, 11, 31, 23, 59, 30).getTime();
    await listen('sam');
    play(50);
    await recorder.save();
    expect([...rows.values()].map(({ day, totalSec }) => [day, totalSec])).toEqual([['2026-12-31', 30], ['2027-01-01', 20]]);
  });

  it('una final que terminó con la app congelada queda en el día en que sonó', async () => {
    clock = new Date(2026, 11, 25, 22).getTime();
    await startFinal();
    // Sin avisos hasta que se abre la app, a la mañana siguiente.
    clock += 10 * 3_600_000;
    audio.finish();
    await settle();
    expect(only()).toMatchObject({ day: '2026-12-25', totalSec: 90, finals: 1 });
    expect(Object.values(only().songs).map(({ plays }) => plays)).toEqual([1, 1, 1]);
  });

  it('si no se pudo guardar, lo intenta de nuevo sin perder ni repetir', async () => {
    await listen('sam');
    save.mockRejectedValueOnce(new Error('lleno'));
    play(20);
    await settle();
    expect(rows.size).toBe(0);
    await recorder.save();
    await recorder.save();
    expect(total()).toBe(20);
  });

  it('lo borrado no vuelve: lo que sigue sonando va a otra fila', async () => {
    await listen('sam');
    play(20);
    await recorder.save();
    recorder.forget(new Set(['r1']));
    rows.clear();
    play(10);
    await recorder.save();
    expect(only()).toMatchObject({ id: 'r2', totalSec: 10 });
  });

  it('sin nada que haya sonado no se crea ningún registro', async () => {
    audio.playError = new DOMException('', 'NotAllowedError');
    await listen('sam');
    clock += 60_000;
    await recorder.save();
    expect(rows.size).toBe(0);
  });
});

/** La base tarda más vueltas que los dobles. */
const settleDb = () => new Promise((resolve) => setTimeout(resolve, 60));
const saved = async () => {
  await recorder.save();
  return only();
};
const put = async (id: string, playlistId?: string) => {
  player.playTracks([id], 0, { playlistId });
  await settleDb();
};

describe('carpetas propias, con la base de verdad', () => {
  let stop: () => void;

  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
    playerDeps.getOrigin = getOrigin;
    stop = onPlaylistsChanged(() => void player.refreshOrigins());
  });
  afterEach(() => stop());

  it('desde una playlist, el tiempo va a su carpeta y a esa playlist', async () => {
    const tango = await createFolder('Tango');
    const p1 = await createCollection(tango, 'Milongas', ['x']);
    const p2 = await createCollection(tango, 'Vals', ['x']);
    await put('x', p1);
    play(20);
    await put('x', p2);
    play(10);
    expect(await saved()).toMatchObject({
      totalSec: 30, dances: {},
      folders: { [tango]: { name: 'Tango', seconds: 30, playlists: { [p1]: { name: 'Milongas', seconds: 20 }, [p2]: { name: 'Vals', seconds: 10 } }, dances: {} } },
    });
  });

  it('una Samba desde una carpeta suma a las dos cosas; desde su baile, solo a Samba', async () => {
    const shows = await createFolder('Shows');
    const list = await createCollection(shows, 'Gala', ['sam']);
    await put('sam', list);
    play(20);
    await put('sam');
    play(15);
    expect(await saved()).toMatchObject({ totalSec: 35, dances: { samba: 35 }, folders: { [shows]: { seconds: 20, dances: { samba: 20 } } } });
  });

  it('desde la búsqueda, una canción sin baile suma a su carpeta solo si está en una', async () => {
    const salsa = await createFolder('Salsa');
    const list = await createCollection(salsa, 'Básicos', ['x']);
    await put('x');
    play(12);
    expect((await saved()).folders).toMatchObject({ [salsa]: { seconds: 12, playlists: { [list]: { seconds: 12 } } } });
    // En dos playlists de la misma carpeta: se sabe la carpeta, no la playlist.
    await createCollection(salsa, 'Giros', ['x']);
    await settleDb();
    play(5);
    expect((await saved()).folders).toMatchObject({ [salsa]: { seconds: 17, playlists: { [list]: { seconds: 12 } } } });
    // En dos carpetas no se adivina.
    await createCollection(await createFolder('Bachata'), 'Otra', ['x']);
    await settleDb();
    play(5);
    const row = await saved();
    expect(row.totalSec).toBe(22);
    expect(Object.keys(row.folders)).toEqual([salsa]);
    expect(row.folders[salsa]!.seconds).toBe(17);
  });

  it('la misma canción seguida desde dos playlists suma en cada una', async () => {
    const [tango, salsa] = [await createFolder('Tango'), await createFolder('Salsa')];
    const p1 = await createCollection(tango, 'A', ['x']);
    const p2 = await createCollection(salsa, 'B', ['x']);
    player.playTracks(['x'], 0, { playlistId: p1 });
    player.playNext(['x'], p2);
    player.addToQueue(['x'], p1);
    await settleDb();
    for (let ended = 0; ended < 2; ended += 1) {
      playOut();
      await settleDb();
    }
    play(10);
    const { folders } = await saved();
    expect(folders).toMatchObject({ [tango]: { seconds: 110 }, [salsa]: { seconds: 100 } });
  });

  it('cruzando la medianoche, cada día recibe su parte de la carpeta', async () => {
    clock = new Date(2026, 11, 31, 23, 59, 30).getTime();
    const tango = await createFolder('Tango');
    await put('x', await createCollection(tango, 'A', ['x']));
    play(50);
    await recorder.save();
    expect([...rows.values()].map(({ day, folders }) => [day, folders[tango]!.seconds])).toEqual([['2026-12-31', 30], ['2027-01-01', 20]]);
  });

  it('al reabrir la app, la cola recuerda la playlist', async () => {
    const tango = await createFolder('Tango');
    const list = await createCollection(tango, 'A', ['x', 'y']);
    let state: PlayerStateSnapshot | null = null;
    playerDeps.saveState = async (snapshot) => void (state = structuredClone(snapshot));
    playerDeps.loadState = async () => state;
    player.playTracks(['x', 'y'], 0, { playlistId: list });
    await settleDb();
    player.pause();
    const engine = new HtmlAudioEngine((audio = new FakeAudio()) as unknown as HTMLAudioElement);
    recorder = new PracticeRecorder({ engine, save, createId: () => 'reabierta', now: () => clock });
    player = new PlayerController({ ...playerDeps, engine });
    await player.restore();
    await settleDb();
    player.play();
    playOut();
    await settleDb();
    play(5);
    await recorder.save();
    expect(rows.get('reabierta')).toMatchObject({ totalSec: 105, folders: { [tango]: { seconds: 105, playlists: { [list]: { seconds: 105 } } } } });
  });

  it('cambiar la playlist mientras suena no toca lo ya oído; desde ahí cuenta como está ahora', async () => {
    const [tango, salsa] = [await createFolder('Tango'), await createFolder('Salsa')];
    const list = await createCollection(tango, 'A', ['x', 'y']);
    player.playTracks(['x', 'y'], 0, { playlistId: list });
    await settleDb();
    play(10);
    await editCollection(list, { name: 'Giros' });
    await renameFolder(tango, 'Tango salón');
    await settleDb();
    play(10);
    expect((await saved()).folders).toMatchObject({ [tango]: { name: 'Tango salón', seconds: 20, playlists: { [list]: { name: 'Giros', seconds: 20 } } } });
    await moveCollection(list, salsa);
    await settleDb();
    play(10);
    expect((await saved()).folders).toMatchObject({ [tango]: { seconds: 20 }, [salsa]: { seconds: 10 } });
    // La que sigue ya estaba preparada: tampoco puede quedar en la playlist borrada.
    await deleteCollection(list);
    await settleDb();
    playOut();
    await settleDb();
    play(5);
    const row = await saved();
    expect(row.totalSec).toBe(105);
    expect(row.folders).toMatchObject({ [tango]: { seconds: 20 }, [salsa]: { seconds: 10 } });
  });

  it('editar la canción que suena no le quita la carpeta', async () => {
    const tango = await createFolder('Tango');
    await put('x', await createCollection(tango, 'A', ['x']));
    play(10);
    await player.refreshTracks(['x']);
    await addToCollection(await createCollection(await createFolder('Otra'), 'B'), ['x']);
    await settleDb();
    play(10);
    expect((await saved()).folders).toMatchObject({ [tango]: { seconds: 20 } });
  });

  it('si no se puede leer la carpeta, la canción suena y cuenta igual', async () => {
    playerDeps.getOrigin = async () => Promise.reject(new Error('base cerrada'));
    await put('sam', 'p');
    play(10);
    expect(await saved()).toMatchObject({ totalSec: 10, dances: { samba: 10 }, folders: {} });
  });

  it('lo guardado no cambia después, y redondear no inventa tiempo de Latin', async () => {
    const ids: string[] = [];
    for (const name of ['A', 'B', 'C']) {
      const folder = await createFolder(name);
      ids.push(folder);
      await put('sam', await createCollection(folder, name, ['sam']));
      play(10);
      clock += 400;
      audio.advanceTo(audio.currentTime + 0.4);
    }
    const row = await saved();
    const before = structuredClone(row);
    play(3);
    expect(row).toEqual(before);
    expect(row.dances.samba).toBe(31);
    expect(ids.reduce((sum, id) => sum + row.folders[id]!.dances.samba!, 0)).toBe(31);
  });
});

it('para el conteo de uso avisa cuánto sonó y desde dónde, sin decir qué', async () => {
  const onHeard = vi.fn<(...args: unknown[]) => void>();
  recorder = new PracticeRecorder({ engine: playerDeps.engine as HtmlAudioEngine, save, createId: () => 'r', now: () => clock, onHeard });
  player.playTracks(['sam']);
  await settle();
  clock += 20_000;
  audio.advanceTo(20);
  player.pause();
  clock += 60_000;
  expect(onHeard.mock.calls.reduce((sum, [, seconds]) => sum + (seconds as number), 0)).toBeCloseTo(20);
  for (const args of onHeard.mock.calls) expect(args).toEqual(['library', expect.any(Number), expect.any(Number), expect.any(Number)]);
});
