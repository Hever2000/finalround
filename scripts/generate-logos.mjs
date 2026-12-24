// Dibuja los logos que no son foto ni bandera (esos salen de crop-images.mjs): SVG para
// la interfaz y PNG para la pantalla de bloqueo, que no acepta SVG.
//
// Un solo sistema: bandera a sangre y, encima, el emblema del baile recortado con
// un borde blanco, como un parche. La luz viene de arriba a la izquierda. Las
// esquinas las redondea la interfaz (.artwork), así el PNG sirve en cualquier sistema.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const OUT = new URL('../public/logos/', import.meta.url);

const INK = '#141414';
const WHITE = '#ffffff';

const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const path = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, stroke, width, extra = '') => path(d, 'none', `stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}`);
const group = (transform, ...content) => `<g transform="${transform}">${content.join('')}</g>`;
const round = (value) => Math.round(value * 10) / 10;

function star(x, y, radius, fill, turn = 0) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = ((turn - 90 + i * 36) * Math.PI) / 180;
    const r = i % 2 ? radius * 0.382 : radius;
    return `${round(x + r * Math.cos(angle))},${round(y + r * Math.sin(angle))}`;
  });
  return `<polygon points="${points.join(' ')}" fill="${fill}"/>`;
}

/** `silhouette` da el borde blanco y la sombra; `art`, el dibujo. */
const emblem = (silhouette, art) => `
  <g fill="#000" stroke="#000" stroke-width="30" stroke-linejoin="round" opacity=".22" transform="translate(5 11)">${silhouette}</g>
  <g fill="${WHITE}" stroke="${WHITE}" stroke-width="30" stroke-linejoin="round">${silhouette}</g>
  ${art}`;

const bands = (colors) => colors.map((color, i) => rect(0, round((512 / colors.length) * i), 512, round(512 / colors.length) + 1, color)).join('');

const CUBA = { blue: '#0a3a93', red: '#d0152c' };
const cubaStripes = bands([CUBA.blue, WHITE, CUBA.blue, WHITE, CUBA.blue]);

function chaChaCha() {
  const shape = '<ellipse cx="0" cy="-138" rx="70" ry="84"/><rect x="-15" y="-64" width="30" height="212" rx="15"/>';
  const maraca = (turn, main, dark, trim) =>
    group(
      `translate(300 312) rotate(${turn})`,
      rect(-15, -64, 30, 212, '#8a4b1d', 'rx="15"') + rect(-15, -64, 12, 212, '#b06a30', 'rx="6"'),
      `<ellipse cx="0" cy="-138" rx="70" ry="84" fill="${main}"/>`,
      path('M0-222A70 84 0 0 1 0-54C44-84 52-176 0-222Z', dark),
      path('M-69-150-46-124-23-150 0-124 23-150 46-124 69-150 69-126 46-100 23-126 0-100-23-126-46-100-69-126Z', trim),
      line('M-36-176C-32-192-24-202-14-207', WHITE, 11, 'opacity=".75"'),
      rect(-24, -66, 48, 19, INK, 'rx="8"'),
    );
  return (
    cubaStripes +
    path('M0 0 330 256 0 512Z', CUBA.red) +
    star(84, 262, 62, WHITE) +
    emblem(
      [-34, 34].map((turn) => group(`translate(300 312) rotate(${turn})`, shape)).join(''),
      maraca(-34, '#ffc02e', '#ee9f16', CUBA.red) + maraca(34, '#ea2f3f', '#bd1329', '#ffd04a'),
    )
  );
}

/** Canciones sin baile: los colores de la app y una nota, sin bandera. */
function song() {
  const note = 'M196 128 372 92V328A54 46 0 1 1 336 286V176L232 197V364A54 46 0 1 1 196 322Z';
  return rect(0, 0, 512, 512, '#33406f') + path('M0 512 512 0V512Z', '#2a3560') + emblem(`<path d="${note}"/>`, path(note, '#f3f5ff'));
}

const LOGOS = { chaChaCha, song };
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
