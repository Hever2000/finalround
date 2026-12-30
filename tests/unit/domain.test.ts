import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Collection } from '@/domain/collection';
import { DANCES, dancesOf } from '@/domain/dances';
import { formatBytes, formatTime } from '@/domain/format';
import { orderCollections, searchTracks, sortByImport, sortByTitle, tracksOfCollection, unclassifiedTracks } from '@/domain/library';
import { logoImage, logoUrl } from '@/domain/logos';
import { resolveLanguage } from '@/domain/settings';
import { makeTrack } from '../helpers/tracks';

const collection = (trackIds: string[]): Collection => ({
  id: 'c', folderId: 'f', name: 'C', trackIds, order: 0, createdAt: 0, updatedAt: 0,
});

const orderOf = (list: Collection[]) => list.map(({ trackIds }) => trackIds);

describe('bailes', () => {
  it('son cinco por disciplina', () => {
    expect(dancesOf('latin')).toHaveLength(5);
    expect(dancesOf('standard')).toHaveLength(5);
  });
  it('cada uno, y la canción sin baile, tiene su logo para la app y para la pantalla de bloqueo', () => {
    for (const id of [...DANCES.map((dance) => dance.id), null]) {
      const { src, type } = logoImage(id);
      expect(type).toBe(src.endsWith('.jpg') ? 'image/jpeg' : 'image/png');
      for (const path of [src, logoUrl(id)]) {
        expect(existsSync(new URL(`../../public${path}`, import.meta.url)), path).toBe(true);
      }
    }
  });
});

describe('biblioteca', () => {
  const tracks = [
    makeTrack({ id: '1', title: 'Canción del Alma', artist: 'Ana' }),
    makeTrack({ id: '2', title: 'Песня', danceId: 'samba' }),
    makeTrack({ id: '3', title: 'Otra' }),
  ];
  it('busca sin acentos ni mayúsculas, en varios campos y en cirílico', () => {
    expect(searchTracks(tracks, 'ana CANCION').map(({ id }) => id)).toEqual(['1']);
    expect(searchTracks(tracks, 'песн').map(({ id }) => id)).toEqual(['2']);
    expect(searchTracks(tracks, '  ')).toHaveLength(3);
  });
  it.each([
    ["Don't Stop", 'don’t'],
    ['Don’t Stop', "don't"],
  ])('el apóstrofo del teclado del iPhone no cambia la búsqueda: %s con %s', (title, query) => {
    expect(searchTracks([makeTrack({ title })], query)).toHaveLength(1);
  });
  it('sin clasificar excluye bailes y colecciones', () => {
    expect(unclassifiedTracks(tracks, [collection(['3'])]).map(({ id }) => id)).toEqual(['1']);
  });
  it('respeta el orden de la colección e ignora referencias rotas', () => {
    expect(tracksOfCollection(tracks, collection(['3', 'x', '1'])).map(({ id }) => id)).toEqual(['3', '1']);
  });
});

describe('orden por fecha de importación', () => {
  const tracks = [
    makeTrack({ id: 'vieja', title: 'A', createdAt: 10 }),
    makeTrack({ id: 'nueva', title: 'C', createdAt: 30 }),
    makeTrack({ id: 'media', title: 'B', createdAt: 20 }),
  ];

  it('las más nuevas van primero, sin tocar la lista original', () => {
    expect(sortByImport(tracks).map(({ id }) => id)).toEqual(['nueva', 'media', 'vieja']);
    expect(tracks[0]!.id).toBe('vieja');
  });
  it('una playlist va por fecha, salvo que tenga su propio orden', () => {
    const stored = collection(['media', 'vieja', 'nueva']);
    expect(orderOf(orderCollections(tracks, [stored, { ...stored, sort: 'manual' }]))).toEqual([['nueva', 'media', 'vieja'], ['media', 'vieja', 'nueva']]);
    expect(stored.trackIds).toEqual(['media', 'vieja', 'nueva']);
  });
  it('solo con las canciones de cada una', () => {
    expect(orderOf(orderCollections(tracks, [collection(['vieja', 'nueva']), collection([])]))).toEqual([['nueva', 'vieja'], []]);
  });
});

it('formatea tiempos y tamaños', () => {
  expect(formatTime(0)).toBe('0:00');
  expect(formatTime(125.9)).toBe('2:05');
  expect(formatTime(3725)).toBe('1:02:05');
  expect(formatTime(Number.NaN)).toBe('0:00');
  expect(formatBytes(1_500_000, 'en')).toBe('1.5 MB');
});

it('resuelve el idioma del dispositivo', () => {
  expect(resolveLanguage('auto', ['ru-RU', 'en'])).toBe('ru');
  expect(resolveLanguage('auto', ['fr', 'es-AR'])).toBe('es');
  expect(resolveLanguage('auto', ['fr'])).toBe('en');
  expect(resolveLanguage('es', ['ru'])).toBe('es');
});

it('ordena por título igual que `localeCompare`, con tildes, cirílico, números, mayúsculas y emoji', () => {
  const titles = [
    'Ñandú', 'nandu', 'Zamba', 'árbol', 'Arbol', 'ARBOL 2', 'arbol 10', 'Árbol 1', 'Ёлка', 'елка', 'Вальс', 'вальс 2', 'Вальс 12',
    '10 Rumbas', '2 Rumbas', '02 rumbas', '💃 Samba', 'Samba 💃', 'samba', 'Samba', '', ' ', '(Intro)', "L'amour", 'L’amour', 'Straße', 'STRASSE', 'Œuvre', 'über', 'Uber',
  ];
  const tracks = [...titles, ...titles.toReversed()].map((title, index) => makeTrack({ id: `${index}`, title }));
  const expected = tracks.toSorted((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }));
  expect(sortByTitle(tracks).map(({ id }) => id)).toEqual(expected.map(({ id }) => id));
});
