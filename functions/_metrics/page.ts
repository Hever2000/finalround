import type { CountName } from './names';
import type { Point, Summary, Totals, Use, Users, Version } from './queries';

export const PERIODS = ['7', '30', '90', 'todo'] as const;
export type Period = (typeof PERIODS)[number];

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const number = (value: number) => value.toLocaleString('es-AR');
/** `31 ene` para un día, `ene 2027` para un mes. */
const date = (day: string) => {
  const month = MONTHS[Number(day.slice(5, 7)) - 1];
  return day.length > 7 ? `${Number(day.slice(8))} ${month}` : `${month} ${day.slice(0, 4)}`;
};
const escape = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** Lo que se puede hacer en la app, con el nombre que tiene ahí. */
const FEATURES: readonly [name: Exclude<CountName, 'opens' | 'routineDone'>, label: string][] = [
  ['music', 'Poner música'],
  ['final', 'Final'],
  ['routine', 'Entrenamiento completo'],
  ['speed', 'Cambiar la velocidad'],
  ['import', 'Importar canciones'],
  ['favorite', 'Marcar una favorita'],
  ['playlist', 'Crear una playlist'],
  ['folder', 'Crear una carpeta'],
  ['organize', 'Ordenar por título'],
  ['bpmFile', 'BPM de una canción'],
  ['bpmMic', 'BPM con el micrófono'],
  ['bpmTap', 'BPM a mano'],
  ['routineSaved', 'Guardar una rutina'],
  ['finalSaved', 'Guardar una final'],
  ['home', 'Personalizar Inicio'],
  ['profile', 'Editar el perfil'],
  ['backup', 'Hacer una copia'],
  ['restore', 'Restaurar una copia'],
];

const plural = (value: number, one: string, many: string) => `${number(value)} ${value === 1 ? one : many}`;

/** Minutos hasta la hora, y después horas con un decimal mientras sean pocas. */
function duration(seconds: number): string {
  if (seconds < 3600) return seconds > 0 && seconds < 60 ? 'Menos de 1 min' : `${Math.floor(seconds / 60)} min`;
  const hours = seconds / 3600;
  return `${hours.toLocaleString('es-AR', { maximumFractionDigits: hours < 100 ? 1 : 0 })} h`;
}

/** Tope del eje: par y redondo, para que la línea del medio también sea un entero. */
function axisTop(max: number): number {
  for (let scale = 1; ; scale *= 10) {
    const step = [1, 2, 5].find((base) => base * scale * 2 >= max);
    if (step) return step * scale * 2;
  }
}

function tile(label: string, value: string, note: string): string {
  return `<div class="tile"><dt>${label}</dt><dd>${value}</dd><p>${note}</p></div>`;
}

/** Con pocas columnas, la fecha va debajo de la suya; con muchas, solo en las puntas y el medio. */
function dates(points: Point[]): string {
  const last = points.length - 1;
  const label = (index: number) => (index === last && points[index]!.day.length > 7 ? 'hoy' : date(points[index]!.day));
  if (points.length > 12) {
    return `<div class="dates" aria-hidden="true">${[0, Math.floor(last / 2), last].map((index) => `<span>${label(index)}</span>`).join('')}</div>`;
  }
  const every = Math.ceil(points.length / 4);
  const spans = points.map((_, index) => `<span>${(last - index) % every === 0 ? label(index) : ''}</span>`).join('');
  return `<div class="dates each" aria-hidden="true">${spans}</div>`;
}

function columns(title: string, days: Point[], valueOf: (day: Point) => number): string {
  const top = axisTop(Math.max(...days.map(valueOf)));
  const slots = days
    .map((day) => {
      const value = valueOf(day);
      return `<div class="slot"><i style="height:${(value / top) * 100}%"></i><span class="tip">${date(day.day)}: <b>${number(value)}</b></span></div>`;
    })
    .join('');
  return `<section class="card"><h2>${title}</h2>
<div class="plot" aria-hidden="true"><div class="axis"><span>${number(top)}</span><span>${number(top / 2)}</span><span>0</span></div>
<div class="area">${slots}</div></div>
${dates(days)}</section>`;
}

function bars(title: string, rows: [string, number][], show: (value: number) => string = number): string {
  const max = Math.max(1, ...rows.map(([, value]) => value));
  const items = rows
    .map(
      ([label, value]) =>
        `<li><span>${escape(label)}</span><div class="track"><i style="width:${(value / max) * 100}%"></i></div><b>${show(value)}</b></li>`,
    )
    .join('');
  return `<section class="card"><h2>${title}</h2>${items ? `<ul>${items}</ul>` : '<p>Todavía no hay datos.</p>'}</section>`;
}

type AmountOf = (name: string) => Pick<Use, 'total' | 'users'>;

