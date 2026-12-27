import { describe, expect, it } from 'vitest';
import { dayOf, endOfDay, monthDays, shiftMonth } from '@/domain/calendar';
import { overallStats, practiceByDay } from '@/domain/stats';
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
    });
  });

  it('las generales cuentan días, disciplinas y canciones por reproducciones', () => {
    expect(overallStats(history)).toMatchObject({
      totalSec: 1790, days: 2, finals: 3, completed: 1, disciplines: { latin: 1490, standard: 200 },
      dances: [{ danceId: 'samba' }, { danceId: 'tango' }, { danceId: 'rumba' }],
      songs: [{ trackId: 'a', title: 'Nombre nuevo', plays: 5 }, { trackId: 'b', title: 'B', plays: 1 }],
    });
  });

  it('sin historial da todo en cero', () => {
    expect(overallStats([])).toEqual({ totalSec: 0, days: 0, finals: 0, completed: 0, dances: [], songs: [], disciplines: { latin: 0, standard: 0 } });
  });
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
