import { readFileSync } from 'node:fs';
import initSqlJs, { type Database as Sqlite } from 'sql.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { COUNTS, SECONDS } from '../../functions/_metrics/names';
import { onRequestPost, type Database } from '../../functions/api/usage';

const schema = readFileSync(new URL('../../metrics/schema.sql', import.meta.url), 'utf8');
const SITE = 'https://finalround.pages.dev';
const SQL = await initSqlJs();

let sqlite: Sqlite;
let DB: Database;

beforeEach(() => {
  sqlite = new SQL.Database();
  sqlite.run(schema);
  DB = {
    prepare: (sql) => ({
      bind: (...values) => ({ run: async () => sqlite.run(sql, values) }),
    }),
  };
});

afterEach(() => {
  vi.useRealTimers();
  sqlite.close();
});

const valid = { id: '3f2b8c1e-9d4a-4c7b-8e21-5a6b7c8d9e0f', installed: false, platform: 'ios', version: '0.8.0' };

const failing: Database = {
  prepare: () => ({ bind: () => ({ run: () => Promise.reject(new Error('límite diario')) }) }),
};

function send(body: unknown, { origin = SITE, env = { DB } }: { origin?: string | null; env?: { DB?: Database } } = {}) {
  const request = new Request(`${SITE}/api/usage`, {
    method: 'POST',
    headers: origin === null ? {} : { Origin: origin },
    body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
  });
  return onRequestPost({ request, env });
}

function query(sql: string): Record<string, unknown>[] {
  const [result] = sqlite.exec(sql);
  return (result?.values ?? []).map((row) => Object.fromEntries(row.map((value, index) => [result!.columns[index], value])));
}

const rows = () => query('SELECT * FROM usage');

const totals = () => query('SELECT day, name, value FROM usage_totals ORDER BY day, name');
const at = (now: string) => vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });

test('guarda una fila con el día del servidor, que cambia a la medianoche de Argentina', async () => {
  at('2027-01-11T02:59:00Z');
  expect((await send(valid)).status).toBe(204);
  expect(rows()).toEqual([{ id: valid.id, day: '2027-01-10', installed: 0, platform: 'ios', version: '0.8.0' }]);
});

test('a las 00:00 de Argentina ya es otro día', async () => {
  at('2027-01-11T03:00:00Z');
  await send(valid);
  expect(rows()[0]!.day).toBe('2027-01-11');
});

test('repetir el envío no duplica, y pasar a instalada no se deshace', async () => {
  await send(valid);
  await send({ ...valid, installed: true });
  await send(valid);
  expect(rows()).toHaveLength(1);
  expect(rows()[0]!.installed).toBe(1);
});

test.each([
  ['sin cuerpo', undefined],
  ['no es JSON', 'hola'],
  ['null', 'null'],
  ['id que no es UUID', { ...valid, id: 'yo' }],
  ['installed que no es booleano', { ...valid, installed: 1 }],
  ['plataforma desconocida', { ...valid, platform: 'windows' }],
  ['versión inválida', { ...valid, version: '1' }],
  ['más de 8192 caracteres', { ...valid, extra: 'x'.repeat(8200) }],
  ['días que no son un objeto', { ...valid, days: 'hoy' }],
  ['días en una lista', { ...valid, days: [] }],
  ['día mal escrito', { ...valid, days: { hoy: { opens: 1 } } }],
  ['día sin totales', { ...valid, days: { '2027-01-10': null } }],
  ['total negativo', { ...valid, days: { '2027-01-10': { opens: -1 } } }],
  ['total con decimales', { ...valid, days: { '2027-01-10': { opens: 1.5 } } }],
  ['total que no es número', { ...valid, days: { '2027-01-10': { opens: '1' } } }],
])('rechaza: %s', async (_, body) => {
  expect((await send(body)).status).toBe(400);
  expect(rows()).toEqual([]);
});

