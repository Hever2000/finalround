import { useTranslation } from 'react-i18next';
import type { Language, Settings, Theme } from '@/domain/settings';
import { useBackTo } from '@/ui/backTo';
import { SelectField } from '@/ui/Field';
import { PageHeader } from '@/ui/Page';
import { showToast } from '@/ui/toast';
import { AboutApp } from './components/AboutApp';
import { BackupSection } from './components/BackupSection';
import { InstallSection } from './components/InstallSection';
import { SettingsSection } from './components/SettingsSection';
import { StorageSection } from './components/StorageSection';
import { UsageSection } from './components/UsageSection';
import { updateSettings, useSettings } from './settingsStore';

/** Cada idioma con su propio nombre: no se traducen. */
const LANGUAGE_NAMES: Record<Language, string> = { es: 'Español', en: 'English', ru: 'Русский' };

export function SettingsPage() {
  const { t } = useTranslation();
  const { language, theme } = useSettings();
  const backTo = useBackTo('/');
  const save = (change: Partial<Settings>) => {
    updateSettings(change).catch(() => showToast(t('track.saveFailed')));
  };
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('settings.title')} backTo={backTo} />
      <div>
        <section className="grid gap-4 pb-6 sm:grid-cols-2">
          <SelectField
            label={t('settings.language')}
            value={language}
            onChange={(event) => save({ language: event.target.value as Settings['language'] })}
          >
            <option value="auto">{t('settings.languageAuto')}</option>
            {Object.entries(LANGUAGE_NAMES).map(([code, name]) => (
              <option key={code} value={code} lang={code}>
                {name}
              </option>
            ))}
          </SelectField>
          <SelectField label={t('settings.theme')} value={theme} onChange={(event) => save({ theme: event.target.value as Theme })}>
            <option value="dark">{t('settings.themeDark')}</option>
            <option value="light">{t('settings.themeLight')}</option>
          </SelectField>
        </section>
        <StorageSection />
        <BackupSection />
        <InstallSection />
        <UsageSection />
        <SettingsSection title={t('settings.about')}>
          <AboutApp />
        </SettingsSection>
      </div>
    </div>
  );
}
