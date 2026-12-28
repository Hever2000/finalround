import { PERIODS, renderPage } from './_metrics/page';
import {
  MONTHS,
  SERIES,
  SUMMARY,
  TOTALS,
  USERS,
  USES,
  VERSIONS,
  type MetricsDatabase,
  type Point,
  type Summary,
  type Totals,
  type Use,
  type Users,
  type Version,
} from './_metrics/queries';

/**
 * Panel de uso: `GET /metricas`. No está enlazado desde la app ni aparece en
 * buscadores, pero no es privado: solo muestra totales, nunca los números de cada
 * instalación ni lo que hizo una sola.
 */

interface Context {
  request: Request;
  env: { DB?: MetricsDatabase };
}

const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const unavailable = (message: string) =>
  new Response(message, { status: 503, headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' } });

export async function onRequestGet({ request, env }: Context): Promise<Response> {
  const { DB } = env;
  if (!DB) return unavailable('Falta conectar la base.');
  const asked = new URL(request.url).searchParams.get('dias');
  const period = PERIODS.find((option) => option === asked) ?? '30';
  const rows = async <Row>(sql: string, ...values: string[]) => (await DB.prepare(sql).bind(...values).all<Row>()).results;
  try {
    const since = period === 'todo' ? '-100 years' : `-${Number(period) - 1} days`;
    const [summary, versions, users, uses, totals] = await Promise.all([
      rows<Summary>(SUMMARY),
      rows<Version>(VERSIONS),
      rows<Users>(USERS, since),
      rows<Use>(USES, since),
      period === 'todo' ? rows<Totals>(TOTALS) : [],
    ]);
    // "Todo" va por día mientras las columnas se distingan; después, por mes.
    const back = period === 'todo' ? Math.max(totals[0]!.age ?? 0, 6) : Number(period) - 1;
    const points = back < 90 ? await rows<Point>(SERIES, `-${back} days`) : await rows<Point>(MONTHS);
    const html = renderPage({ summary: summary[0]!, totals: totals[0], points, versions, users: users[0]!, uses, period });
    return new Response(html, { headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
  } catch {
    return unavailable('La base no responde. Probá en unos minutos.');
  }
}
