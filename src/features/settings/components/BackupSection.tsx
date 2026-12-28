import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { saveBackup } from '@/core/backup';
import { formatBytes } from '@/domain/format';
import { Button } from '@/ui/Button';
import { showToast } from '@/ui/toast';
import { dismissBackup, markSaved, startBackup, startRestore, useBackupStore } from '../backupStore';
import { SettingsSection } from './SettingsSection';

export function BackupSection() {
  const { t } = useTranslation();
  const state = useBackupStore((store) => store.state);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => dismissBackup, []);

  if (state.step === 'creating' || state.step === 'restoring') {
    const label = t(`backup.${state.step}`, { done: state.done, total: state.total });
    return (
      <SettingsSection title={t('backup.title')}>
        <p role="status" className="font-medium">
          {label}
        </p>
        <progress aria-label={label} value={state.done} max={Math.max(1, state.total)} className="progress mt-3" />
        <p className="mt-3 text-sm text-muted">{t('backup.keepOpen')}</p>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection title={t('backup.title')}>
      <p className="text-muted">{t('backup.body')}</p>
      {state.step === 'failed' && (
        <p role="alert" className="mt-3 rounded-md bg-surface p-4 text-sm">
          {t(`backup.errors.${state.reason}`)}
        </p>
      )}
      {state.step === 'restored' && (
        <div role="status" className="mt-3 rounded-md bg-surface p-4 text-sm">
          <p className="font-medium">{t('backup.restored')}</p>
          <p>{t('backup.added', { total: state.summary.added })}</p>
          {state.summary.existing > 0 && <p>{t('backup.existing', { total: state.summary.existing })}</p>}
          {state.summary.missing > 0 && <p className="mt-1 font-medium">{t('backup.missing', { total: state.summary.missing })}</p>}
          {state.summary.damaged > 0 && <p>{t('backup.damaged', { total: state.summary.damaged })}</p>}
        </div>
      )}
      {state.step === 'ready' && state.skipped.length > 0 && (
        <div role="alert" className="mt-3 rounded-md bg-surface p-4 text-sm">
          <p className="font-medium">{t('backup.skipped', { count: state.skipped.length })}</p>
          <ul className="mt-1">
            {state.skipped.map((title, index) => (
              // Puede haber dos canciones con el mismo título; la lista no cambia.
              // oxlint-disable-next-line react/no-array-index-key
              <li key={index} className="truncate">
                {title}
              </li>
            ))}
          </ul>
        </div>
      )}
      {state.step === 'ready' ? (
        <SaveParts files={state.files} saved={state.saved} />
      ) : (
        <Button className="mt-4" onClick={() => void startBackup()}>
          {t('backup.create')}
        </Button>
      )}
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        accept=".zip,application/zip,application/x-zip-compressed"
        data-testid="backup-file"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          if (files.length > 0) void startRestore(files);
        }}
      />
      <div className="mt-4">
        <Button variant="secondary" onClick={() => inputRef.current?.click()}>
          {t('backup.restore')}
        </Button>
        <p className="mt-2 text-sm text-muted">{t('backup.restoreHint')}</p>
      </div>
    </SettingsSection>
  );
}

/** Un toque por parte: iOS solo abre el panel de compartir como respuesta directa a uno. */
function SaveParts({ files, saved }: { files: readonly File[]; saved: ReadonlySet<File> }) {
  const { t, i18n } = useTranslation();
  const [opening, setOpening] = useState<File | null>(null);
  const inParts = files.length > 1;
  const next = files.find((file) => !saved.has(file));
  const size = formatBytes(files.reduce((sum, file) => sum + file.size, 0), i18n.language);

  const save = async (file: File) => {
    setOpening(file);
    try {
      if (await saveBackup(file)) markSaved(file);
    } catch {
      showToast(t('backup.errors.unknown'));
    } finally {
      setOpening(null);
    }
  };

  return (
    <div className="mt-3 rounded-md bg-surface p-4 text-sm">
      <p role="status" className="font-medium">
        {inParts ? t('backup.readyParts', { size, saved: saved.size, total: files.length }) : t('backup.ready', { size })}
      </p>
      {inParts && <p className="mt-1">{t('backup.partsHint')}</p>}
      <p className="mt-1">{t('backup.saveHint')}</p>
      <ul className="mt-3 space-y-2">
        {files.map((file, index) => {
          const part = { part: index + 1, total: files.length };
          const label = !inParts ? t('backup.save') : saved.has(file) ? t('backup.savedPart', part) : t('backup.savePart', part);
          return (
            <li key={file.name}>
              <Button variant={file === next || !inParts ? 'primary' : 'secondary'} className={inParts ? 'w-full' : ''} onClick={() => void save(file)}>
                {opening === file ? t('backup.opening') : label}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
