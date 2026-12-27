import { moveInArray } from './collection';

export type RepeatMode = 'off' | 'one' | 'all';

export interface QueueItem {
  /** Propio de la cola: el mismo tema puede estar dos veces. */
  id: string;
  trackId: string;
  /** Playlist propia desde la que se agregó. Sin ella: un baile, la búsqueda u otra lista. */
  playlistId?: string;
}

/** Si lo ya cargado para uno sirve para el otro. La misma canción desde otra playlist suma en otro lado. */
export const isSameSong = (a: Omit<QueueItem, 'id'>, b: Omit<QueueItem, 'id'>): boolean =>
  a.trackId === b.trackId && a.playlistId === b.playlistId;

export interface QueueState {
  items: readonly QueueItem[];
  /** Posición del tema actual; -1 si la cola está vacía. */
  index: number;
  repeat: RepeatMode;
  shuffle: boolean;
  /** Orden previo a mezclar (ids de QueueItem), para poder deshacerlo. */
  originalOrder: readonly string[] | null;
}

export type AdvanceReason =
  /** Terminó el tema: respeta "repetir una". */
  | 'ended'
  /** Lo pidió la persona o el tema falló: "repetir una" no retiene. */
  | 'skip';

export const EMPTY_QUEUE: QueueState = {
  items: [],
  index: -1,
  repeat: 'off',
  shuffle: false,
  originalOrder: null,
};

export function currentItem(queue: QueueState): QueueItem | null {
  return queue.items[queue.index] ?? null;
}

/** Índice que sigue, o -1 si la reproducción debe terminar. */
export function nextIndex(queue: QueueState, reason: AdvanceReason): number {
  if (queue.items.length === 0) return -1;
  if (reason === 'ended' && queue.repeat === 'one') return queue.index;
  if (queue.index + 1 < queue.items.length) return queue.index + 1;
  return queue.repeat === 'all' ? 0 : -1;
}

export function previousIndex(queue: QueueState): number {
  if (queue.items.length === 0) return -1;
  if (queue.index > 0) return queue.index - 1;
  return queue.repeat === 'all' ? queue.items.length - 1 : -1;
}

export function goTo(queue: QueueState, index: number): QueueState {
  return index >= 0 && index < queue.items.length ? { ...queue, index } : queue;
}

export function replaceItems(queue: QueueState, items: readonly QueueItem[], startIndex: number): QueueState {
  return {
    ...queue,
    items,
    index: items.length === 0 ? -1 : Math.max(0, Math.min(startIndex, items.length - 1)),
    originalOrder: null,
    shuffle: false,
  };
}

export function appendItems(queue: QueueState, items: readonly QueueItem[]): QueueState {
  return insertAt(queue, items, queue.items.length);
}

export function insertNext(queue: QueueState, items: readonly QueueItem[]): QueueState {
  return insertAt(queue, items, queue.index + 1);
}

function insertAt(queue: QueueState, items: readonly QueueItem[], at: number): QueueState {
  if (items.length === 0) return queue;
  return {
    ...queue,
    items: [...queue.items.slice(0, at), ...items, ...queue.items.slice(at)],
    index: queue.index === -1 ? 0 : queue.index,
    originalOrder: queue.originalOrder && [...queue.originalOrder, ...items.map((item) => item.id)],
  };
}

export function moveItem(queue: QueueState, from: number, to: number): QueueState {
  const currentId = currentItem(queue)?.id;
  const items = moveInArray(queue.items, from, to);
  return { ...queue, items, index: items.findIndex((item) => item.id === currentId) };
}

/**
 * Quita elementos. Si se va el actual, queda como actual el siguiente que
 * sobreviva; si no hay, el último.
 */
export function removeItems(queue: QueueState, shouldRemove: (item: QueueItem) => boolean): QueueState {
  const items = queue.items.filter((item) => !shouldRemove(item));
  if (items.length === queue.items.length) return queue;
  const survivorsBefore = queue.items.slice(0, queue.index).filter((item) => !shouldRemove(item)).length;
  const kept = new Set(items.map((item) => item.id));
  return {
    ...queue,
    items,
    index: items.length === 0 ? -1 : Math.min(survivorsBefore, items.length - 1),
    originalOrder: queue.originalOrder?.filter((id) => kept.has(id)) ?? null,
  };
}

export function clearQueue(queue: QueueState): QueueState {
  return { ...EMPTY_QUEUE, repeat: queue.repeat };
}

export function cycleRepeat(mode: RepeatMode): RepeatMode {
  return mode === 'off' ? 'all' : mode === 'all' ? 'one' : 'off';
}

export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/** Al mezclar, el tema actual pasa a ser el primero y sigue sonando. */
export function setShuffle(queue: QueueState, on: boolean, random: () => number = Math.random): QueueState {
  if (on === queue.shuffle) return queue;
  const current = currentItem(queue);
  if (on) {
    const rest = queue.items.filter((item) => item !== current);
    const items = current ? [current, ...shuffled(rest, random)] : [];
    return {
      ...queue,
      shuffle: true,
      items,
      index: current ? 0 : -1,
      originalOrder: queue.items.map((item) => item.id),
    };
  }
  const rank = new Map((queue.originalOrder ?? []).map((id, position) => [id, position]));
  const position = (item: QueueItem) => rank.get(item.id) ?? Number.MAX_SAFE_INTEGER;
  const items = queue.items.toSorted((a, b) => position(a) - position(b));
  return {
    ...queue,
    shuffle: false,
    items,
    index: items.findIndex((item) => item.id === current?.id),
    originalOrder: null,
  };
}
