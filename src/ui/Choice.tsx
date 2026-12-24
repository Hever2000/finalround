import { CheckIcon } from './icons';

interface ChoiceProps {
  text: string;
  detail?: string;
  selected: boolean;
  onPick: () => void;
}

/** Una opción de una lista donde se elige una sola. */
export function Choice({ text, detail, selected, onPick }: ChoiceProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={`-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-raised ${selected ? 'bg-raised' : ''}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium break-words">{text}</span>
        {detail && <span className="tabular block text-sm text-muted">{detail}</span>}
      </span>
      {selected && <CheckIcon className="size-5 shrink-0" />}
    </button>
  );
}
