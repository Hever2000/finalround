import { expect, test, type Page } from '@playwright/test';
import { wavFrom } from '../tests/helpers/wav';
import { audioPaused, closeSummary, importFiles } from './helpers';

/**
 * Cambio de velocidad en vivo, sobre el build y su CSP. Graba lo que el worklet
 * manda a los parlantes y mide sobre esa grabación, no sobre lo que la app dice.
 */

const RATE = 44_100;
const SECONDS = 60;
const TONE = 440;
/** Un segundo tono sube con el tema: su frecuencia delata qué punto se está oyendo. */
const GUIDE_FROM = 2000;
const GUIDE_SLOPE = 100;

function guidedTone(name: string, seconds: number) {
  const samples = new Float32Array(seconds * RATE);
  for (let i = 0; i < samples.length; i += 1) {
    const time = i / RATE;
    samples[i] =
      0.4 * Math.sin(2 * Math.PI * TONE * time) + 0.2 * Math.sin(2 * Math.PI * (GUIDE_FROM * time + (GUIDE_SLOPE * time * time) / 2));
  }
  return { name, mimeType: 'audio/wav', buffer: Buffer.from(wavFrom(samples, RATE)) };
}

interface Probe {
  context: AudioContext;
  chunks: Float32Array[];
  /** Instante del contexto en que empezó a grabar. */
  start: number;
  /** Escrituras sobre el elemento: qué, si estaba mudo y dónde iba. */
  writes: { what: 'rate' | 'muted'; value: number | boolean; audible: boolean; position: number; time: number }[];
  steps: { time: number; rate: number }[];
}
type Probed = typeof globalThis & { probe: Probe };

/** Se cuela antes que la app: graba la salida y anota lo que se le escribe al elemento. */
function installProbe() {
  const probe = { context: null, chunks: [], start: Infinity, writes: [], steps: [] } as unknown as Probe;
  (globalThis as Probed).probe = probe;
  const heardTime = () => (probe.context ? probe.context.currentTime - probe.context.outputLatency : 0);
  const connect = AudioNode.prototype.connect;
  const link = (from: AudioNode, to: AudioNode) => (connect as (this: AudioNode, to: AudioNode) => AudioNode).call(from, to);
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    if (args[0] instanceof AudioDestinationNode && this.context instanceof AudioContext) {
      const { context } = this;
      probe.context = context;
      // La CSP no admite un worklet de prueba: graba con el que la app usa para el micrófono.
      void (async () => {
        // `sw.js` nombra todos los archivos, pero sin conexión no se puede leer.
        const name = /assets\/capture\.worklet-[^"]+\.js/;
        const url = localStorage.getItem('recorder') ?? name.exec(await (await fetch('/sw.js')).text())![0];
        localStorage.setItem('recorder', url);
        await context.audioWorklet.addModule(`/${url}`);
        const recorder = new AudioWorkletNode(context, 'finalround-capture', { processorOptions: { decimation: 1 } });
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = ({ data }) => probe.chunks.push(data);
        recorder.port.onmessage = ({ data }) => (probe.start = Math.min(probe.start, context.currentTime - data.elapsed));
        recorder.port.postMessage(port2, [port2]);
        link(this, recorder);
        link(recorder, context.destination);
      })();
    }
    return (connect as (...values: unknown[]) => AudioNode).apply(this, args);
  } as typeof connect;
  for (const [name, what] of [['playbackRate', 'rate'], ['muted', 'muted']] as const) {
    const { get, set } = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, name)!;
    Object.defineProperty(HTMLMediaElement.prototype, name, {
      get,
      set(this: HTMLMediaElement, value: number | boolean) {
        probe.writes.push({ what, value, audible: !this.paused && !this.muted, position: this.currentTime, time: heardTime() });
        set!.call(this, value);
      },
    });
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installProbe);
  await page.goto('/library/dance/tango');
  await page.getByRole('button', { name: 'Importar canciones' }).click();
  // La última importada va primero: después de «Guia» sigue «Otra».
  await importFiles(page, [guidedTone('Otra.wav', 20), guidedTone('Guia.wav', SECONDS)]);
  await closeSummary(page);
  await page.getByRole('button', { name: 'Reproducir Guia' }).click();
  await page.getByRole('region', { name: 'Reproductor' }).getByRole('link').click();
  await expect(page.getByRole('slider', { name: 'Velocidad' })).toBeVisible();
  // Tiempo de sobra para decodificar por adelantado.
  await page.waitForTimeout(1500);
});

const muted = (page: Page) => page.evaluate(() => document.querySelector('audio')!.muted);

