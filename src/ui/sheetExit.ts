/**
 * Anima la salida de un panel que React ya quitó, sin demorar a quien lo cerró:
 * el estado, el foco y los toques siguen de inmediato, y el panel viejo baja
 * como una imagen inerte.
 */
export function playSheetExit(dialog: HTMLDialogElement, scroller: HTMLElement, scrollTop: number): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  queueMicrotask(() => {
    // Sigue en la página: StrictMode está repitiendo el efecto, no se cerró.
    if (dialog.isConnected) return;
    const layer = document.createElement('div');
    layer.className = 'sheet-exit';
    layer.inert = true;
    layer.setAttribute('aria-hidden', 'true');
    const backdrop = document.createElement('div');
    dialog.setAttribute('open', '');
    layer.append(backdrop, dialog);
    document.body.append(layer);
    scroller.scrollTop = scrollTop;
    const remove = () => layer.remove();
    dialog.addEventListener('animationend', remove, { once: true });
    // Con la app en segundo plano la animación puede no terminar.
    setTimeout(remove, 400);
  });
}
