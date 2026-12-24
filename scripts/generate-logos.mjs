// Dibuja el logo neutro, el de las canciones sin baile (los de los bailes salen de
// crop-images.mjs): SVG para la interfaz y PNG para la pantalla de bloqueo, que no
// acepta SVG. Las esquinas las redondea la interfaz (.artwork), así el PNG sirve en
// cualquier sistema.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const OUT = new URL('../public/logos/', import.meta.url);

const WHITE = '#ffffff';

const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const path = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;

/** `silhouette` da el borde blanco y la sombra; `art`, el dibujo. */
const emblem = (silhouette, art) => `
  <g fill="#000" stroke="#000" stroke-width="30" stroke-linejoin="round" opacity=".22" transform="translate(5 11)">${silhouette}</g>
  <g fill="${WHITE}" stroke="${WHITE}" stroke-width="30" stroke-linejoin="round">${silhouette}</g>
  ${art}`;

/** Canciones sin baile: los colores de la app y una nota, sin bandera. */
function song() {
  const note = 'M196 128 372 92V328A54 46 0 1 1 336 286V176L232 197V364A54 46 0 1 1 196 322Z';
  return rect(0, 0, 512, 512, '#33406f') + path('M0 512 512 0V512Z', '#2a3560') + emblem(`<path d="${note}"/>`, path(note, '#f3f5ff'));
}

const LOGOS = { song };
const light =
  '<defs><linearGradient id="l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient></defs><rect width="512" height="512" fill="url(#l)"/>';

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
for (const [name, draw] of Object.entries(LOGOS)) {
  const wrap = (overlay) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${draw()}${overlay}</svg>`.replace(/\s*\n\s*/g, '').replaceAll(' />', '/>');
  await writeFile(new URL(`${name}.svg`, OUT), wrap(light));
  // Sin el degradado el PNG pesa la tercera parte, y se guarda entero para usar sin conexión.
  await page.setContent(`<style>*{margin:0}svg{display:block;width:512px;height:512px}</style>${wrap('')}`);
  await writeFile(new URL(`${name}.png`, OUT), await page.screenshot());
}
await browser.close();
