/**
 * Mantiene la pantalla encendida hasta llamar a la función devuelta. El sistema
 * suelta el bloqueo al ocultar la app, así que se vuelve a pedir al mostrarla.
 */
export function keepScreenAwake(): () => void {
  const wakeLock = globalThis.navigator?.wakeLock;
  if (!wakeLock) return () => undefined;
  let sentinel: WakeLockSentinel | null = null;
  let released = false;
  const request = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const next = await wakeLock.request('screen');
      if (released) void next.release();
      else sentinel = next;
    } catch {
      // Batería baja o permiso negado: la simulación sigue igual.
    }
  };
  document.addEventListener('visibilitychange', request);
  void request();
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', request);
    void sentinel?.release().catch(() => undefined);
  };
}

/** Enciende y apaga ese pedido sin repetirlo. */
export function awakeSwitch(keep: () => () => void): (awake: boolean) => void {
  let allowSleep: (() => void) | null = null;
  return (awake) => {
    if (awake) {
      allowSleep ??= keep();
    } else {
      allowSleep?.();
      allowSleep = null;
    }
  };
}
