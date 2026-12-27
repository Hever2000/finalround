import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { editCollection } from '@/core/db';
import type { Collection } from '@/domain/collection';
import { useChosenImage, usePlaylistCover } from '@/features/artwork';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/Field';
import { PlaylistCover } from '@/ui/PlaylistCover';
import { Sheet } from '@/ui/Sheet';

export function EditPlaylistSheet({ playlist, onClose }: { playlist: Collection; onClose: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(playlist.name);
  const cover = useChosenImage({ image: null, url: usePlaylistCover(playlist.id) });
  const [changed, setChanged] = useState(false);
  const [failure, setFailure] = useState<'playlist.coverFailed' | 'track.saveFailed' | null>(null);
  const [saving, setSaving] = useState(false);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files?.length) return;
    const opened = await cover.choose(event);
    if (opened) setChanged(true);
    setFailure(opened ? null : 'playlist.coverFailed');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true);
    setFailure(null);
    try {
      await editCollection(playlist.id, { name, ...(changed && { image: cover.image }) });
      onClose();
    } catch {
      setFailure('track.saveFailed');
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={t('playlist.edit')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={saving || cover.opening || !name.trim()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event)} className="space-y-4">
        <div className="flex items-center gap-4">
          <PlaylistCover url={cover.url} className="size-24" />
          <div className="flex min-w-0 flex-col items-start gap-2">
            <Button variant="secondary" disabled={cover.opening || saving} onClick={() => input.current?.click()}>
              {t('playlist.chooseCover')}
            </Button>
            {cover.url && (
              <Button
                variant="plain"
                className="text-muted"
                onClick={() => {
                  cover.remove();
                  setChanged(true);
                  setFailure(null);
                }}
              >
                {t('playlist.removeCover')}
              </Button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            aria-label={t('playlist.chooseCover')}
            data-testid="playlist-cover"
            onChange={(event) => void choose(event)}
          />
        </div>
        <TextField label={t('collection.name')} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
        {failure && (
          <p role="alert" className="text-sm text-danger">
            {t(failure)}
          </p>
        )}
      </form>
    </Sheet>
  );
}
