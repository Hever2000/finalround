import { readFileSync } from 'node:fs';
import initSqlJs, { type Database as Sqlite } from 'sql.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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

test('guarda una fila con el día del servidor', async () => {
  vi.useFakeTimers({ now: new Date('2027-01-10T23:59:00Z'), toFake: ['Date'] });
  expect((await send(valid)).status).toBe(204);
  expect(rows()).toEqual([{ id: valid.id, day: '2027-01-10', installed: 0, platform: 'ios', version: '0.8.0' }]);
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
  ['más de 512 caracteres', { ...valid, extra: 'x'.repeat(600) }],
])('rechaza: %s', async (_, body) => {
  expect((await send(body)).status).toBe(400);
  expect(rows()).toEqual([]);
});

test('un cuerpo que se anuncia largo se rechaza sin leerlo', async () => {
  const request = new Request(`${SITE}/api/usage`, { method: 'POST', headers: { Origin: SITE, 'Content-Length': '513' }, body: JSON.stringify(valid) });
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
