// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import { changeLanguage, initI18n } from '@/core/i18n';
import { DanceIndex } from '@/features/library/components/DanceIndex';
import { makeTrack } from '../helpers/tracks';

afterEach(cleanup);

it('lista los diez bailes con su conteo y en el idioma elegido', async () => {
  await initI18n('es');
  const tracks = [makeTrack({ id: '1', danceId: 'slowWaltz' }), makeTrack({ id: '2', danceId: 'slowWaltz' })];
  const view = render(<DanceIndex tracks={tracks} />, { wrapper: MemoryRouter });
  expect(screen.getAllByRole('link')).toHaveLength(10);
  expect(screen.getByRole('link', { name: 'Vals Inglés 2' }).getAttribute('href')).toBe('/library/dance/slowWaltz');
  view.unmount();

  await changeLanguage('ru');
  render(<DanceIndex tracks={tracks} />, { wrapper: MemoryRouter });
  expect(screen.getByRole('link', { name: 'Медленный вальс 2' })).toBeTruthy();
  expect(document.documentElement.lang).toBe('ru');
});
