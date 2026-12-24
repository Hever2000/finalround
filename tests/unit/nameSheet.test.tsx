// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { initI18n } from '@/core/i18n';
import { NameSheet } from '@/ui/NameSheet';

beforeAll(async () => {
  await initI18n('es');
  // jsdom no implementa `matchMedia` ni los métodos de `<dialog>`.
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

afterEach(cleanup);

const submit = () => fireEvent.submit(document.querySelector('form')!);

function open(onSubmit: (name: string) => Promise<unknown>) {
  const onClose = vi.fn();
  render(<NameSheet title="Guardar" submitLabel="Guardar" initialName="Copa" onSubmit={onSubmit} onClose={onClose} />);
  return onClose;
}

test('enviar dos veces mientras se guarda crea una sola', async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const onSubmit = vi.fn(() => promise);
  const onClose = open(onSubmit);
  submit();
  submit();
  expect(onSubmit).toHaveBeenCalledTimes(1);
  await act(async () => resolve());
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('si falla el guardado, se puede volver a intentar', async () => {
  const onSubmit = vi.fn<(name: string) => Promise<void>>().mockRejectedValueOnce(new Error()).mockResolvedValueOnce();
  const onClose = open(onSubmit);
  submit();
  await screen.findByRole('alert');
  expect(onClose).not.toHaveBeenCalled();
  await act(async () => submit());
  expect(onSubmit).toHaveBeenCalledTimes(2);
  expect(onClose).toHaveBeenCalledTimes(1);
});
