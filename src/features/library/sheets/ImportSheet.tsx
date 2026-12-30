import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useStore } from 'zustand';
import type { ImportResult, ImportTarget } from '@/core/import';
import { installStore } from '@/core/pwa';
import { AUDIO_ACCEPT } from '@/domain/audioFormat';
import { DANCES } from '@/domain/dances';
import { playlistsOf } from '@/domain/folder';
import { DanceLogo } from '@/ui/DanceLogo';
import { Button } from '@/ui/Button';
import { SelectField } from '@/ui/Field';
import { ImportIcon } from '@/ui/icons';
import { Sheet } from '@/ui/Sheet';
import { DanceSelect } from '../components/DanceSelect';
import { closeImport, runImport, setImportTarget, useImportStore } from '../importStore';
import { useFolderName } from '../useFolderName';
import { useLibrary } from '../useLibrary';

/** Se monta una vez, en el shell; se abre con `openImport()`. */
export function ImportSheet() {
  const { t } = useTranslation();
  const { target, running, total, results } = useImportStore();
  if (!target) return null;
  const finished = !running && results.length > 0;
  return (
    <Sheet
      title={t('import.title')}
      onClose={closeImport}
      footer={
        finished && (
          <Button className="w-full" onClick={closeImport}>
            {t('import.finish')}
          </Button>
        )
      }
    >
      {running ? (
        <ImportProgress done={results.length} total={total} />
      ) : finished ? (
        <ImportSummary results={results} />
      ) : (
        <ImportForm target={target} />
      )}
    </Sheet>
  );
}

function ImportForm({ target }: { target: ImportTarget }) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const { folders, collections } = useLibrary() ?? { folders: [], collections: [] };
  const nameOf = useFolderName();
  const installMode = useStore(installStore, (state) => state.mode);

  return (
    <div className="space-y-4">
      {installMode === 'ios' && (
        <p className="rounded-md bg-raised p-3 text-sm">
          {t('import.installFirst')}{' '}
          <Link to="/settings" onClick={closeImport} className="font-semibold underline underline-offset-4">
            {t('import.howToInstall')}
          </Link>
        </p>
      )}
      <div>
        <DanceSelect
          label={t('import.dance')}
          emptyLabel={t('import.byTitle')}
          value={target.danceId}
          onChange={(danceId) => setImportTarget({ ...target, danceId })}
        />
        {!target.danceId && <p className="mt-1.5 text-sm text-muted">{t('import.byTitleHint')}</p>}
      </div>
      {collections.length > 0 && (
        <SelectField
          label={t('import.collection')}
          value={target.collectionId ?? ''}
          onChange={(event) => setImportTarget({ ...target, collectionId: event.target.value || null })}
        >
          <option value="">{t('import.none')}</option>
          {folders.map((folder) => {
            const playlists = playlistsOf(collections, folder.id);
            if (playlists.length === 0) return null;
            return (
              <optgroup key={folder.id} label={nameOf(folder)}>
                {playlists.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </SelectField>
      )}
      <p className="text-sm text-muted">{t('import.formats')}</p>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        accept={AUDIO_ACCEPT}
        data-testid="import-files"
        onChange={(event) => void runImport([...(event.target.files ?? [])])}
      />
      <Button className="w-full" icon={<ImportIcon />} onClick={() => inputRef.current?.click()}>
        {t('import.choose')}
      </Button>
    </div>
  );
}

function ImportProgress({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation();
  const label = t('import.progress', { done, total });
  return (
    <div>
      <p role="status" className="font-medium">
        {label}
      </p>
      <progress aria-label={label} value={done} max={total} className="progress mt-3" />
      <p className="mt-3 text-sm text-muted">{t('import.keepOpen')}</p>
    </div>
  );
}

function ImportSummary({ results }: { results: readonly ImportResult[] }) {
  const { t } = useTranslation();
  const failures = results.filter((result) => result.status === 'failed');
  return (
    <div>
      <p role="status" className="font-medium">
        {t('import.done', { count: results.length - failures.length })}
      </p>
      {failures.length > 0 && (
        <>
          <p className="mt-1 text-muted">{t('import.failed', { count: failures.length })}</p>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {failures.map((failure, index) => (
              // Puede haber dos archivos con el mismo nombre; la lista no cambia.
              // oxlint-disable-next-line react/no-array-index-key
              <li key={index} className="py-2.5">
                <p className="truncate text-sm font-medium">{failure.fileName}</p>
                <p className="text-sm text-muted">{t(`import.reasons.${failure.reason}`, { format: failure.format })}</p>
              </li>
            ))}
          </ul>
        </>
      )}
      <ImportedByDance results={results} />
    </div>
  );
}

/** A qué baile fue cada canción. Las que quedaron sin baile van primero: son las que falta mirar. */
function ImportedByDance({ results }: { results: readonly ImportResult[] }) {
  const { t } = useTranslation();
  const imported = results.filter((result) => result.status === 'imported');
  return [null, ...DANCES.map(({ id }) => id)].map((danceId) => {
    const songs = imported.filter((song) => song.danceId === danceId);
    if (songs.length === 0) return null;
    const name = danceId ? t(`dances.${danceId}`) : t('library.noDance');
    return (
      <section key={danceId ?? 'none'} aria-label={name} className="mt-5 flex gap-3">
        <DanceLogo danceId={danceId} className="size-10" />
        <div className="min-w-0 flex-1">
          <h3 className="flex justify-between gap-3 font-medium">
            {name} <span className="tabular text-sm font-normal text-muted">{songs.length}</span>
          </h3>
          {!danceId && <p className="text-sm text-muted">{t('import.noDanceFound')}</p>}
          <ul className="mt-1 text-sm">
            {songs.map((song) => (
              <li key={song.trackId} className="truncate py-0.5">
                {song.title}
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  });
}
