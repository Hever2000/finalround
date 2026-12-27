import { describe, expect, it } from 'vitest';
import { dayOf, endOfDay, monthDays, shiftMonth } from '@/domain/calendar';
import { overallStats, percentages, practiceByDay } from '@/domain/stats';
import type { Workout } from '@/domain/workout';

let next = 0;
const practice = (day: string, changes: Partial<Workout> = {}): Workout => ({
  id: `p${(next += 1)}`, startedAt: new Date(`${day}T18:00`).getTime(), day, source: 'library', totalSec: 0, dances: {},
  folders: {}, songs: {}, finals: 0, routineName: null, completed: false, ...changes,
});

const history = [
  practice('2026-12-24', {
    totalSec: 700, dances: { samba: 400, tango: 200 }, songs: { a: { title: 'Nombre nuevo', plays: 2 }, b: { title: 'B', plays: 1 } },
  }),
  practice('2026-12-24', { source: 'routine', totalSec: 1000, dances: { samba: 1000 }, finals: 2, completed: true }),
  practice('2026-12-01', { source: 'simulation', totalSec: 90, dances: { rumba: 90 }, finals: 1, songs: { a: { title: 'Viejo', plays: 3 } } }),
];

describe('estadísticas', () => {
  it('juntan lo de un día, venga de donde venga', () => {
    const days = practiceByDay(history);
    expect([...days.keys()].toSorted()).toEqual(['2026-12-01', '2026-12-24']);
    expect(days.get('2026-12-24')).toEqual({
      totalSec: 1700, finals: 2, completed: 1,
      dances: [{ danceId: 'samba', seconds: 1400 }, { danceId: 'tango', seconds: 200 }],
      groups: [{ kind: 'discipline', id: 'latin', seconds: 1400 }, { kind: 'discipline', id: 'standard', seconds: 200 }],
      unassignedSec: 100,
    });
  });

  it('las generales cuentan días, disciplinas y canciones por reproducciones', () => {
    expect(overallStats(history)).toMatchObject({
      totalSec: 1790, days: 2, finals: 3, completed: 1, groups: [{ id: 'latin', seconds: 1490 }, { id: 'standard', seconds: 200 }],
      dances: [{ danceId: 'samba' }, { danceId: 'tango' }, { danceId: 'rumba' }],
      songs: [{ trackId: 'a', title: 'Nombre nuevo', plays: 5 }, { trackId: 'b', title: 'B', plays: 1 }],
    });
  });

  it('sin historial da todo en cero', () => {
    expect(overallStats([])).toEqual({ totalSec: 0, days: 0, finals: 0, completed: 0, dances: [], songs: [], groups: [], unassignedSec: 0 });
  });
});

const folder = (name: string, seconds: number, playlists: Record<string, number>, dances = {}) => ({
  name, seconds, dances, playlists: Object.fromEntries(Object.entries(playlists).map(([id, value]) => [id, { name: `Lista ${id}`, seconds: value }])),
});


describe('reparto por carpeta', () => {
  it('suma las playlists a su carpeta, y no confunde la carpeta Tango con el baile', () => {
    const { groups, dances } = overallStats([
      practice('2026-12-02', { totalSec: 900, dances: { samba: 300, tango: 300 }, folders: { f1: folder('Tango', 300, { a: 100, b: 200 }) } }),
      practice('2026-12-01', { totalSec: 100, folders: { f2: folder('Bachata', 50, { c: 50 }), f1: folder('Tango viejo', 50, { a: 20 }) } }),
    ]);
    expect(groups).toEqual([
      { kind: 'discipline', id: 'latin', seconds: 300 },
      { kind: 'discipline', id: 'standard', seconds: 300 },
      // Queda el último nombre, venga en el orden que venga.
      {
        kind: 'folder', id: 'f1', name: 'Tango', seconds: 350,
        playlists: [{ id: 'b', name: 'Lista b', seconds: 200 }, { id: 'a', name: 'Lista a', seconds: 120 }, { id: null, name: '', seconds: 30 }],
      },
      { kind: 'folder', id: 'f2', name: 'Bachata', seconds: 50, playlists: [{ id: 'c', name: 'Lista c', seconds: 50 }] },
    ]);
    expect(dances.map(({ danceId, seconds }) => [danceId, seconds])).toEqual([['samba', 300], ['tango', 300]]);
  });

  it('una Samba desde una carpeta cuenta como Samba, pero no para Latin', () => {
    const { groups, dances, unassignedSec } = overallStats([
      practice('2026-12-02', { totalSec: 100, dances: { samba: 100 }, folders: { f: folder('Shows', 60, { a: 60 }, { samba: 60 }) } }),
    ]);
    expect(dances).toEqual([{ danceId: 'samba', seconds: 100 }]);
    expect(groups.map(({ id, seconds }) => [id, seconds])).toEqual([['latin', 40], ['f', 60]]);
    expect(unassignedSec).toBe(0);
  });

  it('dos carpetas con el mismo nombre siguen siendo dos', () => {
    const { groups } = overallStats([practice('2026-12-02', { totalSec: 90, folders: { vieja: folder('Salsa', 60, {}), nueva: folder('Salsa', 30, {}) } })]);
    expect(groups.map(({ id }) => id)).toEqual(['vieja', 'nueva']);
  });

  it('acepta un registro sin carpetas, y no toma el redondeo por tiempo sin asignar', () => {
    const { folders: _, ...old } = practice('2026-12-02', { totalSec: 61, dances: { samba: 30, rumba: 30 } });
    expect(overallStats([old as Workout])).toMatchObject({ groups: [{ id: 'latin', seconds: 60 }], unassignedSec: 0 });
  });

  it.each([[[1, 1, 1], [34, 33, 33]], [[30, 30, 30, 10], [30, 30, 30, 10]], [[995, 4, 1], [100, 0, 0]], [[7], [100]], [[], []], [[0, 0], [0, 0]]])(
    'los porcentajes de %j suman 100',
    (seconds, expected) => expect(percentages(seconds)).toEqual(expected),
  );
});

describe('calendario', () => {
  it('empieza en lunes y respeta los bisiestos', () => {
    // El 1 de diciembre de 2026 es martes.
    expect(monthDays('2026-12').slice(0, 3)).toEqual([null, '2026-12-01', '2026-12-02']);
    expect(monthDays('2026-12').at(-1)).toBe('2026-12-31');
    expect(monthDays('2028-02').at(-1)).toBe('2028-02-29');
  });

  it('cambia de mes cruzando el año', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('el día es el local, hasta la medianoche', () => {
    const night = new Date(2026, 11, 31, 23, 59).getTime();
    expect(dayOf(night)).toBe('2026-12-31');
    expect(dayOf(endOfDay(night))).toBe('2027-01-01');
  });
});
