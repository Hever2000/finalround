import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '@/domain/settings';
import { resources } from '@/core/i18n';
import { DANCES, type DanceId } from '@/domain/dances';
import { detectDance, organizableByTitle } from '@/domain/detectDance';
import { makeTrack } from '../helpers/tracks';

const NAMED: Record<DanceId, string[]> = {
  samba: [
    'samba', 'SAMBA', 'Samba do Brasil', '03_Samba-52bpm.mp3', 'samba2', '01.Samba.wav', 'BrasilSamba', 'DJSamba', '[Samba] Mas que nada',
    'Sambas', 'Самба', 'самба де жанейро', 'Самбы',
  ],
  chaChaCha: [
    'cha cha', 'chacha', 'Cha-Cha-Cha', 'chachacha', 'ChaChaCha', 'Cha Cha Chá', 'cha_cha_cha_30', 'Chachas', 'cha chas', 'Oye (cha-cha)',
    'Ча-ча-ча', 'чачача', 'ча ча',
  ],
  rumba: ['Rumba', 'rumbas', 'Rhumba', 'RUMBA 25 bpm', 'Румба', 'Румбы'],
  pasoDoble: ['Paso Doble', 'pasodoble', 'PasoDoble', 'paso-doble', 'Pasodobles', 'Pasos dobles', 'Пасодобль', 'пасо добль', 'Пасодобли'],
  jive: ['Jive', 'jive_44', "Jive Talkin'", 'jives', 'Джайв', 'джайвы'],
  slowWaltz: [
    'Slow Waltz', 'slowwaltz', 'English Waltz', 'Waltz', 'Waltzes', 'Moon River (waltz)', 'Vals', 'Valses', 'Vals Inglés', 'vals ingles', 'VALS LENTO',
    'Valse sentimentale', 'Langsamer Walzer', 'Walzer', 'Вальс', 'Медленный вальс', 'медленные вальсы',
  ],
  tango: ['Tango', 'Por una cabeza - tango', 'Tangos', 'Танго'],
  vienneseWaltz: [
    'Viennese Waltz', 'VienneseWaltz', 'viennese_waltz_58', 'Vienna Waltz', 'V. Waltz', 'V.Waltz', 'Waltz (Viennese)', 'Vals Vienés', 'vals vienes',
    'VALS VIENÉS', 'valsvienes', 'Valses vieneses', 'Wiener Walzer', 'Венский вальс', 'венские вальсы', 'Вальс венский',
  ],
  slowFoxtrot: ['Foxtrot', 'Fox Trot', 'FoxTrot', 'fox-trot', 'Foxtrott', 'Slow Fox', 'slowfox', 'SlowFox', 'Slow Foxtrot', 'Фокстрот', 'Слоуфокс', 'слоу-фокс', 'Медленный фокстрот'],
  quickstep: ['Quickstep', 'Quick Step', 'QuickStep', 'quick-step', 'quicksteps', 'Квикстеп', 'квик-степ', 'Быстрый фокстрот'],
};

describe.each(DANCES.map(({ id }) => id))('%s', (danceId) => {
  it.each(NAMED[danceId])('se reconoce en «%s»', (title) => {
    expect(detectDance(title)).toBe(danceId);
    // iOS y macOS separan los acentos y la й en los nombres de archivo.
    expect(detectDance(title.normalize('NFD'))).toBe(danceId);
  });
  it.each(LANGUAGES)('se reconoce por su nombre en la app (%s)', (language) => {
    expect(detectDance(resources[language].translation.dances[danceId])).toBe(danceId);
  });
});

it.each([
  'La muchacha', 'Muchachas', 'Cha', 'Paso a paso', 'Doble vida', 'Sambalandia', 'Tangoneando', 'Rumbero', 'Jiver', 'Slow', 'Quick', 'Fox on the run',
  'Viennese nights', 'Valseana', 'Дача', 'Track 01', '', '123', '---', 'Bésame mucho',
])('«%s» no nombra un baile', (title) => {
  expect(detectDance(title)).toBeNull();
});

it.each(['Samba Rumba mix', 'SambaRumba', 'Tango vals', 'Waltz / Viennese Waltz', 'Foxtrot & Quickstep', 'Самба и румба'])(
  '«%s» nombra varios: no se adivina',
  (title) => {
    expect(detectDance(title)).toBeNull();
    expect(detectDance(title, 'samba.mp3')).toBeNull();
  },
);

it('repetir el mismo baile no es un conflicto, y el segundo texto solo cuenta si el primero no dice nada', () => {
  expect(detectDance('Samba, samba, SAMBA')).toBe('samba');
  expect(detectDance('Rumba del mar', 'samba.mp3')).toBe('rumba');
  expect(detectDance('Mas que nada', '03_Samba-52bpm.mp3')).toBe('samba');
  expect(detectDance('Mas que nada', 'pista.mp3')).toBeNull();
});

it('organiza solo lo que no tiene baile ni está en una lista', () => {
  const tracks = [
    makeTrack({ id: 'suelta', title: 'Samba 1' }),
    makeTrack({ id: 'muda', title: 'Tema' }),
    makeTrack({ id: 'con baile', title: 'Samba 2', danceId: 'rumba' }),
    makeTrack({ id: 'en carpeta', title: 'Samba 3' }),
  ];
  const folder = { id: 'f', kind: 'folder' as const, name: 'F', trackIds: ['en carpeta'], createdAt: 1, updatedAt: 1 };
  expect([...organizableByTitle(tracks, [folder])]).toEqual([['suelta', 'samba']]);
});
