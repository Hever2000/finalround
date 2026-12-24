import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { listSimulations } from '@/core/db';
import { DISCIPLINES } from '@/domain/dances';
import { formatTime } from '@/domain/format';
import {
  finalPlaces,
  isSameFinal,
  isUnconfigured,
  missingSongs,
  moveBlock,
  removeBlock,
  replaceFinal,
  type FinalBlock,
  type FinalChoice,
  type RoutinePlan,
} from '@/domain/routine';
import { setupSeconds } from '@/domain/simulation';
import type { Track } from '@/domain/track';
import { selectDiscipline, useSetupStore } from '@/features/simulator';
import { Button } from '@/ui/Button';
import { Choice } from '@/ui/Choice';
import { SelectField } from '@/ui/Field';
import { TrashIcon } from '@/ui/icons';
import { Sheet, SheetAction } from '@/ui/Sheet';
import { updateRoutine } from '../draftStore';
import { useBlockName } from '../useBlockName';
import { MissingSongs } from './MissingSongs';

interface FinalSheetProps {
  block: FinalBlock;
  plan: RoutinePlan;
  tracks: readonly Track[];
  onClose: () => void;
}

/** Qué final es y en qué momento de la rutina va. */
export function FinalSheet({ block, plan, tracks, onClose }: FinalSheetProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const nameOf = useBlockName(plan.blocks);
  const drafts = useSetupStore((state) => state.drafts);
  const saved = useLiveQuery(listSimulations, []) ?? [];
  const at = plan.blocks.findIndex(({ id }) => id === block.id);
  const unconfigured = isUnconfigured(block);
  // Con una final guardada, o a la que le falta una canción, el simulador no resuelve nada.
  const showSimulator = unconfigured || (block.name === null && missingSongs(block.setup, tracks) === 0);

  const describe = ({ setup }: FinalChoice) => {
    const pending = missingSongs(setup, tracks);
    const time = formatTime(Math.round(setupSeconds(setup, tracks)));
    return pending > 0 ? `${time} · ${t('simulator.pending', { count: pending })}` : time;
  };
  const choices = [
    ...DISCIPLINES.map((discipline) => ({
      key: discipline,
      text: t('routine.currentSetup', { discipline: t(`disciplines.${discipline}`) }),
      choice: { setup: drafts[discipline], name: null },
    })),
    ...saved.map(({ id, name, setup }) => ({ key: id, text: `${name} · ${t(`disciplines.${setup.discipline}`)}`, choice: { setup, name } })),
  ];
  const outdated = !choices.some(({ choice }) => isSameFinal(choice, block));

  return (
    <Sheet title={nameOf(block)} onClose={onClose}>
      <SelectField
        label={t('routine.place')}
        value={at}
        onChange={(event) => {
          const to = Number(event.target.value);
          updateRoutine((current) => moveBlock(current, at, to));
        }}
      >
        {finalPlaces(plan, block.id).map(({ to, after }) => (
          <option key={to} value={to}>
            {after ? t('routine.after', { name: nameOf(after) }) : t('routine.atStart')}
          </option>
        ))}
      </SelectField>
      <div role="group" aria-label={t('routine.finalSetup')} className="mt-5">
        <p aria-hidden="true" className="mb-1 text-sm font-medium text-muted">
          {t('routine.finalSetup')}
        </p>
        {choices.map(({ key, text, choice }) => (
          <Choice
            key={key}
            text={text}
            detail={describe(choice)}
            selected={isSameFinal(choice, block)}
            onPick={() => updateRoutine((current) => replaceFinal(current, block.id, choice, tracks))}
          />
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">{t(outdated ? 'routine.finalOutdated' : 'routine.finalCopy')}</p>
      <MissingSongs block={block} tracks={tracks} />
      {showSimulator && (
        <Button
          variant={unconfigured ? 'primary' : 'secondary'}
          className="mt-4 w-full"
          onClick={() => {
            selectDiscipline(block.setup.discipline);
            onClose();
            void navigate('/simulator', { state: { backTo: pathname }, viewTransition: true });
          }}
        >
          {t(unconfigured ? 'routine.completeFinal' : 'routine.openSimulator')}
        </Button>
      )}
      <div className="mt-3 border-t border-line pt-2">
        <SheetAction
          danger
          icon={<TrashIcon />}
          onClick={() => {
            onClose();
            updateRoutine((current) => removeBlock(current, block.id, tracks));
          }}
        >
          {t('routine.removeFinal')}
        </SheetAction>
      </div>
    </Sheet>
  );
}
