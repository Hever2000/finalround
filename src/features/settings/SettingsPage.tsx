import { useTranslation } from 'react-i18next';
import type { Language, Settings, Theme } from '@/domain/settings';
import { SelectField } from '@/ui/Field';
import { PageHeader } from '@/ui/Page';
import { showToast } from '@/ui/toast';
import { InstallSection } from './components/InstallSection';
import { SettingsSection } from './components/SettingsSection';
import { StorageSection } from './components/StorageSection';
import { updateSettings, useSettings } from './settingsStore';

/** Cada idioma con su propio nombre: no se traducen. */
const LANGUAGE_NAMES: Record<Language, string> = { es: 'Español', en: 'English', ru: 'Русский' };

export function SettingsPage() {
  const { t } = useTranslation();
  const { language, theme } = useSettings();
  const save = (change: Partial<Settings>) => {
    updateSettings(change).catch(() => showToast(t('track.saveFailed')));
  };
  return (
    <div className="max-w-2xl">
      <PageHeader title={t('settings.title')} />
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
        <InstallSection />
        <SettingsSection title={t('settings.about')}>
          <p className="text-muted">{t('settings.version', { version: __APP_VERSION__ })}</p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
            {t('settings.limits', { returnObjects: true }).map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </SettingsSection>
      </div>
    </div>
  );
}
