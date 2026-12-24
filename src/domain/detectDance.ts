import type { Collection } from './collection';
import type { DanceId } from './dances';
import { unclassifiedTracks } from './library';
import type { Track } from './track';

/**
 * Cómo se nombra cada baile en un título, en español, inglés, alemán y ruso.
 * Cada espacio es opcional: "quick step" también cubre "quickstep". Van sin
 * diacríticos (й → и) y la frase específica antes que la palabra suelta:
 * "vals vienés" no es además un vals inglés.
 */
const NAMES: readonly (readonly [DanceId, readonly string[]])[] = [
  ['samba', ['sambas?', 'самб[аы]']],
  // Una sola "cha" no alcanza.
  ['chaChaCha', ['cha(?: ?cha)+s?', 'ча(?: ?ча)+']],
  ['rumba', ['rh?umbas?', 'румб[аы]']],
  // "Paso" suelto es una palabra común.
  ['pasoDoble', ['pasos? dobles?', 'пас[оа] добл[ьи]']],
  ['jive', ['jives?', 'джаивы?']],
  ['quickstep', ['quick steps?', 'квик степы?', 'быстрыи фокстрот']],
  ['slowFoxtrot', ['(?:slow )?fox trott?s?', 'slow fox', '(?:слоу )?фокс троты?', 'слоу фокс']],
  ['tango', ['tangos?', 'танго']],
  [
    'vienneseWaltz',
    [
      '(?:viennese|vienna|v) waltz(?:es)?',
      'waltz(?:es)? viennese',
      'vals(?:es)? vienes(?:es)?',
      'wiener walzer',
      'венск(?:ии|ие) вальсы?',
      'вальсы? венск(?:ии|ие)',
    ],
  ],
  // En competencia, el vals inglés se llama solo "Waltz".
  [
    'slowWaltz',
    [
      '(?:(?:slow|english) )?waltz(?:es)?',
      'vals(?:es)?(?: (?:ingles(?:es)?|lentos?))?',
      'valse',
      '(?:langsamer? )?walzer',
      '(?:медленн(?:ыи|ые) )?вальсы?',
    ],
  ],
];

// Un grupo por baile, en el mismo orden: el índice del grupo dice cuál es.
const NAME = new RegExp(
  `(?<= )(?:${NAMES.map(([, names]) => `(${names.join('|').replaceAll(' ', ' ?')})`).join('|')})(?= )`,
  'gu',
);

/** Palabras en minúscula, sin diacríticos y separadas por un espacio; "ChaChaCha" son tres. */
function toWords(text: string): string {
  const words = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/(\p{Ll})(?=\p{Lu})|(\p{Lu})(?=\p{Lu}\p{Ll})/gu, '$& ')
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, ' ');
  return ` ${words} `;
}

function dancesNamedIn(text: string): Set<DanceId> {
  const found = new Set<DanceId>();
  for (const match of toWords(text).matchAll(NAME)) {
    found.add(NAMES[match.slice(1).findIndex((group) => group !== undefined)]![0]);
  }
  return found;
}

/** El primer texto que nombra un baile decide. Si nombra dos o más, no se adivina: `null`. */
export function detectDance(...texts: readonly string[]): DanceId | null {
  for (const text of texts) {
    const [dance, another] = dancesNamedIn(text);
    if (dance) return another ? null : dance;
  }
  return null;
}

/** Lo que falta ordenar y dice su baile en el título. */
export function organizableByTitle(tracks: readonly Track[], collections: readonly Collection[]): Map<string, DanceId> {
  return new Map(
    unclassifiedTracks(tracks, collections).flatMap(({ id, title }): [string, DanceId][] => {
      const danceId = detectDance(title);
      return danceId ? [[id, danceId]] : [];
    }),
  );
}
