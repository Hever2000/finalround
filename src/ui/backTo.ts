import { useLocation } from 'react-router';

/** La pantalla desde la que se abrió esta, si la dejó dicha en `state.backTo`. */
export function useBackTo(fallback: string): string {
  const state: unknown = useLocation().state;
  return typeof state === 'object' && state && 'backTo' in state && typeof state.backTo === 'string' ? state.backTo : fallback;
}
