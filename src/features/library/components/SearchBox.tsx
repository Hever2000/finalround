import { useTranslation } from 'react-i18next';
import { IconButton } from '@/ui/Button';
import { CloseIcon, SearchIcon } from '@/ui/icons';

export function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <div role="search" className="mb-6 flex h-12 items-center rounded-md border border-line bg-surface pl-3 focus-within:outline-2 focus-within:outline-text">
      <SearchIcon className="size-5 shrink-0 text-muted" />
      <input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={t('library.search')}
        placeholder={t('library.search')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-full min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-muted"
      />
      {value && (
        <IconButton label={t('library.clearSearch')} onClick={() => onChange('')}>
          <CloseIcon className="size-5" />
        </IconButton>
      )}
    </div>
  );
}
