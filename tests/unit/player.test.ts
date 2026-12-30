import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HtmlAudioEngine } from '@/core/audio/HtmlAudioEngine';
import type { PlayerStateSnapshot } from '@/core/db';
import { RATE_SETTLE_MS } from '@/domain/playbackRate';
import { PlayerController } from '@/features/player/PlayerController';
import { FakeAudio } from '../helpers/FakeAudio';
import { makeTrack } from '../helpers/tracks';

/** Deja correr las promesas y eventos pendientes. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const settleAll = async () => {
  for (let i = 0; i < 10; i += 1) await settle();
};

const breakAll = () => {
  for (let i = 1; i < 50; i += 1) audio.behaviors.set(`blob:${i}`, 'broken');
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let audio: FakeAudio;
let engine: HtmlAudioEngine;
let controller: PlayerController;
let missing: Set<string>;
let mimes: Map<string, string>;
/** Lo que tarda en leerse un audio, en ms. */
let blobDelay: number;
let liveUrls: Set<string>;
let saved: PlayerStateSnapshot | null;
let covers: Map<string, Blob>;
let mediaActions: Map<string, ((details: { seekTime?: number }) => void) | null>;
let mediaSession: { playbackState: string; setPositionState: ReturnType<typeof vi.fn>; metadata: unknown };

const state = () => controller.store.getState();
const currentTrackId = () => state().queue.items[state().queue.index]?.trackId;

/** Treinta pasos, como los que da un dedo sobre la barra. */
function drag(from: number, to: number) {
  for (let step = 1; step <= 30; step += 1) controller.setRate(from + ((to - from) * step) / 30);
}

function createController() {
  return new PlayerController({
    engine,
    getTrack: async (id) => makeTrack({ id, title: id, mime: mimes.get(id) ?? 'audio/wav' }),
    getBlob: async (id) => {
      if (blobDelay > 0) await pause(blobDelay);
      return missing.has(id) ? null : new Blob([id]);
    },
    getCover: async (id) => covers.get(id) ?? null,
    getOrigin: async () => undefined,
    loadState: async () => saved,
    saveState: async (snapshot) => {
      saved = snapshot;
    },
  });
}

