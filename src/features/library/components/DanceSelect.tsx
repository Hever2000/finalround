import { useTranslation } from 'react-i18next';
import { DISCIPLINES, dancesOf, isDanceId, type DanceId } from '@/domain/dances';
import { SelectField } from '@/ui/Field';

interface DanceSelectProps {
  label: string;
  value: DanceId | null;
  onChange: (danceId: DanceId | null) => void;
  /** Qué significa no elegir. Por defecto, "Sin baile". */
  emptyLabel?: string;
}

export function DanceSelect({ label, value, onChange, emptyLabel }: DanceSelectProps) {
  const { t } = useTranslation();
  return (
    <SelectField
      label={label}
      value={value ?? ''}
      onChange={(event) => onChange(isDanceId(event.target.value) ? event.target.value : null)}
    >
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
