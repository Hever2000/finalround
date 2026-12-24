import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { TextField } from './Field';
import { Sheet } from './Sheet';

interface NameSheetProps {
  title: string;
  submitLabel: string;
  initialName?: string;
  onSubmit: (name: string) => Promise<unknown>;
  onClose: () => void;
}

/** Sirve para crear y para cambiar el nombre. */
export function NameSheet({ title, submitLabel, initialName = '', onSubmit, onClose }: NameSheetProps) {
  const { t } = useTranslation();
  const formId = useId();
  const [name, setName] = useState(initialName);
  const [failed, setFailed] = useState(false);
  // Sin esto, un doble toque o un segundo Enter mientras se guarda crea dos iguales.
  const saving = useRef(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || saving.current) return;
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
          <Button type="submit" form={formId} disabled={!name.trim()}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event)}>
        <TextField label={t('collection.name')} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
        {failed && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {t('track.saveFailed')}
          </p>
        )}
      </form>
    </Sheet>
  );
}
