import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { installStore, promptInstall } from '@/core/pwa';
import { Button } from '@/ui/Button';
import { SettingsSection } from './SettingsSection';

export function InstallSection() {
  const { t } = useTranslation();
  const mode = useStore(installStore, (state) => state.mode);
  return (
    <SettingsSection title={t('settings.install')}>
      {mode === 'installed' && <p className="text-muted">{t('settings.installed')}</p>}
      {mode === 'manual' && <p className="text-muted">{t('settings.installManual')}</p>}
      {mode === 'prompt' && (
        <>
          <p className="mb-3 text-muted">{t('settings.installPrompt')}</p>
          <Button onClick={() => void promptInstall()}>{t('settings.installNow')}</Button>
        </>
      )}
      {mode === 'ios' && (
        <>
          <ol className="list-decimal space-y-1 pl-5">
            {t('settings.installIos', { returnObjects: true }).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="mt-3 rounded-md bg-surface p-4 text-sm">{t('settings.installIosWarning')}</p>
        </>
      )}
    </SettingsSection>
  );
}
