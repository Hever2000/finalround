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

/** Volver después de esto es otra entrada. */
const AWAY_MS = 30 * 60_000;

/** Al volver, el audio puede tardar un momento en avisar que siguió sonando. */
const SETTLE_MS = 2_000;

/** Cada cuánta música se guarda. También al ocultarse la app. */
const SAVE_EVERY_SEC = 15;

/** Los días que esperan conexión. El servidor no acepta más viejos. */
const MAX_AGE_DAYS = 14;
const DAY_MS = 86_400_000;

/** Lo que se cuenta, además de `opens` y la música. El servidor ignora los nombres que no conoce. */
export const USE_NAMES = [
  'music', 'final', 'routine', 'routineDone', 'speed',
  'import', 'organize', 'favorite', 'folder', 'playlist', 'home',
  'bpmFile', 'bpmMic', 'bpmTap', 'routineSaved', 'finalSaved', 'backup', 'restore', 'profile',
] as const;
export type UseName = (typeof USE_NAMES)[number];

export type ListeningSource = 'library' | 'simulation' | 'routine';

/** Cuánto va de cada cosa en un día. */
type Totals = Record<string, number>;

interface UsageState {
  enabled: boolean;
  /** Número al azar de esta instalación. No existe si está apagado. */
  id?: string;
  /** El último registro del día que se confirmó. */
  sent?: { day: string; installed: boolean };
  /** Totales por día. Los días anteriores se borran al confirmarse. */
  days?: Record<string, Totals>;
  /** Sube con cada cambio en `days`; `sentRevision` es el último que se confirmó. */
  revision?: number;
  sentRevision?: number;
  /** Última vez que se estuvo en la app. */
  seenAt?: number;
}

/** `available`: se puede contar en esta dirección y con este navegador. */
export const usageStore = createStore<{ available: boolean; enabled: boolean }>(() => ({
  available: false,
  enabled: true,
}));

/** Se lee en cada operación: otra pestaña puede haberlo cambiado. */
function read(): UsageState {
  try {
    const state = JSON.parse(localStorage.getItem(KEY) ?? 'null') as UsageState | null;
    if (typeof state?.enabled === 'boolean') return state;
  } catch {
    // Dañado o sin acceso: como si fuera nuevo.
  }
  return { enabled: true };
}

