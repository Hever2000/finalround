import { useTranslation } from 'react-i18next';
import { Artwork } from '@/features/artwork';
import { Button, IconButton } from '@/ui/Button';
import { CloseIcon } from '@/ui/icons';
import { SectionTitle } from '@/ui/Page';
import { SortableList } from '@/ui/SortableList';
import { player, usePlayer } from '../player';
import { useQueueEntries } from '../useQueueTracks';

export function QueuePanel() {
  const { t } = useTranslation();
  const currentIndex = usePlayer((state) => state.queue.index);
  const entries = useQueueEntries().map((entry) => ({
    ...entry,
    title: entry.track?.title ?? t('player.deletedTrack'),
  }));

  return (
    <section aria-label={t('player.queue')}>
      <SectionTitle
        action={
          <Button variant="plain" className="px-2 text-muted" onClick={() => player.clearQueue()}>
            {t('player.clearQueue')}
          </Button>
        }
      >
        {t('player.queue')}
      </SectionTitle>
      <SortableList entries={entries} onMove={(from, to) => player.moveQueueItem(from, to)}>
        {(entry, handle, index) => {
          const isCurrent = index === currentIndex;
          return (
            <div className={`flex items-center gap-1 rounded-md ${isCurrent ? 'bg-surface' : ''}`}>
              {handle}
              <button
                type="button"
                aria-current={isCurrent || undefined}
                aria-label={t('player.playFromQueue', { title: entry.title })}
                onClick={() => player.playQueueItem(entry.id)}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left"
              >
                <Artwork track={entry.track} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${isCurrent ? 'font-semibold' : ''}`}>{entry.title}</span>
                  <span className="block truncate text-sm text-muted">
                    {isCurrent ? t('player.current') : entry.track?.artist || t('library.unknownArtist')}
                  </span>
                </span>
              </button>
              <IconButton
                label={t('player.removeFromQueue', { title: entry.title })}
                className="text-muted"
                onClick={() => player.removeQueueItem(entry.id)}
              >
                <CloseIcon className="size-5" />
              </IconButton>
            </div>
          );
        }}
      </SortableList>
    </section>
  );
}
