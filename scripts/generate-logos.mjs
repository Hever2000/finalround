// Dibuja los logos de los bailes: SVG para la interfaz y PNG para la pantalla de
// bloqueo, que no acepta SVG. Todo es dibujo propio; las banderas son simplificadas.
//
// Un solo sistema: bandera a sangre y, encima, el emblema del baile recortado con
// un borde blanco, como un parche. La luz viene de arriba a la izquierda. Las
// esquinas las redondea la interfaz (.artwork), así el PNG sirve en cualquier sistema.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const OUT = new URL('../public/logos/', import.meta.url);

const INK = '#141414';
const WHITE = '#ffffff';
const GOLD = '#f2b632';

const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const circle = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const path = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, stroke, width, extra = '') => path(d, 'none', `stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}`);
const group = (transform, ...content) => `<g transform="${transform}">${content.join('')}</g>`;
const mirror = (content) => content + group('translate(512 0) scale(-1 1)', content);
const around = (count, content, offset = 0) => Array.from({ length: count }, (_, i) => group(`rotate(${offset + (360 / count) * i})`, content)).join('');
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
const USA = { blue: '#1f2f66', red: '#c2213a' };

function samba() {
  const disc = '<circle cx="256" cy="256" r="150"/>';
  const jingle = rect(-31, -147, 62, 25, '#3b1a08', 'rx="6"') + rect(-23, -154, 18, 39, GOLD, 'rx="8"') + rect(5, -154, 18, 39, '#ffdc7a', 'rx="8"');
  return (
    rect(0, 0, 512, 512, '#0a8f45') +
    path('M256 12 500 256 256 500 12 256Z', '#ffd21f') +
    emblem(
      disc,
      circle(256, 256, 150, '#9c4f1c') +
        path('M256 106A150 150 0 0 0 106 256h38A112 112 0 0 1 256 144Z', '#c06c2c') +
        circle(256, 256, 112, '#17357f') +
        path('M147 232C215 214 312 236 365 283A112 112 0 0 1 354 311C300 262 214 240 144 262Z', WHITE) +
        group('translate(256 256)', around(5, jingle, 36)) +
        [[216, 316, 11], [262, 330, 9], [298, 322, 7], [240, 192, 9]].map(([x, y, r]) => star(x, y, r, WHITE)).join(''),
    )
  );
}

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

function rumba() {
  const body = 'M164 176C140 262 166 356 196 446L316 446C346 356 372 262 348 176Z';
  return (
    group('rotate(90 256 256)', cubaStripes) +
    path('M-40 0H552L256 430Z', CUBA.red) +
    star(256, 66, 44, WHITE) +
    emblem(
      `<path d="${body}"/><ellipse cx="256" cy="172" rx="100" ry="38"/>`,
      path(body, '#f0a53a') +
        path('M272 176H348C372 262 346 356 316 446H262C292 356 300 262 272 176Z', '#d07f1f') +
        line('M210 200C196 280 210 360 230 440M302 200C316 280 302 360 282 440', '#a85f14', 5) +
        path('M155 214C150 226 150 238 149 250C214 276 298 276 363 250C362 238 362 226 357 214C298 240 214 240 155 214Z', '#8f1020') +
        path('M170 372C174 384 178 396 182 408C226 424 286 424 330 408C334 396 338 384 342 372C286 392 226 392 170 372Z', '#8f1020') +
        '<ellipse cx="256" cy="172" rx="100" ry="38" fill="#26304f"/><ellipse cx="256" cy="166" rx="86" ry="29" fill="#fff3dd"/>' +
        path('M256 384C204 346 184 318 184 292C184 266 204 252 224 252C240 252 250 260 256 272C262 260 272 252 288 252C308 252 328 266 328 292C328 318 308 346 256 384Z', WHITE) +
        path('M256 368C212 335 197 313 197 292C197 274 210 265 225 265C241 265 250 276 256 292C262 276 271 265 287 265C302 265 315 274 315 292C315 313 300 335 256 368Z', CUBA.red),
    )
  );
}

