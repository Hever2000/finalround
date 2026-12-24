import { createStore } from 'zustand/vanilla';
import { isIos, isStandalone } from './platform';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallMode =
  | 'installed'
  /** El navegador ofrece su propio diálogo. */
  | 'prompt'
  /** iOS: solo desde el menú Compartir. */
  | 'ios'
  /** Desde el menú del navegador, si lo permite. */
  | 'manual';

export const installStore = createStore<{ mode: InstallMode }>(() => ({ mode: 'manual' }));

let deferred: BeforeInstallPromptEvent | null = null;

/** Hay que llamarla temprano: el evento se dispara una sola vez. */
export function listenForInstall(): void {
  installStore.setState({ mode: isStandalone() ? 'installed' : isIos() ? 'ios' : 'manual' });
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    installStore.setState({ mode: 'prompt' });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installStore.setState({ mode: 'installed' });
  });
}

export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  // El evento no se puede reutilizar; Chrome emite otro si corresponde.
  installStore.setState({ mode: outcome === 'accepted' ? 'installed' : 'manual' });
}
