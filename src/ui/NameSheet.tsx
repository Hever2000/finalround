import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { TextField } from './Field';
import { Sheet } from './Sheet';
import { showToast } from './toast';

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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      await onSubmit(name.trim());
      onClose();
    } catch {
      showToast(t('track.saveFailed'));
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
      </form>
    </Sheet>
  );
}
