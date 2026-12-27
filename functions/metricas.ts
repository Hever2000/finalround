import { PERIODS, renderPage } from './_metrics/page';
import { SERIES, SUMMARY, VERSIONS, type Day, type MetricsDatabase, type Summary, type Version } from './_metrics/queries';

/**
 * Panel de uso: `GET /metricas`. No está enlazado desde la app ni aparece en
 * buscadores, pero no es privado: solo muestra totales, nunca los números de cada
 * instalación.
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
  const asked = Number(new URL(request.url).searchParams.get('dias'));
  const period = PERIODS.find((days) => days === asked) ?? 30;
  const rows = async <Row>(sql: string, ...values: string[]) => (await DB.prepare(sql).bind(...values).all<Row>()).results;
  try {
    const [summary, days, versions] = await Promise.all([
      rows<Summary>(SUMMARY),
      rows<Day>(SERIES, `-${period - 1} days`),
      rows<Version>(VERSIONS),
    ]);
    const html = renderPage({ summary: summary[0]!, days, versions, period });
    return new Response(html, { headers: { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8' } });
  } catch {
    return unavailable('La base no responde. Probá en unos minutos.');
  }
}
