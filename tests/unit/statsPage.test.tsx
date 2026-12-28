// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { initI18n } from '@/core/i18n';
import { StatsPage } from '@/features/stats/StatsPage';

const comeBackOn = (year: number, month: number, day: number) =>
  act(async () => {
    vi.setSystemTime(new Date(year, month - 1, day, 9));
    document.dispatchEvent(new Event('visibilitychange'));
  });
const today = () => document.querySelector('[aria-current="date"]');
const selected = () => document.querySelector('[aria-pressed="true"]');

beforeEach(async () => {
  await initI18n('es');
  // Solo la fecha: la base usa los temporizadores.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 22) });
  render(<StatsPage />, { wrapper: MemoryRouter });
  await screen.findByRole('heading', { name: /diciembre de 2026/i });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('al volver a la app otro día, hoy es el nuevo y queda elegido', async () => {
  expect(today()?.textContent).toBe('30');
  await comeBackOn(2026, 12, 31);
  expect(today()?.textContent).toBe('31');
  expect(selected()).toBe(today());
  // También si cambió el mes.
  await comeBackOn(2027, 1, 1);
  expect(screen.getByRole('heading', { name: /enero de 2027/i })).toBeTruthy();
  expect(today()?.textContent).toBe('1');
  expect(selected()).toBe(today());
});

test('el día que eligió la persona no cambia al volver', async () => {
  fireEvent.click(screen.getByRole('button', { name: /15 de diciembre/ }));
  await comeBackOn(2026, 12, 31);
  expect(today()?.textContent).toBe('31');
  expect(selected()?.textContent).toBe('15');
});
