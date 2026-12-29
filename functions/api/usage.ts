import { COUNTS, SECONDS } from '../_metrics/names';

/**
 * Contador anónimo de uso: `POST /api/usage` guarda en D1 una fila por
 * instalación y día, y cuánto usó ese día cada cosa. Solo totales: ni títulos ni
 * nombres. No lee ni guarda la IP.
 */

/** Lo único que se usa de D1. */
export interface Database {
  prepare(sql: string): { bind(...values: (string | number)[]): { run(): Promise<unknown> } };
}

interface Context {
  request: Request;
  env: { DB?: Database };
}

/** Quince días con todos los totales ocupan unos 6.200. */
const MAX_LENGTH = 8192;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const PLATFORMS: readonly unknown[] = ['ios', 'android', 'other'];

const SAVE = `
INSERT INTO usage (id, day, installed, platform, version) VALUES (?, ?, ?, ?, ?)
ON CONFLICT (id, day) DO UPDATE SET installed = max(installed, excluded.installed), version = excluded.version`;

/** Los días sin conexión, que llegan después. Una sentencia para todos: el plan gratis limita las consultas por pedido. */
const SAVE_DAYS = `
INSERT INTO usage (id, day, installed, platform, version)
SELECT ?, value, ?, ?, ? FROM json_each(?) WHERE true
ON CONFLICT (id, day) DO NOTHING`;

/** Llega cuánto va del día, no cuánto sumar: repetir un envío no cuenta dos veces. */
const SAVE_TOTALS = `
INSERT INTO usage_totals (id, day, name, value)
SELECT ?, json_extract(item.value, '$[0]'), json_extract(item.value, '$[1]'), json_extract(item.value, '$[2]')
FROM json_each(?) AS item WHERE true
ON CONFLICT (day, name, id) DO UPDATE SET value = excluded.value WHERE excluded.value > usage_totals.value`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Lo que un dispositivo puede tener sin enviar. */
const MAX_AGE_DAYS = 14;
const DAY_MS = 86_400_000;

const LIMITS = new Map<string, number>([
  ...SECONDS.map((name) => [name, 86_400] as const),
  ...COUNTS.map((name) => [name, 10_000] as const),
]);

/** Argentina está siempre tres horas detrás de UTC. */
const dayIn = (time: number) => new Date(time - 3 * 3_600_000).toISOString().slice(0, 10);

type Days = Record<string, Record<string, number>>;

interface Usage {
  id: string;
  installed: boolean;
  platform: string;
  version: string;
  /** Totales de cada día. No lo envían las versiones anteriores a la 0.9.0. */
  days: Days;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isDays = (value: unknown): value is Days =>
  isObject(value) &&
  Object.entries(value).every(
    ([day, totals]) =>
      DAY.test(day) && isObject(totals) && Object.values(totals).every((total) => Number.isSafeInteger(total) && (total as number) >= 0),
  );

/** Lo que no se reconoce se saltea en vez de rechazar todo: un reloj mal puesto no traba los envíos. */
function known(days: Days, now: number): [day: string, name: string, value: number][] {
  const oldest = dayIn(now - MAX_AGE_DAYS * DAY_MS);
  const newest = dayIn(now + DAY_MS);
  return Object.entries(days)
    .filter(([day]) => day >= oldest && day <= newest)
    .flatMap(([day, totals]) =>
      Object.entries(totals).flatMap(([name, value]) => {
        const limit = LIMITS.get(name);
        return limit === undefined ? [] : [[day, name, Math.min(value, limit)] as [string, string, number]];
      }),
    );
}

function parse(text: string): Usage | null {
  if (text.length > MAX_LENGTH) return null;
  let data: Partial<Record<keyof Usage, unknown>> | null;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const { id, installed, platform, version, days = {} } = data ?? {};
  const valid =
    typeof id === 'string' &&
    UUID.test(id) &&
    typeof installed === 'boolean' &&
    PLATFORMS.includes(platform) &&
    typeof version === 'string' &&
    VERSION.test(version) &&
    isDays(days);
  return valid ? { id, installed, platform: platform as string, version, days } : null;
}

const reply = (status: number) => new Response(null, { status });

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return reply(503);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply(403);
  // Lo que ya se anuncia largo no se lee.
  const tooLong = Number(request.headers.get('Content-Length')) > MAX_LENGTH;
  const usage = tooLong ? null : parse(await request.text());
  const save = (sql: string, ...values: (string | number)[]) => env.DB!.prepare(sql).bind(...values).run();
  try {
    if (!usage) {
      // Así, al publicar, un 400 prueba que la base está conectada y tiene las dos tablas.
      await save('SELECT (SELECT 1 FROM usage LIMIT 1), (SELECT 1 FROM usage_totals LIMIT 1)');
      return reply(400);
    }
    const now = Date.now();
    const { id, platform, version } = usage;
    const installed = Number(usage.installed);
    await save(SAVE, id, dayIn(now), installed, platform, version);
    const totals = known(usage.days, now);
    if (totals.length > 0) {
      await save(SAVE_DAYS, id, installed, platform, version, JSON.stringify([...new Set(totals.map(([day]) => day))]));
      await save(SAVE_TOTALS, id, JSON.stringify(totals));
    }
  } catch {
    return reply(503);
  }
  return reply(204);
}
