import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { saveBackup } from '@/core/backup';
import { formatBytes } from '@/domain/format';
import { Button } from '@/ui/Button';
import { showToast } from '@/ui/toast';
import { dismissBackup, startBackup, startRestore, useBackupStore } from '../backupStore';
import { SettingsSection } from './SettingsSection';

export function BackupSection() {
  const { t, i18n } = useTranslation();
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
          {state.summary.damaged > 0 && <p>{t('backup.damaged', { total: state.summary.damaged })}</p>}
        </div>
      )}
      {state.step === 'ready' ? (
        <div className="mt-3 rounded-md bg-surface p-4 text-sm">
          <p role="status" className="font-medium">
            {t('backup.ready', { size: formatBytes(state.file.size, i18n.language) })}
          </p>
          <p className="mt-1">{t('backup.saveHint')}</p>
          {/* En otro toque: iOS solo abre el panel de compartir como respuesta directa a uno. */}
          <Button className="mt-3" onClick={() => void saveBackup(state.file).catch(() => showToast(t('backup.errors.unknown')))}>
            {t('backup.save')}
          </Button>
        </div>
      ) : (
        <Button className="mt-4" onClick={() => void startBackup()}>
          {t('backup.create')}
        </Button>
      )}
      <input
        ref={inputRef}
        type="file"
        hidden
        accept=".zip,application/zip,application/x-zip-compressed"
        data-testid="backup-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void startRestore(file);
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
