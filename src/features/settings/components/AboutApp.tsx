import { useTranslation } from 'react-i18next';

/** Versión, para qué sirve y sus límites. La usan Configuración y el perfil. */
export function AboutApp() {
  const { t } = useTranslation();
  return (
    <>
      <p>{t('settings.aboutBody')}</p>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
        {t('settings.limits', { returnObjects: true }).map((limit) => (
          <li key={limit}>{limit}</li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">{t('settings.version', { version: __APP_VERSION__ })}</p>
    </>
  );
}
