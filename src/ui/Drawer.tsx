import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton } from './Button';
import { CloseIcon } from './icons';
import { useModal } from './useModal';

interface DrawerProps {
  label: string;
  onClose: () => void;
  children: ReactNode;
}

/** Panel modal que entra desde la izquierda. */
export function Drawer({ label, onClose, children }: DrawerProps) {
  const { t } = useTranslation();
  const { dialog, scroller } = useModal(onClose);
  return (
    <dialog
      {...dialog}
      aria-label={label}
      className="drawer m-0 h-full max-h-none w-[min(85%,22.5rem)] max-w-none border-r border-line bg-surface p-0 text-text"
    >
      <div
        ref={scroller}
        className="relative h-full overflow-y-auto overscroll-contain pt-[calc(env(safe-area-inset-top)+1.5rem)] pr-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pl-[calc(env(safe-area-inset-left)+1.25rem)]"
      >
        <IconButton label={t('common.close')} onClick={onClose} className="absolute top-[calc(env(safe-area-inset-top)+0.75rem)] right-2">
          <CloseIcon />
        </IconButton>
        {children}
      </div>
    </dialog>
  );
}
