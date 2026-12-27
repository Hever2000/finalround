import { readFileSync } from 'node:fs';
import initSqlJs, { type Database as Sqlite } from 'sql.js';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { MONTHS, SERIES, SUMMARY, TOTALS, VERSIONS, type MetricsDatabase } from '../../functions/_metrics/queries';
import { onRequestGet } from '../../functions/metricas';

const schema = readFileSync(new URL('../../metrics/schema.sql', import.meta.url), 'utf8');
const SQL = await initSqlJs();

let sqlite: Sqlite;

/** `today` reemplaza a la fecha del servidor. */
function database(today = 'now'): MetricsDatabase {
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        all: async <Row>() => {
          const statement = sqlite.prepare(sql.replaceAll("'now'", `'${today}'`));
          statement.bind(values);
          const results: Row[] = [];
          while (statement.step()) results.push(statement.getAsObject() as Row);
          statement.free();
          return { results };
        },
      }),
    }),
  };
}

const run = async (sql: string, today: string, ...values: string[]) =>
  (await database(today).prepare(sql).bind(...values).all<Record<string, unknown>>()).results;

const add = (id: string, platform: string, installed: 0 | 1, version: string, ...days: string[]) =>
  days.forEach((day) => sqlite.run('INSERT INTO usage VALUES (?, ?, ?, ?, ?)', [id, day, installed, platform, version]));

const visit = (query = '', env: { DB?: MetricsDatabase } = { DB: database() }) =>
  onRequestGet({ request: new Request(`https://finalround.pages.dev/metricas${query}`), env });

const shownDays = async (query: string) => (await (await visit(query)).text()).match(/<tr data-day/g)!.length;

beforeEach(() => {
  sqlite = new SQL.Database();
  sqlite.run(schema);
});

afterEach(() => sqlite.close());

test('el resumen sigue las definiciones', async () => {
  add('A', 'ios', 1, '0.8.0', '2027-01-01', '2027-01-08');
  // Día 13: todavía cuenta como regreso. El 14 ya no.
  add('B', 'android', 1, '0.8.0', '2027-01-01', '2027-01-14');
  add('C', 'ios', 1, '0.8.0', '2027-01-01', '2027-01-15');
  // Sin 14 días cumplidos: queda fuera del regreso.
  add('D', 'other', 1, '0.8.0', '2027-02-01');
  add('E', 'ios', 0, '0.8.0', '2027-02-01');
  add('F', 'ios', 0, '0.8.0', '2027-01-20');
  add('F', 'ios', 1, '0.8.0', '2027-01-30');
  expect(await run(SUMMARY, '2027-02-01')).toEqual([
    { installs: 5, active_today: 1, active_7: 2, active_30: 5, returned_pct: 67, ios: 3, android: 1, other: 1, browser_only: 1 },
  ]);
});

test('sin datos, el resumen da cero y el regreso queda vacío', async () => {
  expect(await run(SUMMARY, '2027-02-01')).toEqual([
    { installs: 0, active_today: 0, active_7: 0, active_30: 0, returned_pct: null, ios: 0, android: 0, other: 0, browser_only: 0 },
  ]);
});

test('la serie trae todos los días, también los vacíos, y cada instalación es nueva una sola vez', async () => {
  add('A', 'ios', 1, '0.8.0', '2027-01-20', '2027-01-30', '2027-02-01');
  add('B', 'ios', 0, '0.8.0', '2027-01-30');
  add('B', 'ios', 1, '0.8.0', '2027-01-31', '2027-02-01');
  expect(await run(SERIES, '2027-02-01', '-3 days')).toEqual([
    { day: '2027-01-29', active: 0, new_installs: 0 },
    { day: '2027-01-30', active: 1, new_installs: 0 },
    { day: '2027-01-31', active: 1, new_installs: 1 },
    { day: '2027-02-01', active: 2, new_installs: 0 },
  ]);
});

