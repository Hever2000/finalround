import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteTracks, removeFromCollection, setFavorite } from '@/core/db';
import { savedDanceBpm } from '@/domain/tempo';
import type { Track } from '@/domain/track';
import { player } from '@/features/player';
import { EditIcon, FolderIcon, HeartFilledIcon, HeartIcon, MinusIcon, PlaylistIcon, QueueIcon, TrashIcon } from '@/ui/icons';
import { ConfirmSheet, Sheet, SheetAction } from '@/ui/Sheet';
import { showToast } from '@/ui/toast';
import { AddToCollectionSheet } from './AddToCollectionSheet';
import { EditTrackSheet } from './EditTrackSheet';

interface TrackActionsProps {
  track: Track;
  collectionId?: string;
  onClose: () => void;
}

export function TrackActions({ track, collectionId, onClose }: TrackActionsProps) {
  const { t } = useTranslation();
  const [view, setView] = useState<'menu' | 'edit' | 'collect' | 'delete'>('menu');

  const run = (action: () => unknown, message?: string) => async () => {
    try {
      await action();
      if (message) showToast(message);
    } catch {
      showToast(t('track.saveFailed'));
    }
    onClose();
  };

  if (view === 'edit') return <EditTrackSheet track={track} onClose={onClose} />;
  if (view === 'collect') return <AddToCollectionSheet trackIds={[track.id]} onClose={() => onClose()} />;
  if (view === 'delete') {
    return (
      <ConfirmSheet
        title={t('track.deleteTitle', { title: track.title })}
        body={t('track.deleteBody')}
        confirmLabel={t('common.delete')}
        onConfirm={() => void run(() => deleteTracks([track.id]), t('track.deleted'))()}
        onClose={onClose}
      />
    );
  }
  return (
    <Sheet title={track.title} onClose={onClose}>
      {track.bpm !== null && (
        <p className="-mt-2 mb-2 text-sm text-muted">
          {t('units.bpm', { value: savedDanceBpm(track) })}
        </p>
      )}
      <SheetAction icon={<PlaylistIcon />} onClick={() => void run(() => player.playNext([track.id], collectionId), t('track.queuedNext'))()}>
        {t('track.playNext')}
      </SheetAction>
      <SheetAction icon={<QueueIcon />} onClick={() => void run(() => player.addToQueue([track.id], collectionId), t('track.queuedLast'))()}>
        {t('track.addToQueue')}
      </SheetAction>
      <SheetAction
        icon={track.favorite ? <HeartFilledIcon /> : <HeartIcon />}
        onClick={() => void run(() => setFavorite(track.id, !track.favorite))()}
      >
        {t(track.favorite ? 'track.unfavorite' : 'track.favorite')}
      </SheetAction>
      <SheetAction icon={<FolderIcon />} onClick={() => setView('collect')}>
        {t('track.addToCollection')}
      </SheetAction>
      {collectionId && (
        <SheetAction icon={<MinusIcon />} onClick={() => void run(() => removeFromCollection(collectionId, track.id))()}>
          {t('track.removeFromCollection')}
        </SheetAction>
      )}
      <SheetAction icon={<EditIcon />} onClick={() => setView('edit')}>
        {t('track.edit')}
      </SheetAction>
      <SheetAction danger icon={<TrashIcon />} onClick={() => setView('delete')}>
        {t('track.delete')}
      </SheetAction>
    </Sheet>
  );
}
