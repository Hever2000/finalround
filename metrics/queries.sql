-- Métricas de uso. Pegar entera en la consola de D1.
-- Cuenta instalaciones, no personas: solo números que alguna vez se abrieron como
-- app instalada. returned_pct: % que se usó entre el día 7 y el 13 después del
-- primero, solo entre las que ya cumplieron 14 días. Vacío si todavía no hay ninguna.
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
FROM installs;
