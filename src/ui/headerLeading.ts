import { createContext, type ReactNode } from 'react';

/** Lo que va a la izquierda de cada título. Lo completa la app: `ui` no conoce el perfil. */
export const HeaderLeading = createContext<ReactNode>(null);
