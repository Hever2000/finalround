// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { initI18n } from '@/core/i18n';
import { EMPTY_QUEUE } from '@/domain/queue';
import { SeekBar } from '@/features/player/components/SeekBar';
import { player } from '@/features/player/player';

const queue = { ...EMPTY_QUEUE, items: [{ id: 'q1', trackId: 'a' }, { id: 'q2', trackId: 'b' }], index: 0 };

beforeAll(() => initI18n('es'));

beforeEach(() => {
  vi.spyOn(player, 'seek').mockReturnValue();
  player.store.setState({ queue, currentTime: 170, duration: 180 });
  render(<SeekBar />);
});

afterEach(cleanup);

const bar = () => screen.getByRole<HTMLInputElement>('slider');
const dragTo = (value: number) => fireEvent.change(bar(), { target: { value: String(value) } });
/** Termina el tema y arranca el siguiente, más corto. */
const startNext = () => act(() => player.store.setState({ queue: { ...queue, index: 1 }, currentTime: 0, duration: 120 }));

test('busca una sola vez, al soltar', () => {
  fireEvent.pointerDown(bar());
  dragTo(60);
  dragTo(50);
  expect(player.seek).not.toHaveBeenCalled();
  fireEvent.pointerUp(bar());
  fireEvent.blur(bar());
  expect(player.seek).toHaveBeenCalledExactlyOnceWith(50);
});

test('si el tema cambia durante el arrastre, al soltar no salta en el nuevo', () => {
  fireEvent.pointerDown(bar());
  dragTo(175);
  startNext();
  expect(bar().value).toBe('0');
  // El dedo todavía se mueve un poco antes de soltar.
  dragTo(110);
  fireEvent.pointerUp(bar());
  expect(player.seek).not.toHaveBeenCalled();
});

test('un arrastre que el sistema cortó no invalida el siguiente', () => {
  fireEvent.pointerDown(bar());
  dragTo(175);
  startNext();
  fireEvent.pointerDown(bar());
  dragTo(30);
  fireEvent.pointerUp(bar());
  expect(player.seek).toHaveBeenCalledExactlyOnceWith(30);
});
