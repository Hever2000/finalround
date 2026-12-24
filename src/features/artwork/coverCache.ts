import { getCovers, onCoversChanged } from '@/core/db';

export type CoverSize = 'thumb' | 'image';

interface Entry {
  trackId: string;
  size: CoverSize;
  url: string | null;
  listeners: Set<() => void>;
  expiry: ReturnType<typeof setTimeout> | null;
}

/** Al volver a una lista, sus tapas siguen listas y no parpadean. */
const KEEP_MS = 10_000;

const entries = new Map<string, Entry>();
const queued = new Set<Entry>();

const keyOf = (trackId: string, size: CoverSize) => `${size}:${trackId}`;

function setUrl(entry: Entry, blob: Blob | null): void {
  const previous = entry.url;
  if (!blob && !previous) return;
  entry.url = blob && URL.createObjectURL(blob);
  for (const listener of entry.listeners) listener();
  if (previous) URL.revokeObjectURL(previous);
}

/** Una lista entera entra en una sola lectura de la base. */
function enqueue(entry: Entry): void {
  if (queued.size === 0) queueMicrotask(() => void flush());
  queued.add(entry);
}

async function flush(): Promise<void> {
  const batch = [...queued];
  queued.clear();
  for (const size of ['thumb', 'image'] as const) {
    const group = batch.filter((entry) => entry.size === size);
    if (group.length === 0) continue;
    // Sin tapa se ve el logo del baile: un fallo acá no merece un aviso.
    const blobs = await getCovers(group.map(({ trackId }) => trackId), size).catch(() => []);
    for (const [index, entry] of group.entries()) {
      if (entries.get(keyOf(entry.trackId, size)) === entry) setUrl(entry, blobs[index] ?? null);
    }
  }
}

onCoversChanged((trackIds) => {
  for (const trackId of trackIds) {
    for (const size of ['thumb', 'image'] as const) {
      const entry = entries.get(keyOf(trackId, size));
      if (entry) enqueue(entry);
    }
  }
});

export const coverUrl = (trackId: string, size: CoverSize): string | null => entries.get(keyOf(trackId, size))?.url ?? null;

/** Mantiene la URL viva mientras alguien la muestre, y la revoca un rato después del último. */
export function watchCover(trackId: string, size: CoverSize, listener: () => void): () => void {
  const key = keyOf(trackId, size);
  let entry = entries.get(key);
  if (!entry) {
    entry = { trackId, size, url: null, listeners: new Set(), expiry: null };
    entries.set(key, entry);
    enqueue(entry);
  }
  if (entry.expiry) clearTimeout(entry.expiry);
  entry.expiry = null;
  entry.listeners.add(listener);
  const watched = entry;
  return () => {
    watched.listeners.delete(listener);
    if (watched.listeners.size > 0) return;
    if (watched.expiry) clearTimeout(watched.expiry);
    watched.expiry = setTimeout(() => {
      entries.delete(key);
      if (watched.url) URL.revokeObjectURL(watched.url);
    }, KEEP_MS);
  };
}
