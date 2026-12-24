import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import { initI18n, resources } from '@/core/i18n';
import { LANGUAGES } from '@/domain/settings';

type Tree = { [key: string]: string | string[] | Tree };
const PLURAL = /_(one|few|many|other)$/;

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const entries = Object.entries(tree).flatMap(([key, value]): [string, string][] => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') return [[path, value]];
    if (Array.isArray(value)) return value.map((text, index) => [`${path}.${index}`, text]);
    return [...flatten(value, path)];
  });
  return new Map(entries);
}

const flat = Object.fromEntries(LANGUAGES.map((language) => [language, flatten(resources[language].translation)]));
const baseKeys = (language: string) => [...new Set([...flat[language]!.keys()].map((key) => key.replace(PLURAL, '')))].toSorted();
const variables = (text: string) => [...text.matchAll(/{{(\w+)}}/g)].map(([, name]) => name).toSorted().join();

describe.each(LANGUAGES)('traducción %s', (language) => {
  it('tiene las mismas claves que el español', () => {
    expect(baseKeys(language)).toEqual(baseKeys('es'));
  });
  it('no tiene textos vacíos y usa las mismas variables', () => {
    for (const [key, text] of flat[language]!) {
      expect(text.trim(), key).not.toBe('');
      const reference = flat.es!.get(key) ?? flat.es!.get(key.replace(PLURAL, '_other'));
      expect(variables(text), key).toBe(variables(reference!));
    }
  });
  it('cubre todas las categorías de plural del idioma', () => {
    const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
    const plurals = new Set([...flat[language]!.keys()].filter((key) => PLURAL.test(key)).map((key) => key.replace(PLURAL, '')));
    for (const base of plurals) {
      for (const category of categories) expect(flat[language]!.has(`${base}_${category}`), `${base}_${category}`).toBe(true);
    }
  });
});

it('declina bien en ruso', async () => {
  await initI18nForNode();
  const songs = [1, 3, 5, 11, 21, 22, 25].map((count) => i18next.t('common.songs', { count, lng: 'ru' }));
  expect(songs).toEqual(['1 песня', '3 песни', '5 песен', '11 песен', '21 песня', '22 песни', '25 песен']);
});

async function initI18nForNode() {
  Object.assign(globalThis, { document: { documentElement: {} } });
  await initI18n('es');
}
