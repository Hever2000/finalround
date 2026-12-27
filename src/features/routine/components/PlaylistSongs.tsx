import { useTranslation } from 'react-i18next';
import { setPlaylistSongs, type PlaylistBlock } from '@/domain/routine';
import { TrackCheck, type Library } from '@/features/library';
import { Segmented } from '@/ui/Segmented';
import { updateRoutine } from '../draftStore';

interface PlaylistSongsProps {
  block: PlaylistBlock;
  library: Library;
}

/** La playlist entera, o solo algunas de sus canciones. */
export function PlaylistSongs({ block, library: { tracks, collections } }: PlaylistSongsProps) {
  const { t } = useTranslation();
  const { id, whole, trackIds, origin } = block;
  const playlist = collections.find((collection) => collection.id === origin.playlist.id);
  const songs = playlist?.trackIds.flatMap((trackId) => tracks.find((track) => track.id === trackId) ?? []) ?? [];
  const chosen = new Set(trackIds);
  const choose = (change: Pick<PlaylistBlock, 'whole' | 'trackIds'>) => updateRoutine((plan) => setPlaylistSongs(plan, id, change));

  const toggle = (trackId: string) => {
    if (!chosen.delete(trackId)) chosen.add(trackId);
    // En el orden de la playlist, no en el que se marcaron.
    choose({ whole: false, trackIds: songs.flatMap((track) => (chosen.has(track.id) ? [track.id] : [])) });
  };

  if (!playlist) return <p className="text-sm text-danger">{t('routine.problems.playlistGone', { name: origin.playlist.name })}</p>;
  if (songs.length === 0) return <p className="text-sm text-danger">{t('routine.problems.playlistEmpty', { name: playlist.name })}</p>;
  return (
    <>
      <Segmented
        label={t('routine.playlistSongs')}
        options={[
          { value: 'whole', text: t('routine.wholePlaylist') },
          { value: 'chosen', text: t('routine.chosenSongs') },
        ]}
        value={whole ? 'whole' : 'chosen'}
        onChange={(value) => choose({ whole: value === 'whole', trackIds })}
      />
      {whole ? (
        <p className="mt-2 text-sm text-muted">{t('routine.wholePlaylistHint', { count: songs.length })}</p>
      ) : (
        <>
          {trackIds.length === 0 && <p className="mt-2 text-sm text-danger">{t('routine.problems.playlistNoneChosen', { name: playlist.name })}</p>}
          <ul className="mt-2" aria-label={t('routine.chosenSongs')}>
            {songs.map((track) => (
              <li key={track.id}>
                <TrackCheck track={track} checked={chosen.has(track.id)} onToggle={() => toggle(track.id)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
