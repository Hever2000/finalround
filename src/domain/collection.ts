export type CollectionKind = 'folder' | 'playlist';

export interface Collection {
  id: string;
  kind: CollectionKind;
  name: string;
  /** Referencias ordenadas. Un tema aparece una sola vez por colección. */
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export function moveInArray<T>(list: readonly T[], from: number, to: number): T[] {
  const copy = [...list];
  if (from < 0 || from >= copy.length) return copy;
  const [item] = copy.splice(from, 1);
  copy.splice(Math.max(0, Math.min(to, copy.length)), 0, item!);
  return copy;
}