function pasoDoble() {
  const horn = 'M214 224C120 236 44 190 74 70C98 140 146 164 226 158Z';
  const ear = 'M196 226C156 214 122 226 100 254C132 278 172 280 204 258Z';
  const head =
    'M256 142C216 136 186 152 184 192C183 218 192 244 198 268L210 340C206 362 196 378 200 402C206 432 232 444 256 444C280 444 306 432 312 402C316 378 306 362 302 340L314 268C320 244 329 218 328 192C326 152 296 136 256 142Z';
  return (
    rect(0, 0, 512, 512, '#c8102e') +
    rect(0, 128, 512, 256, '#ffc61a') +
    emblem(
      mirror(`<path d="${horn}"/><path d="${ear}"/>`) + `<path d="${head}"/>`,
      mirror(path(horn, '#f3e3c2') + path('M74 70C62 120 68 158 88 186C82 148 80 108 74 70Z', '#5a3d24') + path(ear, INK) + path('M190 240C162 232 142 238 124 253C146 264 170 264 192 254Z', '#5c2a22')) +
        path(head, INK) +
        path('M256 142C216 136 186 152 184 192C183 218 192 244 198 268L210 340C224 280 214 200 256 142Z', '#3a3a3a') +
        mirror(path('M206 244C218 238 232 246 236 262C222 266 210 260 206 244Z', '#ffc61a') + '<ellipse cx="230" cy="392" rx="11" ry="8" transform="rotate(24 230 392)" fill="#c8102e"/>') +
        path('M236 400C222 446 290 446 276 400', 'none', `stroke="${GOLD}" stroke-width="13" stroke-linecap="round"`),
    )
  );
}

function jive() {
  const stripes = bands([USA.red, WHITE, USA.red, WHITE, USA.red, WHITE, USA.red]);
  const stars = [[46, 46], [130, 46], [214, 46], [46, 118], [46, 190]].map(([x, y]) => star(x, y, 27, WHITE)).join('');
  return (
    stripes +
    rect(0, 0, 293, 293, USA.blue) +
    stars +
    emblem(
      '<circle cx="272" cy="272" r="172"/>',
      circle(272, 272, 172, INK) +
        [150, 130, 110].map((r) => circle(272, 272, r, 'none', 'stroke="#4b4b4b" stroke-width="5"')).join('') +
        path('M272 272 156 145A172 172 0 0 1 218 109Z', WHITE, 'opacity=".28"') +
        path('M272 272 388 399A172 172 0 0 1 326 435Z', WHITE, 'opacity=".28"') +
        circle(272, 272, 82, '#e3263f') +
        star(272, 272, 66, WHITE) +
        circle(272, 272, 13, INK),
    )
  );
}

function slowWaltz() {
  const petal = 'M0-26C-84-44-112-116-74-166C-48-194-18-184 0-162C18-184 48-194 74-166C112-116 84-44 0-26Z';
  const sepal = 'M0-60C-26-110-22-152 0-196C22-152 26-110 0-60Z';
  return (
    rect(0, 0, 512, 512, '#fbfaf6') +
    rect(196, 0, 120, 512, '#ce1126') +
    rect(0, 196, 512, 120, '#ce1126') +
    emblem(
      group('translate(256 262)', around(5, `<path d="${petal}"/>`), around(5, `<path d="${sepal}"/>`, 36)),
      group(
        'translate(256 262)',
        around(5, path(sepal, '#1f7a43'), 36),
        around(5, path(petal, '#c50f2b', 'stroke="#850a1e" stroke-width="7" stroke-linejoin="round"') + path('M-62-150C-88-116-74-72-40-52C-58-90-62-120-62-150Z', '#ea4a5c')),
        around(5, group('scale(.56)', path(petal, '#fff6ee', 'stroke="#d98a96" stroke-width="9" stroke-linejoin="round"')), 0),
        circle(0, 0, 30, GOLD, 'stroke="#b97c10" stroke-width="6"'),
        around(5, circle(0, -15, 4.5, '#8a5a08')),
      ),
    )
  );
}