test('un cuerpo que se anuncia largo se rechaza sin leerlo', async () => {
  const request = new Request(`${SITE}/api/usage`, { method: 'POST', headers: { Origin: SITE, 'Content-Length': '8193' }, body: JSON.stringify(valid) });
  const text = vi.spyOn(request, 'text');
  expect((await onRequestPost({ request, env: { DB } })).status).toBe(400);
  expect(text).not.toHaveBeenCalled();
  expect(rows()).toEqual([]);
});

test('rechaza otro origen, o ninguno', async () => {
  expect((await send(valid, { origin: 'https://otro.example' })).status).toBe(403);
  expect((await send(valid, { origin: null })).status).toBe(403);
  expect(rows()).toEqual([]);
});

test('sin base, o si la base falla, responde 503', async () => {
  expect((await send(valid, { env: {} })).status).toBe(503);
  expect((await send(valid, { env: { DB: failing } })).status).toBe(503);
});

test('sin la tabla responde 503 también a un cuerpo inválido: así lo nota la publicación', async () => {
  sqlite.run('DROP TABLE usage');
  expect((await send({})).status).toBe(503);
});

test('sin la tabla de totales también, y el envío queda sin confirmar', async () => {
  at('2027-01-10T15:00:00Z');
  sqlite.run('DROP TABLE usage_totals');
  expect((await send({})).status).toBe(503);
  expect((await send({ ...valid, days: { '2027-01-10': { opens: 1 } } })).status).toBe(503);
});

const sendDay = (opens: number, heard: number) => send({ ...valid, days: { '2027-01-10': { opens, 'heard.library': heard } } });

test('de los totales del día queda el más alto: repetir o llegar tarde no suma ni resta', async () => {
  at('2027-01-10T15:00:00Z');
  await sendDay(2, 300);
  expect((await sendDay(2, 300)).status).toBe(204);
  await sendDay(3, 200);
  expect(totals()).toEqual([
    { day: '2027-01-10', name: 'heard.library', value: 300 },
    { day: '2027-01-10', name: 'opens', value: 3 },
  ]);
});

test('ignora los nombres que no conoce y los días fuera de la ventana, sin rechazar el resto', async () => {
  at('2027-01-20T15:00:00Z');
  const days = {
    '2027-01-05': { opens: 1 },
    '2027-01-06': { opens: 2 },
    '2027-01-20': { opens: 3, 'cancion.secreta': 1, toString: 1 },
    '2027-01-21': { opens: 4 },
    '2027-01-22': { opens: 5 },
    '2027-99-99': { opens: 6 },
  };
  expect((await send({ ...valid, days })).status).toBe(204);
  expect(totals().map(({ day, value }) => [day, value])).toEqual([['2027-01-06', 2], ['2027-01-20', 3], ['2027-01-21', 4]]);
});

test('topea los totales imposibles', async () => {
  at('2027-01-10T15:00:00Z');
  await send({ ...valid, days: { '2027-01-10': { opens: 999_999, 'heard.routine': 999_999 } } });
  expect(totals().map(({ value }) => value)).toEqual([86_400, 10_000]);
});

test('un día sin conexión también cuenta como usado, sin tocar los que ya estaban', async () => {
  at('2027-01-09T15:00:00Z');
  await send(valid);
  at('2027-01-11T15:00:00Z');
  await send({ ...valid, installed: true, version: '0.9.0', days: { '2027-01-09': { opens: 1 }, '2027-01-10': { opens: 1 } } });
  expect(query('SELECT day, installed, version FROM usage ORDER BY day')).toEqual([
    { day: '2027-01-09', installed: 0, version: '0.8.0' },
    { day: '2027-01-10', installed: 1, version: '0.9.0' },
    { day: '2027-01-11', installed: 1, version: '0.9.0' },
  ]);
});

test('catorce días completos entran en un envío', async () => {
  at('2027-01-20T15:00:00Z');
  const names = [...SECONDS, ...COUNTS];
  const all = Object.fromEntries(names.map((name) => [name, 10_000]));
  const days = Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`2027-01-${String(20 - index).padStart(2, '0')}`, all]));
  expect((await send({ ...valid, days })).status).toBe(204);
  expect(totals()).toHaveLength(15 * names.length);
});
