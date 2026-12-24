export interface StorageUsage {
  usedBytes: number;
  quotaBytes: number;
}

export async function getUsage(): Promise<StorageUsage | null> {
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return usage === undefined || !quota ? null : { usedBytes: usage, quotaBytes: quota };
  } catch {
    return null;
  }
}

/** `null` cuando el navegador no informa la cuota. */
export async function availableBytes(): Promise<number | null> {
  const usage = await getUsage();
  return usage && Math.max(0, usage.quotaBytes - usage.usedBytes);
}

export async function isPersistent(): Promise<boolean> {
  try {
    return await navigator.storage.persisted();
  } catch {
    return false;
  }
}

/** Pide que el sistema no borre los datos por su cuenta. Puede negarse. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** Dexie envuelve el error original en `inner`. */
export function isQuotaError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { name, inner } = error as { name?: string; inner?: unknown };
  return name === 'QuotaExceededError' || (inner !== undefined && inner !== error && isQuotaError(inner));
}
