import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getUsage, isPersistent, requestPersistence, type StorageUsage } from '@/core/storage/storage';
import { formatBytes } from '@/domain/format';
import { Button } from '@/ui/Button';
import { SettingsSection } from './SettingsSection';

interface StorageStatus {
  usage: StorageUsage | null;
  persistent: boolean | null;
}

async function readStatus(): Promise<StorageStatus> {
  const [usage, persistent] = await Promise.all([getUsage(), isPersistent()]);
  return { usage, persistent };
}

export function StorageSection() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<StorageStatus>({ usage: null, persistent: null });
  const [denied, setDenied] = useState(false);

  const { usage, persistent } = status;

  useEffect(() => {
    void readStatus().then(setStatus);
  }, []);

  const protect = async () => {
    setDenied(!(await requestPersistence()));
    setStatus(await readStatus());
  };

  return (
    <SettingsSection title={t('settings.storage')}>
      {usage ? (
        <>
          <p>
            {t('settings.used', {
              used: formatBytes(usage.usedBytes, i18n.language),
              quota: formatBytes(usage.quotaBytes, i18n.language),
            })}
          </p>
          <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
            <div
              className="h-full min-w-1.5 rounded-full bg-text"
              style={{ width: `${Math.min(100, (usage.usedBytes / usage.quotaBytes) * 100)}%` }}
            />
          </div>
        </>
      ) : (
        <p>{t('settings.usageUnknown')}</p>
      )}
      {persistent !== null && (
        <p className="mt-3 text-sm text-muted">{t(persistent ? 'settings.persistent' : 'settings.notPersistent')}</p>
      )}
      {persistent === false && (
        <Button variant="secondary" className="mt-3" onClick={() => void protect()}>
          {t('settings.protect')}
        </Button>
      )}
      {denied && (
        <p role="status" className="mt-2 text-sm">
          {t('settings.protectDenied')}
        </p>
      )}
      <p className="mt-4 rounded-md bg-surface p-4 text-sm">{t('settings.dataWarning')}</p>
    </SettingsSection>
  );
}
