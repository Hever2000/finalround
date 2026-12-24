import { useEffect, useLayoutEffect, useRef } from 'react';

const PLAYER = '/player';

/**
 * Le dice al CSS qué transición corresponde (`data-nav` en <html>). Se marca al
 * montar la pantalla nueva: el navegador ya fotografió la anterior y todavía no
 * empezó a animar.
 */
export function useNavigationMotion(pathname: string): void {
  const previous = useRef(pathname);
  useLayoutEffect(() => {
    if (previous.current === pathname) return;
    const motion = pathname === PLAYER ? 'player-open' : previous.current === PLAYER ? 'player-close' : 'page';
    previous.current = pathname;
    document.documentElement.dataset.nav = motion;
  }, [pathname]);

  useEffect(() => {
    // Al volver deslizando desde el borde, iOS ya animó: repetirlo se vería doble.
    const onPopState = (event: PopStateEvent) => {
      document.documentElement.toggleAttribute('data-ua-transition', event.hasUAVisualTransition);
    };
    const onPointerDown = () => document.documentElement.removeAttribute('data-ua-transition');
    window.addEventListener('popstate', onPopState, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('popstate', onPopState, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);
}
