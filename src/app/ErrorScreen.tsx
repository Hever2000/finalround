import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, buttonClass } from '@/ui/Button';
import { EmptyState } from '@/ui/Page';

export function ErrorScreen({ kind = 'unexpected' }: { kind?: 'unexpected' | 'storage' }) {
  const { t } = useTranslation();
  const isStorage = kind === 'storage';
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center px-5">
      <EmptyState
        title={t(isStorage ? 'errors.storageTitle' : 'errors.title')}
        body={t(isStorage ? 'errors.storageBody' : 'errors.body')}
        action={<Button onClick={() => window.location.reload()}>{t('errors.reload')}</Button>}
      />
    </main>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <EmptyState
      title={t('errors.notFoundTitle')}
      body=""
      action={
        <Link to="/" className={buttonClass()}>
          {t('errors.goHome')}
        </Link>
      }
    />
  );
}
