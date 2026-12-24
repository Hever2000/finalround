import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { dragIntent, shouldClose, type DragPoint } from './dragToClose';

/** Lo que ya usa el arrastre para otra cosa. */
const OWN_GESTURE = 'input, dialog';

/**
 * Bajar el reproductor con el dedo desde `area`. Se mueve la pantalla entera
 * (`main`) y, al soltar, sigue la transición de cierre desde donde quedó.
 */
export function useDragToClose(area: RefObject<HTMLElement | null>, onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  // `main` sobrevive a esta pantalla: hay que devolverlo a su lugar antes de pintar la siguiente.
  useLayoutEffect(() => {
    const screen = area.current?.closest('main');
    return () => {
      screen?.style.removeProperty('transform');
      screen?.style.removeProperty('transition');
    };
  }, [area]);

  useEffect(() => {
    const element = area.current;
    const screen = element?.closest('main');
    if (!element || !screen) return;
    let points: DragPoint[] = [];
    let dragging = false;

    const springBack = () => {
      screen.style.transition = 'transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1)';
      screen.style.transform = 'translateY(0)';
    };
    const pointOf = (event: TouchEvent): DragPoint => {
      const { clientX, clientY } = event.touches[0]!;
      return { x: clientX, y: clientY, time: event.timeStamp };
    };
    const onStart = (event: TouchEvent) => {
      if (dragging) springBack();
      dragging = false;
      const busy = event.touches.length > 1 || (event.target as Element).closest(OWN_GESTURE);
      // Con la página bajada, el dedo la desplaza.
      points = busy || window.scrollY > 0 ? [] : [pointOf(event)];
    };
    const onMove = (event: TouchEvent) => {
      const [start] = points;
      if (!start) return;
      const point = pointOf(event);
      if (!dragging) {
        const intent = dragIntent(start, point);
        if (intent === 'ignore') points = [];
        if (intent !== 'drag') return;
        dragging = true;
        screen.style.transition = 'none';
      }
      if (event.cancelable) event.preventDefault();
      points.push(point);
      screen.style.transform = `translateY(${Math.max(0, point.y - start.y)}px)`;
    };
    const onEnd = (event: TouchEvent) => {
      if (!dragging) return;
      dragging = false;
      if (event.type === 'touchend' && shouldClose([...points, { ...points.at(-1)!, time: event.timeStamp }])) close.current();
      else springBack();
      points = [];
    };

    element.addEventListener('touchstart', onStart, { passive: true });
    element.addEventListener('touchmove', onMove, { passive: false });
    element.addEventListener('touchend', onEnd);
    element.addEventListener('touchcancel', onEnd);
    return () => {
      element.removeEventListener('touchstart', onStart);
      element.removeEventListener('touchmove', onMove);
      element.removeEventListener('touchend', onEnd);
      element.removeEventListener('touchcancel', onEnd);
    };
  }, [area]);
}
