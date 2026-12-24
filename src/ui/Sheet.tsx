import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, IconButton } from './Button';
import { CloseIcon } from './icons';
import { playSheetExit } from './sheetExit';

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
  const ref = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Antes de que React quite el panel: así `close()` puede devolver el foco.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const content = scroller.current;
    if (!dialog || !content) return;
    // `<dialog>` nativo: atrapa el foco y lo devuelve al cerrar.
    if (!dialog.open) dialog.showModal();
    return () => {
      const { scrollTop } = content;
      dialog.close();
      playSheetExit(dialog, content, scrollTop);
    };
  }, []);

  return (
    // El clic en el fondo es un atajo del puntero; con teclado se cierra con Escape.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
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

interface SheetActionProps {
  icon: ReactNode;
  children: ReactNode;
  danger?: boolean;
  onClick: () => void;
}

export function SheetAction({ icon, children, danger = false, onClick }: SheetActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 text-left hover:bg-raised ${danger ? 'text-danger' : ''}`}
    >
      {icon}
      {children}
    </button>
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
