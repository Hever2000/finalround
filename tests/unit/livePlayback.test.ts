import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeMono } from '@/core/audio/decodeMono';
import { HtmlAudioEngine } from '@/core/audio/HtmlAudioEngine';
import { decodePcm } from '@/core/audio/live/decodePcm';
import { LivePlayback, MAX_LIVE_SEC } from '@/core/audio/live/LivePlayback';
import { RateClock } from '@/core/audio/live/RateClock';
import { PlayerController } from '@/features/player/PlayerController';
import { FakeAudio } from '../helpers/FakeAudio';
import { FakeLiveOutput } from '../helpers/FakeLiveOutput';
import { makeTrack } from '../helpers/tracks';

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Una promesa que la prueba resuelve cuando quiere. */
function deferred() {
  let resolve!: (value: boolean) => void;
  const promise = new Promise<boolean>((done) => (resolve = done));
  return { promise, resolve };
}

let audio: FakeAudio;
let output: FakeLiveOutput;
let engine: HtmlAudioEngine;
let controller: PlayerController;
let page: EventTarget & { visibilityState: string };

const state = () => controller.store.getState();
const tap = () => page.dispatchEvent(new Event('click'));

function setVisibility(value: 'visible' | 'hidden') {
  page.visibilityState = value;
  page.dispatchEvent(new Event('visibilitychange'));
}

/** Música sonando, pantalla del reproductor abierta y tema decodificado. */
async function playPrepared() {
  controller.playTracks(['a', 'b']);
  await settle();
  controller.prepareSpeed(true);
  tap();
  await settle();
  audio.advanceTo(20);
  audio.rateWritesWhilePlaying = [];
  audio.seeks = 0;
}

async function enterLive(rate = 0.9) {
  controller.setRate(rate);
  await settle();
  expect(audio.muted).toBe(true);
}

/** El elemento quedó a cargo: audible, en `position`, y la salida callada. */
function expectElement(position: number, rate: number) {
  expect(audio.muted).toBe(false);
  expect(output.sounding).toBe(false);
  expect(audio.currentTime).toBeCloseTo(position);
  expect(audio.playbackRate).toBe(rate);
}

