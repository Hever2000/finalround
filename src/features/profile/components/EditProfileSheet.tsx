import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useChosenImage } from '@/features/artwork';
import { Button } from '@/ui/Button';
import { TextAreaField, TextField } from '@/ui/Field';
import { Sheet } from '@/ui/Sheet';
import { updateProfile, useProfile } from '../profileStore';
import { ProfileAvatar } from './ProfileAvatar';

const NAME_MAX = 40;
const DESCRIPTION_MAX = 160;

/** En una pantalla baja, el aviso quedaría debajo de los botones. */
const reveal = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'nearest' });

export function EditProfileSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [saved] = useState(useProfile.getState);
  const [name, setName] = useState(saved.name);
  const [description, setDescription] = useState(saved.description);
  const picture = useChosenImage({ image: saved.photo, url: saved.photoUrl });
  // Acá adentro: un aviso general quedaría tapado por el panel.
  const [failure, setFailure] = useState<'photoInvalid' | 'saveFailed' | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = saving || picture.opening;

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) setFailure((await picture.choose(event)) ? null : 'photoInvalid');
  };

  const remove = () => {
    picture.remove();
    setFailure(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFailure(null);
    try {
      await updateProfile({ name, description, photo: picture.image });
      onClose();
    } catch {
      setFailure('saveFailed');
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={t('profile.edit')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={busy}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event)} className="space-y-4">
        <div className="flex items-center gap-4">
          <ProfileAvatar url={picture.url} className="size-24" />
          <div className="flex min-w-0 flex-col items-start gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
              {t('profile.choosePhoto')}
            </Button>
            {picture.image && (
              <Button variant="plain" className="text-muted" onClick={remove}>
                {t('profile.removePhoto')}
              </Button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            aria-label={t('profile.choosePhoto')}
            data-testid="profile-photo"
            onChange={(event) => void choose(event)}
          />
        </div>
        <TextField label={t('profile.name')} value={name} maxLength={NAME_MAX} onChange={(event) => setName(event.target.value)} />
        <TextAreaField
          label={t('profile.description')}
          value={description}
          maxLength={DESCRIPTION_MAX}
          onChange={(event) => setDescription(event.target.value)}
        />
        {failure && (
          <p ref={reveal} role="alert" className="text-sm text-danger">
            {t(`profile.${failure}`)}
          </p>
        )}
      </form>
    </Sheet>
  );
}
