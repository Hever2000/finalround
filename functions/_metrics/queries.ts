import { SECONDS } from './names';

/**
 * Consultas del panel de métricas. Cuentan dispositivos, no personas. Las
 * instalaciones son los números que alguna vez se abrieron como app instalada; los
 * usuarios, las entradas y lo demás incluyen a quien la usa desde el navegador.
 */

/** Hoy en Argentina, que está siempre tres horas detrás de UTC. Se le pueden sumar más corrimientos. */
const NOW = "'now', '-3 hours'";

/** Lo único que se usa de D1. */
export interface MetricsDatabase {
  prepare(sql: string): { bind(...values: string[]): { all<Row>(): Promise<{ results: Row[] }> } };
}

export interface Summary {
  installs: number;
  active_today: number;
  active_30: number;
  returned_pct: number | null;
  ios: number;
  android: number;
  other: number;
  browser_only: number;
}

/** Lo que se registró desde el primer día. `first_day` y `age` son `null` sin datos. */
export interface Totals {
  first_day: string | null;
  age: number | null;
  use_days: number;
}

/** Una columna de los gráficos: un día (`2027-01-31`) o un mes (`2027-01`). */
export interface Point {
  day: string;
  active: number;
  new_installs: number;
  opens: number;
}

/** Quienes la abrieron en el período. En la app, si alguna de esas veces estaba instalada. */
export interface Users {
  users: number;
  installed: number;
}

/** Lo que se sumó de un nombre en el período, y cuántos lo usaron. `heard` junta toda la música. */
export interface Use {
  name: string;
  total: number;
  users: number;
}

export interface Version {
  version: string;
  installs: number;
}

/**
 * `returned_pct`: % que se usó entre el día 7 y el 13 después del primero, solo
 * entre las que ya cumplieron 14 días. `NULL` si todavía no hay ninguna.
 */
export const SUMMARY = `
WITH installs AS (
  SELECT id, min(day) AS first_day, max(day) AS last_day, max(platform) AS platform
  FROM usage
  WHERE installed = 1
  GROUP BY id
),
cohort AS (
  SELECT
    EXISTS (
      SELECT 1 FROM usage
      WHERE usage.id = installs.id
        AND usage.installed = 1
        AND usage.day BETWEEN date(first_day, '+7 days') AND date(first_day, '+13 days')
    ) AS returned
  FROM installs
  WHERE first_day <= date(${NOW}, '-14 days')
)
SELECT
  count(*) AS installs,
  count(CASE WHEN last_day >= date(${NOW}) THEN 1 END) AS active_today,
  count(CASE WHEN last_day >= date(${NOW}, '-29 days') THEN 1 END) AS active_30,
  (SELECT CAST(round(100.0 * avg(returned)) AS INTEGER) FROM cohort) AS returned_pct,
  count(CASE WHEN platform = 'ios' THEN 1 END) AS ios,
  count(CASE WHEN platform = 'android' THEN 1 END) AS android,
  count(CASE WHEN platform = 'other' THEN 1 END) AS other,
  (SELECT count(DISTINCT id) FROM usage WHERE id NOT IN (SELECT id FROM installs)) AS browser_only
FROM installs`;

/** Una fila por día desde el corrimiento pedido (`-29 days`) hasta hoy. */
export const SERIES = `
WITH RECURSIVE days(day) AS (
  SELECT date(${NOW}, ?)
  UNION ALL
  SELECT date(day, '+1 day') FROM days WHERE day < date(${NOW})
),
active AS (SELECT day, count(*) AS total FROM usage WHERE installed = 1 GROUP BY day),
firsts AS (SELECT min(day) AS day FROM usage WHERE installed = 1 GROUP BY id),
fresh AS (SELECT day, count(*) AS total FROM firsts GROUP BY day),
opens AS (SELECT day, sum(value) AS total FROM usage_totals WHERE name = 'opens' GROUP BY day)
SELECT
  days.day AS day,
  coalesce(active.total, 0) AS active,
  coalesce(fresh.total, 0) AS new_installs,
  coalesce(opens.total, 0) AS opens
FROM days
LEFT JOIN active ON active.day = days.day
LEFT JOIN fresh ON fresh.day = days.day
LEFT JOIN opens ON opens.day = days.day
ORDER BY days.day`;

/** `use_days`: un día por cada instalación que se abrió ese día. */
export const TOTALS = `
SELECT
  min(day) AS first_day,
  CAST(julianday(date(${NOW})) - julianday(min(day)) AS INTEGER) AS age,
  count(*) AS use_days
FROM usage
WHERE installed = 1`;

/** Una fila por mes desde el primer registro. Cada instalación cuenta una vez por mes. */
export const MONTHS = `
WITH RECURSIVE months(first) AS (
  SELECT date(min(day), 'start of month') FROM usage WHERE installed = 1
  UNION ALL
  SELECT date(first, '+1 month') FROM months WHERE first < date(${NOW}, 'start of month')
),
active AS (
  SELECT substr(day, 1, 7) AS month, count(DISTINCT id) AS total FROM usage WHERE installed = 1 GROUP BY month
),
firsts AS (SELECT substr(min(day), 1, 7) AS month FROM usage WHERE installed = 1 GROUP BY id),
fresh AS (SELECT month, count(*) AS total FROM firsts GROUP BY month),
opens AS (SELECT substr(day, 1, 7) AS month, sum(value) AS total FROM usage_totals WHERE name = 'opens' GROUP BY month)
SELECT
  substr(first, 1, 7) AS day,
  coalesce(active.total, 0) AS active,
  coalesce(fresh.total, 0) AS new_installs,
  coalesce(opens.total, 0) AS opens
FROM months
LEFT JOIN active ON active.month = substr(first, 1, 7)
LEFT JOIN fresh ON fresh.month = substr(first, 1, 7)
LEFT JOIN opens ON opens.month = substr(first, 1, 7)
ORDER BY first`;

/** Con un solo `max`, SQLite toma las demás columnas de esa misma fila. */
export const VERSIONS = `
SELECT version, count(*) AS installs
FROM (SELECT version, max(day) FROM usage WHERE installed = 1 GROUP BY id)
GROUP BY version
ORDER BY installs DESC, version DESC
LIMIT 6`;

/** El período es un corrimiento (`-29 days`), como en `SERIES`. */
export const USERS = `
SELECT count(*) AS users, count(CASE WHEN installed = 1 THEN 1 END) AS installed
FROM (SELECT max(installed) AS installed FROM usage WHERE day >= date(${NOW}, ?) GROUP BY id)`;

export const USES = `
WITH recent AS (SELECT name, id, value FROM usage_totals WHERE day >= date(${NOW}, ?) AND value > 0)
SELECT name, sum(value) AS total, count(DISTINCT id) AS users FROM recent GROUP BY name
UNION ALL
SELECT 'heard', coalesce(sum(value), 0), count(DISTINCT id) FROM recent WHERE name IN (${SECONDS.map((name) => `'${name}'`).join(', ')})`;