function write(state: UsageState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** El día de Argentina, que está siempre tres horas detrás de UTC. Igual que en el servidor. */
const dayIn = (time: number) => new Date(time - 3 * 3_600_000).toISOString().slice(0, 10);

/** Lee y guarda sin esperas en el medio: otra pestaña también suma. */
function addTotals(added: ReadonlyMap<string, Totals>, seenAt?: number): boolean {
  const state = read();
  if (!state.enabled) return true;
  const now = Date.now();
  const oldest = dayIn(now - MAX_AGE_DAYS * DAY_MS);
  const newest = dayIn(now + DAY_MS);
  // Con el reloj corregido, un día del futuro no se enviaría nunca.
  const days = Object.fromEntries(Object.entries(state.days ?? {}).filter(([day]) => day >= oldest && day <= newest));
  for (const [day, totals] of added) {
    const current = { ...days[day] };
    for (const [name, value] of Object.entries(totals)) current[name] = (current[name] ?? 0) + value;
    days[day] = current;
  }
  const changed = added.size > 0;
  return write({
    ...state,
    days,
    ...(changed && { revision: (state.revision ?? 0) + 1 }),
    // Otra pestaña pudo estar en uso después. Una hora del futuro es de un reloj que se corrigió.
    ...(seenAt !== undefined && { seenAt: (state.seenAt ?? 0) > now ? seenAt : Math.max(state.seenAt ?? 0, seenAt) }),
  });
}

// --- Entradas ---

/** Lo que cuenta una sola vez por entrada y ya se contó. */
const usedThisOpen = new Set<UseName>();
/** Hasta cuándo se oyó música en esta pestaña. */
let heardUntil = 0;
/** Se volvió después de un rato largo y falta saber si había música sonando. */
let returned: { at: number; timer: ReturnType<typeof setTimeout> } | null = null;

const wasAway = (now: number) => Math.abs(now - Math.max(read().seenAt ?? 0, heardUntil)) >= AWAY_MS;

function countOpen(): void {
  usedThisOpen.clear();
  const now = Date.now();
  addTotals(new Map([[dayIn(now), { opens: 1 }]]), now);
}

function settleReturn(): void {
  if (!returned) return;
  const { at, timer } = returned;
  clearTimeout(timer);
  returned = null;
  if (wasAway(at)) countOpen();
}

function comeBack(): void {
  const now = Date.now();
  if (!returned && wasAway(now)) {
    returned = {
      at: now,
      timer: setTimeout(() => {
        settleReturn();
        void report();
      }, SETTLE_MS),
    };
  }
  void report();
}

/** Una recarga enseguida, como la de una actualización, sigue la misma entrada. */
function isQuickReload(): boolean {
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return navigation?.type === 'reload' && !wasAway(Date.now());
}

// --- Música y funciones ---

/** Segundos que todavía no se guardaron, por día. */
let unsaved = new Map<string, Totals>();
let unsavedSec = 0;

/** Guarda los segundos enteros. La fracción queda para la próxima. */
function saveListening(seenAt = heardUntil): void {
  const whole = new Map<string, Totals>();
  const rest = new Map<string, Totals>();
  for (const [day, totals] of unsaved) {
    for (const [name, seconds] of Object.entries(totals)) {
      const full = Math.floor(seconds);
      if (full > 0) whole.set(day, { ...whole.get(day), [name]: full });
      rest.set(day, { ...rest.get(day), [name]: seconds - full });
    }
  }
  unsavedSec = 0;
  if (addTotals(whole, seenAt)) unsaved = rest;
}

/** Sonó música entre `from` y `to`. Se llama varias veces por segundo y nunca falla: de esto no depende el audio. */
export function countListening(source: ListeningSource, seconds: number, from: number, to: number): void {
  try {
    const { available, enabled } = usageStore.getState();
    if (!available || !enabled || !(seconds > 0)) return;
    // Recién vuelto, solo vale lo que siguió sonando desde antes. Lo que se acaba de poner no acorta el tiempo afuera.
    if (!returned || Math.abs(from - Math.max(read().seenAt ?? 0, heardUntil)) < AWAY_MS) heardUntil = Math.max(heardUntil, to);
    const midnight = Date.parse(`${dayIn(from)}T03:00:00Z`) + DAY_MS;
    const before = to > midnight ? (seconds * (midnight - from)) / (to - from) : seconds;
    addListening(dayIn(from), `heard.${source}`, before);
    if (to > midnight) addListening(dayIn(to), `heard.${source}`, seconds - before);
    unsavedSec += seconds;
    if (source === 'library') countUse('music', { oncePerOpen: true });
    if (unsavedSec >= SAVE_EVERY_SEC) saveListening();
  } catch {
    // Contar no puede cortar la música.
  }
}

function addListening(day: string, name: string, seconds: number): void {
  const totals = unsaved.get(day) ?? {};
  unsaved.set(day, { ...totals, [name]: (totals[name] ?? 0) + seconds });
}

/** `oncePerOpen`: aunque se repita, una sola vez por entrada. */
export function countUse(name: UseName, { oncePerOpen = false } = {}): void {
  try {
    if (!usageStore.getState().available || (oncePerOpen && usedThisOpen.has(name))) return;
    if (oncePerOpen) usedThisOpen.add(name);
    addTotals(new Map([[dayIn(Date.now()), { [name]: 1 }]]));
  } catch {
    // Contar no puede impedir lo que se estaba haciendo.
  }
}

// --- Envío ---

/** El número con un envío en curso. */
let sending: string | null = null;
/** Se pidió otro mientras tanto. */
let again = false;

async function report(): Promise<void> {
  const state = read();
  if (!usageStore.getState().available || !state.enabled) return;
  const { id = createId(), sent, days = {}, revision = 0, sentRevision = 0 } = state;
  const day = dayIn(Date.now());
  const installed = isStandalone();
  const alreadySent = sent?.day === day && (sent.installed || !installed);
  if (alreadySent && revision === sentRevision) return;
  if (sending === id) {
    again = true;
    return;
  }
  // Sin poder guardar el número, cada envío contaría como una instalación nueva.
  if (!write({ ...state, id })) return;

  sending = id;
  again = false;
  const saved = await post({ id, installed, platform: platform(), version: __APP_VERSION__, days });
  if (sending === id) sending = null;
  // Si mientras tanto se apagó, el número viejo no tiene que volver.
  const current = read();
  if (!saved || current.id !== id) return;
  // Lo que se sumó mientras tanto queda pendiente, con el resto de ese día.
  const settled = (current.revision ?? 0) === revision;
  write({
    ...current,
    sent: { day, installed },
    sentRevision: Math.max(current.sentRevision ?? 0, revision),
    ...(settled && { days: Object.fromEntries(Object.entries(current.days ?? {}).filter(([past]) => past >= day)) }),
  });
  if (again) void report();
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
      // Al ocultarse, la app puede cerrarse antes de que termine.
      keepalive: true,
    });
    return response.status === 204;
  } catch {
    return false;
  }
}

export function startUsage(): void {
  const state = read();
  if (location.hostname !== HOSTNAME || !write(state)) return;
  usageStore.setState({ available: true, enabled: state.enabled });
  if (!isQuickReload()) countOpen();
  void report();
  // La app instalada puede quedar abierta varios días.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') comeBack();
    else {
      settleReturn();
      saveListening(Date.now());
      void report();
    }
  });
  window.addEventListener('pagehide', () => saveListening(Date.now()));
}

/** Al apagarlo se borra el número con todo lo pendiente. Al encenderlo se crea otro. */
export function setUsageEnabled(enabled: boolean): void {
  if (!usageStore.getState().available) return;
  unsaved = new Map();
  unsavedSec = 0;
  write({ enabled });
  usageStore.setState({ enabled });
  if (enabled) countOpen();
  void report();
}
