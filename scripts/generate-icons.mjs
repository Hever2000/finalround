// Genera los archivos de public/icons a partir de un único dibujo, usando el
// Chrome instalado: evita sumar una dependencia nativa de imágenes.
//
// Si cambia el dibujo, cambiar también los nombres: los teléfonos y navegadores
// guardan el icono por dirección y podrían seguir mostrando el anterior.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const OUT = new URL('../public/icons/', import.meta.url);

/** Una bailarina en pleno giro: el brazo y el vuelo del vestido son un mismo movimiento. */
const dancer = `<circle cx="214" cy="96" r="35" fill="#fff4e2"/>
  <path d="M200 150C290 176 372 146 446 70C430 164 334 218 226 200Z" fill="url(#gold)"/>
  <path d="M240 234C224 296 254 378 340 436C408 424 452 388 474 334C378 366 280 334 240 234Z" fill="url(#gold)"/>
  <path d="M204 146C240 154 252 190 240 234C224 296 254 378 340 436C236 460 120 436 54 362C134 342 184 296 186 236C187 198 184 166 204 146Z" fill="url(#coral)"/>`;

/** Los surcos de un disco. En tamaños chicos solo ensuciarían: ahí no van. */
const grooves = [92, 142, 192, 242, 292, 342].map((r) => `<circle cx="256" cy="256" r="${r}" fill="none" stroke="#1b2754" stroke-width="7"/>`).join('');

const DEFS = `<defs>
  <linearGradient id="coral" gradientUnits="userSpaceOnUse" x1="150" y1="140" x2="290" y2="450"><stop stop-color="#ff8088"/><stop offset="1" stop-color="#ec4560"/></linearGradient>
  <linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="440" y1="70" x2="290" y2="440"><stop stop-color="#ffe09a"/><stop offset="1" stop-color="#e8b04a"/></linearGradient>
</defs>`;

/** `radius` 0 deja el fondo entero: iOS y Android recortan la forma. */
function icon({ scale, radius, detailed }) {
  // El dibujo ocupa de 54 a 474: se corre para que quede centrado.
  const place = `translate(256 256) scale(${scale}) translate(-262 -256)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${DEFS}<clipPath id="tile"><rect width="512" height="512" rx="${radius}"/></clipPath><g clip-path="url(#tile)"><rect width="512" height="512" fill="#0e1633"/>${detailed ? grooves : ''}</g><g transform="${place}">${dancer}</g></svg>`;
}

const files = [
  { name: 'app-192.png', size: 192, svg: icon({ scale: 0.9, radius: 112, detailed: true }) },
  { name: 'app-512.png', size: 512, svg: icon({ scale: 0.9, radius: 112, detailed: true }) },
  // Zona segura: el contenido entra en el círculo del 80 % central.
  { name: 'app-maskable-512.png', size: 512, svg: icon({ scale: 0.76, radius: 0, detailed: true }) },
  { name: 'app-apple-180.png', size: 180, svg: icon({ scale: 0.88, radius: 0, detailed: true }) },
];

await mkdir(OUT, { recursive: true });
await writeFile(new URL('app.svg', OUT), icon({ scale: 1, radius: 112, detailed: false }).replace(/\s*\n\s*/g, ''));
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
for (const { name, size, svg } of files) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
  await writeFile(new URL(name, OUT), await page.screenshot({ omitBackground: true }));
}
await browser.close();
