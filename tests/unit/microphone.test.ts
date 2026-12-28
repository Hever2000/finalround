import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AudioEngine } from '@/core/audio';
import { MICROPHONE_CONSTRAINTS, failureOf, listenToMicrophone, type MicrophoneCallbacks } from '@/core/bpm/microphone';

/** Dobles mínimos de las API del navegador; el recorrido real está en e2e/microphone.spec.ts. */
class FakeTrack extends EventTarget {
  stop = vi.fn<() => void>();
}
class FakeContext extends EventTarget {
  static last: FakeContext;
  sampleRate = 48_000;
  state = 'running';
  destination = {};
  resume = vi.fn(async () => undefined);
  close = vi.fn(async () => undefined);
  audioWorklet = { addModule: vi.fn(async () => undefined) };
  createMediaStreamSource = vi.fn(() => source);
  constructor() {
    super();
    FakeContext.last = this;
  }
}
class FakeWorklet extends EventTarget {
  port = { postMessage: vi.fn(), onmessage: null };
  connect = vi.fn();
  disconnect = vi.fn();
}
const source = { connect: vi.fn(), disconnect: vi.fn() };
const worker = { postMessage: vi.fn(), terminate: vi.fn() };

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const range = { min: 90, max: 180 };
let track: FakeTrack;
let getUserMedia: ReturnType<typeof vi.fn>;
let audioSession: { type: string };
let page: EventTarget & { visibilityState: string };
let playingListeners: Set<(playing: boolean) => void>;
let engine: AudioEngine;
let callbacks: { [Key in keyof MicrophoneCallbacks]: ReturnType<typeof vi.fn> };

beforeEach(() => {
  track = new FakeTrack();
  getUserMedia = vi.fn(async () => ({ getTracks: () => [track], getAudioTracks: () => [track] }));
  audioSession = { type: 'playback' };
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  playingListeners = new Set();
  engine = {
    pauseActive: vi.fn(),
    onPlayingChange: (listener: (playing: boolean) => void) => {
      playingListeners.add(listener);
      return () => playingListeners.delete(listener);
    },
  } as unknown as AudioEngine;
  callbacks = { onListening: vi.fn(), onLevel: vi.fn(), onTempo: vi.fn(), onFailure: vi.fn(), onInterrupted: vi.fn() };
  worker.terminate.mockClear();
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia }, audioSession });
  vi.stubGlobal('document', page);
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('AudioWorkletNode', FakeWorklet);
  vi.stubGlobal('Worker', function Worker() {
    return worker;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const start = () => listenToMicrophone(engine, range, callbacks as unknown as MicrophoneCallbacks);

function expectReleased() {
  expect(track.stop).toHaveBeenCalled();
  expect(FakeContext.last.close).toHaveBeenCalledOnce();
  expect(audioSession.type).toBe('playback');
  expect(playingListeners.size).toBe(0);
}

it('pausa la música antes de pedir permiso y pide el audio sin filtros', async () => {
  getUserMedia.mockImplementation(async () => {
    expect(engine.pauseActive).toHaveBeenCalledOnce();
    expect(audioSession.type).toBe('play-and-record');
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  });
  const session = start();
  await settle();
  expect(getUserMedia).toHaveBeenCalledWith(MICROPHONE_CONSTRAINTS);
  expect(callbacks.onListening).toHaveBeenCalledOnce();
  // La entrada va solo al analizador, nunca a los parlantes.
  expect(source.connect).not.toHaveBeenCalledWith(FakeContext.last.destination);
  session.stop();
  expectReleased();
  expect(worker.terminate).toHaveBeenCalledOnce();
  session.stop();
  expect(FakeContext.last.close).toHaveBeenCalledOnce();
});

it('reanuda el contexto otra vez con el micrófono ya abierto, y no depende de que se pueda', async () => {
  vi.stubGlobal('AudioContext', class extends FakeContext {
    override resume = vi.fn(async () => Promise.reject(new Error('suspendido')));
  });
  start();
  expect(FakeContext.last.resume).toHaveBeenCalledOnce();
  await settle();
  expect(FakeContext.last.resume).toHaveBeenCalledTimes(2);
  expect(callbacks.onListening).toHaveBeenCalledOnce();
  expect(callbacks.onFailure).not.toHaveBeenCalled();
});

it('si se cancela mientras el navegador pregunta, suelta el micrófono al llegar', async () => {
  const session = start();
  session.stop();
  await settle();
  expectReleased();
  expect(callbacks.onListening).not.toHaveBeenCalled();
  expect(callbacks.onFailure).not.toHaveBeenCalled();
});

it.each([
  ['hidden', () => { page.visibilityState = 'hidden'; page.dispatchEvent(new Event('visibilitychange')); }],
  ['ended', () => track.dispatchEvent(new Event('ended'))],
  ['ended', () => { FakeContext.last.state = 'interrupted'; FakeContext.last.dispatchEvent(new Event('statechange')); }],
  ['playback', () => { for (const listener of playingListeners) listener(true); }],
])('se detiene sola y avisa: %s', async (reason, trigger) => {
  start();
  await settle();
  trigger();
  expect(callbacks.onInterrupted).toHaveBeenCalledExactlyOnceWith(reason);
  expectReleased();
});

it.each([
  ['NotAllowedError', 'denied'],
  ['NotFoundError', 'noDevice'],
  ['NotReadableError', 'busy'],
  ['TypeError', 'unknown'],
])('%s se informa como %s y cierra todo', async (name, failure) => {
  getUserMedia.mockRejectedValue(new DOMException('', name));
  start();
  await settle();
  expect(callbacks.onFailure).toHaveBeenCalledExactlyOnceWith(failure);
  expect(FakeContext.last.close).toHaveBeenCalledOnce();
  expect(audioSession.type).toBe('playback');
});

it('si falla la preparación con el micrófono ya abierto, igual lo suelta', async () => {
  vi.stubGlobal('AudioContext', class extends FakeContext {
    override audioWorklet = { addModule: vi.fn(async () => Promise.reject(new Error('sin worklet'))) };
  });
  start();
  await settle();
  expect(callbacks.onFailure).toHaveBeenCalledExactlyOnceWith('unknown');
  expectReleased();
});

it('distingue conexión insegura de navegador sin soporte, sin pedir permiso', () => {
  vi.stubGlobal('isSecureContext', false);
  start();
  expect(callbacks.onFailure).toHaveBeenLastCalledWith('insecure');
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('AudioWorkletNode', undefined);
  start();
  expect(callbacks.onFailure).toHaveBeenLastCalledWith('unsupported');
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(failureOf(null)).toBe('unknown');
});
