/**
 * Consultas del panel de métricas. Cuentan instalaciones, no personas: solo
 * números que alguna vez se abrieron como app instalada. Los días son UTC.
 */

/** Lo único que se usa de D1. */
export interface MetricsDatabase {
  prepare(sql: string): { bind(...values: string[]): { all<Row>(): Promise<{ results: Row[] }> } };
}

export interface Summary {
  installs: number;
  active_today: number;
  active_7: number;
  active_30: number;
  returned_pct: number | null;
  ios: number;
  android: number;
  other: number;
  browser_only: number;
}

export interface Day {
  day: string;
  active: number;
  new_installs: number;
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
  WHERE first_day <= date('now', '-14 days')
)
SELECT
  count(*) AS installs,
  count(CASE WHEN last_day >= date('now') THEN 1 END) AS active_today,
  count(CASE WHEN last_day >= date('now', '-6 days') THEN 1 END) AS active_7,
  count(CASE WHEN last_day >= date('now', '-29 days') THEN 1 END) AS active_30,
  (SELECT CAST(round(100.0 * avg(returned)) AS INTEGER) FROM cohort) AS returned_pct,
  count(CASE WHEN platform = 'ios' THEN 1 END) AS ios,
  count(CASE WHEN platform = 'android' THEN 1 END) AS android,
  count(CASE WHEN platform = 'other' THEN 1 END) AS other,
  (SELECT count(DISTINCT id) FROM usage WHERE id NOT IN (SELECT id FROM installs)) AS browser_only
FROM installs`;

/** Una fila por día desde el corrimiento pedido (`-29 days`) hasta hoy. */
export const SERIES = `
WITH RECURSIVE days(day) AS (
  SELECT date('now', ?)
  UNION ALL
  SELECT date(day, '+1 day') FROM days WHERE day < date('now')
),
active AS (SELECT day, count(*) AS total FROM usage WHERE installed = 1 GROUP BY day),
firsts AS (SELECT min(day) AS day FROM usage WHERE installed = 1 GROUP BY id),
fresh AS (SELECT day, count(*) AS total FROM firsts GROUP BY day)
SELECT days.day AS day, coalesce(active.total, 0) AS active, coalesce(fresh.total, 0) AS new_installs
FROM days
LEFT JOIN active ON active.day = days.day
LEFT JOIN fresh ON fresh.day = days.day
ORDER BY days.day`;

/** Con un solo `max`, SQLite toma las demás columnas de esa misma fila. */
export const VERSIONS = `
SELECT version, count(*) AS installs
FROM (SELECT version, max(day) FROM usage WHERE installed = 1 GROUP BY id)
GROUP BY version
ORDER BY installs DESC, version DESC
LIMIT 6`;
