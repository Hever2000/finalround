// Genera las 8 diapositivas (1080 × 1350) y la vista previa del carrusel.
// Uso, desde la raíz del repo: node marketing/instagram-launch/src/build.mjs
// CHROME_PATH permite indicar otro navegador; si falta, usa el Chrome instalado.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const W = 1080;
const H = 1350;
const SRC = new URL('./', import.meta.url);
const OUT = new URL('../slides/', import.meta.url);
const PUBLIC = new URL('../../../public/', import.meta.url);

/* ---------- Fondo: una cinta continua, el vuelo del vestido del logo ---------- */

const center = (x) => 800 + 215 * Math.sin((x / W) * 1.32 + 2.5) + 70 * Math.sin((x / W) * 2.7 + 0.5);
/** Medio ancho. Al cambiar de signo la cinta gira y muestra el revés. */
const half = (x) => 205 * Math.cos((x / W) * 1.18 + 0.15) + 35;
/** `s` recorre la tela de un borde (-1) al otro (1). */
const strand = (x, s) => center(x) + half(x) * s + 26 * Math.sin((x / W) * 3.4 + s * 2.2);

function ribbon(from) {
  const xs = Array.from({ length: 121 }, (_, i) => from - 60 + i * 10);
  const line = (s) => xs.map((x) => `${x - from} ${strand(x, s).toFixed(1)}`);
  const faces = [];
  for (let i = 0; i < xs.length - 1; i += 1) {
    const [a, b] = [xs[i], xs[i + 1] + 1];
    const flip = half((a + b) / 2) < 0;
    const turn = Math.min(1, Math.abs(half(a)) / 200);
    const light = flip ? [78 + 50 * turn, 158 + 34 * turn, 218 + 20 * turn] : [128 + 52 * turn, 194 + 24 * turn, 238 + 8 * turn];
    faces.push(`<path d="M${a - from} ${strand(a, -1)}L${b - from} ${strand(b, -1)}L${b - from} ${strand(b, 1)}L${a - from} ${strand(a, 1)}Z" fill="rgb(${light.map(Math.round)})"/>`);
  }
  const pleats = Array.from({ length: 15 }, (_, i) => -0.94 + i * 0.134).map((s, i) =>
    `<path d="M${line(s).join('L')}" fill="none" stroke="${i % 3 ? '#fff' : '#3c8fd2'}" stroke-opacity="${i % 3 ? 0.34 : 0.2}" stroke-width="${i % 3 ? 2 : 3}"/>`);
  return `<svg class="ribbon" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${faces.join('')}${pleats.join('')}</svg>`;
}

/* ---------- Piezas ---------- */

const phone = (screen, { x, y, w }) =>
  `<div class="phone" style="left:${x}px;top:${y}px;width:${w}px"><img src="${new URL(`screens/${screen}.png`, SRC)}"></div>`;

const head = (title, text) => `<header><h1>${title}</h1><p>${text}</p></header>`;

const icon = (body, size = 44) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const SHARE = icon('<path d="M12 15V3M8 6.5 12 2.8l4 3.7M8 10H5.5v11h13V10H16"/>');
const PLUS = icon('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>');
const INSTALL = icon('<path d="M13 3.5H7.5v17h9V15M12 17.6h.01M17 3.5v7.5M13.8 8l3.2 3.2L20.2 8"/>');
const LINES = icon('<path d="M5 7h14M5 12h14M5 17h14"/>', 42);
const DOTS = icon([5, 12, 19].map((y) => `<circle cx="12" cy="${y}" r="1.7" fill="currentColor" stroke="none"/>`).join(''), 46);

const URL_TEXT = 'finalround.pages.dev';
const address = `<div class="bar"><span class="url">${URL_TEXT}</span></div>`;
/** Safari tiene el menú a la izquierda (tres líneas); Chrome, a la derecha (tres puntos). */
const addressMenu = (side) => {
  const url = `<span class="url dim">${URL_TEXT}</span>`;
  return side === 'left'
    ? `<div class="bar left"><span class="tap round">${LINES}</span>${url}</div>`
    : `<div class="bar">${url}<span class="tap round">${DOTS}</span></div>`;
};
const menu = (rows) => `<div class="menu">${rows.join('')}</div>`;
const item = (glyph, label) => `<div class="tap item">${glyph}<span>${label}</span></div>`;
/** Otras opciones del menú: solo se insinúan, para no inventar la interfaz del sistema. */
const ghost = (width) => `<div class="ghost"><i></i><b style="width:${width}px"></b></div>`;