/** De la más a la menos usada, también las que nadie usó. */
function features(amountOf: AmountOf): string {
  const rows = FEATURES.map(([name, label]) => ({ label, ...amountOf(name) })).toSorted((a, b) => b.total - a.total || b.users - a.users);
  const max = rows[0]!.total;
  const items = rows
    .map(
      ({ label, total, users }) =>
        `<li><span>${label}</span><b>${total === 0 ? 'Sin uso' : `${plural(total, 'vez', 'veces')} · ${plural(users, 'usuario', 'usuarios')}`}</b><div class="track"><i style="width:${(total / max) * 100}%"></i></div></li>`,
    )
    .join('');
  return `<section class="card"><h2>Funciones, de la más a la menos usada</h2>${max > 0 ? `<ul class="ranking">${items}</ul>` : '<p>Todavía no hay datos.</p>'}</section>`;
}

function periodTiles({ users, installed }: Users, amountOf: AmountOf): string {
  const heard = amountOf('heard');
  const started = amountOf('routine').total;
  return [
    tile('Entradas', number(amountOf('opens').total), 'Veces que se abrió, con repetidos'),
    tile('Usuarios únicos', number(users), `${number(installed)} en la app, ${number(users - installed)} en la web`),
    tile('Música reproducida', duration(heard.total), heard.users > 0 ? `${duration(heard.total / heard.users)} por usuario` : 'Todavía no hay datos'),
    tile('Entrenamientos', number(started), `${plural(amountOf('routineDone').total, 'terminado', 'terminados')} de punta a punta`),
  ].join('');
}

interface Metrics {
  summary: Summary;
  /** Solo en "Todo". */
  totals?: Totals;
  points: Point[];
  versions: Version[];
  /** Del período elegido, igual que `uses`. */
  users: Users;
  uses: Use[];
  period: Period;
}

function recentTiles(summary: Summary): string {
  return [
    tile('Instalaciones', number(summary.installs), 'Desde la versión 0.8.0'),
    tile('Activas hoy', number(summary.active_today), `Hasta ahora. ${number(summary.active_30)} en 30 días`),
    summary.returned_pct === null
      ? tile('Volvieron', '—', 'Desde que alguna cumpla 14 días')
      : tile('Volvieron', `${summary.returned_pct} %`, 'Entre el día 7 y el 13'),
  ].join('');
}

function totalTiles({ installs, active_30 }: Summary, { first_day, age, use_days }: Totals): string {
  const average = installs ? (use_days / installs).toLocaleString('es-AR', { maximumFractionDigits: 1 }) : '—';
  return [
    tile('Instalaciones', number(installs), first_day ? `Desde el ${date(first_day)} ${first_day.slice(0, 4)}` : 'Todavía no hay datos'),
    tile('Días de uso', number(use_days), 'Sumando todas las instalaciones'),
    tile('Días por instalación', average, 'Días en que se abrió, en promedio'),
    // En los primeros 30 días daría siempre 100 %.
    (age ?? 0) < 30
      ? tile('Siguen activas', '—', 'Desde que haya más de 30 días de datos')
      : tile('Siguen activas', `${Math.round((active_30 / installs) * 100)} %`, `${number(active_30)} en los últimos 30 días`),
  ].join('');
}

