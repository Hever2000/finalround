import type { ComponentType, SVGProps } from 'react';
import { HomeIcon, MusicIcon, NumberIcon, SettingsIcon, TempoIcon } from '@/ui/icons';

export type SectionId = 'home' | 'library' | 'simulator' | 'bpm' | 'settings';

export interface NavEntry {
  id: SectionId;
  path: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** Orden de la navegación. Una sección nueva se suma acá y en routes.tsx. */
export const NAV_ENTRIES: readonly NavEntry[] = [
  { id: 'home', path: '/', Icon: HomeIcon },
  { id: 'library', path: '/library', Icon: MusicIcon },
  { id: 'simulator', path: '/simulator', Icon: NumberIcon },
  { id: 'bpm', path: '/bpm', Icon: TempoIcon },
  { id: 'settings', path: '/settings', Icon: SettingsIcon },
];
