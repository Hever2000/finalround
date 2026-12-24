import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '../../src');

const files = readdirSync(ROOT, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path))
  .map((path) => ({ path: path.split(sep).join('/'), code: readFileSync(join(ROOT, path), 'utf8') }));

const importsOf = (code: string) => [...code.matchAll(/(?:from|import\()\s*'([^']+)'/g)].map(([, specifier]) => specifier!);

function violations(folder: string, isForbidden: (specifier: string, path: string) => boolean): string[] {
  return files
    .filter(({ path }) => path.startsWith(`${folder}/`))
    .flatMap(({ path, code }) =>
      importsOf(code).filter((specifier) => isForbidden(specifier, path)).map((specifier) => `${path} -> ${specifier}`),
    );
}

it('domain no depende de ninguna otra capa ni biblioteca', () => {
  expect(violations('domain', (specifier) => !specifier.startsWith('./'))).toEqual([]);
});

it('core no conoce la interfaz', () => {
  // react-i18next solo se registra como plugin de i18next.
  const forbidden = /^(@\/(app|features|ui)\b|react($|\/|-dom|-router)|dexie-react-hooks)/;
  expect(violations('core', (specifier) => forbidden.test(specifier))).toEqual([]);
});

it('ui no conoce funcionalidades ni datos guardados', () => {
  expect(violations('ui', (specifier) => /^@\/(app|features|core)\b/.test(specifier))).toEqual([]);
});

it('las funcionalidades solo se usan entre sí por su index', () => {
  expect(
    violations('features', (specifier) => /^@\/app\b/.test(specifier) || /^@\/features\/[^/]+\//.test(specifier)),
  ).toEqual([]);
});

it('el reproductor y el analizador de BPM no se conocen', () => {
  expect(violations('features/player', (specifier) => specifier.includes('features/bpm'))).toEqual([]);
  expect(violations('features/bpm', (specifier) => specifier.includes('features/player'))).toEqual([]);
});
