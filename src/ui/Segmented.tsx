interface SegmentedProps<T extends string> {
  label: string;
  options: readonly { value: T; text: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** Elección única entre pocas opciones, siempre a la vista. */
export function Segmented<T extends string>({ label, options, value, onChange, className = '' }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className={`flex rounded-md bg-surface p-1 ${className}`}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className={`min-h-11 flex-1 rounded-md px-4 font-semibold disabled:opacity-40 ${option.value === value ? 'bg-action text-on-action' : 'text-muted hover:text-text'}`}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}
