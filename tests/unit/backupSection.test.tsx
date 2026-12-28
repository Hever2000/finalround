// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { initI18n } from '@/core/i18n';
import { useBackupStore } from '@/features/settings/backupStore';
import { BackupSection } from '@/features/settings/components/BackupSection';

const showReady = (skipped: string[]) => {
  useBackupStore.setState({ state: { step: 'ready', files: [new File(['x'], 'copia.zip')], skipped, saved: new Set() } });
  render(<BackupSection />);
};

beforeEach(() => initI18n('es'));
afterEach(cleanup);

test('la copia lista nombra las canciones que quedaron afuera y se puede guardar igual', () => {
  showReady(['Vals roto', 'Vals roto']);
  const notice = screen.getByRole('alert');
  expect(notice.textContent).toContain('2 canciones no se pudieron leer');
  expect(within(notice).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Vals roto', 'Vals roto']);
  expect(screen.getByRole('button', { name: 'Guardar archivo' })).toBeTruthy();
});

test('una copia completa no muestra ningún aviso', () => {
  showReady([]);
  expect(screen.queryByRole('alert')).toBeNull();
});