test('cada instalación cuenta en la última versión que usó', async () => {
  add('A', 'ios', 1, '0.8.0', '2027-01-01');
  add('A', 'ios', 1, '0.8.1', '2027-01-02');
  add('B', 'ios', 1, '0.8.1', '2027-01-01');
  add('C', 'ios', 1, '0.8.0', '2027-01-01');
  add('E', 'ios', 0, '0.9.0', '2027-01-01');
  expect(await run(VERSIONS, '2027-02-01')).toEqual([
    { version: '0.8.1', installs: 2 },
    { version: '0.8.0', installs: 1 },
  ]);
});

test('sin base, o si falla, responde 503', async () => {
  expect((await visit('', {})).status).toBe(503);
  sqlite.run('DROP TABLE usage');
  expect((await visit()).status).toBe(503);
});

test('muestra solo totales, sin guardarse ni aparecer en buscadores', async () => {
  const today = new Date().toISOString().slice(0, 10);
  add('numero-a', 'ios', 1, '0.8.1', today);
  add('numero-b', 'android', 1, '0.8.1', today);
  const response = await visit();
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
  const html = await response.text();
  expect(html).toMatch(/Instalaciones<\/dt>\s*<dd>2</);
  expect(html).toContain('0.8.1');
  expect(html).not.toContain('numero-');
});

test('el período se elige en la dirección, y uno desconocido usa 30 días', async () => {
  expect(await shownDays('?dias=7')).toBe(7);
  expect(await shownDays('?dias=90')).toBe(90);
  expect(await shownDays('')).toBe(30);
  expect(await shownDays('?dias=9999999')).toBe(30);
});

test('los totales cuentan desde el primer registro instalado', async () => {
  add('A', 'ios', 1, '0.8.0', '2027-01-20', '2027-01-30', '2027-02-01');
  add('B', 'ios', 1, '0.8.0', '2027-02-01');
  add('C', 'ios', 0, '0.8.0', '2027-01-01');
  expect(await run(TOTALS, '2027-02-01')).toEqual([{ first_day: '2027-01-20', age: 12, use_days: 4 }]);
});

test('por mes, cada instalación cuenta una vez y aparecen los meses vacíos', async () => {
  add('A', 'ios', 1, '0.8.0', '2026-11-30', '2027-01-01', '2027-01-31');
  add('B', 'ios', 1, '0.8.0', '2027-01-31', '2027-02-01');
  add('C', 'ios', 0, '0.8.0', '2026-10-01');
  expect(await run(MONTHS, '2027-02-28')).toEqual([
    { day: '2026-11', active: 1, new_installs: 1 },
    { day: '2026-12', active: 0, new_installs: 0 },
    { day: '2027-01', active: 2, new_installs: 1 },
    { day: '2027-02', active: 1, new_installs: 0 },
  ]);
});

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

test('"Todo" va por día hasta los 90 días y después por mes', async () => {
  expect(await shownDays('?dias=todo')).toBe(7);
  add('A', 'ios', 1, '0.8.1', daysAgo(2));
  expect(await shownDays('?dias=todo')).toBe(7);
  add('B', 'ios', 1, '0.8.1', daysAgo(89));
  expect(await shownDays('?dias=todo')).toBe(90);
  add('C', 'ios', 1, '0.8.1', daysAgo(90), daysAgo(0));
  const html = await (await visit('?dias=todo')).text();
  expect(html).toContain('Activas por mes');
  expect(html.match(/<tr data-day/g)!.length).toBeLessThan(6);
  expect(html).toMatch(/Días de uso<\/dt>\s*<dd>4</);
  expect(html).toMatch(/Días por instalación<\/dt>\s*<dd>1,3</);
});

test('"Todo" sin datos no divide por cero', async () => {
  const html = await (await visit('?dias=todo')).text();
  expect(html).toMatch(/Días por instalación<\/dt>\s*<dd>—</);
  expect(html).not.toMatch(/NaN|null|undefined/);
});

test('"Siguen activas" espera a que haya más de 30 días de datos', async () => {
  add('A', 'ios', 1, '0.8.1', daysAgo(29));
  expect(await (await visit('?dias=todo')).text()).toMatch(/Siguen activas<\/dt>\s*<dd>—</);
  add('B', 'ios', 1, '0.8.1', daysAgo(30));
  expect(await (await visit('?dias=todo')).text()).toMatch(/Siguen activas<\/dt>\s*<dd>50 %</);
});
