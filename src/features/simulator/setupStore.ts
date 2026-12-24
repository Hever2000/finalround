import { create } from 'zustand';
import { loadSimulationDrafts, saveSimulationDrafts } from '@/core/db';
import type { Discipline } from '@/domain/dances';
import { createDrafts, type SavedSimulation, type SimulationDrafts, type SimulationSetup } from '@/domain/simulation';

export const useSetupStore = create<SimulationDrafts>(createDrafts);

let restored: Promise<void> | null = null;

/** Recupera el borrador una sola vez y, desde ahí, guarda cada cambio. */
export function restoreDrafts(): Promise<void> {
  restored ??= loadSimulationDrafts()
    .catch(() => null)
    .then((saved) => {
      if (saved) useSetupStore.setState(saved);
      // Perder un borrador no justifica interrumpir la configuración.
      useSetupStore.subscribe((state) => void saveSimulationDrafts(state).catch(() => undefined));
    });
  return restored;
}

export function selectDiscipline(discipline: Discipline): void {
  useSetupStore.setState({ discipline });
}

export function updateSetup(edit: (setup: SimulationSetup) => SimulationSetup): void {
  useSetupStore.setState(({ discipline, drafts }) => ({
    drafts: { ...drafts, [discipline]: edit(drafts[discipline]) },
  }));
}

export function loadSaved({ setup }: SavedSimulation): void {
  useSetupStore.setState(({ drafts }) => ({
    discipline: setup.discipline,
    drafts: { ...drafts, [setup.discipline]: setup },
  }));
}
