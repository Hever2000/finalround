// Recorta las fotos y banderas de los bailes y el icono de la app, usando el Chrome
// instalado: evita sumar una dependencia nativa de imágenes.
//
//   node scripts/crop-images.mjs <carpeta con los originales>
//
// Los originales no se guardan en el repo: son fotos de terceros a tamaño completo
// y la app solo necesita el recorte. Sin ellos no se puede volver a generar.
//
// Recorta y achica, sin retocar; si el cuadrado se sale de la foto, prolonga el fondo.
// Si cambia el icono, cambiar también los nombres: los teléfonos y navegadores lo guardan por dirección y podrían seguir
// mostrando el anterior.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from '@playwright/test';

const SIZE = 512;
const LOGOS = new URL('../public/logos/', import.meta.url);
const ICONS = new URL('../public/icons/', import.meta.url);
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/**
 * Cuadrado `[x, y, lado]` en píxeles del original. Puede salirse de la foto (o de
 * `frame`, `[x, y, ancho, alto]`, si trae marco): ahí el fondo se prolonga en espejo
 * con lo que hay junto al borde. `clean` es cuánto de cada lado (izquierda, arriba,
 * derecha, abajo) está libre de la pareja, para no repetirle un pie o una mano.
 */
const CROPS = {
  slowFoxtrot: { source: '1.jpg', square: [118, 0, 452], quality: 0.86 },
  tango: { source: '2.jpg', square: [72, 0, 364], quality: 0.88 },
  quickstep: { source: '7.jpg', square: [0, 106, 335], quality: 0.88 },
  slowWaltz: { source: '8.webp', square: [530, 50, 880], quality: 0.86 },
  // Sin el marco negro de la foto. La pareja es más ancha que el alto de la foto.
  rumba: { source: '10.jpg', frame: [7, 7, 708, 496], clean: [30, 50, 30, 30], square: [38, -37, 540], quality: 0.88 },
  chaChaCha: { source: '11.jpg', clean: [40, 40, 17, 40], square: [-8, 54, 352], quality: 0.88 },
  // Banderas: colores planos, así que PNG pesa poco y no mancha los bordes.
  jive: { source: '3.png', square: [0, 0, 325] },
  pasoDoble: { source: '4.webp', square: [70, 70, 500] },
  samba: { source: '5.webp', square: [300, 0, 1400] },
  vienneseWaltz: { source: '6.webp', square: [213, 0, 853] },
};

const ICON_SOURCE = '8.webp';
/** La foto entera: de lejos se reconoce la pareja y no las caras. */
const ICON_SQUARE = [0, 0, 1666];
/** Más aire todavía: la pareja completa entra en el círculo del 80 % central, lo único que Android asegura mostrar. */
const MASKABLE_SQUARE = [-285, -185, 2200];
const ICON_CLEAN = [115, 80, 190, 90];
/** Con `radius` las esquinas quedan transparentes; iOS y Android recortan la forma. */
const APP_ICONS = [
  { name: 'dancers-192.png', size: 192, square: ICON_SQUARE, radius: 0.22 },
  { name: 'dancers-512.png', size: 512, square: ICON_SQUARE, radius: 0.22 },
  { name: 'dancers-maskable-512.png', size: 512, square: MASKABLE_SQUARE, clean: ICON_CLEAN },
  { name: 'dancers-apple-180.png', size: 180, square: ICON_SQUARE },
];

const folder = process.argv[2];
if (!folder) throw new Error('Falta la carpeta con las imágenes originales.');

/** Corre en la página. */
async function draw({ url, frame, clean = [0, 0, 0, 0], square: [x, y, side], size, type, quality, radius = 0 }) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const [left, top, width, height] = frame ?? [0, 0, image.width, image.height];
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  if (radius) {
    context.roundRect(0, 0, size, size, size * radius);
    context.clip();
  }
  const zoom = size / side;
  // Primero la foto en su lugar; después, cada franja que falta es el espejo de lo que tiene al lado.
  // Los costados van antes que arriba y abajo, que así completan también las esquinas.
  const [px, py, pw, ph] = [(left - x) * zoom, (top - y) * zoom, width * zoom, height * zoom];
  context.drawImage(image, left, top, width, height, px, py, pw, ph);
  const mirror = (vertical, edge, gap, free) => {
    // Menos de un píxel es redondeo.
    if (gap < 1) return;
    const strip = Math.min(free, gap);
    if (strip <= 0) throw new Error('El recorte se sale de la foto y no hay fondo libre para prolongar.');
    // El borde de la foto cae entre dos píxeles y queda semitransparente: la franja se toma
    // más adentro y lo tapa, para que no quede una línea en la unión.
    const seam = 2;
    const [from, start] = edge === 0 ? [gap + seam, 0] : [edge - seam - strip, edge - seam];
    const span = gap + seam;
    const copy = new OffscreenCanvas(size, size);
    copy.getContext('2d').drawImage(canvas, 0, 0);
    context.save();
    if (vertical) {
      context.translate(0, start + span / 2);
      context.scale(1, -1);
      context.drawImage(copy, 0, from, size, strip, 0, -span / 2, size, span);
    } else {
      context.translate(start + span / 2, 0);
      context.scale(-1, 1);
      context.drawImage(copy, from, 0, strip, size, -span / 2, 0, span, size);
    }
    context.restore();
  };
  const [freeLeft, freeTop, freeRight, freeBottom] = clean.map((pixels) => pixels * zoom);
  mirror(false, 0, px, freeLeft);
  mirror(false, px + pw, size - px - pw, freeRight);
  mirror(true, 0, py, freeTop);
  mirror(true, py + ph, size - py - ph, freeBottom);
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
for (const [name, { source, frame, clean, square, quality }] of Object.entries(CROPS)) {
  const photo = quality !== undefined;
  await save(new URL(`${name}.${photo ? 'jpg' : 'png'}`, LOGOS), source, {
    frame,
    clean,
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
