import { useTranslation } from 'react-i18next';
import { parseHomeItem, type HomeLayout } from '@/domain/home';
import { useFolderName, type Library } from '@/features/library';
import { useEntrance } from '@/ui/useEntrance';
import { DanceTile, PlaylistTile } from './Tile';

/** Lo que eligió cada persona, en su orden: los mismos cuadros, todos juntos. */
export function HomeTiles({ layout, library: { tracks, folders, collections } }: { layout: HomeLayout; library: Library }) {
  const { t } = useTranslation();
  const entrance = useEntrance();
  const nameOf = useFolderName();
  if (layout.length === 0) return <p className="text-muted">{t('home.nothingShown')}</p>;
  return (
    <ul className={`${entrance} grid grid-cols-2 gap-1.5 sm:grid-cols-5 lg:grid-cols-10`}>
      {layout.map((item) => {
        const parsed = parseHomeItem(item);
        if (!parsed) return null;
        if ('danceId' in parsed) {
          return (
            <li key={item}>
              <DanceTile danceId={parsed.danceId} tracks={tracks} />
            </li>
          );
        }
        const playlist = collections.find(({ id }) => id === parsed.playlistId);
        const folder = folders.find(({ id }) => id === playlist?.folderId);
        return (
          playlist &&
          folder && (
            <li key={item}>
              <PlaylistTile playlist={playlist} folderName={nameOf(folder)} tracks={tracks} />
            </li>
          )
        );
      })}
    </ul>
  );
}
