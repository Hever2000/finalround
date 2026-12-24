import { clearRenderParts } from '../db';

const LOCK = 'finalround-render';

/**
 * Marca que hay un render en uso, para que otra pestaña no lo tome por
 * abandonado. El navegador libera el candado solo si la app se cierra.
 */
export async function holdRenderLock(): Promise<() => void> {
  const locks = globalThis.navigator?.locks;
  if (!locks) return () => undefined;
  return new Promise((granted, failed) => {
    locks
      .request(LOCK, { mode: 'shared' }, () => new Promise<void>((release) => granted(release)))
      .catch(failed);
  });
}

/** Borra los tramos que dejó una simulación interrumpida por un cierre. */
export async function clearAbandonedRenders(): Promise<void> {
  const locks = globalThis.navigator?.locks;
  if (!locks) return clearRenderParts();
  await locks.request(LOCK, { ifAvailable: true }, async (lock) => {
    if (lock) await clearRenderParts();
  });
}
