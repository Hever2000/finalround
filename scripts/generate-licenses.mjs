// Junta las licencias de lo que se distribuye con la app en public/third-party-licenses.txt.
// Uso: npm run licenses (después de agregar o actualizar una dependencia).
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const { packages } = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8'));
/** Solo tipos o herramientas: no llegan al navegador. */
const notShipped = /\/(@types\/|csstype$|typescript$)/;

const sections = Object.entries(packages)
  .filter(([path, info]) => path && !info.dev && !info.optional && !notShipped.test(path))
  .map(([path, { version, license }]) => {
    const folder = new URL(`${path}/`, root);
    const { author } = JSON.parse(readFileSync(new URL('package.json', folder), 'utf8'));
    const by = typeof author === 'string' ? author.replace(/\s*<.*$/, '') : author?.name;
    const texts = readdirSync(folder)
      .filter((name) => /^(licen[cs]e|notice)/i.test(name))
      .map((name) => readFileSync(new URL(name, folder), 'utf8').trim());
    // Hay paquetes que no traen el texto: se copia de su repositorio.
    const missing = new URL(`scripts/licenses/${path.replace(/^.*node_modules\//, '').replace('/', '__')}.txt`, root);
    if (texts.length === 0 && existsSync(missing)) texts.push(readFileSync(missing, 'utf8').trim());
    if (texts.length === 0) console.warn(`Sin archivo de licencia: ${path} (${license})`);
    return [`${path.replace(/^.*node_modules\//, '')} ${version} (${license})${by ? `\nAuthor: ${by}` : ''}`, ...texts].join('\n\n');
  });
const fonts = readdirSync(new URL('public/fonts/', root))
  .filter((name) => name.endsWith('LICENSE.txt'))
  .map((name) => `${name.replace('-LICENSE.txt', '')} (font)\n\n${readFileSync(new URL(`public/fonts/${name}`, root), 'utf8').trim()}`);

writeFileSync(
  new URL('public/third-party-licenses.txt', root),
  `FinalRound includes the following third-party software and fonts, unmodified.\n\n${[...sections, ...fonts].join(`\n\n${'='.repeat(72)}\n\n`)}\n`,
);