const steps = (list) => `<ol>${list.map(([text, art], i) => `<li><span class="n">${i + 1}</span><p>${text}</p>${art}</li>`).join('')}</ol>`;
const done = (text) => `<footer><img src="${new URL('icons/dancer-512.png', PUBLIC)}"><p>${text}</p></footer>`;

/* ---------- Diapositivas ---------- */

const SLIDES = [
  ['01-presentacion', 'cover', `
    ${phone('inicio', { x: 596, y: 116, w: 560 })}
    <div class="brand"><img src="${new URL('icons/dancer-512.png', PUBLIC)}">FinalRound</div>
    <div class="pitch">
      <h1>Una nueva<br>forma de<br>entrenar<br>Ballroom.</h1>
      <p>Organizá tu música, programá tus entrenamientos, simulá finales y mirá tus estadísticas. Todo en una sola app.</p>
      <div class="free">Gratis para iPhone y Android</div>
    </div>`],
  ['02-music-library', 'feature', `
    ${head('Tu música, organizada.', 'Importá tus canciones y creá tus playlists. Reproducí y controlá la velocidad de tu música desde un solo lugar.')}
    ${phone('playlist', { x: 58, y: 510, w: 474 })}${phone('reproductor', { x: 548, y: 436, w: 474 })}`],
  ['03-training-planner', 'feature', `
    ${head('<span class="one">Organizá tus entrenamientos.</span>', 'Definí el tiempo a entrenar, seleccioná los ritmos y entrená sin preocuparte por la música. Adaptá cada entrenamiento a tus objetivos.')}
    ${phone('entrenamiento-configuracion', { x: 58, y: 436, w: 474 })}${phone('entrenamiento-en-curso', { x: 548, y: 510, w: 474 })}`],
  ['04-final-simulator', 'feature', `
    ${head('Prepará tus finales.', 'Simulá tus finales: preseleccioná las canciones y el tiempo, y enfocate en bailar.')}
    ${phone('final-configuracion', { x: 58, y: 510, w: 474 })}${phone('final-en-curso', { x: 548, y: 436, w: 474 })}`],
  ['05-bpm-analyzer', 'feature', `
    ${head('Conocé la velocidad de tus canciones.', 'Analizá automáticamente los BPM y compará su velocidad con los rangos reglamentarios.')}
    ${phone('bpm', { x: 220, y: 432, w: 640 })}`],
  ['06-statistics', 'feature', `
    ${head('Seguí tu progreso.', 'Registrá tus entrenamientos, el tiempo que dedicás a cada ritmo y analizá tu actividad a lo largo del tiempo.')}
    ${phone('estadisticas-calendario', { x: 58, y: 436, w: 474 })}${phone('estadisticas-total', { x: 548, y: 510, w: 474 })}`],
  ['07-instalar-iphone', 'install', `
    ${head('Instalar en iPhone', '')}
    ${steps([
      [`Entrá en <b>${URL_TEXT}</b> desde Safari.`, address],
      ['Tocá las tres líneas, a la izquierda de la dirección.', addressMenu('left')],
      ['Tocá <b>Compartir</b>.', menu([item(SHARE, 'Compartir'), ghost(210)])],
      ['Bajá y elegí <b>Agregar a inicio</b>.', menu([ghost(250), item(PLUS, 'Agregar a inicio')])],
    ])}
    ${done('Instalala antes de importar tu música.')}`],
  ['08-instalar-android', 'install android', `
    ${head('Instalar en Android', '')}
    ${steps([
      [`Entrá en <b>${URL_TEXT}</b> desde Chrome.`, address],
      ['Abrí el menú del navegador.', addressMenu('right')],
      ['Elegí <b>Instalar app</b> o <b>Agregar a la</b> <b>pantalla principal</b>.', menu([ghost(230), item(INSTALL, 'Instalar app'), ghost(170)])],
    ])}
    ${done('Listo. Nos vemos en la pista.')}`],
];

