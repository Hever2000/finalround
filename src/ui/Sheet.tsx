import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, type LinkProps } from 'react-router';
import { Button, IconButton } from './Button';
import { CloseIcon } from './icons';
import { useModal } from './useModal';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Acciones fijas al pie. */
  footer?: ReactNode;
}

/** Panel modal: desde abajo en el teléfono, centrado en pantallas anchas. */
export function Sheet({ title, onClose, children, footer }: SheetProps) {
  const { t } = useTranslation();
  const { dialog, scroller } = useModal(onClose);
  const titleId = useId();

  return (
    <dialog
      {...dialog}
      aria-labelledby={titleId}
      className="sheet m-0 mt-auto w-full max-w-none rounded-t-2xl bg-surface p-0 text-text sm:m-auto sm:max-w-md sm:rounded-xl"
    >
      <div className="flex max-h-[85dvh] flex-col pb-[env(safe-area-inset-bottom)]">
        <header className="flex items-start justify-between gap-3 py-3 pr-2 pl-5">
          <h2 id={titleId} className="min-w-0 pt-2 font-display text-xl leading-tight font-bold break-words">
            {title}
          </h2>
          <IconButton label={t('common.close')} onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </header>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 px-5 pt-1 pb-5">{footer}</footer>}
      </div>
    </dialog>
  );
}

const ACTION = '-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 text-left hover:bg-raised';

interface SheetActionProps {
  icon: ReactNode;
  children: ReactNode;
  danger?: boolean;
  onClick: () => void;
}

export function SheetAction({ icon, children, danger = false, onClick }: SheetActionProps) {
  return (
    <button type="button" onClick={onClick} className={`${ACTION} ${danger ? 'text-danger' : ''}`}>
      {icon}
      {children}
    </button>
  );
}

/** La misma fila, cuando lleva a otra pantalla. */
export function SheetLink({ icon, children, ...link }: Omit<LinkProps, 'className'> & { icon: ReactNode }) {
  return (
    <Link {...link} className={ACTION}>
      {icon}
      {children}
    </Link>
  );
}

interface ConfirmSheetProps {
  title: string;
  body: string;
  confirmLabel: string;
  /** Cuando "Cancelar" se confundiría con la acción. */
  dismissLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmSheet({ title, body, confirmLabel, dismissLabel, onConfirm, onClose }: ConfirmSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {dismissLabel ?? t('common.cancel')}
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-muted">{body}</p>
    </Sheet>
  );
}
