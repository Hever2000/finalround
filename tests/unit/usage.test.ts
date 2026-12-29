import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { COUNTS } from '../../functions/_metrics/names';

const KEY = 'finalround.usage';
const ok = () => Promise.resolve(new Response(null, { status: 204 }));

let usage: typeof import('@/core/usage');
let stored: Map<string, string>;
let page: EventTarget & { visibilityState: string };
let windowEvents: EventTarget;
let standalone: boolean;
let navigation: 'navigate' | 'reload';
const fetchMock = vi.fn<typeof fetch>();

/** Como abrir la app de nuevo: módulo nuevo, mismo almacenamiento. */
async function open() {
  vi.resetModules();
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('document', page);
  windowEvents = new EventTarget();
  vi.stubGlobal('window', Object.assign(windowEvents, { matchMedia: () => ({ matches: standalone }) }));
  usage = await import('@/core/usage');
  usage.startUsage();
}

const at = (hostname: string) => vi.stubGlobal('location', { hostname });
const flush = () => new Promise((resolve) => setTimeout(resolve));
const comeBack = () => {
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
};
const hide = () => {
  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
};
const MIN = 60_000;
const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** Volver espera un momento por si la música siguió sonando. */
const settle = async () => {
  hide();
  await flush();
};
const today = (day = '2027-01-10') => saved().days[day];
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
  navigation = 'navigate';
  vi.stubGlobal('performance', { getEntriesByType: () => [{ type: navigation }] });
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
    { id: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/), installed: false, platform: 'ios', version: __APP_VERSION__, days: { '2027-01-10': { opens: 1 } } },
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

test('sin nada nuevo envía una vez por día, también si queda abierta', async () => {
  await openAndSend();
  comeBack();
  await flush();
  expect(sent()).toHaveLength(1);
  // En Argentina todavía son las 23:59 del mismo día.
  vi.setSystemTime('2027-01-11T02:59:00Z');
  hide();
  pass(MIN);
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

test('al ocultarse envía solo si hay algo nuevo', async () => {
  await openAndSend();
  hide();
  await flush();
  expect(sent()).toHaveLength(1);
  comeBack();
  usage.countUse('backup');
  hide();
  await flush();
  expect(sent()).toHaveLength(2);
  expect(sent()[1].days).toEqual({ '2027-01-10': { opens: 1, backup: 1 } });
  expect(fetchMock.mock.calls[1]![1]!.keepalive).toBe(true);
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
  expect(() => usage.countUse('backup')).not.toThrow();
  expect(() => hear(20)).not.toThrow();
  expect(sent()).toEqual([]);
});

test.each(['{', 'null', '"hola"', '{"enabled":1}'])('un estado dañado se trata como nuevo: %s', async (damaged) => {
  stored.set(KEY, damaged);
  await open();
  expect(usage.usageStore.getState()).toEqual({ available: true, enabled: true });
});

/** Suena música hasta ahora. */
function hear(seconds: number, source: 'library' | 'simulation' | 'routine' = 'library') {
  const from = Date.now();
  pass(seconds * 1000);
  usage.countListening(source, seconds, from, Date.now());
}

test('cada vez que se abre es una entrada', async () => {
  await openAndSend();
  await openAndSend();
  expect(today()).toEqual({ opens: 2 });
  expect(sent()[1].days).toEqual({ '2027-01-10': { opens: 2 } });
});

test.each([
  [29, 1],
  [30, 2],
])('volver después de %i minutos deja %i entradas', async (minutes, opens) => {
  await openAndSend();
  hide();
  pass(minutes * MIN);
  comeBack();
  await settle();
  expect(today().opens).toBe(opens);
});

test('volver cuenta también si la app queda abierta', async () => {
  vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00Z'), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  await open();
  hide();
  pass(40 * MIN);
  comeBack();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(sent().at(-1).days).toEqual({ '2027-01-10': { opens: 2 } });
});

test('estar mucho tiempo en la app no la vuelve a contar', async () => {
  await openAndSend();
  pass(90 * MIN);
  hide();
  pass(5 * MIN);
  comeBack();
  await settle();
  expect(today().opens).toBe(1);
});

test('la recarga de una actualización sigue la misma entrada; una más tarde es otra', async () => {
  await openAndSend();
  navigation = 'reload';
  pass(50 * MIN);
  windowEvents.dispatchEvent(new Event('pagehide'));
  await openAndSend();
  expect(today().opens).toBe(1);
  windowEvents.dispatchEvent(new Event('pagehide'));
  pass(30 * MIN);
  await openAndSend();
  expect(today().opens).toBe(2);
});

test('entrenar con el teléfono bloqueado no es otra entrada', async () => {
  await openAndSend();
  hide();
  for (let minute = 0; minute < 45; minute += 1) hear(60, 'routine');
  comeBack();
  await settle();
  expect(today()).toEqual({ opens: 1, 'heard.routine': 2700 });
});

test('si iOS suspendió la página y avisa al volver lo que sonó, tampoco', async () => {
  await openAndSend();
  hide();
  const from = Date.now();
  pass(45 * MIN);
  comeBack();
  usage.countListening('routine', 2700, from, Date.now());
  await settle();
  expect(today()).toEqual({ opens: 1, 'heard.routine': 2700 });
});

test('poner música apenas se vuelve no esconde la entrada', async () => {
  await openAndSend();
  hide();
  pass(45 * MIN);
  comeBack();
  hear(1);
  await settle();
  expect(today().opens).toBe(2);
});

test('la música se guarda cada 15 segundos, no en cada aviso', async () => {
  await openAndSend();
  const write = vi.spyOn(localStorage, 'setItem');
  hear(0.25);
  write.mockClear();
  for (let tick = 0; tick < 58; tick += 1) hear(0.25);
  expect(write).not.toHaveBeenCalled();
  hear(0.25);
  expect(write).toHaveBeenCalledOnce();
  expect(today()).toEqual({ opens: 1, music: 1, 'heard.library': 15 });
});

test('lo que quedaba por guardar entra al ocultarse, y las fracciones no se pierden', async () => {
  await openAndSend();
  hear(5.6);
  hide();
  comeBack();
  hear(5.6);
  windowEvents.dispatchEvent(new Event('pagehide'));
  expect(today()['heard.library']).toBe(11);
});

test('una canción que cruza la medianoche de Argentina suma a los dos días', async () => {
  vi.setSystemTime('2027-01-11T02:59:00Z');
  await openAndSend();
  hear(180, 'simulation');
  expect(saved().days).toEqual({ '2027-01-10': { opens: 1, 'heard.simulation': 60 }, '2027-01-11': { 'heard.simulation': 120 } });
});

test('una función suma cada vez, salvo las que cuentan una vez por entrada', async () => {
  await openAndSend();
  usage.countUse('import');
  usage.countUse('import');
  usage.countUse('speed', { oncePerOpen: true });
  usage.countUse('speed', { oncePerOpen: true });
  expect(today()).toEqual({ opens: 1, import: 2, speed: 1 });
  hide();
  pass(30 * MIN);
  comeBack();
  await settle();
  usage.countUse('speed', { oncePerOpen: true });
  expect(today()).toEqual({ opens: 2, import: 2, speed: 2 });
});

test('si la respuesta se pierde, repite los mismos totales', async () => {
  fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError('se cortó')));
  await openAndSend();
  comeBack();
  await flush();
  expect(sent()[1]).toEqual(sent()[0]);
});

