import type { ComponentType, SVGProps } from 'react';
import { matchPath } from 'react-router';
import { DumbbellIcon, HomeIcon, MusicIcon, TempoIcon } from '@/ui/icons';

export type SectionId = 'home' | 'library' | 'training' | 'bpm';

export interface NavEntry {
  id: SectionId;
  path: string;
  /** Otras rutas que pertenecen a la sección. */
  also?: readonly string[];
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** Orden de la navegación. Una sección nueva se suma acá y en routes.tsx. */
export const NAV_ENTRIES: readonly NavEntry[] = [
  { id: 'home', path: '/', Icon: HomeIcon },
  { id: 'library', path: '/library', Icon: MusicIcon },
  { id: 'training', path: '/training', also: ['/simulator'], Icon: DumbbellIcon },
  { id: 'bpm', path: '/bpm', Icon: TempoIcon },
];

/** Posición de la sección abierta. -1 en las pantallas sin sección: el reproductor y Configuración. */
export function activeEntry(pathname: string): number {
  return NAV_ENTRIES.findIndex(({ path, also = [] }) => [path, ...also].some((base) => matchPath({ path: base, end: base === '/' }, pathname)));
}
