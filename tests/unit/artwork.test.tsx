// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { addTrack, db, saveCover } from '@/core/db';
import { Artwork } from '@/features/artwork';
import { makeTrack } from '../helpers/tracks';

const live = new Set<string>();
let next = 0;

beforeEach(async () => {
  live.clear();
  URL.createObjectURL = vi.fn(() => {
    const url = `blob:${(next += 1)}`;
    live.add(url);
    return url;
  });
  URL.revokeObjectURL = vi.fn((url: string) => void live.delete(url));
  await Promise.all(db.tables.map((table) => table.clear()));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const srcOf = (container: HTMLElement) => container.querySelector('img')!.getAttribute('src');
const image = () => ({ image: new Blob(['i']), thumb: new Blob(['t']) });

it('sin tapa muestra el logo del baile, y cambia con él', () => {
  const view = render(<Artwork track={makeTrack({ id: 'sin', danceId: 'samba' })} />);
  expect(srcOf(view.container)).toBe('/logos/samba.svg');
  view.rerender(<Artwork track={makeTrack({ id: 'sin', danceId: 'rumba' })} />);
  expect(srcOf(view.container)).toBe('/logos/rumba.svg');
  view.rerender(<Artwork track={null} />);
  expect(srcOf(view.container)).toBe('/logos/song.svg');
});

it('la tapa que se encuentra después aparece sola, y vuelve al logo si no se puede mostrar', async () => {
  const track = makeTrack({ id: 'con', danceId: 'jive' });
  await addTrack(track, new Blob(['audio']), null);
  const view = render(<Artwork track={track} />);
  await act(() => saveCover('con', image()));
  await waitFor(() => expect(srcOf(view.container)).toMatch(/^blob:/));
  act(() => void view.container.querySelector('img')!.dispatchEvent(new Event('error')));
  expect(srcOf(view.container)).toBe('/logos/jive.svg');
});

it('dos vistas comparten la URL, y se revoca un rato después de la última', async () => {
  const track = makeTrack({ id: 'dos' });
  await addTrack(track, new Blob(['audio']), null);
  await saveCover('dos', image());
  const first = render(<Artwork track={track} />);
  const second = render(<Artwork track={track} />);
  await waitFor(() => expect(srcOf(second.container)).toMatch(/^blob:/));
  expect(live.size).toBe(1);
  vi.useFakeTimers();
  first.unmount();
  vi.advanceTimersByTime(60_000);
  expect(live.size).toBe(1);
  second.unmount();
  expect(live.size).toBe(1);
  vi.advanceTimersByTime(60_000);
  expect(live.size).toBe(0);
});
