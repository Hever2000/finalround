import { useTranslation } from 'react-i18next';
import type { RoutineBlock } from '@/domain/routine';

/** Cómo se llama cada actividad. Con más de una final, van numeradas en el orden en que se bailan. */
export function useBlockName(blocks: readonly RoutineBlock[]): (block: RoutineBlock) => string {
  const { t } = useTranslation();
  const finals = blocks.filter(({ kind }) => kind === 'final');
  return (block) => {
    if (block.kind === 'dance') return t(`dances.${block.danceId}`);
    if (block.kind === 'playlist') return block.origin.playlist.name;
    if (block.kind === 'warmup') return t('routine.warmup');
    if (finals.length < 2) return t('routine.final');
    return t('routine.finalNumber', { number: finals.findIndex(({ id }) => id === block.id) + 1 });
  };
}
