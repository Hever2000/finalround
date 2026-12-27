import { readFileSync } from 'node:fs';
import initSqlJs, { type Database as Sqlite } from 'sql.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { onRequestPost, type Database } from '../../functions/api/usage';

const sqlFile = (name: string) => readFileSync(new URL(`../../metrics/${name}`, import.meta.url), 'utf8');
const SITE = 'https://finalround.pages.dev';
const SQL = await initSqlJs();

let sqlite: Sqlite;
let DB: Database;

beforeEach(() => {
  sqlite = new SQL.Database();
  sqlite.run(sqlFile('schema.sql'));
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
const metrics = (today: string) => query(sqlFile('queries.sql').replaceAll("'now'", `'${today}'`))[0];

const add = (id: string, platform: string, installed: 0 | 1, ...days: string[]) =>
  days.forEach((day) => sqlite.run('INSERT INTO usage VALUES (?, ?, ?, ?, ?)', [id, day, installed, platform, '0.8.0']));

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

test('las métricas siguen las definiciones', () => {
  add('A', 'ios', 1, '2027-01-01', '2027-01-08');
  // Día 13: todavía cuenta como regreso. El 14 ya no.
  add('B', 'android', 1, '2027-01-01', '2027-01-14');
  add('C', 'ios', 1, '2027-01-01', '2027-01-15');
  // Sin 14 días cumplidos: queda fuera del regreso.
  add('D', 'other', 1, '2027-02-01');
  add('E', 'ios', 0, '2027-02-01');
  add('F', 'ios', 0, '2027-01-20');
  add('F', 'ios', 1, '2027-01-30');
  expect(metrics('2027-02-01')).toEqual({
    installs: 5,
    active_today: 1,
    active_7: 2,
    active_30: 5,
    returned_pct: 67,
    ios: 3,
    android: 1,
    other: 1,
    browser_only: 1,
  });
});

test('sin datos, las métricas dan cero y el regreso queda vacío', () => {
  expect(metrics('2027-02-01')).toEqual({
    installs: 0,
    active_today: 0,
    active_7: 0,
    active_30: 0,
    returned_pct: null,
    ios: 0,
    android: 0,
    other: 0,
    browser_only: 0,
  });
});