/** Punto y porción de un abanico con centro debajo del cuadro: el fuelle abierto. */
function at(degrees, radius) {
  const angle = (degrees * Math.PI) / 180;
  return `${round(256 + radius * Math.sin(angle))} ${round(668 - radius * Math.cos(angle))}`;
}
const slice = (from, to, inner, outer) => `M${at(from, inner)}L${at(from, outer)}L${at(to, outer)}L${at(to, inner)}Z`;

function tango() {
  const pleats = 10;
  const step = 32 / pleats;
  const bellows = Array.from({ length: pleats }, (_, i) => {
    const from = -16 + step * i;
    return path(slice(from, from + step / 2, 290, 440), '#e8364a') + path(slice(from + step / 2, from + step, 290, 440), '#9d1027');
  }).join('');
  const buttons = [19.8, 23.2].flatMap((degrees) => [326, 356, 386, 416].map((radius) => at(degrees, radius).split(' '))).map(([x, y]) => circle(x, y, 9.5, '#fff3dd')).join('');
  const cabinet = slice(16, 27, 274, 456);
  const ray = path('M-13-70 0-138 13-70Z', '#f6b21b') + group('rotate(15)', path('M-9-72C-22-92 4-104-6-126C16-106-2-92 9-72Z', '#f6b21b'));
  return (
    bands(['#69b3e7', WHITE, '#69b3e7']) +
    group('translate(256 176)', around(12, ray), circle(0, 0, 76, '#f6b21b'), circle(0, 0, 60, '#ffcb45')) +
    emblem(
      mirror(`<path d="${cabinet}"/>`) + `<path d="${slice(-16, 16, 290, 440)}"/>`,
      bellows + mirror(path(cabinet, '#1d1a20') + path(slice(16, 17.6, 274, 456), GOLD) + buttons),
    )
  );
}

function vienneseWaltz() {
  const half = 'C46-72 72-48 69-14C68 8 50 16 48 40C47 64 66 72 78 96C100 142 70 196 0 196';
  const body = `M0-68${half}C-70 196-100 142-78 96C-66 72-47 64-48 40C-50 16-68 8-69-14C-72-48-46-72 0-68Z`;
  const neck = '<rect x="-13" y="-196" width="26" height="150" rx="8"/><circle cx="0" cy="-204" r="21"/>';
  const pegs = 'M-36-176H36M-36-152H36';
  const pose = 'translate(262 260) rotate(38)';
  const bow = 'translate(250 262) rotate(-46)';
  return (
    bands(['#d8152f', WHITE, '#d8152f']) +
    emblem(
      group(bow, '<rect x="-9" y="-214" width="18" height="428" rx="9"/>') + group(pose, `<path d="${body}"/>${neck}<path d="${pegs}" stroke-width="42"/>`),
      group(bow, line('M0-206V206', '#4a2410', 12), line('M-9-196V176', '#d9c9a8', 5), rect(-15, 158, 18, 34, INK, 'rx="4"')) +
        group(
          pose,
          line(pegs, INK, 13),
          rect(-13, -196, 26, 150, '#5a2a10', 'rx="8"'),
          circle(0, -204, 21, '#8a4014'),
          circle(0, -204, 9, '#3b1a08'),
          path(body, '#b4551a'),
          path(`M0-68${half}Z`, '#8f3e10'),
          line('M-52-34C-44-50-32-56-16-58', '#f0a35c', 10),
          line('M-30 40C-44 62-22 78-34 104M30 40C44 62 22 78 34 104', '#32140a', 8),
          path('M-10-186H10L15 42H-15Z', INK),
          rect(-27, 76, 54, 11, '#f6dfb4', 'rx="4"'),
          path('M-17 112H17L11 180H-11Z', INK),
          line('M-5-180V112M5-180V112', '#e9e2d3', 2.6),
        ),
    )
  );
}

