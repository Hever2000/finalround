import { useTranslation } from 'react-i18next';

/** "1 h 25 min", "35 min" o "40 s": tiempo dedicado, no una posición. Nunca redondea hacia arriba. */
export function useDuration(): (seconds: number) => string {
  const { t } = useTranslation();
  return (seconds) => {
    const minutes = Math.floor(seconds / 60);
    if (minutes === 0) return t('stats.seconds', { value: Math.floor(seconds) });
    if (minutes < 60) return t('stats.minutes', { value: minutes });
    return t('stats.hours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  };
}