beforeEach(() => {
  let next = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${(next += 1)}`);
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('document', page);
  audio = new FakeAudio();
  output = new FakeLiveOutput();
  const element = audio as unknown as HTMLAudioElement;
  engine = new HtmlAudioEngine(element, new LivePlayback(element, output));
  controller = new PlayerController({
    engine,
    getTrack: async (id) => makeTrack({ id, title: id }),
    getBlob: async (id) => new Blob([id]),
    getCover: async () => null,
    getOrigin: async () => undefined,
    loadState: async () => null,
    saveState: async () => undefined,
  });
});

afterEach(async () => {
  controller.clearQueue();
  await settle();
  vi.unstubAllGlobals();
});

describe('preparación', () => {
  it('espera a que haga falta: pantalla abierta, un toque y un tema', async () => {
    tap();
    expect(output.unlockCalls).toBe(0);
    controller.playTracks(['a']);
    await settle();
    tap();
    await settle();
    expect(output.unlocked).toBe(true);
    expect(output.loads).toHaveLength(0);
    controller.prepareSpeed(true);
    expect(output.loads).toHaveLength(1);
    controller.prepareSpeed(false);
    expect(output.unloads).toBe(1);
  });

  it('un tema demasiado largo no se decodifica, y la velocidad funciona como antes', async () => {
    await playPrepared();
    audio.duration = MAX_LIVE_SEC + 1;
    controller.prepareSpeed(false);
    output.loads = [];
    controller.prepareSpeed(true);
    expect(output.loads).toHaveLength(0);
    controller.setRate(0.8);
    controller.commitRate();
    await settle();
    expect(audio.muted).toBe(false);
    expect(audio.rateWritesWhilePlaying).toEqual([0.8]);
  });

  it('si el tema cambia mientras se decodifica, el resultado viejo no sirve', async () => {
    const { promise, resolve: finish } = deferred();
    output.loading = promise;
    await playPrepared();
    output.loading = new Promise(() => undefined);
    controller.next();
    await settle();
    expect(output.loads).toHaveLength(2);
    finish(true);
    await settle();
    controller.setRate(0.8);
    await settle();
    expect(output.sounding).toBe(false);
    expect(audio.muted).toBe(false);
  });

  it('oculta no decodifica, y al volver espera un toque para usar un contexto nuevo', async () => {
    await playPrepared();
    setVisibility('hidden');
    expect(output.unloads).toBeGreaterThan(0);
    output.loads = [];
    audio.finish();
    await settle();
    expect(output.loads).toHaveLength(0);
    setVisibility('visible');
    expect(output.discards).toBe(1);
    expect(output.loads).toHaveLength(0);
    tap();
    expect(output.loads).toHaveLength(1);
  });

  it('la simulación no pasa por el modo en vivo', async () => {
    await playPrepared();
    output.loads = [];
    const simulation = engine.acquire('simulation', {});
    simulation.load(engine.createSource(new Blob(['render'])), { autoplay: true });
    await settle();
    simulation.slideRate(0.8);
    await settle();
    expect(output.loads).toHaveLength(0);
    expect(audio.muted).toBe(false);
    simulation.release();
  });
});

describe('en vivo', () => {
  beforeEach(playPrepared);

  it('cientos de cambios van a la salida, y ninguno al elemento mientras se oye', async () => {
    await enterLive();
    for (let i = 0; i < 300; i += 1) controller.setRate(0.5 + (i % 100) / 100);
    expect(output.rates).toHaveLength(301);
    expect(audio.playbackRate).toBe(1);
    output.advance(2);
    controller.commitRate();
    expect(audio.playbackRate).toBe(1.49);
    expect(audio.currentTime).toBeCloseTo(output.now);
    expect(audio.muted).toBe(true);
    expect(state().status).toBe('playing');
  });

  it('enmudece el elemento recién cuando la salida suena', async () => {
    const { promise, resolve: start } = deferred();
    output.starting = promise;
    controller.setRate(0.9);
    await settle();
    expect(audio.muted).toBe(false);
    start(true);
    await settle();
    expect(output.sounding).toBe(true);
    expect(audio.muted).toBe(true);
    expect(audio.rateWritesWhilePlaying).toEqual([]);
  });

  it('la posición que se muestra es la que se oye', async () => {
    await enterLive(0.5);
    output.advance(10);
    audio.dispatchEvent(new Event('timeupdate'));
    expect(state().currentTime).toBeCloseTo(25);
  });

  it('corrige al elemento si se aleja, sin insistir', async () => {
    await enterLive();
    controller.commitRate();
    audio.seeks = 0;
    const timer = setInterval(() => output.advance(0.05), 50);
    audio.advanceTo(output.now + 3);
    await pause(1400);
    clearInterval(timer);
    expect(audio.seeks).toBe(1);
  });

  it('buscar mueve a los dos', async () => {
    await enterLive();
    controller.seek(60);
    expect(output.seeks).toEqual([60]);
    expect(audio.currentTime).toBeCloseTo(60);
    expect(audio.muted).toBe(true);
  });
});

describe('salida', () => {
  beforeEach(async () => {
    await playPrepared();
    await enterLive(0.8);
    output.advance(10);
  });

  it('al ocultarse vuelve al elemento sin ceder el control', () => {
    setVisibility('hidden');
    expectElement(28, 0.8);
    expect(audio.paused).toBe(false);
    expect(output.silences.at(-1)).toBe(true);
  });

  it('si el sistema lo había frenado por estar mudo, lo pone en marcha', () => {
    audio.paused = true;
    setVisibility('hidden');
    expect(audio.paused).toBe(false);
    expect(audio.muted).toBe(false);
  });

  it('al pausar queda donde se oía, y sigue desde ahí', () => {
    controller.pause();
    expectElement(28, 0.8);
    expect(state()).toMatchObject({ status: 'paused', currentTime: 28 });
    controller.play();
    expect(audio).toMatchObject({ paused: false, muted: false });
  });

  it('una pausa del sistema calla todo y no reanuda sola', () => {
    const plays = audio.playCalls.length;
    audio.pause();
    expectElement(28, 0.8);
    expect(state().status).toBe('paused');
    expect(audio.playCalls).toHaveLength(plays);
  });

  it('si el contexto se detiene, sigue el elemento', () => {
    output.onStopped!();
    expectElement(28, 0.8);
    expect(audio.paused).toBe(false);
  });

  it('si el contexto dice que corre pero no avanza, también', async () => {
    await pause(600);
    expectElement(28, 0.8);
  });

  it('al terminar, el tema siguiente arranca audible y con la velocidad', () => {
    const mutedAtPlay: boolean[] = [];
    audio.addEventListener('play', () => mutedAtPlay.push(audio.muted));
    audio.finish();
    expect(state().queue.index).toBe(1);
    expect(mutedAtPlay).toEqual([false]);
    expectElement(0, 0.8);
  });

  it('al repetir el mismo tema, vuelve a empezar en el elemento', () => {
    controller.cycleRepeat();
    controller.cycleRepeat();
    expect(state().queue.repeat).toBe('one');
    audio.finish();
    expect(audio).toMatchObject({ paused: false, muted: false, currentTime: 0 });
    expect(output.sounding).toBe(false);
  });

  it('al tomar el elemento otra sesión, o vaciar la cola, no queda mudo', () => {
    controller.clearQueue();
    expect(audio.muted).toBe(false);
    expect(output.sounding).toBe(false);
  });

  it('sigue en vivo al cerrar la pantalla, y libera el tema al salir', () => {
    controller.prepareSpeed(false);
    expect(audio.muted).toBe(true);
    const { unloads } = output;
    controller.pause();
    expect(output.unloads).toBe(unloads + 1);
  });
});

describe('sin modo en vivo', () => {
  beforeEach(playPrepared);

  it('si el contexto nunca avanza, aplica la velocidad una sola vez al elemento', async () => {
    const { promise, resolve: start } = deferred();
    output.starting = promise;
    for (let i = 1; i <= 20; i += 1) controller.setRate(1 - i / 100);
    controller.commitRate();
    expect(audio.rateWritesWhilePlaying).toEqual([]);
    start(false);
    await settle();
    expect(audio.rateWritesWhilePlaying).toEqual([0.8]);
    expect(audio.muted).toBe(false);
  });

  it('ocultar o buscar mientras entra cancela la entrada', async () => {
    const { promise, resolve: start } = deferred();
    output.starting = promise;
    controller.setRate(0.9);
    controller.seek(50);
    start(true);
    await settle();
    expect(audio).toMatchObject({ muted: false, currentTime: 50 });

    const second = deferred();
    output.starting = second.promise;
    controller.setRate(0.8);
    setVisibility('hidden');
    second.resolve(true);
    await settle();
    expect(audio).toMatchObject({ muted: false, playbackRate: 0.8 });
    expect(output.sounding).toBe(false);
  });

  it('si el tema termina mientras entra, la velocidad elegida no se pierde ni corta el sonido', async () => {
    controller.cycleRepeat();
    controller.cycleRepeat();
    output.starting = new Promise(() => undefined);
    controller.setRate(0.8);
    controller.commitRate();
    audio.finish();
    expect(audio).toMatchObject({ playbackRate: 0.8, paused: false, muted: false, currentTime: 0 });
    expect(audio.rateWritesWhilePlaying).toEqual([]);
  });

  it('en pausa, la velocidad va directo al elemento', async () => {
    controller.pause();
    controller.setRate(0.7);
    controller.commitRate();
    await settle();
    expect(audio).toMatchObject({ playbackRate: 0.7, muted: false });
    expect(output.sounding).toBe(false);
  });
});

const fakeFile = () => ({ arrayBuffer: vi.fn(async () => new ArrayBuffer(8)) }) as unknown as Blob;

describe('decodificar de a una', () => {
  let decoding: number;
  let most: number;

  beforeEach(() => {
    decoding = 0;
    most = 0;
    vi.stubGlobal('OfflineAudioContext', class {
      async decodeAudioData() {
        most = Math.max(most, (decoding += 1));
        await pause(20);
        decoding -= 1;
        return { numberOfChannels: 1, getChannelData: () => new Float32Array(10) };
      }
    });
  });

  it('el modo en vivo espera a un análisis en curso, y al revés', async () => {
    await Promise.all([decodeMono(fakeFile()), decodePcm(fakeFile(), 48_000, () => false), decodeMono(fakeFile())]);
    expect(most).toBe(1);
  });

  it('si el tema cambió mientras esperaba su turno, ni siquiera lo lee', async () => {
    let cancelled = false;
    const waiting = fakeFile();
    const analysis = decodeMono(fakeFile());
    const live = decodePcm(waiting, 48_000, () => cancelled);
    cancelled = true;
    await analysis;
    expect(await live).toBeNull();
    expect(waiting.arrayBuffer).not.toHaveBeenCalled();
  });
});

it('el reloj integra la velocidad sin saltos', () => {
  const clock = new RateClock();
  clock.start(10, 5, 1);
  clock.change(12, 0.5);
  clock.change(14, 1.5);
  expect(clock.positionAt(11)).toBe(6);
  expect(clock.positionAt(13)).toBe(7.5);
  expect(clock.positionAt(16)).toBe(11);
  // Dos cambios antes de que rija el primero: vale el último.
  clock.change(20, 1);
  clock.change(20, 0.5);
  expect(clock.positionAt(22)).toBe(18);
});
