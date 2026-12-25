import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dateOf, firstDay, monthDays, monthOf, shiftMonth, type DayKey } from '@/domain/calendar';
import type { Practice } from '@/domain/stats';
import { IconButton } from '@/ui/Button';
import { BackIcon, ForwardIcon } from '@/ui/icons';
import { useDuration } from '../useDuration';

interface CalendarProps {
  days: ReadonlyMap<DayKey, Practice>;
  today: DayKey;
  selected: DayKey;
  onSelect: (day: DayKey) => void;
}

/** Cualquier semana sirve para los nombres: esta empieza un lunes. */
const WEEK = Array.from({ length: 7 }, (_, index) => new Date(2024, 0, index + 1));

/** Un mes, de lunes a domingo. Los días con práctica van llenos. */
export function Calendar({ days, today, selected, onSelect }: CalendarProps) {
  const { t, i18n } = useTranslation();
  const duration = useDuration();
  const [month, setMonth] = useState(monthOf(selected));
  const { language } = i18n;
  const first = [...days.keys()].reduce((min, day) => (day < min ? day : min), today);
  const short = new Intl.DateTimeFormat(language, { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(language, { dateStyle: 'full' });
  const title = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(dateOf(firstDay(month)));

  const labelOf = (day: DayKey) => {
    const date = long.format(dateOf(day));
    const practice = days.get(day);
    return practice ? t('stats.dayTrained', { date, time: duration(practice.totalSec) }) : t('stats.dayEmpty', { date });
  };
  const styleOf = (day: DayKey) => {
    const fill = days.has(day) ? 'bg-action font-bold text-on-action' : day === today ? 'font-bold ring-1 ring-line' : 'text-muted';
    return day === selected ? `${fill} outline-2 outline-offset-2 outline-text` : fill;
  };
  return (
    <section aria-label={title} className="rounded-xl bg-surface p-3">
      <div className="flex items-center justify-between">
        <IconButton label={t('stats.previousMonth')} disabled={month <= monthOf(first)} onClick={() => setMonth(shiftMonth(month, -1))}>
          <BackIcon className="size-5" />
        </IconButton>
        <h2 aria-live="polite" className="font-display text-xl font-bold first-letter:uppercase">
          {title}
        </h2>
        <IconButton label={t('stats.nextMonth')} disabled={month >= monthOf(today)} onClick={() => setMonth(shiftMonth(month, 1))}>
          <ForwardIcon className="size-5" />
        </IconButton>
      </div>
      <div className="mt-1 grid grid-cols-7 text-center">
        {WEEK.map((date) => (
          <span key={date.getDate()} aria-hidden="true" className="py-1 text-xs text-muted uppercase">
            {short.format(date)}
          </span>
        ))}
        {monthDays(month).map((day, index) =>
          day === null ? (
            <span key={`blank-${index}`} />
          ) : (
            <button
              key={day}
              type="button"
              aria-label={labelOf(day)}
              aria-pressed={day === selected}
              aria-current={day === today ? 'date' : undefined}
              disabled={day > today}
              data-trained={days.has(day) || undefined}
              onClick={() => onSelect(day)}
              className="grid h-11 place-items-center disabled:opacity-35"
            >
              <span className={`tabular grid size-8 place-items-center rounded-full text-sm ${styleOf(day)}`}>{Number(day.slice(8))}</span>
            </button>
          ),
        )}
      </div>
    </section>
  );
}
