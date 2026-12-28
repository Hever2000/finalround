import { useTranslation } from 'react-i18next';
import { DISCIPLINES, dancesOf, isDanceId, type DanceId } from '@/domain/dances';
import { SelectField } from '@/ui/Field';

interface DanceSelectProps {
  label: string;
  /** `undefined`: todavía no se eligió nada, ni siquiera "Sin baile". */
  value: DanceId | null | undefined;
  onChange: (danceId: DanceId | null) => void;
  /** Qué significa no elegir. Por defecto, "Sin baile". */
  emptyLabel?: string;
}

/** Con un valor propio, elegir "Sin baile" es un cambio y se avisa. */
const UNCHOSEN = 'unchosen';

export function DanceSelect({ label, value, onChange, emptyLabel }: DanceSelectProps) {
  const { t } = useTranslation();
  return (
    <SelectField
      label={label}
      value={value === undefined ? UNCHOSEN : (value ?? '')}
      onChange={(event) => onChange(isDanceId(event.target.value) ? event.target.value : null)}
    >
      {value === undefined && (
        <option value={UNCHOSEN} disabled hidden>
          —
        </option>
      )}
      <option value="">{emptyLabel ?? t('library.noDance')}</option>
      {DISCIPLINES.map((discipline) => (
        <optgroup key={discipline} label={t(`disciplines.${discipline}`)}>
          {dancesOf(discipline).map((dance) => (
            <option key={dance.id} value={dance.id}>
              {t(`dances.${dance.id}`)}
            </option>
          ))}
        </optgroup>
      ))}
    </SelectField>
  );
}
