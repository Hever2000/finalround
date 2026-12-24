import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/core/db';
import { currentItem, type QueueItem } from '@/domain/queue';
import type { Track } from '@/domain/track';
import { usePlayer } from './player';

export function useCurrentTrack(): Track | null {
  const trackId = usePlayer((state) => currentItem(state.queue)?.trackId);
  return useLiveQuery(async () => (trackId ? ((await db.tracks.get(trackId)) ?? null) : null), [trackId], null);
}

export interface QueueEntry extends QueueItem {
  track: Track | null;
}

export function useQueueEntries(): QueueEntry[] {
  const items = usePlayer((state) => state.queue.items);
  const tracks = useLiveQuery(async () => {
    const rows = await db.tracks.bulkGet([...new Set(items.map((item) => item.trackId))]);
    return new Map(rows.flatMap((track) => (track ? [[track.id, track] as const] : [])));
  }, [items]);
  return items.map((item) => ({ ...item, track: tracks?.get(item.trackId) ?? null }));
}
