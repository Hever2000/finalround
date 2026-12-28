/**
 * Contador anónimo de uso: `POST /api/usage` guarda en D1 una fila por
 * instalación y día. No lee ni guarda la IP.
 */

/** Lo único que se usa de D1. */
export interface Database {
  prepare(sql: string): { bind(...values: (string | number)[]): { run(): Promise<unknown> } };
}

interface Context {
  request: Request;
  env: { DB?: Database };
}

const MAX_LENGTH = 512;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const PLATFORMS: readonly unknown[] = ['ios', 'android', 'other'];

const SAVE = `
INSERT INTO usage (id, day, installed, platform, version) VALUES (?, ?, ?, ?, ?)
ON CONFLICT (id, day) DO UPDATE SET installed = max(installed, excluded.installed), version = excluded.version`;

interface Usage {
  id: string;
  installed: boolean;
  platform: string;
  version: string;
}

function parse(text: string): Usage | null {
  if (text.length > MAX_LENGTH) return null;
  let data: Partial<Record<keyof Usage, unknown>> | null;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const { id, installed, platform, version } = data ?? {};
  const valid =
    typeof id === 'string' &&
    UUID.test(id) &&
    typeof installed === 'boolean' &&
    PLATFORMS.includes(platform) &&
    typeof version === 'string' &&
    VERSION.test(version);
  return valid ? { id, installed, platform: platform as string, version } : null;
}

const reply = (status: number) => new Response(null, { status });

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!env.DB) return reply(503);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply(403);
  // Lo que ya se anuncia largo no se lee.
  const tooLong = Number(request.headers.get('Content-Length')) > MAX_LENGTH;
  const usage = tooLong ? null : parse(await request.text());
  const day = new Date().toISOString().slice(0, 10);
  try {
    if (!usage) {
      // Así, al publicar, un 400 prueba que la base está conectada y tiene la tabla.
      await env.DB.prepare('SELECT 1 FROM usage LIMIT 1').bind().run();
      return reply(400);
    }
    await env.DB.prepare(SAVE).bind(usage.id, day, Number(usage.installed), usage.platform, usage.version).run();
  } catch {
    return reply(503);
  }
  return reply(204);
}
