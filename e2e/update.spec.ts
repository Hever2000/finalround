import { readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname } from 'node:path';
import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

/**
 * Actualización mientras Cloudflare todavía sirve el index.html viejo. Las dos
 * versiones salen del mismo build: la vieja nombra distinto el archivo de entrada.
 */

const dist = (path: string) => readFileSync(new URL(`../dist/${path}`, import.meta.url));
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

const newHtml = dist('index.html').toString();
const newWorker = dist('sw.js').toString();
const ENTRY = /assets\/index-[\w-]+\.js/.exec(newHtml)![0];
const OLD_ENTRY = 'assets/index-vieja.js';
const oldHtml = newHtml.replace(ENTRY, OLD_ENTRY);
const sha384 = (text: string) => `sha384-${createHash('sha384').update(text).digest('base64')}`;
const HTML_ENTRY = /\{url:"index\.html",revision:"\w+",integrity:"([^"]+)"\}/;
const oldWorker = newWorker
  .replace(HTML_ENTRY, `{url:"index.html",revision:"vieja",integrity:"${sha384(oldHtml)}"}`)
  .replace(`"${ENTRY}"`, `"${OLD_ENTRY}"`);

let server: Server;
let origin: string;
let served: { html: string; worker: string; oldEntry: boolean };
let htmlRequests: number;

test.beforeEach(async () => {
  served = { html: oldHtml, worker: oldWorker, oldEntry: true };
  htmlRequests = 0;
  server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname.slice(1);
    const send = (status: number, type: string, body: string | Buffer) =>
      response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body);
    if (path === 'sw.js') return send(200, TYPES['.js']!, served.worker);
    // Como Pages: /index.html redirige a la raíz.
    if (path === 'index.html') {
      htmlRequests += 1;
      return response.writeHead(308, { Location: '/' }).end();
    }
    if (path === OLD_ENTRY && served.oldEntry) return send(200, TYPES['.js']!, dist(ENTRY));
    if (path && statSync(new URL(`../dist/${path}`, import.meta.url), { throwIfNoEntry: false })?.isFile()) {
      return send(200, TYPES[extname(path)] ?? 'application/octet-stream', dist(path));
    }
    if (path.startsWith('assets/')) return send(404, 'text/plain', '');
    return send(200, TYPES['.html']!, served.html);
  });
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

test.afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

async function installOld(page: Page) {
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.reload();
  await expectVersion(page, OLD_ENTRY);
}

async function expectVersion(page: Page, entry: string) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.locator('script[type=module]').getAttribute('src')).toBe(`/${entry}`);
}

/** Lo que pasa al volver a la app desde otra. */
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** Hubo un intento de instalar y no dejó nada en espera. */
async function expectFailedInstall(page: Page, retry: () => Promise<unknown>) {
  const before = htmlRequests;
  await retry();
  await expect.poll(() => htmlRequests).toBeGreaterThan(before);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return [registration?.installing, registration?.waiting].map(Boolean);
      }),
    )
    .toEqual([false, false]);
  await expect(page.getByRole('button', { name: 'Actualizar' })).toHaveCount(0);
}

test('index.html lleva en sw.js la huella del archivo final', () => {
  expect(HTML_ENTRY.exec(newWorker)?.[1]).toBe(sha384(newHtml));
  expect(newWorker.match(/integrity:/g)).toHaveLength(1);
});

test('con el HTML viejo todavía en el borde, sigue la versión anterior y se actualiza después', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await installOld(page);

  served = { html: oldHtml, worker: newWorker, oldEntry: false };
  await expectFailedInstall(page, () => comeBack(page));
  await expectFailedInstall(page, () => page.reload());
  await expectVersion(page, OLD_ENTRY);

  await context.setOffline(true);
  await page.reload();
  await expectVersion(page, OLD_ENTRY);
  await context.setOffline(false);
  // Varios intentos fallidos sin recargar: el que funcione igual tiene que avisar.
  for (let i = 0; i < 3; i += 1) await expectFailedInstall(page, () => comeBack(page));

  served = { html: newHtml, worker: newWorker, oldEntry: false };
  await comeBack(page);
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect(page.locator(`script[src="/${ENTRY}"]`)).toHaveCount(1);
  await expectVersion(page, ENTRY);
  await context.setOffline(true);
  await page.reload();
  await expectVersion(page, ENTRY);
  expect(errors).toEqual([]);
});

test('control: sin la huella, ese mismo despliegue rompe la app', async ({ page }) => {
  await installOld(page);
  served = { html: oldHtml, worker: newWorker.replace(/,integrity:"[^"]+"/, ''), oldEntry: false };
  await comeBack(page);
  const missing = page.waitForResponse((response) => response.url().endsWith(OLD_ENTRY) && response.status() === 404);
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await missing;
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);
});
