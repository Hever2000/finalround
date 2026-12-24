import { Workbox } from 'workbox-window';
import { createStore } from 'zustand/vanilla';

/** `ready`: hay una versión nueva esperando a que la persona la acepte. */
export const updateStore = createStore<{ ready: boolean }>(() => ({ ready: false }));

let workbox: Workbox | null = null;
let accepted = false;

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  workbox = new Workbox('/sw.js', { scope: '/' });
  workbox.addEventListener('waiting', () => updateStore.setState({ ready: true }));
  // `isUpdate` de Workbox es falso durante toda la primera visita, así que se
  // recuerda acá si la página ya tenía un service worker.
  let controlled = Boolean(navigator.serviceWorker.controller);
  workbox.addEventListener('controlling', () => {
    // Si la actualización se aceptó en otra pestaña, acá solo se avisa:
    // recargar podría cortar la música.
    if (accepted) window.location.reload();
    else if (controlled) updateStore.setState({ ready: true });
    controlled = true;
  });
  void workbox.register().then(watchUpdates).catch(() => undefined);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) void workbox?.update().catch(() => undefined);
  });
}

/**
 * Workbox deja de escuchar después de la primera actualización que encuentra. Si
 * esa instalación falla, el reintento que sí funciona pasaría sin aviso.
 */
function watchUpdates(registration: ServiceWorkerRegistration | undefined): void {
  registration?.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) updateStore.setState({ ready: true });
    });
  });
}

/** Recarga la app. Quien la llame debe verificar antes que no haya audio. */
export async function applyUpdate(): Promise<void> {
  accepted = true;
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration?.waiting) workbox?.messageSkipWaiting();
  else window.location.reload();
}
