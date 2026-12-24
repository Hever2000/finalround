import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime, parseTime } from '@/domain/format';
import { clampTo, type Limits } from '@/domain/simulation';
import { IconButton } from './Button';
import { MinusIcon, PlusIcon } from './icons';

interface DurationFieldProps {
  label: string;
  value: number;
  limits: Limits;
  step: number;
  /** Cuánto vale un número escrito sin dos puntos: 1 (segundos) o 60 (minutos). */
  unitSec?: number;
  onChange: (seconds: number) => void;
}

/** Se puede escribir "1:30" o un número solo; lo que no se entiende se descarta. */
export function DurationField({ label, value, limits, step, unitSec, onChange }: DurationFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);

  const change = (seconds: number) => onChange(clampTo(limits, seconds));
  const commit = () => {
    const seconds = draft === null ? null : parseTime(draft, unitSec);
    if (seconds !== null) change(seconds);
    setDraft(null);
  };

  return (
    <div className="flex min-h-13 items-center justify-between gap-3">
      <label htmlFor={id} className="min-w-0">
        {label}
      </label>
      <div className="flex shrink-0 items-center">
        <IconButton label={t('simulator.less', { label })} disabled={value <= limits.min} onClick={() => change(value - step)}>
          <MinusIcon className="size-5" />
        </IconButton>
        <input
          id={id}
          type="text"
          autoComplete="off"
          value={draft ?? formatTime(value)}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.target.select()}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
          }}
          className="tabular h-11 w-20 rounded-md border border-line bg-bg text-center text-base font-semibold text-text"
        />
        <IconButton label={t('simulator.more', { label })} disabled={value >= limits.max} onClick={() => change(value + step)}>
          <PlusIcon className="size-5" />
        </IconButton>
      </div>
    </div>
  );
}
