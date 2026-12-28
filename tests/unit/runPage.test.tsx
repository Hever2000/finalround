// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { db } from '@/core/db';
import { initI18n } from '@/core/i18n';
import { createRoutine, toggleDance } from '@/domain/routine';
import { useRoutineDraft } from '@/features/routine/draftStore';
import { RunPage } from '@/features/routine/pages/RunPage';
import { routine } from '@/features/routine/routine';
import { makeTrack } from '../helpers/tracks';

const samba = makeTrack({ id: 'samba', danceId: 'samba' });
const retry = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Intentar de nuevo' });

beforeEach(async () => {
  await initI18n('es');
  await db.tracks.clear();
  useRoutineDraft.setState({ plan: toggleDance(createRoutine(), 'samba', [samba]), savedId: null });
  routine.store.setState({ phase: 'failed', failure: { kind: 'missing', title: 'Tema' } });
});

afterEach(() => {
  cleanup();
  routine.dismiss();
  vi.restoreAllMocks();
});

it('tras una falla se puede reintentar, salvo que la rutina haya quedado sin canciones', async () => {
  const start = vi.spyOn(routine, 'start').mockImplementation(() => undefined);
  await db.tracks.add(samba);
  render(<RunPage />, { wrapper: MemoryRouter });
  await waitFor(() => expect(retry().disabled).toBe(false));
  fireEvent.click(retry());
  expect(start).toHaveBeenCalledTimes(1);

  await db.tracks.delete('samba');
  await waitFor(() => expect(retry().disabled).toBe(true));
});
