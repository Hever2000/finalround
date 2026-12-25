import { restoreDrafts } from '@/features/simulator';
import { restoreRoutineDraft } from './draftStore';

export { isRoutineActive } from './RoutineController';
export { RoutineBar } from './RoutineBar';
export { routine, useRoutineActive } from './routine';

type Pages = typeof import('./pages');

/** Las pantallas se descargan juntas al entrar a la sección, con los borradores ya recuperados. */
const load = (name: keyof Pages) => async () => {
  const [pages] = await Promise.all([import('./pages'), restoreRoutineDraft(), restoreDrafts()]);
  return { Component: pages[name] };
};

export const routineRoutes = [
  { path: '/training', lazy: load('TrainingPage') },
  { path: '/training/full', lazy: load('FullTrainingPage') },
  { path: '/training/setup', lazy: load('SetupPage') },
  { path: '/training/routine', lazy: load('RoutinePage') },
  { path: '/training/run', lazy: load('RunPage') },
];
