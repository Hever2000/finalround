import { createStore } from 'zustand/vanilla';
import { createId } from '../id';
import { isIos, isStandalone } from '../pwa/platform';

/** Solo la app publicada: ni desarrollo, ni pruebas, ni copias en otra dirección. */
const HOSTNAME = 'finalround.pages.dev';

/**
 * En localStorage y no en la base: la copia de seguridad lleva los datos de la
 * base, y restaurarla en otro teléfono haría que dos instalaciones cuenten como una.
 */
const KEY = 'finalround.usage';

/** Un envío colgado no puede frenar los siguientes. */
const TIMEOUT_MS = 10_000;

interface UsageState {
  /** El aviso ya se mostró. Antes de eso no se envía nada. */
  noticed: boolean;
  enabled: boolean;
  /** Número al azar de esta instalación. No existe si está apagado. */
  id?: string;
  /** Lo último que se envió. El día es UTC, como en el servidor. */
  sent?: { day: string; installed: boolean };
}

/** `available`: se puede contar en esta dirección y con este navegador. */
export const usageStore = createStore<{ available: boolean; enabled: boolean; noticePending: boolean }>(() => ({
  available: false,
  enabled: true,
  noticePending: false,
}));

/** Se lee en cada operación: otra pestaña puede haberlo cambiado. */
function read(): UsageState {
  try {
    const state = JSON.parse(localStorage.getItem(KEY) ?? 'null') as UsageState | null;
    if (typeof state?.noticed === 'boolean' && typeof state.enabled === 'boolean') return state;
  } catch {
    // Dañado o sin acceso: como si fuera nuevo.
  }
  return { noticed: false, enabled: true };
}

function write(state: UsageState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** El número con un envío en curso. */
let sending: string | null = null;

async function report(): Promise<void> {
  const state = read();
  if (!usageStore.getState().available || !state.noticed || !state.enabled) return;
  const { id = createId(), sent } = state;
  const day = new Date().toISOString().slice(0, 10);
  const installed = isStandalone();
  const alreadySent = sent?.day === day && (sent.installed || !installed);
  // Sin poder guardar el número, cada envío contaría como una instalación nueva.
  if (alreadySent || sending === id || !write({ ...state, id })) return;

  sending = id;
  const saved = await post({ id, installed, platform: platform(), version: __APP_VERSION__ });
  if (sending === id) sending = null;
  // Si mientras tanto se apagó, el número viejo no tiene que volver.
  const current = read();
  if (saved && current.id === id) write({ ...current, sent: { day, installed } });
}

function platform(): 'ios' | 'android' | 'other' {
  if (isIos()) return 'ios';
  return /Android/.test(navigator.userAgent) ? 'android' : 'other';
}

/** Solo 204 es del contador: otra respuesta puede venir de una red con portal de acceso. */
async function post(body: object): Promise<boolean> {
  try {
    const response = await fetch('/api/usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.status === 204;
  } catch {
    return false;
  }
}

export function startUsage(): void {
  const state = read();
  if (location.hostname !== HOSTNAME || !write(state)) return;
  usageStore.setState({ available: true, enabled: state.enabled, noticePending: !state.noticed });
  void report();
  // La app instalada puede quedar abierta varios días.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void report();
  });
}

/** Queda a la vista hasta `closeUsageNotice`, pero ya no vuelve a aparecer. */
export function usageNoticeShown(): void {
  if (!usageStore.getState().available) return;
  write({ ...read(), noticed: true });
  void report();
}

export function closeUsageNotice(): void {
  usageStore.setState({ noticePending: false });
}

/** Al apagarlo se borra el número. Al encenderlo se crea otro. */
export function setUsageEnabled(enabled: boolean): void {
  if (!usageStore.getState().available) return;
  write({ noticed: true, enabled });
  usageStore.setState({ enabled, noticePending: false });
  void report();
}
