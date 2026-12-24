import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { searchTracks, sortByTitle, unclassifiedTracks } from '@/domain/library';
import { Button } from '@/ui/Button';
import { HeartIcon, ImportIcon, InboxIcon, MusicIcon } from '@/ui/icons';
import { EmptyState, PageHeader } from '@/ui/Page';
import { CollectionSection } from '../components/CollectionSection';
import { DanceIndex } from '../components/DanceIndex';
import { LibraryLink } from '../components/LibraryLink';
import { SearchBox } from '../components/SearchBox';
import { SelectableTrackList } from '../components/SelectableTrackList';
import { openImport } from '../importStore';
import { useLibrary, type Library } from '../useLibrary';

export function LibraryPage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const library = useLibrary();
  if (!library) return null;
  return (
    <>
      <PageHeader
        title={t('library.title')}
        actions={
          <Button icon={<ImportIcon />} onClick={() => openImport()}>
            {t('library.import')}
          </Button>
        }
      />
      <SearchBox value={query} onChange={setQuery} />
      {query.trim() ? <SearchResults library={library} query={query} /> : <LibraryIndex library={library} />}
    </>
  );
}

function SearchResults({ library, query }: { library: Library; query: string }) {
  const { t } = useTranslation();
  const results = sortByTitle(searchTracks(library.tracks, query));
  if (results.length === 0) {
    return <EmptyState title={t('library.noResults', { query: query.trim() })} body={t('library.noResultsBody')} />;
  }
  return <SelectableTrackList tracks={results} />;
}

function LibraryIndex({ library: { tracks, collections } }: { library: Library }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-9">
      <DanceIndex tracks={tracks} />
      <ul className="grid gap-x-12 sm:grid-cols-3">
        <LibraryLink to="/library/all" icon={<MusicIcon />} label={t('library.all')} count={tracks.length} />
        <LibraryLink
          to="/library/favorites"
          icon={<HeartIcon />}
          label={t('library.favorites')}
          count={tracks.filter((track) => track.favorite).length}
        />
        <LibraryLink
          to="/library/unclassified"
          icon={<InboxIcon />}
          label={t('library.unclassified')}
          count={unclassifiedTracks(tracks, collections).length}
        />
      </ul>
      <div className="grid gap-x-12 gap-y-9 sm:grid-cols-2">
        <CollectionSection kind="folder" collections={collections} />
        <CollectionSection kind="playlist" collections={collections} />
      </div>
    </div>
  );
}
