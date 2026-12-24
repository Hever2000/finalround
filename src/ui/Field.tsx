import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

const CONTROL = 'min-h-11 w-full rounded-md border border-line bg-bg px-3 text-base text-text';

/** La etiqueta no envuelve al control: si no, el nombre accesible incluiría su valor. */
function Labelled({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

export function TextField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return (
    <Labelled id={id} label={label}>
      <input type="text" autoComplete="off" {...props} id={id} className={CONTROL} />
    </Labelled>
  );
}

export function TextAreaField({ label, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const id = useId();
  return (
    <Labelled id={id} label={label}>
      <textarea rows={3} {...props} id={id} className={`${CONTROL} block resize-none py-2`} />
    </Labelled>
  );
}

export function SelectField({
  label,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const id = useId();
  return (
    <Labelled id={id} label={label}>
      <select {...props} id={id} className={CONTROL}>
        {children}
      </select>
    </Labelled>
  );
}
