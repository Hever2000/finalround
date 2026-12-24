import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { DISCIPLINES, dancesOf } from '@/domain/dances';
import { countByDance } from '@/domain/library';
import type { Track } from '@/domain/track';
import { DanceLogo } from '@/ui/DanceLogo';
import { useEntrance } from '@/ui/useEntrance';

/** Los diez bailes en orden de competencia, con el conteo de cada uno. */
export function DanceIndex({ tracks }: { tracks: readonly Track[] }) {
  const { t } = useTranslation();
  const entrance = useEntrance();
  const counts = countByDance(tracks);
  return (
    <div className="grid gap-x-12 gap-y-6 sm:grid-cols-2">
      {DISCIPLINES.map((discipline) => (
        <section key={discipline} aria-label={t(`disciplines.${discipline}`)}>
          <h2 className={`mb-1 font-display text-xl font-bold ${discipline === 'latin' ? 'text-latin' : 'text-standard'}`}>
            {t(`disciplines.${discipline}`)}
          </h2>
          <ul className={entrance}>
            {dancesOf(discipline).map((dance) => (
              <li key={dance.id} className="border-b border-line last:border-0">
                <Link
                  to={`/library/dance/${dance.id}`}
                  viewTransition
                  className="-mx-2 flex min-h-14 items-center gap-4 rounded-md px-2 hover:bg-surface"
                >
                  <DanceLogo danceId={dance.id} className="size-11" />
                  <span className="min-w-0 flex-1 truncate font-medium">{t(`dances.${dance.id}`)}</span>{' '}
                  <span className="tabular text-sm text-muted">{counts[dance.id] ?? 0}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
