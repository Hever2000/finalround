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

async function openAndAccept() {
  await open();
  usage.usageNoticeShown();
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
  await openAndAccept();
  comeBack();
  usage.setUsageEnabled(true);
  await flush();
  expect(usage.usageStore.getState().available).toBe(false);
  expect(sent()).toEqual([]);
  expect(stored.size).toBe(0);
});

test('no envía nada hasta mostrar el aviso', async () => {
  await open();
  comeBack();
  await flush();
  expect(usage.usageStore.getState()).toEqual({ available: true, enabled: true, noticePending: true });
  expect(sent()).toEqual([]);
  usage.usageNoticeShown();
  await flush();
  expect(fetchMock.mock.calls[0]![0]).toBe('/api/usage');
  expect(sent()).toEqual([
    { id: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/), installed: false, platform: 'ios', version: __APP_VERSION__ },
  ]);
});

test('el aviso sigue a la vista hasta cerrarlo, y no vuelve a aparecer', async () => {
  await openAndAccept();
  expect(usage.usageStore.getState().noticePending).toBe(true);
  usage.closeUsageNotice();
  expect(usage.usageStore.getState().noticePending).toBe(false);
  await open();
  expect(usage.usageStore.getState().noticePending).toBe(false);
});

test('envía una vez por día, también si queda abierta', async () => {
  await openAndAccept();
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
  await openAndAccept();
  vi.setSystemTime('2027-01-12T10:00:00Z');
  await open();
  await flush();
  expect(sent()).toHaveLength(2);
  expect(sent()[1].id).toBe(sent()[0].id);
});

test('al ocultarse no envía', async () => {
  await openAndAccept();
  vi.setSystemTime('2027-01-11T00:01:00Z');
  page.visibilityState = 'hidden';
  comeBack();
  await flush();
  expect(sent()).toHaveLength(1);
});

test('envía otra vez si ese día pasa a instalada, y no al revés', async () => {
  await openAndAccept();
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
  await openAndAccept();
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
  await openAndAccept();
  limit.abort();
  await flush();
  comeBack();
  await flush();
  expect(sent()).toHaveLength(2);
});

test('volver dos veces con un envío en curso no lo repite', async () => {
  await open();
  usage.usageNoticeShown();
  comeBack();
  comeBack();
  await flush();
  expect(sent()).toHaveLength(1);
});

test('apagarlo borra el número y encenderlo crea otro', async () => {
  await openAndAccept();
  usage.setUsageEnabled(false);
  expect(saved()).toEqual({ noticed: true, enabled: false });
  expect(usage.usageStore.getState()).toEqual({ available: true, enabled: false, noticePending: false });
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
  usage.usageNoticeShown();
  usage.setUsageEnabled(false);
  finish(new Response(null, { status: 204 }));
  await flush();
  expect(saved()).toEqual({ noticed: true, enabled: false });
});

test('encenderlo mientras termina el envío anterior cuenta el número nuevo', async () => {
  let finish!: (response: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await open();
  usage.usageNoticeShown();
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

test('sin localStorage no cuenta ni avisa', async () => {
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  await openAndAccept();
  expect(usage.usageStore.getState()).toMatchObject({ available: false, noticePending: false });
  expect(sent()).toEqual([]);
});

test.each(['{', 'null', '"hola"', '{"noticed":1}'])('un estado dañado se trata como nuevo: %s', async (damaged) => {
  stored.set(KEY, damaged);
  await open();
  expect(usage.usageStore.getState()).toEqual({ available: true, enabled: true, noticePending: true });
});
