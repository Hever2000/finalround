// Dibuja el icono de la app en public/icons, usando el Chrome instalado: evita sumar
// una dependencia nativa de imágenes.
//
// Si cambia el dibujo, cambiar también los nombres: los teléfonos y navegadores guardan
// el icono por dirección y podrían seguir mostrando el anterior.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const OUT = new URL('../public/icons/', import.meta.url);

/** El `--bg` oscuro de src/index.css. */
const BACKGROUND = '#0e1633';
const WHITE = '#ffffff';
const SKY = '#74c0f0';

const BODY = 'M204 146C240 154 252 190 240 234C224 296 254 378 340 436C236 460 120 436 54 362C134 342 184 296 186 236C187 198 184 166 204 146Z';

/**
 * Una bailarina en pleno giro: brazo y vuelo del vestido en celeste, cuerpo en blanco. El
 * contorno del cuerpo, del color del fondo, los separa: así se distinguen también en chico.
 */
const DANCER = `<g fill="${SKY}">
    <path d="M200 150C290 176 372 146 446 70C430 164 334 218 226 200Z"/>
    <path d="M240 234C224 296 254 378 340 436C408 424 452 388 474 334C378 366 280 334 240 234Z"/>
  </g>
  <path d="${BODY}" fill="${WHITE}" stroke="${BACKGROUND}" stroke-width="20" stroke-linejoin="round" paint-order="stroke"/>
  <circle cx="214" cy="96" r="35" fill="${WHITE}"/>`;

/** `radius` 0 deja el fondo entero: iOS y Android recortan la forma. */
function icon({ scale, radius }) {
  // El dibujo ocupa de 54 a 474 y de 61 a 446: se corre para que quede centrado.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="${BACKGROUND}"/>
  <g transform="translate(256 256) scale(${scale}) translate(-264 -254)">${DANCER}</g>
</svg>`;
}

const ICONS = [
  { name: 'dancer-192.png', size: 192, scale: 0.86, radius: 112 },
  { name: 'dancer-512.png', size: 512, scale: 0.86, radius: 112 },
  // Entra en el círculo del 80 % central, lo único que Android asegura mostrar.
  { name: 'dancer-maskable-512.png', size: 512, scale: 0.76, radius: 0 },
  { name: 'dancer-apple-180.png', size: 180, scale: 0.86, radius: 0 },
];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
for (const { name, size, ...options } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${icon(options)}`);
  const bytes = await page.screenshot({ omitBackground: true });
  await writeFile(new URL(name, OUT), bytes);
  console.log(`${name}: ${Math.round(bytes.length / 1024)} KB`);
}
await browser.close();
