import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { originOf, playlistsOf } from '@/domain/folder';
import { isPlayable, playlistBlockId, togglePlaylist, type PlaylistBlock } from '@/domain/routine';
import { PlaylistArtwork } from '@/features/artwork';
import { useFolderName } from '@/features/library';
import { IconButton } from '@/ui/Button';
import { CheckIcon, QueueIcon } from '@/ui/icons';
import { SectionTitle } from '@/ui/Page';
import { Sheet } from '@/ui/Sheet';
import { updateRoutine } from '../draftStore';
import type { EditedRoutine } from '../useEditedRoutine';
import { PlaylistSongs } from './PlaylistSongs';

/** Las playlists propias, por carpeta, para practicar cualquier otra cosa. */
export function PlaylistPicker({ routine: { plan, library } }: { routine: EditedRoutine }) {
  const { t } = useTranslation();
  const folderName = useFolderName();
  const [openId, setOpenId] = useState<string | null>(null);
  const { tracks, folders, collections } = library;
  const playable = new Set(tracks.filter(isPlayable).map(({ id }) => id));
  const blocks = new Map(plan.blocks.flatMap((block): [string, PlaylistBlock][] => (block.kind === 'playlist' ? [[block.id, block]] : [])));
  const groups = folders.map((folder) => ({ folder, playlists: playlistsOf(collections, folder.id) })).filter(({ playlists }) => playlists.length > 0);
  const open = blocks.get(openId ?? '');
  return (
    <section data-testid="routine-playlists">
      <SectionTitle>{t('routine.folders')}</SectionTitle>
      {groups.length === 0 && (
        <p className="text-sm text-muted">
          {t('routine.foldersEmpty')}{' '}
          <Link to="/library" viewTransition className="font-medium text-text underline underline-offset-4">
            {t('player.goToLibrary')}
          </Link>
        </p>
      )}
      {groups.map(({ folder, playlists }) => (
        <div key={folder.id} role="group" aria-label={folderName(folder)} className="mb-3">
          <p aria-hidden="true" className="mb-1 truncate text-sm font-medium text-folder">
            {folderName(folder)}
          </p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {playlists.map(({ id, name, trackIds }) => {
              const block = blocks.get(playlistBlockId(id));
              const count = trackIds.filter((trackId) => playable.has(trackId)).length;
              const songs = block && !block.whole
                ? t('routine.songsOf', { chosen: block.trackIds.filter((trackId) => playable.has(trackId)).length, total: count })
                : count > 0 ? t('common.songs', { count }) : t('simulator.noSongs');
              const toggle = () =>
                updateRoutine((current) => {
                  const origin = originOf(id, folders, collections);
                  return origin ? togglePlaylist(current, origin, trackIds, tracks) : current;
                });
              return (
                <li key={id} className={`flex min-w-0 items-center rounded-md ${block ? 'bg-action text-on-action' : 'bg-surface hover:bg-raised'}`}>
                  <button
                    type="button"
                    aria-pressed={Boolean(block)}
                    aria-label={`${name}: ${songs}`}
                    onClick={toggle}
                    className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1.5 text-left"
                  >
                    <PlaylistArtwork playlistId={id} className="size-11" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-lg leading-tight font-semibold">{name}</span>
                      <span className={`tabular block truncate text-sm ${block ? '' : count > 0 ? 'text-muted' : 'text-danger'}`}>{songs}</span>
                    </span>
                    {block && <CheckIcon className="size-5 shrink-0" />}
                  </button>
                  {block && count > 0 && (
                    <IconButton label={t('routine.chooseSongsOf', { name })} className="-outline-offset-4 outline-on-action enabled:hover:bg-transparent" onClick={() => setOpenId(block.id)}>
                      <QueueIcon className="size-5" />
                    </IconButton>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {open && (
        <Sheet title={open.origin.playlist.name} onClose={() => setOpenId(null)}>
          <PlaylistSongs block={open} library={library} />
        </Sheet>
      )}
    </section>
  );
}
