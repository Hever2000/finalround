import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { listRoutines } from '@/core/db';
import {
  completeFinals,
  isSamePlan,
  refit,
  routineBalance,
  routineProblems,
  withPlaylistSongs,
  type RoutineBalance,
  type RoutinePlan,
  type RoutineProblem,
  type SavedRoutine,
} from '@/domain/routine';
import type { Track } from '@/domain/track';
import { useLibrary, type Library } from '@/features/library';
import { useSetupStore } from '@/features/simulator';
import { updateRoutine, useRoutineDraft } from './draftStore';

export interface EditedRoutine {
  /** Con las playlists al día. */
  plan: RoutinePlan;
  tracks: readonly Track[];
  library: Library;
  /** La guardada de la que salió, si sigue existiendo. */
  saved: SavedRoutine | null;
  /** Hay algo que se perdería al abrir otra. */
  unsaved: boolean;
  balance: RoutineBalance;
  problems: RoutineProblem[];
}

/** La rutina que se está armando, con lo que se calcula a partir de la biblioteca. `null` mientras lee. */
export function useEditedRoutine(): EditedRoutine | null {
  const library = useLibrary();
  const tracks = library?.tracks;
  const routines = useLiveQuery(listRoutines, []);
  const drafts = useSetupStore((state) => state.drafts);
  const { plan: draft, savedId } = useRoutineDraft();

  // Al volver del simulador, la final que estaba sin configurar toma lo que se eligió ahí.
  useEffect(() => {
    if (tracks) updateRoutine((current) => completeFinals(current, drafts, tracks));
  }, [tracks, drafts]);

  // Una guardada, o una canción que se terminó de analizar, puede traer una final de otro largo.
  useEffect(() => {
    const fitted = tracks && refit(draft, tracks);
    if (fitted && fitted !== draft) updateRoutine(() => fitted);
  }, [tracks, draft]);

  if (!library || !tracks || !routines) return null;
  // El borrador no se toca: cambiar una playlist en Música no es editar la rutina.
  const current = (plan: RoutinePlan) => withPlaylistSongs(plan, library.folders, library.collections);
  const plan = current(draft);
  const saved = routines.find(({ id }) => id === savedId) ?? null;
  return {
    plan,
    tracks,
    library,
    saved,
    unsaved: saved ? !isSamePlan(current(saved.plan), plan) : plan.blocks.length > 0,
    balance: routineBalance(plan, tracks),
    problems: routineProblems(plan, tracks),
  };
}
