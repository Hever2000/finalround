import { create } from 'zustand';
import { loadRoutineDraft, saveRoutineDraft } from '@/core/db';
import { createRoutineDraft, type RoutineDraft, type RoutinePlan, type SavedRoutine } from '@/domain/routine';

export const useRoutineDraft = create<RoutineDraft>(createRoutineDraft);

let restored: Promise<void> | null = null;

/** Recupera el borrador una sola vez y, desde ahí, guarda cada cambio. */
export function restoreRoutineDraft(): Promise<void> {
  restored ??= loadRoutineDraft()
    .catch(() => null)
    .then((saved) => {
      if (saved) useRoutineDraft.setState(saved);
      // Perder un borrador no justifica interrumpir la configuración.
      useRoutineDraft.subscribe((state) => void saveRoutineDraft(state).catch(() => undefined));
    });
  return restored;
}

export function updateRoutine(edit: (plan: RoutinePlan) => RoutinePlan): void {
  const { plan } = useRoutineDraft.getState();
  const next = edit(plan);
  if (next !== plan) useRoutineDraft.setState({ plan: next });
}

/** Los cambios siguen en el borrador: la guardada no cambia hasta que se pida. */
export function openRoutine({ id, plan }: SavedRoutine): void {
  useRoutineDraft.setState({ plan, savedId: id });
}

export function startNewRoutine(): void {
  useRoutineDraft.setState(createRoutineDraft());
}

/** Después de guardar con nombre, o de borrar la guardada (`null`). */
export function linkRoutine(savedId: string | null): void {
  useRoutineDraft.setState({ savedId });
}
