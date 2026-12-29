import { readFileSync } from 'node:fs';
import initSqlJs, { type Database as Sqlite } from 'sql.js';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { COUNTS } from '../../functions/_metrics/names';
import { MONTHS, SERIES, SUMMARY, TOTALS, USERS, USES, VERSIONS, type MetricsDatabase } from '../../functions/_metrics/queries';
import { onRequestGet } from '../../functions/metricas';

const schema = readFileSync(new URL('../../metrics/schema.sql', import.meta.url), 'utf8');
const SQL = await initSqlJs();

let sqlite: Sqlite;

/** `today` reemplaza a la fecha del servidor; sin él, corre el reloj de verdad. */
function database(today?: string): MetricsDatabase {
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        all: async <Row>() => {
          const statement = sqlite.prepare(today ? sql.replaceAll("'now', '-3 hours'", `'${today}'`) : sql);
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

const use = (id: string, day: string, totals: Record<string, number>) =>
  Object.entries(totals).forEach(([name, value]) =>
    sqlite.run('INSERT INTO usage_totals (id, day, name, value) VALUES (?, ?, ?, ?)', [id, day, name, value]),
  );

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
    { installs: 5, active_today: 1, active_30: 5, returned_pct: 67, ios: 3, android: 1, other: 1, browser_only: 1 },
  ]);
});

test('sin datos, el resumen da cero y el regreso queda vacío', async () => {
  expect(await run(SUMMARY, '2027-02-01')).toEqual([
    { installs: 0, active_today: 0, active_30: 0, returned_pct: null, ios: 0, android: 0, other: 0, browser_only: 0 },
  ]);
});

