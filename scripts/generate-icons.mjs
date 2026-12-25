// Dibuja el icono de la app en public/icons, usando el Chrome instalado: evita sumar
// una dependencia nativa de imágenes.
//
// Si cambia el dibujo, cambiar también los nombres: los teléfonos y navegadores guardan
// el icono por dirección y podrían seguir mostrando el anterior.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const OUT = new URL('../public/icons/', import.meta.url);

const BODY = 'M204 146C240 154 252 190 240 234C224 296 254 378 340 436C236 460 120 436 54 362C134 342 184 296 186 236C187 198 184 166 204 146Z';
const ARM = 'M200 150C290 176 372 146 446 70C430 164 334 218 226 200Z';
const SKIRT = 'M240 234C224 296 254 378 340 436C408 424 452 388 474 334C378 366 280 334 240 234Z';

/**
 * La luz viene de arriba: todo es más claro ahí. El fondo es el `--bg` oscuro de src/index.css,
 * apenas aclarado arriba y oscurecido abajo.
 */
const DEFS = `<defs>
    <linearGradient id="background" gradientUnits="userSpaceOnUse" x1="256" y1="0" x2="256" y2="512"><stop stop-color="#1b2856"/><stop offset="1" stop-color="#0a1029"/></linearGradient>
    <linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="400" y1="70" x2="330" y2="436"><stop stop-color="#97d6fa"/><stop offset="1" stop-color="#4ea5e0"/></linearGradient>
    <linearGradient id="white" gradientUnits="userSpaceOnUse" x1="150" y1="190" x2="250" y2="450"><stop offset=".3" stop-color="#ffffff"/><stop offset="1" stop-color="#d3e2f4"/></linearGradient>
    <filter id="blur" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="11"/></filter>
    <filter id="lift" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="9" stdDeviation="10" flood-color="#03071a" flood-opacity=".28"/></filter>
    <clipPath id="cloth"><path d="${ARM}"/><path d="${SKIRT}"/></clipPath>
    <mask id="gap" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#ffffff"/><path d="${BODY}" stroke="#000000" stroke-width="18" stroke-linejoin="round"/></mask>
  </defs>`;

/**
 * Una bailarina en pleno giro: brazo y vuelo del vestido en celeste, cuerpo en blanco. El
 * cuerpo le hace sombra a la tela, como un pliegue, y un corte fino deja ver el fondo entre
 * los dos: así se distinguen también en chico.
 */
const DANCER = `<g mask="url(#gap)">
      <g fill="url(#sky)"><path d="${ARM}"/><path d="${SKIRT}"/></g>
      <g clip-path="url(#cloth)"><path d="${BODY}" transform="translate(12 5)" fill="#0b2a5c" stroke="#0b2a5c" stroke-width="24" opacity=".5" filter="url(#blur)"/></g>
    </g>
    <path d="${BODY}" fill="url(#white)"/>
    <circle cx="214" cy="96" r="35" fill="#ffffff"/>`;

/** `radius` 0 deja el fondo entero: iOS y Android recortan la forma. */
function icon({ scale, radius }) {
  // El dibujo ocupa de 54 a 474 y de 61 a 446: se corre para que quede centrado.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${DEFS}
  <rect width="512" height="512" rx="${radius}" fill="url(#background)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-264 -254)" filter="url(#lift)">
    ${DANCER}
  </g>
</svg>
`;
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