/** Un dedo inquieto: un valor cada 16 ms, entre 0,5 y 1,5, sin soltar. */
async function drag(page: Page, seconds: number, from = 0.5, to = 1.5) {
  await page.getByRole('slider', { name: 'Velocidad' }).evaluate(
    async (slider: HTMLInputElement, options) => {
      const { probe } = globalThis as Probed;
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      const start = performance.now();
      for (;;) {
        const elapsed = (performance.now() - start) / 1000;
        if (elapsed > options.seconds) break;
        const middle = (options.from + options.to) / 2;
        const rate = Math.round((middle + ((options.to - options.from) / 2) * Math.sin(elapsed * 5)) * 100) / 100;
        setValue.call(slider, String(rate));
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        if (probe.steps.at(-1)?.rate !== rate) probe.steps.push({ time: probe.context.currentTime, rate });
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    },
    { seconds, from, to },
  );
}

interface Recording {
  sampleRate: number;
  /** Instante del contexto de la primera muestra. */
  start: number;
  samples: Float32Array;
}

async function readRecording(page: Page): Promise<Recording> {
  const { chunks, ...rest } = await page.evaluate(() => {
    const { context, chunks: list, start } = (globalThis as Probed).probe;
    return { sampleRate: context.sampleRate, start, chunks: list.map((chunk) => Array.from(chunk)) };
  });
  return { ...rest, samples: Float32Array.from(chunks.flat()) };
}

const slice = ({ samples, sampleRate, start }: Recording, from: number, to: number) =>
  samples.subarray(Math.max(0, Math.round((from - start) * sampleRate)), Math.round((to - start) * sampleRate));

/** Nivel más bajo en ventanas de 5 ms, respecto del habitual. */
function lowestLevel(samples: Float32Array, sampleRate: number): number {
  const size = Math.round(sampleRate * 0.005);
  const levels: number[] = [];
  for (let start = 0; start + size <= samples.length; start += size) {
    let sum = 0;
    for (let i = start; i < start + size; i += 1) sum += samples[i]! ** 2;
    levels.push(Math.sqrt(sum / size));
  }
  const usual = levels.toSorted((a, b) => a - b)[Math.floor(levels.length / 2)]!;
  return Math.min(...levels) / usual;
}

function frequencyNear(samples: Float32Array, sampleRate: number, from: number, to: number, step: number): number {
  let best = 0;
  let strongest = -1;
  for (let frequency = from; frequency <= to; frequency += step) {
    let real = 0;
    let imaginary = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / samples.length);
      const angle = (2 * Math.PI * frequency * i) / sampleRate;
      real += window * samples[i]! * Math.cos(angle);
      imaginary += window * samples[i]! * Math.sin(angle);
    }
    const strength = real ** 2 + imaginary ** 2;
    if (strength > strongest) [strongest, best] = [strength, frequency];
  }
  return best;
}

/** Punto del tema que se oye en un instante, según la grabación. */
function heardPosition(recording: Recording, time: number, near: number): number {
  const samples = slice(recording, time - 0.05, time + 0.05);
  const center = GUIDE_FROM + GUIDE_SLOPE * near;
  return (frequencyNear(samples, recording.sampleRate, center - 100, center + 100, 1) - GUIDE_FROM) / GUIDE_SLOPE;
}

const readProbe = (page: Page) =>
  page.evaluate(() => {
    const { writes, steps } = (globalThis as Probed).probe;
    return { writes, steps };
  });

