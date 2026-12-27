import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { setUsageEnabled, usageStore } from '@/core/usage';
import { SettingsSection } from './SettingsSection';

export function UsageSection() {
  const { t } = useTranslation();
  const { available, enabled } = useStore(usageStore);
  if (!available) return null;
  return (
    <SettingsSection title={t('usage.title')}>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
        <span>{t('usage.toggle')}</span>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setUsageEnabled(event.target.checked)}
          className="size-6 shrink-0 accent-(--action)"
        />
      </label>
      <p className="text-sm text-muted">{t('usage.body')}</p>
    </SettingsSection>
  );
}
