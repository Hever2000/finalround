import { useTranslation } from 'react-i18next';
import { getDance, type DanceId } from '@/domain/dances';
import { formatTime } from '@/domain/format';

export interface ProgressSegment {
  seconds: number;
  /** El color es el de la disciplina, o el de las carpetas propias. `null`: neutro. `gap`: un hueco. */
  tone: DanceId | 'folder' | null | 'gap';
}

interface SegmentedProgressProps {
  label: string;
  segments: readonly ProgressSegment[];
  currentTime: number;
}

function fillOf(tone: DanceId | 'folder' | null): string {
  if (!tone) return 'bg-text';
  if (tone === 'folder') return 'bg-folder';
  return getDance(tone).discipline === 'latin' ? 'bg-latin' : 'bg-standard';
}

/** Un tramo por actividad, con ancho proporcional a lo que dura. */
export function SegmentedProgress({ label, segments, currentTime }: SegmentedProgressProps) {
  const { t } = useTranslation();
  const total = segments.reduce((sum, { seconds }) => sum + seconds, 0);
  const starts = segments.map((_, index) => segments.slice(0, index).reduce((sum, { seconds }) => sum + seconds, 0));
  const elapsedText = formatTime(currentTime);
  const totalText = formatTime(Math.round(total));
  return (
    <div className="mt-4">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.floor(currentTime)}
        aria-valuetext={t('player.progressValue', { current: elapsedText, total: totalText })}
        className="flex h-1.5 gap-0.5"
      >
        {segments.map(({ seconds, tone }, index) => (
          <span
            key={starts[index]}
            className={`overflow-hidden rounded-full ${tone === 'gap' ? '' : 'bg-line'}`}
            style={{ flex: `${seconds} 1 0` }}
          >
            {tone !== 'gap' && (
              <span
                className={`block h-full origin-left ${fillOf(tone)}`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, (currentTime - starts[index]!) / seconds))})` }}
              />
            )}
          </span>
        ))}
      </div>
      <div className="tabular mt-1.5 flex justify-between text-xs text-muted">
        <span>{elapsedText}</span>
        <span>{totalText}</span>
      </div>
    </div>
  );
}
