import { useTranslation } from 'react-i18next';
import { CalendarIcon, DumbbellIcon, NumberIcon } from '@/ui/icons';
import { PageHeader } from '@/ui/Page';
import { CardLink } from '../components/CardLink';

const ICON = 'size-9 shrink-0';

/** La entrada a la sección: tres caminos con el mismo peso. */
export function TrainingPage() {
  const { t } = useTranslation();
  const cards = [
    { to: '/training/full', icon: <DumbbellIcon className={ICON} />, title: t('routine.fullTitle'), detail: t('routine.fullHint') },
    { to: '/simulator', icon: <NumberIcon className={ICON} />, title: t('routine.finals'), detail: t('routine.finalsHint') },
    { to: '/training/stats', icon: <CalendarIcon className={ICON} />, title: t('routine.statsTitle'), detail: t('routine.statsHint') },
  ];
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('nav.training')} />
      {/* Filas iguales: ninguna tarjeta pesa más por tener un texto más largo. */}
      <ul className="grid auto-rows-fr gap-3">
        {cards.map((card) => (
          <li key={card.to}>
            <CardLink {...card} className="h-full min-h-28" />
          </li>
        ))}
      </ul>
    </div>
  );
}