const font = (name) => new URL(`fonts/${name}-latin-wght-normal.woff2`, PUBLIC);
const CSS = `
@font-face{font-family:Golos;font-weight:400 900;src:url(${font('golos-text')})}
@font-face{font-family:Sofia;font-weight:1 1000;src:url(${font('sofia-sans-condensed')})}
*{margin:0;box-sizing:border-box}
body{width:${W}px;height:${H}px;overflow:hidden;position:relative;background:#e8eef9;color:#0e1633;font-family:Golos;-webkit-font-smoothing:antialiased}
.ribbon{position:absolute;inset:0}
h1{font-family:Sofia;font-weight:800;letter-spacing:-.018em;text-wrap:balance}
p{color:#3d4a78}
b{font-weight:600;color:#0e1633}
.phone{position:absolute;padding:11px;border-radius:66px;background:#05091a;box-shadow:0 0 0 2px #33406f,0 34px 70px -14px rgb(14 22 51/.5)}
.phone img{display:block;width:100%;border-radius:55px}
header{position:absolute;inset:76px 72px auto;text-align:center}
header h1{font-size:92px;line-height:.98}
header p{font-size:33px;line-height:1.38;margin:22px auto 0;max-width:880px;text-wrap:balance}
.brand{position:absolute;left:72px;top:76px;display:flex;align-items:center;gap:20px;font:800 54px Sofia;letter-spacing:-.01em}
.brand img{width:84px}
.pitch{position:absolute;left:72px;top:268px;width:500px}
.pitch h1{font-size:126px;line-height:.94;white-space:nowrap}
.pitch p{font-size:34px;line-height:1.4;margin-top:40px;width:470px}
.free{display:inline-block;margin-top:44px;padding:24px 28px;border-radius:18px;background:#0e1633;color:#f3f5ff;font-size:31px;font-weight:600;white-space:nowrap}
.install header h1{font-size:112px}
ol{position:absolute;left:72px;right:72px;top:232px;list-style:none;padding:0;display:grid;gap:22px}
li{display:grid;grid-template-columns:74px 384px 1fr;align-items:center;height:212px;padding:0 34px 0 38px;border-radius:36px;background:rgb(255 255 255/.86)}
.android li{height:276px}
.n{font:800 92px/1 Sofia;color:#2f86cc}
li p{font-size:33px;line-height:1.32;padding-right:26px}
li b,.one{white-space:nowrap}
.one{font-size:90px}
.cover .ribbon path[stroke]{opacity:.4}
.bar{display:flex;align-items:center;gap:14px;height:92px;padding:0 12px 0 32px;border-radius:46px;background:#dfe6f5}
.bar.left{padding:0 24px 0 12px;gap:22px}
.url{flex:1;font-size:31px;font-weight:500;white-space:nowrap}
.dim{font-size:26px;color:#66739f}
.tap{background:#0e1633;color:#fff}
.round{display:grid;place-items:center;width:72px;height:72px;border-radius:50%;box-shadow:0 0 0 8px rgb(78 165 224/.5)}
.menu{display:grid;gap:12px;padding:14px;border-radius:30px;background:#dfe6f5}
.item{display:flex;align-items:center;gap:18px;height:78px;padding:0 22px;border-radius:20px;font-size:32px;font-weight:600;white-space:nowrap}
.ghost{display:flex;align-items:center;gap:20px;height:48px;padding:0 24px}
.ghost i{width:34px;height:34px;border-radius:10px;background:#bcc8e3}
.ghost b{height:16px;border-radius:8px;background:#bcc8e3}
footer{position:absolute;left:72px;right:72px;bottom:62px;display:flex;align-items:center;justify-content:center;gap:24px}
footer img{width:84px}
footer p{font-size:33px;font-weight:600;color:#0e1633}
`;

const doc = (kind, i, body) => `<!doctype html><html lang="es"><meta charset="utf-8"><style>${CSS}</style><body class="${kind}">${ribbon(i * W)}${body}</body></html>`;

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });

/** Desde un archivo y no con setContent: así puede cargar imágenes y fuentes locales. */
async function render(html, name, viewport, path) {
  const temp = new URL(`.${name}.html`, SRC);
  await writeFile(temp, html);
  const page = await browser.newPage({ viewport });
  await page.goto(temp.href);
  await page.evaluate(() => document.fonts.ready);
  const outside = await page.evaluate(() =>
    [...document.querySelectorAll('h1,p,.free,.bar,.menu,.item,.brand,.url')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.left < 56 || r.right > innerWidth - 56 || r.bottom > innerHeight - 40 || el.scrollWidth > el.clientWidth + 1; })
      .map((el) => el.className || el.innerText));
  if (outside.length && viewport.width === W) console.warn(`${name}: fuera de margen →`, outside);
  await page.screenshot({ path: fileURLToPath(path) });
  await page.close();
  await rm(temp);
}

await Promise.all(SLIDES.map(([name, kind, body], i) => render(doc(kind, i, body), name, { width: W, height: H }, new URL(`${name}.png`, OUT))));

const [w, h, gap] = [540, 675, 28];
const preview = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:${gap}px;background:#0e1633;display:grid;grid-template-columns:repeat(4,${w}px);gap:${gap}px}img{width:${w}px;height:${h}px;display:block}</style>${SLIDES.map(([name]) => `<img src="${new URL(`${name}.png`, OUT)}">`).join('')}`;
await render(preview, 'preview', { width: w * 4 + gap * 5, height: h * 2 + gap * 3 }, new URL('../vista-previa.png', import.meta.url));
await browser.close();
