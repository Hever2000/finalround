import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { TextField } from './Field';
import { Sheet } from './Sheet';

interface NameSheetProps {
  title: string;
  submitLabel: string;
  initialName?: string;
  /** Otros campos, debajo del nombre. */
  children?: ReactNode;
  /** Falta completar alguno de ellos. */
  incomplete?: boolean;
  onSubmit: (name: string) => Promise<unknown>;
  onClose: () => void;
}

/** Sirve para crear y para cambiar el nombre. */
export function NameSheet({ title, submitLabel, initialName = '', children, incomplete = false, onSubmit, onClose }: NameSheetProps) {
  const { t } = useTranslation();
  const formId = useId();
  const [name, setName] = useState(initialName);
  const [failed, setFailed] = useState(false);
  // Sin esto, un doble toque o un segundo Enter mientras se guarda crea dos iguales.
  const saving = useRef(false);

  const blocked = !name.trim() || incomplete;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (blocked || saving.current) return;
    saving.current = true;
    setFailed(false);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch {
      // Acá adentro: un aviso general quedaría tapado por el panel.
      setFailed(true);
    } finally {
      saving.current = false;
    }
  };

  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={blocked}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event)} className="space-y-4">
        <TextField label={t('collection.name')} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
        {children}
        {failed && (
          <p role="alert" className="text-sm text-danger">
            {t('track.saveFailed')}
          </p>
        )}
      </form>
    </Sheet>
  );
}
