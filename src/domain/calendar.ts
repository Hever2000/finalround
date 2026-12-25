/** Un día del calendario de la persona, como `2026-12-25`. Ordena igual que las fechas. */
export type DayKey = string;

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** Siempre en la hora local: entrenar a la noche cuenta para ese día. */
export function dayOf(time: number): DayKey {
  const date = new Date(time);
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** El comienzo de ese día, para darle formato. */
export function dateOf(day: DayKey): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year!, month! - 1, date);
}

/** La medianoche siguiente. No se suman 24 horas: los días de cambio de hora duran 23 o 25. */
export function endOfDay(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

/** Un mes, como `2026-12`. */
export type MonthKey = string;

export const monthOf = (day: DayKey): MonthKey => day.slice(0, 7);

export const firstDay = (month: MonthKey): DayKey => `${month}-01`;

export function shiftMonth(month: MonthKey, by: number): MonthKey {
  const date = dateOf(firstDay(month));
  return monthOf(dayOf(new Date(date.getFullYear(), date.getMonth() + by, 1).getTime()));
}

/** Semanas de lunes a domingo. `null`: un lugar de otro mes. */
export function monthDays(month: MonthKey): (DayKey | null)[] {
  const first = dateOf(firstDay(month));
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const blanks = (first.getDay() + 6) % 7;
  return [...Array.from({ length: blanks }, () => null), ...Array.from({ length: count }, (_, index) => `${month}-${pad(index + 1)}`)];
}
