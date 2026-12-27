// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { StrictMode, type ChangeEvent } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { squareImage } from '@/core/covers';
import { useChosenImage } from '@/features/artwork';

vi.mock('@/core/covers', async (original) => ({ ...(await original<object>()), squareImage: vi.fn() }));

const live = new Set<string>();
let next = 0;

beforeEach(() => {
  live.clear();
  URL.createObjectURL = vi.fn(() => {
    const url = `blob:${(next += 1)}`;
    live.add(url);
    return url;
  });
  URL.revokeObjectURL = vi.fn((url: string) => void live.delete(url));
});
afterEach(cleanup);

const picked = () => ({ target: { files: [new File(['i'], 'foto.png')], value: 'foto.png' } }) as unknown as ChangeEvent<HTMLInputElement>;
// StrictMode monta, desmonta y vuelve a montar.
const open = () => renderHook(() => useChosenImage({ image: null, url: null }), { wrapper: StrictMode });

it('la vista previa se ve mientras el panel está abierto y se libera al cerrarlo', async () => {
  vi.mocked(squareImage).mockResolvedValue(new Blob(['cuadrada']));
  const { result, unmount } = open();
  await act(async () => void (await result.current.choose(picked())));
  expect([...live]).toEqual([result.current.url]);
  unmount();
  expect(live.size).toBe(0);
});

it('cerrar el panel mientras se lee la imagen no deja nada sin liberar', async () => {
  let finish!: (image: Blob) => void;
  vi.mocked(squareImage).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { result, unmount } = open();
  let choosing: Promise<boolean>;
  act(() => { choosing = result.current.choose(picked()); });
  unmount();
  finish(new Blob(['cuadrada']));
  expect(await choosing!).toBe(true);
  expect(live.size).toBe(0);
});
