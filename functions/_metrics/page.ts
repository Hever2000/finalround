import type { Day, Summary, Version } from './queries';

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const number = (value: number) => value.toLocaleString('es-AR');
const date = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const escape = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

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

function columns(title: string, days: Day[], valueOf: (day: Day) => number): string {
  const top = axisTop(Math.max(...days.map(valueOf)));
  const slots = days
    .map((day) => {
      const value = valueOf(day);
      return `<div class="slot"><i style="height:${(value / top) * 100}%"></i><span class="tip">${date(day.day)}: <b>${number(value)}</b></span></div>`;
    })
    .join('');
  const middle = days[Math.floor((days.length - 1) / 2)]!;
  return `<section class="card"><h2>${title}</h2>
<div class="plot" aria-hidden="true"><div class="axis"><span>${number(top)}</span><span>${number(top / 2)}</span><span>0</span></div>
<div class="area">${slots}</div></div>
<div class="dates" aria-hidden="true"><span>${date(days[0]!.day)}</span><span>${date(middle.day)}</span><span>hoy</span></div></section>`;
}

function bars(title: string, rows: [string, number][]): string {
  const max = Math.max(1, ...rows.map(([, value]) => value));
  const items = rows
    .map(
      ([label, value]) =>
        `<li><span>${escape(label)}</span><div class="track"><i style="width:${(value / max) * 100}%"></i></div><b>${number(value)}</b></li>`,
    )
    .join('');
  return `<section class="card"><h2>${title}</h2>${items ? `<ul>${items}</ul>` : '<p>Todavía no hay datos.</p>'}</section>`;
}

export function renderPage({ summary, days, versions, period }: { summary: Summary; days: Day[]; versions: Version[]; period: Period }): string {
  const periods = PERIODS.map(
    (option) => `<a href="?dias=${option}"${option === period ? ' aria-current="page"' : ''}>${option} días</a>`,
  ).join('');
  const table = days
    .toReversed()
    .map(({ day, active, new_installs }) => `<tr data-day><td>${date(day)}</td><td>${number(active)}</td><td>${number(new_installs)}</td></tr>`)
    .join('');
  const returned =
    summary.returned_pct === null
      ? tile('Volvieron', '—', 'Desde que alguna cumpla 14 días')
      : tile('Volvieron', `${summary.returned_pct} %`, 'Entre el día 7 y el 13');
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Métricas · FinalRound</title><style>${STYLE}</style></head>
<body><main><header><h1>Métricas</h1><nav aria-label="Período de los gráficos">${periods}</nav></header>
<dl>${tile('Instalaciones', number(summary.installs), 'Desde la versión 0.8.0')}${tile('Activas hoy', number(summary.active_today), 'El día todavía no terminó')}${tile('Activas en 7 días', number(summary.active_7), `${number(summary.active_30)} en 30 días`)}${returned}</dl>
${columns('Activas por día', days, (day) => day.active)}
${columns('Instalaciones nuevas por día', days, (day) => day.new_installs)}
<div class="pair">${bars('Por sistema', [
    ['iPhone y iPad', summary.ios],
    ['Android', summary.android],
    ['Otros', summary.other],
  ])}${bars(
    'Última versión usada',
    versions.map(({ version, installs }) => [version, installs]),
  )}</div>
<details class="card"><summary>Ver los días en una tabla</summary><table><thead><tr><th>Día</th><th>Activas</th><th>Nuevas</th></tr></thead><tbody>${table}</tbody></table></details>
<footer>Cuenta instalaciones, no personas. Además, ${number(summary.browser_only)} ${summary.browser_only === 1 ? 'navegador la usó' : 'navegadores la usaron'} sin instalarla. Los días cambian a las 00:00 UTC (21:00 en Argentina).</footer>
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
nav{display:flex;gap:.25rem}
nav a{display:grid;place-items:center;min-height:2.75rem;padding:0 .9rem;border-radius:.375rem;color:var(--text);text-decoration:none;font-weight:600;font-size:.9375rem}
nav a[aria-current]{background:var(--action);color:var(--on)}
dl{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr))}
.tile,.card{background:var(--surface);border-radius:.5rem;padding:1rem;min-width:0}
dt,.tile p,footer,.axis,.dates{color:var(--muted);font-size:.8125rem}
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
.pair{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))}
ul{list-style:none;padding:0;display:grid;gap:.75rem}
li{display:grid;grid-template-columns:7rem 1fr auto;gap:.75rem;align-items:center;font-size:.9375rem}
.track{height:1rem}
.track i{display:block;height:100%;background:var(--data);border-radius:0 4px 4px 0}
summary{cursor:pointer;font-weight:600;min-height:1.75rem}
table{width:100%;border-collapse:collapse;margin-top:.75rem;font-variant-numeric:tabular-nums}
th,td{padding:.4rem 0;text-align:right;border-bottom:1px solid var(--line);font-size:.9375rem}
th:first-child,td:first-child{text-align:left}
`;
