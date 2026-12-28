import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { updateTrack } from '@/core/db';
import type { Track } from '@/domain/track';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/Field';
import { Sheet } from '@/ui/Sheet';
import { DanceSelect } from '../components/DanceSelect';

export function EditTrackSheet({ track, onClose }: { track: Track; onClose: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist);
  const [album, setAlbum] = useState(track.album);
  const [danceId, setDanceId] = useState(track.danceId);
  const [failed, setFailed] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailed(false);
    try {
      await updateTrack(track.id, { title: title.trim(), artist: artist.trim(), album: album.trim(), danceId });
      onClose();
    } catch {
      // Acá adentro: un aviso general quedaría tapado por el panel.
      setFailed(true);
    }
  };

  return (
    <Sheet
      title={t('track.edit')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={!title.trim()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void submit(event)} className="space-y-4">
        <TextField label={t('track.title')} value={title} required onChange={(event) => setTitle(event.target.value)} />
        <TextField label={t('track.artist')} value={artist} onChange={(event) => setArtist(event.target.value)} />
        <TextField label={t('track.album')} value={album} onChange={(event) => setAlbum(event.target.value)} />
        <DanceSelect label={t('track.dance')} value={danceId} onChange={setDanceId} />
        {failed && (
          <p role="alert" className="text-sm text-danger">
            {t('track.saveFailed')}
          </p>
        )}
      </form>
    </Sheet>
  );
}