test('lo que pasa durante un envío sale en el siguiente', async () => {
  let finish!: (response: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  await open();
  usage.countUse('backup');
  hide();
  finish(new Response(null, { status: 204 }));
  await flush();
  expect(sent().map(({ days }) => days['2027-01-10'])).toEqual([{ opens: 1 }, { opens: 1, backup: 1 }]);
  comeBack();
  await flush();
  expect(sent()).toHaveLength(2);
});

test('un día sin conexión se envía después con su fecha, y confirmado se borra', async () => {
  fetchMock.mockImplementation(() => Promise.reject(new TypeError('sin conexión')));
  await openAndSend();
  vi.setSystemTime('2027-01-12T12:00:00Z');
  fetchMock.mockImplementation(ok);
  await openAndSend();
  expect(sent().at(-1).days).toEqual({ '2027-01-10': { opens: 1 }, '2027-01-12': { opens: 1 } });
  expect(saved().days).toEqual({ '2027-01-12': { opens: 1 } });
});

test('no guarda días que el servidor ya no acepta, ni del futuro', async () => {
  const days = { '2026-12-26': { opens: 1 }, '2026-12-27': { opens: 1 }, '2028-01-01': { opens: 1 } };
  stored.set(KEY, JSON.stringify({ enabled: true, id: 'a', days, revision: 3 }));
  fetchMock.mockImplementation(() => Promise.reject(new TypeError('sin conexión')));
  await openAndSend();
  expect(Object.keys(saved().days)).toEqual(['2026-12-27', '2027-01-10']);
});

test('dos pestañas suman sin pisarse', async () => {
  await openAndSend();
  const first = usage;
  await openAndSend();
  first.countUse('backup');
  usage.countUse('backup');
  first.countUse('import');
  expect(today()).toEqual({ opens: 2, backup: 2, import: 1 });
});

test('apagarlo borra los totales, y apagado no cuenta nada', async () => {
  await openAndSend();
  hear(10);
  usage.countUse('backup');
  usage.setUsageEnabled(false);
  hear(30);
  usage.countUse('backup');
  hide();
  windowEvents.dispatchEvent(new Event('pagehide'));
  await flush();
  expect(saved()).toEqual({ enabled: false });
  usage.setUsageEnabled(true);
  await flush();
  expect(sent().at(-1).days).toEqual({ '2027-01-10': { opens: 1 } });
});

test('si deja de poder guardar, no falla', async () => {
  await openAndSend();
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: blocked });
  hear(20);
  usage.countUse('backup');
  hide();
  await flush();
  expect(sent()).toHaveLength(1);
});

test('el servidor conoce todo lo que la app cuenta', () => {
  expect(new Set<string>(COUNTS)).toEqual(new Set(['opens', ...usage.USE_NAMES]));
});