export function renderPage({ summary, totals, points, versions, users, uses, period }: Metrics): string {
  const unit = points[0]!.day.length > 7 ? 'día' : 'mes';
  const amountOf: AmountOf = (name) => uses.find((use) => use.name === name) ?? { total: 0, users: 0 };
  const periods = PERIODS.map(
    (option) => `<a href="?dias=${option}"${option === period ? ' aria-current="page"' : ''}>${option === 'todo' ? 'Todo' : `${option} días`}</a>`,
  ).join('');
  const table = points
    .toReversed()
    .map(({ day, active, new_installs, opens }) => `<tr data-day><td>${date(day)}</td><td>${number(opens)}</td><td>${number(active)}</td><td>${number(new_installs)}</td></tr>`)
    .join('');
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Métricas · FinalRound</title><style>${STYLE}</style></head>
<body><main><header><h1>Métricas</h1><nav aria-label="Período">${periods}</nav></header>
<h2 class="part">Uso ${period === 'todo' ? 'desde el comienzo' : `en ${period} días`}</h2>
<dl>${periodTiles(users, amountOf)}</dl>
${columns(`Entradas por ${unit}`, points, (day) => day.opens)}
${bars('Música por sección', [
    ['Música suelta', amountOf('heard.library').total],
    ['Finales', amountOf('heard.simulation').total],
    ['Entrenamiento completo', amountOf('heard.routine').total],
  ], duration)}
${features(amountOf)}
<p class="note">Las entradas, la música y las funciones se cuentan desde la versión 0.9.0. Los usuarios, desde la 0.8.0.</p>
<h2 class="part">Instalaciones</h2>
<dl>${totals ? totalTiles(summary, totals) : recentTiles(summary)}</dl>
${columns(`Activas por ${unit}`, points, (day) => day.active)}
${columns(`Instalaciones nuevas por ${unit}`, points, (day) => day.new_installs)}
<div class="pair">${bars('Por sistema', [
    ['iPhone y iPad', summary.ios],
    ['Android', summary.android],
    ['Otros', summary.other],
  ])}${bars(
    'Última versión usada',
    versions.map(({ version, installs }) => [version, installs]),
  )}</div>
<details class="card"><summary>Ver los ${unit === 'día' ? 'días' : 'meses'} en una tabla</summary><table><thead><tr><th>${unit === 'día' ? 'Día' : 'Mes'}</th><th>Entradas</th><th>Activas</th><th>Nuevas</th></tr></thead><tbody>${table}</tbody></table></details>
<footer>Un usuario es un dispositivo o navegador, no una persona: en iPhone, Safari y la app instalada cuentan como dos. Desde el comienzo, ${plural(summary.browser_only, 'navegador la usó', 'navegadores la usaron')} sin instalarla. Los días cambian a las 00:00 de Argentina.</footer>
</main></body></html>`;
}

/** Los colores y las letras de la app. El verde se ajustó para que contraste en los dos temas. */
const STYLE = `
@font-face{font-family:Golos;font-weight:400 900;src:url(/fonts/golos-text-latin-wght-normal.woff2) format('woff2')}
@font-face{font-family:Sofia;font-weight:1 1000;src:url(/fonts/sofia-sans-condensed-latin-wght-normal.woff2) format('woff2')}
:root{color-scheme:light dark;--bg:#edf0f8;--surface:#fff;--line:#bfc8e0;--text:#111a3b;--muted:#4c5883;--data:#00836f;--on:#fff;--action:#16214b}
@media (prefers-color-scheme:dark){:root{--bg:#0e1633;--surface:#182249;--line:#33406f;--text:#f3f5ff;--muted:#aab5da;--data:#1fae98;--on:#0e1633;--action:#f3f5ff}}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--text);font:1rem/1.45 Golos,system-ui,sans-serif}
main{max-width:60rem;margin:auto;padding:calc(env(safe-area-inset-top) + 1.5rem) 1rem 3rem;display:grid;gap:1rem;grid-template-columns:minmax(0,1fr)}
header{display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;justify-content:space-between}
h1,h2{font-family:Sofia,Golos,sans-serif;line-height:1.1}
h1{font-size:2.25rem;font-weight:800}
h2{font-size:1.25rem;font-weight:700;margin-bottom:1rem}
h2.part{font-size:1.5rem;margin:.5rem 0 0}
nav{display:flex;flex-wrap:wrap;gap:.25rem}
nav a{display:grid;place-items:center;min-height:2.75rem;padding:0 .9rem;border-radius:.375rem;color:var(--text);text-decoration:none;font-weight:600;font-size:.9375rem}
nav a[aria-current]{background:var(--action);color:var(--on)}
dl{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr))}
.tile,.card{background:var(--surface);border-radius:.5rem;padding:1rem;min-width:0}
dt,.tile p,footer,.note,.axis,.dates{color:var(--muted);font-size:.8125rem}
dd{font-size:2rem;font-weight:700;line-height:1.3}
.plot{display:flex;gap:.5rem;height:10rem}
.axis{display:flex;flex-direction:column;justify-content:space-between;text-align:right;min-width:1.5rem;margin:-.6rem 0}
.area{flex:1;min-width:0;display:flex;border-bottom:1px solid var(--line);background:linear-gradient(var(--line),var(--line)) 0 0/100% 1px no-repeat,linear-gradient(var(--line),var(--line)) 0 50%/100% 1px no-repeat}
.slot{flex:1;min-width:0;display:flex;align-items:flex-end;justify-content:center;position:relative;padding:0 1px}
.slot i{width:100%;max-width:1.5rem;background:var(--data);border-radius:4px 4px 0 0}
.slot:hover i{opacity:.7}
.tip{display:none;position:absolute;bottom:calc(100% + .25rem);left:50%;transform:translateX(-50%);background:var(--action);color:var(--on);padding:.25rem .5rem;border-radius:.375rem;font-size:.8125rem;white-space:nowrap;z-index:1;pointer-events:none}
.slot:hover .tip{display:block}
.slot:nth-child(-n+4) .tip,.slot:first-child .tip{left:0;transform:none}
.slot:nth-last-child(-n+4) .tip{left:auto;right:0;transform:none}
.dates{display:flex;justify-content:space-between;margin:.4rem 0 0 2rem}
.each span{flex:1;min-width:0;display:flex;justify-content:center;white-space:nowrap}
.pair{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))}
ul{list-style:none;padding:0;display:grid;gap:.75rem}
li{display:grid;grid-template-columns:7rem 1fr auto;gap:.75rem;align-items:center;font-size:.9375rem}
.track{height:1rem}
.track i{display:block;height:100%;background:var(--data);border-radius:0 4px 4px 0}
.ranking li{grid-template-columns:1fr auto;gap:.25rem .75rem}
.ranking b{font-size:.8125rem;font-weight:600}
.ranking .track{grid-column:1/-1;height:.5rem}
summary{cursor:pointer;font-weight:600;min-height:1.75rem}
table{width:100%;border-collapse:collapse;margin-top:.75rem;font-variant-numeric:tabular-nums}
th,td{padding:.4rem 0;text-align:right;border-bottom:1px solid var(--line);font-size:.9375rem}
th:first-child,td:first-child{text-align:left}
`;