function slowFoxtrot() {
  const crown = 'M140 134C156 196 172 250 172 318H340C340 250 356 196 372 134C340 104 172 104 140 134Z';
  const brim = 'M66 276C64 356 164 386 256 386C348 386 448 356 446 276C424 312 380 320 340 318H172C132 320 88 312 66 276Z';
  const stars = [[52, 60], [150, 30], [256, 58], [362, 30], [460, 60], [40, 180], [472, 180], [100, 124], [412, 124]];
  const pose = 'rotate(-10 256 256) translate(0 -8)';
  const cane = 'M88 452 430 372';
  return (
    rect(0, 0, 512, 512, USA.blue) +
    rect(0, 356, 512, 52, WHITE) +
    rect(0, 408, 512, 52, USA.red) +
    rect(0, 460, 512, 52, WHITE) +
    rect(0, 330, 512, 28, USA.red) +
    stars.map(([x, y]) => star(x, y, 24, WHITE)).join('') +
    emblem(
      group(pose, `<path d="${crown}"/><path d="${brim}"/>`) + `<path d="${cane}" stroke-width="50" stroke-linecap="round"/>`,
      line(cane, INK, 20) + line('M88 452 120 444.5', '#f4f1ea', 20) + circle(430, 372, 19, GOLD) +
        group(
          pose,
          path(brim, INK),
          path(crown, '#1d1d21'),
          path('M166 268C170 284 172 300 172 318V330C214 344 298 344 340 330V318C340 300 342 284 346 268C300 284 212 284 166 268Z', '#d42139'),
          path('M140 134C172 158 340 158 372 134C340 104 172 104 140 134Z', '#3a3a42'),
          path('M176 164C188 200 196 232 198 262L226 268C224 232 216 196 208 168Z', '#7d7f8c'),
          line('M92 312C130 346 190 360 250 362', '#6d6f7b', 9),
        ),
    )
  );
}

const saltire = (stroke, width) => `<path d="M-30-30 542 542M542-30-30 542" stroke="${stroke}" stroke-width="${width}"/>`;

function quickstep() {
  const shoe = 'M10 26C36 12 74 14 96 26C116 48 158 58 204 68C244 77 260 98 260 122V140H92V160H10C2 116 2 64 10 26Z';
  const drawShoe = [
    path(shoe, INK),
    // Vamp blanco entre puntera y talón negros: zapato de dos tonos.
    path('M66 17C80 18 90 22 96 26C114 46 146 55 184 64C166 78 160 98 162 122H74C82 86 80 50 66 17Z', '#fff1d6'),
    line('M108 36 90 52M126 46 108 64M146 54 130 73', '#c8102e', 9),
    line('M24 42C18 68 18 92 22 110', '#6b6b72', 8),
    line('M212 85C228 90 238 98 242 110', '#8b8b94', 9),
    path('M7 122H260V140H92V160H10C9 148 8 136 7 122Z', '#a5562a'),
    path('M7 122H260V130H7Z', '#e0a066'),
  ].join('');
  const poses = ['translate(34 122) rotate(-15) scale(1.42)', 'translate(112 214) rotate(5) scale(1.42)'];
  return (
    rect(0, 0, 512, 512, '#16306f') +
    saltire(WHITE, 104) +
    saltire('#c8102e', 36) +
    path('M256 0V512M0 256H512', 'none', `stroke="${WHITE}" stroke-width="164"`) +
    path('M256 0V512M0 256H512', 'none', 'stroke="#c8102e" stroke-width="98"') +
    poses.map((pose) => emblem(group(pose, `<path d="${shoe}" stroke-width="21"/>`), group(pose, drawShoe))).join('')
  );
}

/** Canciones sin baile: los colores de la app y una nota, sin bandera. */
function song() {
  const note = 'M196 128 372 92V328A54 46 0 1 1 336 286V176L232 197V364A54 46 0 1 1 196 322Z';
  return rect(0, 0, 512, 512, '#33406f') + path('M0 512 512 0V512Z', '#2a3560') + emblem(`<path d="${note}"/>`, path(note, '#f3f5ff'));
}

const LOGOS = { samba, chaChaCha, rumba, pasoDoble, jive, slowWaltz, tango, vienneseWaltz, slowFoxtrot, quickstep, song };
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
