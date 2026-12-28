import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HtmlAudioEngine } from '@/core/audio/HtmlAudioEngine';
import { RenderError, type RenderedSimulation } from '@/core/render';
import { countUse } from '@/core/usage';
import { buildTimeline } from '@/domain/timeline';
import { SimulationController, type SimulationPlan } from '@/features/simulator/SimulationController';
import { FakeAudio } from '../helpers/FakeAudio';

vi.mock('@/core/usage', () => ({ countUse: vi.fn() }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let audio: FakeAudio;
let engine: HtmlAudioEngine;
let controller: SimulationController;
let discard: ReturnType<typeof vi.fn<() => Promise<void>>>;
let allowSleep: ReturnType<typeof vi.fn<() => void>>;
let render: ReturnType<typeof vi.fn>;
let mediaActions: Map<string, (details: object) => void>;
let mediaSession: { metadata: { title: string } | null };
let library: { onSuspend: ReturnType<typeof vi.fn<() => void>>; onResume: ReturnType<typeof vi.fn<() => void>> };

const song = (danceId: 'samba' | 'rumba' | 'jive') => ({
  trackId: danceId, danceId, title: `Tema ${danceId}`, artist: '', durationSec: 30, playsSec: 30,
});
const plan: SimulationPlan = { songs: [song('samba'), song('rumba'), song('jive')], fadeSec: 2, restSec: 5, restSound: { kind: 'silence' } };
// 0-30 samba, 30-35 descanso, 35-65 rumba, 65-70 descanso, 70-100 jive.
const timeline = buildTimeline([3000, 3000, 3000], 500, 100);

const state = () => controller.store.getState();

beforeEach(() => {
  let next = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${(next += 1)}`);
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
  audio = new FakeAudio();
  engine = new HtmlAudioEngine(audio as unknown as HTMLAudioElement);
  library = { onSuspend: vi.fn<() => void>(), onResume: vi.fn<() => void>() };
  engine.acquire('library', library).setRate(0.8);
  discard = vi.fn<() => Promise<void>>(async () => undefined);
  allowSleep = vi.fn<() => void>();
  render = vi.fn(async (): Promise<RenderedSimulation> => ({ blob: new Blob(['wav']), timeline, channels: 2, restSoundFailed: false, discard }));
  controller = new SimulationController({
    engine,
    render: render as never,
    describe: (songs, kind, dance) => ({ title: kind === 'rest' ? 'Descanso' : songs[dance]!.title, artist: '', album: '', artwork: [] }),
    keepScreenAwake: () => allowSleep,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function startPlaying() {
  controller.start(plan);
  await settle();
  await settle();
}

it('habilita el audio dentro del toque, suspende la biblioteca y suena a velocidad normal', async () => {
  controller.start(plan);
  expect(audio.playCalls).toHaveLength(1);
  expect(library.onSuspend).toHaveBeenCalledOnce();
  expect(state().phase).toBe('preparing');
  await settle();
  expect(state()).toMatchObject({ phase: 'running', playing: true, mono: false });
  expect(audio.playbackRate).toBe(1);
});

it('si el sonido del descanso no se pudo leer, la final suena igual y avisa', async () => {
  render.mockResolvedValue({ blob: new Blob(['wav']), timeline, channels: 2, restSoundFailed: true, discard });
  await startPlaying();
  expect(state()).toMatchObject({ phase: 'running', playing: true, restSoundFailed: true });
});

it('salta, vuelve y actualiza los metadatos solo según la posición del audio', async () => {
  await startPlaying();
  expect(mediaSession.metadata?.title).toBe('Tema samba');
  audio.advanceTo(31);
  expect(mediaSession.metadata?.title).toBe('Descanso');
  controller.skip();
  expect(audio.currentTime).toBe(35);
  expect(mediaSession.metadata?.title).toBe('Tema rumba');
  audio.advanceTo(45);
  mediaActions.get('previoustrack')!({});
  expect(audio.currentTime).toBe(35);
  mediaActions.get('previoustrack')!({});
  expect(audio.currentTime).toBe(0);
  mediaActions.get('nexttrack')!({});
  mediaActions.get('nexttrack')!({});
  expect(audio.currentTime).toBe(70);
  // En el último baile no hay a dónde saltar.
  controller.skip();
  expect(audio.currentTime).toBe(70);
});

it('pausa y reanuda; en pausa la pantalla puede apagarse', async () => {
  await startPlaying();
  controller.toggle();
  expect(audio.paused).toBe(true);
  expect(state().playing).toBe(false);
  expect(allowSleep).toHaveBeenCalledOnce();
  controller.toggle();
  expect(state().playing).toBe(true);
});

it('al terminar borra los temporales y devuelve el audio a la biblioteca', async () => {
  await startPlaying();
  audio.finish();
  expect(state().phase).toBe('finished');
  expect(allowSleep).toHaveBeenCalledOnce();
  expect(discard).toHaveBeenCalledOnce();
  expect(library.onResume).toHaveBeenCalledOnce();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
  controller.repeat();
  await settle();
  expect(state().phase).toBe('running');
});

it('cancelar mientras prepara aborta el render y descarta uno que llegue tarde', async () => {
  let signal: AbortSignal | undefined;
  const late = new EventTarget();
  const lateRender: RenderedSimulation = { blob: new Blob(), timeline, channels: 2, restSoundFailed: false, discard };
  render.mockImplementation((_plan: unknown, given: AbortSignal) => {
    signal = given;
    return new Promise((resolve) => late.addEventListener('done', () => resolve(lateRender)));
  });
  controller.start(plan);
  controller.cancel();
  expect(signal?.aborted).toBe(true);
  expect(state().phase).toBe('idle');
  late.dispatchEvent(new Event('done'));
  await settle();
  expect(discard).toHaveBeenCalledOnce();
  expect(state().phase).toBe('idle');
  expect(library.onResume).toHaveBeenCalledOnce();
});

it('si el navegador rechaza el inicio, queda lista y espera un toque', async () => {
  audio.playError = new DOMException('', 'NotAllowedError');
  await startPlaying();
  expect(state().phase).toBe('ready');
  audio.playError = null;
  controller.toggle();
  expect(state()).toMatchObject({ phase: 'running', playing: true });
});

it('no interrumpe una rutina en curso', () => {
  const onSuspend = vi.fn();
  engine.acquire('routine', { onSuspend });
  controller.start(plan);
  expect(state().phase).toBe('idle');
  expect(onSuspend).not.toHaveBeenCalled();
});

it('informa qué canción falló y libera el elemento', async () => {
  render.mockRejectedValue(new RenderError({ kind: 'undecodable', title: 'Tema rumba' }));
  await startPlaying();
  expect(state()).toMatchObject({ phase: 'failed', failure: { kind: 'undecodable', title: 'Tema rumba' } });
  expect(library.onResume).toHaveBeenCalledOnce();
  controller.dismiss();
  expect(state().phase).toBe('idle');
});

it('para el conteo de uso, una final cuenta cuando empieza a sonar', async () => {
  vi.mocked(countUse).mockClear();
  controller.start(plan);
  controller.cancel();
  await settle();
  expect(countUse).not.toHaveBeenCalled();
  await startPlaying();
  expect(vi.mocked(countUse).mock.calls).toEqual([['final']]);
});