beforeEach(() => {
  missing = new Set();
  mimes = new Map();
  blobDelay = 0;
  liveUrls = new Set();
  covers = new Map();
  saved = null;
  // El contenido del Blob no es legible de forma síncrona: la URL lleva un contador.
  let next = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const url = `blob:${(next += 1)}`;
    liveUrls.add(url);
    return url;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void liveUrls.delete(url));
  mediaActions = new Map();
  mediaSession = { playbackState: 'none', setPositionState: vi.fn(), metadata: null };
  vi.stubGlobal('navigator', {
    mediaSession: Object.assign(mediaSession, {
      setActionHandler: (action: string, handler: never) => mediaActions.set(action, handler),
    }),
  });
  vi.stubGlobal('MediaMetadata', function MediaMetadata(init: object) {
    return { ...init };
  });
  audio = new FakeAudio();
  engine = new HtmlAudioEngine(audio as unknown as HTMLAudioElement);
  controller = createController();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('al editar el tema que suena, actualiza la pantalla bloqueada sin cortar el audio', async () => {
  let title = 'Viejo';
  controller = new PlayerController({
    engine: new HtmlAudioEngine(audio as unknown as HTMLAudioElement),
    getTrack: async (id) => makeTrack({ id, title }),
    getBlob: async (id) => new Blob([id]),
    getCover: async () => null,
    getOrigin: async () => undefined,
    loadState: async () => null,
    saveState: async () => undefined,
  });
  controller.playTracks(['a', 'b']);
  await settle();
  const plays = audio.playCalls.length;
  title = 'Nuevo';
  await controller.refreshTracks(['z']);
  expect(mediaSession.metadata).toMatchObject({ title: 'Viejo' });
  await controller.refreshTracks(['a', 'b']);
  expect(mediaSession.metadata).toMatchObject({ title: 'Nuevo' });
  expect(audio.playCalls).toHaveLength(plays);
  // El siguiente, ya preparado, también quedó al día.
  audio.finish();
  await settle();
  expect(mediaSession.metadata).toMatchObject({ title: 'Nuevo' });
});

const artwork = () => (mediaSession.metadata as { artwork: { src: string; type: string }[] }).artwork;

describe('imagen en los controles del sistema', () => {
  it('usa la tapa y, de respaldo, el logo del baile en PNG; sin tapa, solo el logo', async () => {
    covers.set('a', new Blob(['tapa']));
    controller.playTracks(['a', 'b']);
    await settle();
    expect(artwork()).toMatchObject([{ src: expect.stringMatching(/^blob:/), type: 'image/jpeg' }, { src: '/logos/song.png', type: 'image/png' }]);
    expect(liveUrls).toContain(artwork()[0]!.src);
    audio.finish();
    await settle();
    expect(artwork()).toMatchObject([{ src: '/logos/song.png' }]);
    // Solo queda viva la URL del audio que suena.
    expect(liveUrls.size).toBe(1);
  });

  it('se actualiza cuando la tapa aparece después, sin tocar el audio ni dejar URL sueltas', async () => {
    controller.playTracks(['a']);
    await settle();
    const { loads } = audio;
    covers.set('a', new Blob(['tapa']));
    await controller.refreshTracks(['a']);
    await controller.refreshTracks(['a']);
    expect(artwork()).toHaveLength(2);
    expect(liveUrls.size).toBe(2);
    expect(audio.loads).toBe(loads);
    controller.clearQueue();
    expect(liveUrls.size).toBe(0);
  });
});

describe('reproducción', () => {
  it('habilita el elemento dentro del gesto, antes de leer la base', () => {
    controller.playTracks(['a']);
    expect(audio.playCalls).toHaveLength(1);
    expect(audio.playCalls[0]).toMatch(/^data:audio\/wav/);
  });

  it('encadena el siguiente de forma síncrona dentro de `ended`', async () => {
    controller.playTracks(['a', 'b', 'c']);
    await settle();
    expect(state()).toMatchObject({ status: 'playing', duration: 100 });
    const first = audio.src;
    audio.finish();
    // Sin ceder el control: ya hay fuente nueva y play() llamado.
    expect(audio.src).not.toBe(first);
    expect(audio.playCalls.at(-1)).toBe(audio.src);
    expect(audio.paused).toBe(false);
    expect(currentTrackId()).toBe('b');
  });

  it('termina en pausa al final de la cola y repite cuando se pide', async () => {
    controller.playTracks(['a']);
    await settle();
    audio.finish();
    expect(state()).toMatchObject({ status: 'paused', currentTime: 0 });

    controller.cycleRepeat();
    expect(state().queue.repeat).toBe('all');
    controller.play();
    audio.finish();
    expect(audio.paused).toBe(false);
    expect(audio.currentTime).toBe(0);
  });

  it('no deja URLs sin revocar: solo la actual y la siguiente', async () => {
    controller.playTracks(['a', 'b', 'c', 'd']);
    await settle();
    for (let i = 0; i < 3; i += 1) {
      audio.finish();
      await settle();
    }
    expect(currentTrackId()).toBe('d');
    expect([...liveUrls]).toEqual([audio.src]);
    controller.clearQueue();
    await settle();
    expect(liveUrls.size).toBe(0);
    expect(state().status).toBe('idle');
  });

  it('si se cambia de tema mientras carga, gana el último', async () => {
    controller.playTracks(['a', 'b']);
    controller.playTracks(['x', 'y']);
    await settle();
    expect(currentTrackId()).toBe('x');
    expect(liveUrls.size).toBe(2);
  });

  it('anterior reinicia el tema después de 3 segundos', async () => {
    controller.playTracks(['a', 'b'], 1);
    await settle();
    audio.advanceTo(10);
    controller.previous();
    expect(currentTrackId()).toBe('b');
    expect(audio.currentTime).toBe(0);
    controller.previous();
    await settle();
    expect(currentTrackId()).toBe('a');
  });

  it('la velocidad se conserva al cambiar de tema y respeta los límites', async () => {
    controller.playTracks(['a', 'b']);
    await settle();
    controller.setRate(0.8);
    audio.finish();
    expect(audio.playbackRate).toBe(0.8);
    expect(audio.preservesPitch).toBe(true);
    controller.setRate(9);
    expect(state().rate).toBe(1.5);
  });
});

describe('cambio de velocidad sin cortes', () => {
  beforeEach(async () => {
    controller.playTracks(['a', 'b']);
    await settle();
    audio.advanceTo(20);
    audio.rateWritesWhilePlaying = [];
  });

  it('un arrastre muestra cada valor, pero cambia el audio una sola vez, al soltar', () => {
    const { loads, seeks, pitchWrites } = audio;
    const plays = audio.playCalls.length;
    mediaSession.setPositionState.mockClear();
    const saves = vi.spyOn(controller, 'save');
    drag(1, 0.7);
    expect(state().rate).toBe(0.7);
    expect(audio.rateWritesWhilePlaying).toEqual([]);
    controller.commitRate();
    expect(audio.rateWritesWhilePlaying).toEqual([0.7]);
    expect(saves).toHaveBeenCalledOnce();
    expect(mediaSession.setPositionState).toHaveBeenCalledExactlyOnceWith({ duration: 100, playbackRate: 0.7, position: 20 });
    // Nada que interrumpa: ni pausa, ni salto, ni recarga, ni tocar el tono.
    expect(audio).toMatchObject({ paused: false, loads, seeks, pitchWrites, preservesPitch: true });
    expect(audio.playCalls).toHaveLength(plays);
    expect(state().status).toBe('playing');
  });

  it('con el dedo quieto se aplica sin soltar; los toques seguidos cuentan como uno', async () => {
    drag(1, 1.2);
    await pause(RATE_SETTLE_MS + 60);
    expect(audio.rateWritesWhilePlaying).toEqual([1.2]);
    for (let i = 0; i < 5; i += 1) controller.setRate(state().rate - 0.01);
    await pause(RATE_SETTLE_MS + 60);
    expect(audio.rateWritesWhilePlaying).toEqual([1.2, 1.15]);
  });

  it('no repite un valor que ya está puesto: en WebKit eso también corta', async () => {
    drag(1, 0.8);
    drag(0.8, 1);
    controller.commitRate();
    controller.commitRate();
    await pause(RATE_SETTLE_MS + 60);
    expect(audio.rateWritesWhilePlaying).toEqual([]);
  });

  it('el tema siguiente arranca con la velocidad elegida aunque todavía no se haya aplicado', () => {
    controller.setRate(0.75);
    audio.finish();
    expect(audio.playbackRate).toBe(0.75);
    expect(audio.rateWritesWhilePlaying).toEqual([]);
  });
});

describe('errores', () => {
  it('saltea un tema sin audio y avisa cuál fue', async () => {
    missing.add('a');
    controller.playTracks(['a', 'b']);
    await settle();
    await settle();
    expect(currentTrackId()).toBe('b');
    expect(state().status).toBe('playing');
    expect(state().notice).toEqual({ kind: 'missing', title: 'a' });
  });

  it('con repetir todo y ningún tema reproducible se detiene', async () => {
    for (let i = 1; i < 50; i += 1) audio.behaviors.set(`blob:${i}`, 'broken');
    controller.cycleRepeat();
    controller.playTracks(['a', 'b', 'c']);
    for (let i = 0; i < 10; i += 1) await settle();
    expect(state().notice).toEqual({ kind: 'allFailed' });
    expect(state().status).toBe('paused');
    const calls = audio.playCalls.length;
    await settle();
    expect(audio.playCalls).toHaveLength(calls);
    expect(calls).toBeLessThanOrEqual(4);
  });

  describe('un formato que este navegador no abre', () => {
    it('ya preparado como siguiente, se saltea con el nombre del formato', async () => {
      mimes.set('b', 'audio/ogg');
      controller.playTracks(['a', 'b', 'c']);
      await settle();
      audio.behaviors.set('blob:2', 'broken');
      audio.finish();
      await settleAll();
      expect(currentTrackId()).toBe('c');
      expect(state().status).toBe('playing');
      expect(state().notice).toEqual({ kind: 'unplayableFormat', title: 'b', format: 'OGG' });
    });

    it('último de la cola: para, avisa y la cola sigue usable', async () => {
      mimes.set('b', 'audio/webm');
      controller.playTracks(['a', 'b']);
      await settle();
      audio.behaviors.set('blob:2', 'broken');
      audio.finish();
      await settleAll();
      expect(state().status).toBe('paused');
      expect(state().notice).toMatchObject({ kind: 'unplayableFormat', format: 'WebM' });
      controller.playQueueItem(state().queue.items[0]!.id);
      await settleAll();
      expect(state().status).toBe('playing');
    });

    it('solo en la cola, aun con repetir todo: un intento y el aviso', async () => {
      breakAll();
      mimes.set('a', 'audio/flac');
      controller.cycleRepeat();
      controller.playTracks(['a']);
      await settleAll();
      expect(state().status).toBe('paused');
      expect(state().notice).toEqual({ kind: 'unplayableFormat', title: 'a', format: 'FLAC' });
      expect(audio.playCalls.length).toBeLessThanOrEqual(2);
    });

    it('en un MP3 el problema es el archivo: no se culpa al navegador', async () => {
      breakAll();
      mimes.set('a', 'audio/mpeg');
      controller.playTracks(['a']);
      await settleAll();
      expect(state().notice).toEqual({ kind: 'unplayable', title: 'a' });
    });
  });

  it('si el navegador bloquea el audio, no saltea: espera un toque', async () => {
    controller.playTracks(['a', 'b']);
    await settle();
    controller.pause();
    audio.playError = new DOMException('', 'NotAllowedError');
    controller.play();
    await settle();
    expect(currentTrackId()).toBe('a');
    expect(state().notice).toEqual({ kind: 'blocked' });
  });
});

describe('mientras se lee el tema elegido', () => {
  beforeEach(async () => {
    controller.playTracks(['a', 'b', 'c', 'd']);
    await settle();
    blobDelay = 20;
    controller.playQueueItem(state().queue.items[2]!.id);
  });

  it('si el anterior termina, suena el elegido y no el que le sigue', async () => {
    audio.finish();
    await pause(60);
    expect(currentTrackId()).toBe('c');
    expect(state().status).toBe('playing');
  });

  it('si el anterior falla, suena el elegido y no se avisa', async () => {
    audio.error = { code: 3 };
    audio.dispatchEvent(new Event('error'));
    await pause(60);
    expect(currentTrackId()).toBe('c');
    expect(state()).toMatchObject({ status: 'playing', notice: null });
  });

  it('si el navegador bloquea el elegido, se avisa y espera un toque', async () => {
    audio.playError = new DOMException('', 'NotAllowedError');
    await pause(60);
    expect(currentTrackId()).toBe('c');
    expect(state()).toMatchObject({ status: 'paused', notice: { kind: 'blocked' } });
  });
});

describe('cola', () => {
  it('eliminar a la vez el tema que suena y el siguiente no deja su audio retenido', async () => {
    controller.playTracks(['a', 'b']);
    await settle();
    controller.forgetTracks(['a', 'b']);
    await settle();
    expect(state().status).toBe('idle');
    expect(liveUrls.size).toBe(0);

    // Tampoco si el siguiente todavía se estaba leyendo.
    controller.playTracks(['a', 'b']);
    blobDelay = 20;
    await settle();
    controller.forgetTracks(['a', 'b']);
    await pause(60);
    expect(liveUrls.size).toBe(0);
  });

  it('eliminar el tema que suena pasa al siguiente y sigue sonando', async () => {
    controller.playTracks(['a', 'b']);
    await settle();
    controller.forgetTracks(['a']);
    await settle();
    expect(currentTrackId()).toBe('b');
    expect(state().status).toBe('playing');
    controller.forgetTracks(['b']);
    expect(state()).toMatchObject({ status: 'idle' });
  });

  it('"a continuación" reemplaza al siguiente ya preparado', async () => {
    controller.playTracks(['a', 'b']);
    await settle();
    controller.playNext(['x']);
    await settle();
    audio.finish();
    expect(currentTrackId()).toBe('x');
  });

  it('agregar a una cola vacía no arranca sola', async () => {
    controller.addToQueue(['a']);
    await settle();
    expect(state().status).toBe('paused');
    expect(audio.playCalls).toHaveLength(0);
  });
});

describe('controles del sistema', () => {
  it('publica metadatos y posición, y responde a las acciones', async () => {
    controller.playTracks(['a', 'b']);
    await settle();
    expect(mediaSession.metadata).toMatchObject({ title: 'a' });
    expect(mediaSession.playbackState).toBe('playing');
    expect(mediaSession.setPositionState).toHaveBeenLastCalledWith({ duration: 100, playbackRate: 1, position: 0 });
    expect(mediaActions.get('seekforward')).toBeUndefined();

    mediaActions.get('seekto')!({ seekTime: 50 });
    expect(audio.currentTime).toBe(50);
    mediaActions.get('pause')!({});
    expect(mediaSession.playbackState).toBe('paused');
    mediaActions.get('play')!({});
    mediaActions.get('nexttrack')!({});
    expect(mediaSession.metadata).toMatchObject({ title: 'b' });
    mediaActions.get('previoustrack')!({});
    await settle();
    expect(currentTrackId()).toBe('a');
  });

  it('funciona sin la API', async () => {
    vi.stubGlobal('navigator', {});
    engine = new HtmlAudioEngine(audio as unknown as HTMLAudioElement);
    controller = createController();
    controller.playTracks(['a']);
    await settle();
    expect(state().status).toBe('playing');
  });
});

describe('persistencia', () => {
  it('recupera cola, posición y velocidad en pausa', async () => {
    controller.playTracks(['a', 'b'], 1);
    await settle();
    controller.setRate(0.9);
    audio.advanceTo(42);
    controller.pause();

    audio = new FakeAudio();
    engine = new HtmlAudioEngine(audio as unknown as HTMLAudioElement);
    controller = createController();
    await controller.restore();
    await settle();
    expect(currentTrackId()).toBe('b');
    expect(state()).toMatchObject({ status: 'paused', currentTime: 42, rate: 0.9 });
    expect(audio.currentTime).toBe(42);
    expect(audio.playCalls).toHaveLength(0);
  });
});

describe('sesión exclusiva', () => {
  it('otra sesión toma el elemento y lo devuelve en la misma posición', async () => {
    controller.playTracks(['a', 'b']);
    await settle();
    audio.advanceTo(30);

    const onEnded = vi.fn();
    const simulation = engine.acquire('simulation', { onEnded });
    expect(state()).toMatchObject({ status: 'paused', currentTime: 30 });
    simulation.load(engine.createSource(new Blob(['render'])), { autoplay: true });
    await settle();
    expect(engine.isPlaying()).toBe(true);

    // El reproductor no puede interferir mientras tanto.
    controller.play();
    controller.pause();
    expect(state().notice).toEqual({ kind: 'busy' });
    expect(audio.paused).toBe(false);
    audio.finish();
    expect(onEnded).toHaveBeenCalledOnce();
    expect(currentTrackId()).toBe('a');

    simulation.release();
    await settle();
    expect(state()).toMatchObject({ status: 'paused', currentTime: 30 });
    controller.play();
    expect(audio.paused).toBe(false);
    expect(audio.currentTime).toBe(30);
  });

  it('avisa que lo ocupado es una rutina', () => {
    const owners: unknown[] = [];
    const stop = engine.onOwnerChange(() => owners.push(engine.activeOwner));
    const routine = engine.acquire('routine', {});
    controller.playTracks(['a']);
    expect(state().notice).toEqual({ kind: 'busyRoutine' });
    expect(engine.activeOwner).toBe('routine');
    routine.release();
    expect(engine.activeOwner).toBe('library');
    stop();
    expect(owners).toEqual(['routine', 'library']);
  });

  it('recupera su velocidad aunque la otra sesión la haya cambiado', async () => {
    controller.playTracks(['a']);
    await settle();
    controller.setRate(0.8);
    controller.commitRate();
    const simulation = engine.acquire('simulation', {});
    simulation.setRate(1);
    simulation.load(engine.createSource(new Blob(['render'])), { autoplay: true });
    expect(audio.playbackRate).toBe(1);
    // Un cambio hecho mientras tanto no afecta a la simulación, pero no se pierde.
    controller.setRate(0.9);
    controller.commitRate();
    expect(audio.playbackRate).toBe(1);

    simulation.release();
    await settle();
    expect(audio.playbackRate).toBe(0.9);
    controller.play();
    expect(audio.playbackRate).toBe(0.9);
  });
});
