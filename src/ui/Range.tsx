import type { CSSProperties } from 'react';

interface RangeProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  step: number;
  valueText?: string;
  disabled?: boolean;
  className?: string;
  onChange: (value: number) => void;
  /** Al soltar, para operaciones que no conviene repetir durante el arrastre. */
  onCommit?: () => void;
}

export function Range({ label, value, min = 0, max, step, valueText, disabled, className = '', onChange, onCommit }: RangeProps) {
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={valueText}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(Number(event.target.value))}
      onPointerUp={onCommit}
      onKeyUp={onCommit}
      onBlur={onCommit}
      className={`range w-full disabled:opacity-40 ${className}`}
      style={{ '--fill': `${fill}%` } as CSSProperties}
    />
  );
}
