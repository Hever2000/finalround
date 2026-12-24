import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { makeMusic } from '../tests/helpers/music';
import { wavFrom } from '../tests/helpers/wav';
import { audioPaused, chooseDance, closeSummary, expectAdvancing, importFiles, wav } from './helpers';

/** Chrome usa este archivo como si fuera el micrófono, en bucle. */
const RATE = 48_000;
const microphoneFile = join(mkdtempSync(join(tmpdir(), 'finalround-')), 'microfono.wav');
writeFileSync(microphoneFile, wavFrom(makeMusic('samba', { bpm: 102, seconds: 40, sampleRate: RATE, seed: 21 }), RATE));

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${microphoneFile}`] },
});

interface Probe {
  tracks: MediaStreamTrack[];
  contexts: AudioContext[];
  constraints: MediaStreamConstraints[];
}

let problems: string[];

/** Observa las API del navegador sin reemplazarlas: el micrófono y el audio son los reales de Chrome. */
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.addInitScript(() => {
    const probe: Probe = { tracks: [], contexts: [], constraints: [] };
    Object.assign(window, { probe });
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      probe.constraints.push(constraints!);
      const stream = await open(constraints);
      probe.tracks.push(...stream.getTracks());
      return stream;
    };
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        // El del reproductor pide su propia latencia, y queda suspendido para el próximo uso.
        if (!options?.latencyHint) probe.contexts.push(this);
      }
    };
  });
});

test.afterEach(() => {
  expect(problems).toEqual([]);
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const probeOf = (page: Page) =>
  page.evaluate(() => {
    const { probe } = window as unknown as { probe: Probe };
    return {
      tracks: probe.tracks.map((track) => track.readyState),
      contexts: probe.contexts.map((context) => context.state),
      settings: probe.tracks.map((track) => track.getSettings()),
      constraints: probe.constraints,
    };
  });
const expectReleased = (page: Page) =>
  expect.poll(async () => {
    const { tracks, contexts } = await probeOf(page);
    return { tracks: tracks.length > 0 && tracks.every((state) => state === 'ended'), contexts: contexts.every((state) => state === 'closed') };
  }).toEqual({ tracks: true, contexts: true });

async function listen(page: Page) {
  await page.goto('/bpm');
  await button(page, 'Micrófono').click();
  await expect(page.getByText('no se graba, no se guarda y no se envía')).toBeVisible();
  // Sin baile no se sabe en qué octava contar: primero hay que elegirlo.
  await expect(button(page, 'Empezar a escuchar')).toBeDisabled();
  await chooseDance(page, 'Samba');
  await button(page, 'Empezar a escuchar').click();
  await expect(page.getByRole('meter')).toBeVisible();
}

test('mide en vivo sin guardar ni enviar nada, y al detener suelta el micrófono', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  const requests: string[] = [];
  await listen(page);
  page.on('request', (request) => requests.push(`${request.method()} ${request.url()}`));
  await expect(page.getByText('Tempo estable')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId('bpm-value')).toHaveText(/^≈5[12] BPM$/);
  expect(Number(await page.getByRole('meter').getAttribute('aria-valuenow'))).toBeGreaterThan(15);
  await expect(page.getByTestId('elapsed')).toContainText(/0:[1-4]\d/);
  const { tracks, settings, constraints } = await probeOf(page);
  expect(tracks).toEqual(['live']);
  expect(constraints).toEqual([{ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }]);
  expect(settings[0]).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
  // Todavía midiendo no se ofrece guardar.
  await expect(button(page, 'Guardar en una canción')).toHaveCount(0);

  await button(page, 'Detener').click();
  await expectReleased(page);
  await expect(page.getByTestId('bpm-value')).toHaveText(/^≈5[12] BPM$/);
  await expect(button(page, 'Guardar en una canción')).toBeVisible();
  expect(requests).toEqual([]);
  const stored = await page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name));
  expect(stored).toEqual(['finalround']);
});

test('salir de la pantalla o cambiar de modo suelta el micrófono', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await listen(page);
  await page.getByRole('link', { name: 'Mi música' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mi música');
  await expectReleased(page);

  await page.getByRole('link', { name: 'Analizador BPM' }).click();
  await button(page, 'Empezar a escuchar').click();
  await expect(page.getByRole('meter')).toBeVisible();
  await button(page, 'A mano').click();
  await expectReleased(page);
});

test('pausa la música para escuchar, y deja de escuchar si la música vuelve o la app se oculta', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await page.goto('/library/dance/tango');
  await button(page, 'Importar canciones').click();
  await importFiles(page, [wav('Tema.wav', 60, 300)]);
  await closeSummary(page);
  await button(page, 'Reproducir Tema').click();
  await expectAdvancing(page);

  await page.getByRole('link', { name: 'Analizador BPM' }).click();
  await button(page, 'Micrófono').click();
  await chooseDance(page, 'Tango');
  await button(page, 'Empezar a escuchar').click();
  await expect(page.getByRole('meter')).toBeVisible();
  expect(await audioPaused(page)).toBe(true);
  await page.getByRole('region', { name: 'Reproductor' }).getByRole('button', { name: 'Reproducir', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('empezó a sonar música');
  await expectReleased(page);
  await expectAdvancing(page);

  await button(page, 'Empezar a escuchar').click();
  await expect(page.getByRole('meter')).toBeVisible();
  // Playwright no puede ocultar la página de verdad: se simula el aviso del navegador.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('alert')).toContainText('saliste de la app');
  await expectReleased(page);
});

test('permiso denegado: lo explica y no deja nada abierto', async ({ page, browser }) => {
  const client = await browser.newBrowserCDPSession();
  await page.goto('/bpm');
  await client.send('Browser.setPermission', {
    permission: { name: 'microphone' },
    setting: 'denied',
    origin: new URL(page.url()).origin,
    browserContextId: (await (await page.context().newCDPSession(page)).send('Target.getTargetInfo')).targetInfo.browserContextId,
  });
  await button(page, 'Micrófono').click();
  await chooseDance(page, 'Tango');
  await button(page, 'Empezar a escuchar').click();
  await expect(page.getByRole('alert')).toContainText('El micrófono está bloqueado');
  await expect(button(page, 'Empezar a escuchar')).toBeVisible();
  const { tracks, contexts } = await probeOf(page);
  expect(tracks).toEqual([]);
  expect(contexts).toEqual(['closed']);
});