test('la velocidad cambia cientos de veces sin un corte, con el mismo tono y en el punto justo', async ({ page }) => {
  test.slow();
  await drag(page, 8);
  await page.waitForTimeout(2500);
  expect(await muted(page)).toBe(true);
  const { writes, steps } = await readProbe(page);
  const recording = await readRecording(page);
  expect(steps.length).toBeGreaterThan(200);

  const entered = writes.find(({ what, value }) => what === 'muted' && value === true)!;
  const from = entered.time + 0.2;
  const to = steps.at(-1)!.time + 2;
  const live = slice(recording, from, to);

  // Sin huecos ni temblores.
  const lowest = lowestLevel(live, recording.sampleRate);
  expect(lowest).toBeGreaterThan(0.7);
  // El medidor sí ve un hueco de 10 ms.
  const broken = live.slice();
  broken.fill(0, live.length / 2, live.length / 2 + recording.sampleRate * 0.01);
  expect(lowestLevel(broken, recording.sampleRate)).toBeLessThan(0.1);

  // Mismo tono en todo el recorrido.
  const pitches: number[] = [];
  for (let at = from; at + 0.5 < to; at += 0.5) {
    pitches.push(frequencyNear(slice(recording, at, at + 0.5), recording.sampleRate, TONE - 15, TONE + 15, 0.5));
  }
  for (const pitch of pitches) expect(Math.abs(pitch - TONE)).toBeLessThanOrEqual(2);

  // La posición avanza según la integral de la velocidad pedida.
  const jumpIn = heardPosition(recording, entered.time, entered.position) - entered.position;
  let expected = heardPosition(recording, from, entered.position);
  let worst = 0;
  let last = 0;
  let next = from;
  const rateAt = (time: number) => steps.findLast((step) => step.time + 0.09 <= time)?.rate ?? 1;
  for (let time = from; time < to - 0.1; time += 0.001) {
    if (time >= next) {
      last = Math.abs(heardPosition(recording, time, expected) - expected);
      worst = Math.max(worst, last);
      next += 0.5;
    }
    expected += rateAt(time) * 0.001;
  }
  // Durante el arrastre la guía cambia dentro de la ventana de medición; ya quieta, se mide mejor.
  expect(worst).toBeLessThan(0.1);
  expect(last).toBeLessThan(0.06);
  expect(Math.abs(jumpIn)).toBeLessThan(0.1);

  // El elemento cambió de velocidad solo mientras estaba mudo.
  const rates = writes.filter(({ what, time }) => what === 'rate' && time > 0);
  expect(rates.length).toBeGreaterThan(0);
  expect(rates.filter(({ audible }) => audible)).toEqual([]);

  console.log(
    `cambios ${steps.length}, nivel mínimo ${lowest.toFixed(2)}, tono ${Math.min(...pitches)}-${Math.max(...pitches)} Hz, desvío máximo ${(worst * 1000).toFixed(0)} ms y final ${(last * 1000).toFixed(0)} ms, salto al entrar ${(jumpIn * 1000).toFixed(0)} ms`,
  );
});

for (const settled of [true, false]) {
  test(`al ocultar la app ${settled ? 'con la velocidad elegida' : 'a mitad de un arrastre'}, el elemento sigue audible en el mismo punto`, async ({ page }) => {
    await drag(page, 3, 0.6, 1);
    if (settled) await page.waitForTimeout(2500);
    expect(await muted(page)).toBe(true);
    const hidden = await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      const { context } = (globalThis as Probed).probe;
      const time = context.currentTime - context.outputLatency;
      document.dispatchEvent(new Event('visibilitychange'));
      // Sin ceder el control: con la pantalla bloqueada puede no haber otra oportunidad.
      const audio = document.querySelector('audio')!;
      return { time, muted: audio.muted, paused: audio.paused, position: audio.currentTime, rate: audio.playbackRate };
    });
    expect(hidden).toMatchObject({ muted: false, paused: false });
    const { steps } = await readProbe(page);
    expect(hidden.rate).toBe(steps.at(-1)!.rate);
    const jump = hidden.position - heardPosition(await readRecording(page), hidden.time - 0.05, hidden.position) - 0.05 * hidden.rate;
    console.log(`salto al volver al elemento: ${(jump * 1000).toFixed(0)} ms`);
    expect(Math.abs(jump)).toBeLessThan(0.2);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (globalThis as Probed).probe.context.state)).toBe('closed');
    const later = await page.evaluate(() => document.querySelector('audio')!.currentTime);
    expect(later).toBeGreaterThan(hidden.position + 0.2);

    // Al volver, un toque alcanza para entrar en vivo otra vez, con un contexto nuevo.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.getByRole('heading', { level: 1 }).click();
    await page.waitForTimeout(1500);
    await drag(page, 1, 0.6, 1);
    await expect.poll(() => muted(page)).toBe(true);
    expect(await page.evaluate(() => (globalThis as Probed).probe.context.state)).toBe('running');
  });
}

test('pausar, seguir y pasar de tema en vivo deja sonando el elemento', async ({ page }) => {
  await drag(page, 1, 0.8, 1);
  await expect.poll(() => muted(page)).toBe(true);
  await page.getByRole('button', { name: 'Pausar' }).click();
  expect(await muted(page)).toBe(false);
  expect(await audioPaused(page)).toBe(true);
  await page.getByRole('button', { name: 'Reproducir', exact: true }).click();
  await drag(page, 1, 0.8, 1);
  await expect.poll(() => muted(page)).toBe(true);
  // Cerca del final: termina solo y sigue el próximo, en el elemento.
  await page.getByRole('slider', { name: 'Posición' }).fill(String(SECONDS - 2));
  await page.getByRole('slider', { name: 'Posición' }).blur();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Otra', { timeout: 15_000 });
  expect(await muted(page)).toBe(false);
  expect(await audioPaused(page)).toBe(false);
});

test('sin conexión, y con la CSP de producción, también entra en vivo', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Reproducir', exact: true }).click();
  await page.waitForTimeout(1500);
  await drag(page, 1);
  await expect.poll(() => muted(page)).toBe(true);
  await expect.poll(async () => (await readRecording(page)).samples.some((sample) => Math.abs(sample) > 0.1)).toBe(true);
});
