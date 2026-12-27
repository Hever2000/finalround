import { useTranslation } from 'react-i18next';
import type { Track } from '@/domain/track';

/** Una canción para marcar entre varias. */
export function TrackCheck({ track, checked, onToggle }: { track: Track; checked: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  return (
    <label className="flex min-h-13 cursor-pointer items-center gap-3">
      <input type="checkbox" checked={checked} onChange={onToggle} className="size-5 shrink-0 accent-(--action)" />
      <span className="min-w-0">
        <span className="block truncate">{track.title}</span>
        <span className="block truncate text-sm text-muted">
          {[track.artist, track.danceId ? t(`dances.${track.danceId}`) : t('library.noDance')].filter(Boolean).join(' · ')}
        </span>
      </span>
    </label>
  );
}
