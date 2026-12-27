import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const KEY = 'finalround.usage';
const ok = () => Promise.resolve(new Response(null, { status: 204 }));

let usage: typeof import('@/core/usage');
let stored: Map<string, string>;
let page: EventTarget & { visibilityState: string };
let standalone: boolean;
const fetchMock = vi.fn<typeof fetch>();

/** Como abrir la app de nuevo: módulo nuevo, mismo almacenamiento. */
async function open() {
  vi.resetModules();
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('document', page);
  usage = await import('@/core/usage');
  usage.startUsage();
}

const at = (hostname: string) => vi.stubGlobal('location', { hostname });
const flush = () => new Promise((resolve) => setTimeout(resolve));
const comeBack = () => page.dispatchEvent(new Event('visibilitychange'));
const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init!.body as string));
const saved = () => JSON.parse(stored.get(KEY)!);

const blocked = () => {
  throw new DOMException('bloqueado', 'SecurityError');
};

async function openAndSend() {
  await open();
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date'] });
  stored = new Map();
  standalone = false;
  fetchMock.mockReset().mockImplementation(ok);
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal('navigator', { userAgent: 'iPhone', maxTouchPoints: 5 });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: standalone }) });
  at('finalround.pages.dev');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('en otra dirección no hace nada', async () => {
  at('localhost');
  await openAndSend();
  comeBack();
  usage.setUsageEnabled(true);
  await flush();
  expect(usage.usageStore.getState().available).toBe(false);
  expect(sent()).toEqual([]);
  expect(stored.size).toBe(0);
});

test('al abrirla envía un registro anónimo', async () => {
  await openAndSend();
  expect(usage.usageStore.getState()).toEqual({ available: true, enabled: true });
  expect(fetchMock.mock.calls[0]![0]).toBe('/api/usage');
  expect(sent()).toEqual([
    { id: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/), installed: false, platform: 'ios', version: __APP_VERSION__ },
  ]);
});

test('conserva el número y lo elegido en la 0.8.0', async () => {
  stored.set(KEY, JSON.stringify({ noticed: true, enabled: true, id: 'viejo' }));
  await openAndSend();
  expect(sent()[0].id).toBe('viejo');
  stored.set(KEY, JSON.stringify({ noticed: true, enabled: false }));
  await openAndSend();
  expect(usage.usageStore.getState().enabled).toBe(false);
  expect(sent()).toHaveLength(1);
});

test('envía una vez por día, también si queda abierta', async () => {
  await openAndSend();
  comeBack();
  await flush();
  expect(sent()).toHaveLength(1);
  vi.setSystemTime('2027-01-11T00:01:00Z');
  comeBack();
  await flush();
  expect(sent()).toHaveLength(2);
  expect(sent()[1].id).toBe(sent()[0].id);
});

test('al abrir otro día envía con el mismo número', async () => {
  await openAndSend();
  vi.setSystemTime('2027-01-12T10:00:00Z');
  await open();
  await flush();
  expect(sent()).toHaveLength(2);
  expect(sent()[1].id).toBe(sent()[0].id);
});

test('al ocultarse no envía', async () => {
  await openAndSend();
  vi.setSystemTime('2027-01-11T00:01:00Z');
  page.visibilityState = 'hidden';
  comeBack();
  await flush();
  expect(sent()).toHaveLength(1);
});

test('envía otra vez si ese día pasa a instalada, y no al revés', async () => {
  await openAndSend();
  standalone = true;
  comeBack();
  await flush();
  standalone = false;
  comeBack();
  await flush();
  expect(sent().map(({ installed }) => installed)).toEqual([false, true]);
});

test.each([
  ['sin conexión', () => Promise.reject(new TypeError('sin conexión'))],
  ['503', () => Promise.resolve(new Response(null, { status: 503 }))],
  ['200 inesperado', () => Promise.resolve(new Response('<html>'))],
])('si falla (%s), prueba al volver', async (_, failure) => {
  fetchMock.mockImplementationOnce(failure);
  await openAndSend();
  comeBack();
  await flush();
  comeBack();
  await flush();
  expect(sent()).toHaveLength(2);
});

test('un envío colgado se corta y no frena los siguientes', async () => {
  const limit = new AbortController();
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
  fetchMock.mockImplementationOnce(
    (_, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('cortado')))),
  );
  await openAndSend();
  limit.abort();
  await flush();
  comeBack();
  await flush();
  expect(sent()).toHaveLength(2);
});

test('volver dos veces con un envío en curso no lo repite', async () => {
  await open();
  comeBack();
  comeBack();
  await flush();
  expect(sent()).toHaveLength(1);
});

test('apagarlo borra el número y encenderlo crea otro', async () => {
  await openAndSend();
  usage.setUsageEnabled(false);
  expect(saved()).toEqual({ enabled: false });
  expect(usage.usageStore.getState()).toEqual({ available: true, enabled: false });
  vi.setSystemTime('2027-01-11T12:00:00Z');
  comeBack();
  await open();
  await flush();
  expect(usage.usageStore.getState().enabled).toBe(false);
  expect(sent()).toHaveLength(1);
  usage.setUsageEnabled(true);
  await flush();
  expect(sent()).toHaveLength(2);
  expect(sent()[1].id).not.toBe(sent()[0].id);
});

test('apagarlo con un envío en curso no recupera el número viejo', async () => {
  let finish!: (response: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await open();
  usage.setUsageEnabled(false);
  finish(new Response(null, { status: 204 }));
  await flush();
  expect(saved()).toEqual({ enabled: false });
});

test('encenderlo mientras termina el envío anterior cuenta el número nuevo', async () => {
  let finish!: (response: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await open();
  usage.setUsageEnabled(false);
  usage.setUsageEnabled(true);
  finish(new Response(null, { status: 204 }));
  await flush();
  expect(sent()).toHaveLength(2);
  expect(saved().id).toBe(sent()[1].id);
  comeBack();
  await flush();
  expect(sent()).toHaveLength(2);
});

test('sin localStorage no cuenta', async () => {
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  await openAndSend();
  expect(usage.usageStore.getState()).toMatchObject({ available: false });
  expect(sent()).toEqual([]);
});

test.each(['{', 'null', '"hola"', '{"enabled":1}'])('un estado dañado se trata como nuevo: %s', async (damaged) => {
  stored.set(KEY, damaged);
  await open();
  expect(usage.usageStore.getState()).toEqual({ available: true, enabled: true });
});
