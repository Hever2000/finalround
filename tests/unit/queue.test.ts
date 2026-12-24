import { describe, expect, it } from 'vitest';
import {
  EMPTY_QUEUE, appendItems, clearQueue, currentItem, insertNext, moveItem, nextIndex, previousIndex, removeItems,
  replaceItems, setShuffle, type QueueState,
} from '@/domain/queue';

const item = (id: string) => ({ id, trackId: `t-${id}` });
const queueOf = (ids: string, index = 0, extra: Partial<QueueState> = {}): QueueState => ({
  ...replaceItems(EMPTY_QUEUE, [...ids].map(item), index),
  ...extra,
});
const order = (queue: QueueState) => queue.items.map(({ id }) => id).join('');

describe('avance', () => {
  it('termina al final sin repetición', () => {
    expect(nextIndex(queueOf('abc', 1), 'ended')).toBe(2);
    expect(nextIndex(queueOf('abc', 2), 'ended')).toBe(-1);
    expect(nextIndex(EMPTY_QUEUE, 'ended')).toBe(-1);
  });
  it('repetir todo vuelve al principio y retrocede al final', () => {
    const queue = queueOf('abc', 2, { repeat: 'all' });
    expect(nextIndex(queue, 'ended')).toBe(0);
    expect(previousIndex({ ...queue, index: 0 })).toBe(2);
  });
  it('repetir una solo retiene cuando el tema termina', () => {
    const queue = queueOf('abc', 1, { repeat: 'one' });
    expect(nextIndex(queue, 'ended')).toBe(1);
    expect(nextIndex(queue, 'skip')).toBe(2);
  });
});

describe('edición', () => {
  it('inserta después del actual o al final', () => {
    expect(order(insertNext(queueOf('abc', 1), [item('x')]))).toBe('abxc');
    expect(order(appendItems(queueOf('abc', 1), [item('x')]))).toBe('abcx');
    expect(currentItem(appendItems(EMPTY_QUEUE, [item('x')]))?.id).toBe('x');
  });
  it('mover conserva el tema actual', () => {
    const moved = moveItem(queueOf('abcd', 1), 1, 3);
    expect(order(moved)).toBe('acdb');
    expect(currentItem(moved)?.id).toBe('b');
    expect(currentItem(moveItem(queueOf('abcd', 1), 3, 0))?.id).toBe('b');
  });
  it('quitar elementos conserva el actual, o pasa al siguiente si era él', () => {
    expect(currentItem(removeItems(queueOf('abc', 2), ({ id }) => id === 'a'))?.id).toBe('c');
    expect(currentItem(removeItems(queueOf('abc', 1), ({ id }) => id === 'b'))?.id).toBe('c');
    expect(currentItem(removeItems(queueOf('abc', 2), ({ id }) => id === 'c'))?.id).toBe('b');
    expect(removeItems(queueOf('a'), () => true).index).toBe(-1);
  });
  it('vaciar conserva la repetición', () => {
    expect(clearQueue(queueOf('abc', 1, { repeat: 'all' }))).toEqual({ ...EMPTY_QUEUE, repeat: 'all' });
  });
});

describe('mezcla', () => {
  it('pone primero el actual, no pierde temas y se puede deshacer', () => {
    const shuffled = setShuffle(queueOf('abcde', 2), true, () => 0);
    expect(shuffled.index).toBe(0);
    expect(currentItem(shuffled)?.id).toBe('c');
    expect([...order(shuffled)].toSorted().join('')).toBe('abcde');
    const withExtra = appendItems(shuffled, [item('x')]);
    const restored = setShuffle(withExtra, false);
    expect(order(restored)).toBe('abcdex');
    expect(currentItem(restored)?.id).toBe('c');
  });
});
