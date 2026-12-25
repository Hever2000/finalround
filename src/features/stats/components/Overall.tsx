import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DISCIPLINES } from '@/domain/dances';
import type { OverallStats } from '@/domain/stats';
import type { Track } from '@/domain/track';
import { Artwork } from '@/features/artwork';
import { useDuration } from '../useDuration';
import { DanceBars } from './DanceBars';
import { Figure } from './Figure';

const TOP_SONGS = 10;

interface OverallProps {
  stats: OverallStats;
  tracks: readonly Track[];
}

/** Todo lo registrado, de siempre. */
export function Overall({ stats, tracks }: OverallProps) {
  const { t } = useTranslation();
  const duration = useDuration();
  return (
    <section data-testid="overall" className="space-y-4">
      <h2 className="font-display text-2xl font-bold">{t('stats.overall')}</h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-surface p-4 sm:grid-cols-3">
        <div className="col-span-2 sm:col-span-1">
          <Figure label={t('stats.totalTime')} value={duration(stats.totalSec)} />
        </div>
        <Figure label={t('stats.daysTrained')} value={String(stats.days)} />
        <Figure label={t('stats.finals')} value={String(stats.finals)} />
      </dl>
      {stats.dances.length > 0 && (
        <>
          <Card title={t('stats.split')}>
            <Split disciplines={stats.disciplines} />
          </Card>
          <Card title={t('stats.topDances')}>
            <DanceBars label={t('stats.topDances')} dances={stats.dances} />
          </Card>
        </>
      )}
      <Card title={t('stats.topSongs')}>
        <TopSongs songs={stats.songs} tracks={tracks} />
      </Card>
    </section>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-surface p-4">
      <h3 className="mb-3 font-display text-xl font-bold">{title}</h3>
      {children}
    </section>
  );
}

function Split({ disciplines }: Pick<OverallStats, 'disciplines'>) {
  const { t } = useTranslation();
  const duration = useDuration();
  const latin = Math.round((disciplines.latin / (disciplines.latin + disciplines.standard)) * 100);
  const percent = { latin, standard: 100 - latin };
  const color = { latin: 'bg-latin', standard: 'bg-standard' };
  return (
    <>
      <div aria-hidden="true" className="flex h-3 gap-0.5">
        {DISCIPLINES.filter((discipline) => disciplines[discipline] > 0).map((discipline) => (
          <span key={discipline} className={`min-w-1 rounded ${color[discipline]}`} style={{ flex: `${disciplines[discipline]} 1 0` }} />
        ))}
      </div>
      {/* Cada nombre queda del lado de su tramo: no hace falta distinguir los colores. */}
      <ul className="mt-3 flex justify-between gap-4">
        {DISCIPLINES.map((discipline) => (
          <li key={discipline} className="last:text-right">
            <span className="flex items-center gap-2 in-[li:last-child]:justify-end">
              <span aria-hidden="true" className={`size-3 rounded-full ${color[discipline]}`} />
              {t(`disciplines.${discipline}`)}
            </span>
            <span className="tabular block font-display text-2xl leading-tight font-bold">
              {t('stats.percent', { value: percent[discipline] })}
            </span>
            <span className="tabular block text-sm text-muted">{duration(disciplines[discipline])}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function TopSongs({ songs, tracks }: Pick<OverallStats, 'songs'> & Pick<OverallProps, 'tracks'>) {
  const { t } = useTranslation();
  const byId = new Map(tracks.map((track) => [track.id, track]));
  if (songs.length === 0) return <p className="text-sm text-muted">{t('stats.noSongs')}</p>;
  return (
    <ol aria-label={t('stats.topSongs')} className="space-y-3">
      {songs.slice(0, TOP_SONGS).map(({ trackId, title, plays }, index) => {
        const track = byId.get(trackId);
        return (
          <li key={trackId} className="flex items-center gap-3">
            <span className="tabular w-5 shrink-0 text-right text-sm text-muted">{index + 1}</span>
            <Artwork track={track} className="size-9" />
            <span className="min-w-0 flex-1">
              {/* Si ya no está en la biblioteca, queda el título con el que sonó. */}
              <span className="block truncate">{track?.title ?? title}</span>
              {track?.danceId && <span className="block text-sm text-muted">{t(`dances.${track.danceId}`)}</span>}
            </span>
            <span className="tabular shrink-0 text-sm font-semibold">{t('stats.plays', { count: plays })}</span>
          </li>
        );
      })}
    </ol>
  );
}