test('la serie trae todos los días, también los vacíos, y cada instalación es nueva una sola vez', async () => {
  add('A', 'ios', 1, '0.8.0', '2027-01-20', '2027-01-30', '2027-02-01');
  add('B', 'ios', 0, '0.8.0', '2027-01-30');
  add('B', 'ios', 1, '0.8.0', '2027-01-31', '2027-02-01');
  use('A', '2027-01-30', { opens: 3, music: 9 });
  use('B', '2027-01-30', { opens: 2 });
  use('B', '2027-02-01', { opens: 1 });
  expect(await run(SERIES, '2027-02-01', '-3 days')).toEqual([
    { day: '2027-01-29', active: 0, new_installs: 0, opens: 0 },
    { day: '2027-01-30', active: 1, new_installs: 0, opens: 5 },
    { day: '2027-01-31', active: 1, new_installs: 1, opens: 0 },
    { day: '2027-02-01', active: 2, new_installs: 0, opens: 1 },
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
  sqlite.run('DROP TABLE usage_totals');
  expect((await visit()).status).toBe(503);
});

test('muestra solo totales, sin guardarse ni aparecer en buscadores', async () => {
  const today = daysAgo(0);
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
  use('A', '2027-01-01', { opens: 3 });
  use('C', '2027-01-31', { opens: 2 });
  expect(await run(MONTHS, '2027-02-28')).toEqual([
    { day: '2026-11', active: 1, new_installs: 1, opens: 0 },
    { day: '2026-12', active: 0, new_installs: 0, opens: 0 },
    { day: '2027-01', active: 2, new_installs: 1, opens: 5 },
    { day: '2027-02', active: 1, new_installs: 0, opens: 0 },
  ]);
});

/** En Argentina. */
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 10);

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

test('los usuarios del período incluyen la web, y uno instalado cuenta en la app', async () => {
  add('A', 'ios', 0, '0.9.0', '2027-01-26');
  add('A', 'ios', 1, '0.9.0', '2027-01-27', '2027-02-01');
  add('B', 'other', 0, '0.9.0', '2027-01-26', '2027-01-30');
  // Un día antes de los últimos siete.
  add('C', 'ios', 1, '0.9.0', '2027-01-25');
  expect(await run(USERS, '2027-02-01', '-6 days')).toEqual([{ users: 2, installed: 1 }]);
  expect(await run(USERS, '2027-02-01', '-100 years')).toEqual([{ users: 3, installed: 2 }]);
});

test('lo usado se suma por nombre en el período, con cuántos lo usaron', async () => {
  use('A', '2027-01-25', { opens: 50 });
  use('A', '2027-01-26', { opens: 2, 'heard.library': 100, 'heard.routine': 50 });
  use('A', '2027-02-01', { opens: 1, backup: 0 });
  use('B', '2027-02-01', { opens: 4, 'heard.library': 30 });
  const uses = await run(USES, '2027-02-01', '-6 days');
  expect(uses.toSorted((a, b) => String(a.name).localeCompare(String(b.name)))).toEqual([
    { name: 'heard', total: 180, users: 2 },
    { name: 'heard.library', total: 130, users: 2 },
    { name: 'heard.routine', total: 50, users: 1 },
    { name: 'opens', total: 7, users: 2 },
  ]);
});

const tileOf = (html: string, label: string) => html.match(new RegExp(`${label}</dt><dd>([^<]*)</dd><p>([^<]*)<`))!.slice(1);
const ranking = (html: string) => [...html.matchAll(/<li><span>([^<]*)<\/span><b>([^<]*)<\/b>/g)].map(([, label, value]) => `${label}: ${value}`);

test('el panel muestra el uso del período elegido', async () => {
  add('A', 'ios', 1, '0.9.0', daysAgo(0), daysAgo(20));
  add('B', 'other', 0, '0.9.0', daysAgo(0));
  use('A', daysAgo(20), { opens: 5, 'heard.library': 36_000 });
  use('A', daysAgo(0), { opens: 2, music: 2, 'heard.library': 1800, 'heard.routine': 3600, routine: 2, routineDone: 1, backup: 1 });
  use('B', daysAgo(0), { opens: 1, music: 1, 'heard.library': 1800 });
  const week = await (await visit('?dias=7')).text();
  expect(tileOf(week, 'Entradas')[0]).toBe('3');
  expect(tileOf(week, 'Usuarios únicos')).toEqual(['2', '1 en la app, 1 en la web']);
  expect(tileOf(week, 'Música reproducida')).toEqual(['2 h', '1 h por usuario']);
  expect(tileOf(week, 'Entrenamientos')).toEqual(['2', '1 terminado de punta a punta']);
  expect(ranking(week).slice(0, 4)).toEqual([
    'Poner música: 3 veces · 2 usuarios',
    'Entrenamiento completo: 2 veces · 1 usuario',
    'Hacer una copia: 1 vez · 1 usuario',
    'Final: Sin uso',
  ]);
  // Todas las funciones que se cuentan están en la lista.
  expect(ranking(week)).toHaveLength(COUNTS.length - 2);
  expect(week).not.toContain('Activas en 7 días');
  expect(tileOf(week, 'Activas hoy')).toEqual(['1', 'Hasta ahora. 1 en 30 días']);
  const month = await (await visit('?dias=30')).text();
  expect(tileOf(month, 'Entradas')[0]).toBe('8');
  expect(tileOf(month, 'Música reproducida')[0]).toBe('12 h');
  expect(tileOf(await (await visit('?dias=todo')).text(), 'Entradas')[0]).toBe('8');
});

test.each([
  [0, '0 min'],
  [59, 'Menos de 1 min'],
  [3599, '59 min'],
  [5400, '1,5 h'],
  [3_600_000, '1.000 h'],
])('%i segundos de música se leen «%s»', async (seconds, text) => {
  if (seconds > 0) use('A', daysAgo(0), { 'heard.library': seconds });
  expect(tileOf(await (await visit()).text(), 'Música reproducida')[0]).toBe(text);
});

test.each(['7', '30', '90', 'todo'])('sin datos, el panel de %s se abre y lo dice', async (period) => {
  const html = await (await visit(`?dias=${period}`)).text();
  expect(html).toContain('Todavía no hay datos');
  expect(html).not.toMatch(/NaN|null|undefined|Infinity/);
});
