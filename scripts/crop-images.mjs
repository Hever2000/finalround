// Recorta las fotos y banderas de los bailes y el icono de la app, usando el Chrome
// instalado: evita sumar una dependencia nativa de imágenes.
//
//   node scripts/crop-images.mjs <carpeta con los originales>
//
// Los originales no se guardan en el repo: son fotos de terceros a tamaño completo
// y la app solo necesita el recorte. Sin ellos no se puede volver a generar.
//
// Solo recorta y achica, sin retocar. Si cambia el icono, cambiar también los
// nombres: los teléfonos y navegadores lo guardan por dirección y podrían seguir
// mostrando el anterior.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from '@playwright/test';

const SIZE = 512;
const LOGOS = new URL('../public/logos/', import.meta.url);
const ICONS = new URL('../public/icons/', import.meta.url);
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/** Cuadrado `[x, y, lado]` en píxeles del original. */
const CROPS = {
  slowFoxtrot: { source: '1.jpg', square: [118, 0, 452], quality: 0.86 },
  tango: { source: '2.jpg', square: [72, 0, 364], quality: 0.88 },
  quickstep: { source: '7.jpg', square: [0, 106, 335], quality: 0.88 },
  slowWaltz: { source: '8.webp', square: [530, 50, 880], quality: 0.86 },
  rumba: { source: '9.webp', square: [128, 590, 1110], quality: 0.86 },
  // Banderas: colores planos, así que PNG pesa poco y no mancha los bordes.
  jive: { source: '3.png', square: [0, 0, 325] },
  pasoDoble: { source: '4.webp', square: [70, 70, 500] },
  samba: { source: '5.webp', square: [300, 0, 1400] },
  vienneseWaltz: { source: '6.webp', square: [213, 0, 853] },
};

const ICON_SOURCE = '8.webp';
const ICON_SQUARE = [530, 50, 880];
/** Más aire: la pareja entra en el círculo del 80 % central. Sube del borde de la foto: el fondo se prolonga. */
const MASKABLE_SQUARE = [390, -90, 1160];
/** Con `radius` las esquinas quedan transparentes; iOS y Android recortan la forma. */
const APP_ICONS = [
  { name: 'couple-192.png', size: 192, square: ICON_SQUARE, radius: 0.22 },
  { name: 'couple-512.png', size: 512, square: ICON_SQUARE, radius: 0.22 },
  { name: 'couple-maskable-512.png', size: 512, square: MASKABLE_SQUARE },
  { name: 'couple-apple-180.png', size: 180, square: ICON_SQUARE },
];

const folder = process.argv[2];
if (!folder) throw new Error('Falta la carpeta con las imágenes originales.');

/** Corre en la página. */
async function draw({ url, square: [x, y, side], size, type, quality, radius = 0 }) {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (x < 0 || x + side > image.width || y + side > image.height) throw new Error(`El recorte se sale: ${image.width}x${image.height}`);
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  if (radius) {
    context.roundRect(0, 0, size, size, size * radius);
    context.clip();
  }
  const zoom = size / side;
  if (y < 0) context.drawImage(image, x, 0, side, 1, 0, 0, size, Math.ceil(-y * zoom) + 1);
  const top = Math.max(0, y);
  const height = y + side - top;
  context.drawImage(image, x, top, side, height, 0, (top - y) * zoom, size, height * zoom);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type, quality })).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();

async function save(output, source, options) {
  const url = `data:${MIME[extname(source)]};base64,${(await readFile(join(folder, source))).toString('base64')}`;
  const bytes = Buffer.from(await page.evaluate(draw, { url, ...options }), 'base64');
  await writeFile(output, bytes);
  const upscaled = options.square[2] < options.size ? ` (ampliado desde ${options.square[2]} px)` : '';
  console.log(`${output.pathname.split('/').at(-1)}: ${Math.round(bytes.length / 1024)} KB${upscaled}`);
}

await mkdir(LOGOS, { recursive: true });
await mkdir(ICONS, { recursive: true });
for (const [name, { source, square, quality }] of Object.entries(CROPS)) {
  const photo = quality !== undefined;
  await save(new URL(`${name}.${photo ? 'jpg' : 'png'}`, LOGOS), source, {
    square,
    size: SIZE,
    type: photo ? 'image/jpeg' : 'image/png',
    quality,
  });
}
for (const { name, ...icon } of APP_ICONS) {
  await save(new URL(name, ICONS), ICON_SOURCE, { type: 'image/png', ...icon });
}
await browser.close();
