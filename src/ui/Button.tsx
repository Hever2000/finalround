import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'dangerOutline' | 'plain';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-action text-on-action hover:opacity-90',
  secondary: 'bg-raised text-text hover:bg-line',
  danger: 'bg-danger text-bg hover:opacity-90',
  /** Se ve sin competir con la acción principal; la confirmación va en `danger`. */
  dangerOutline: 'border-2 border-danger text-danger hover:bg-raised',
  plain: 'text-text underline-offset-4 hover:underline',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function buttonClass(variant: Variant = 'primary'): string {
  return `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2 text-[0.9375rem] font-semibold transition enabled:active:scale-[0.97] disabled:opacity-40 [&>svg]:size-5 [&>svg]:shrink-0 ${VARIANTS[variant]}`;
}

export function Button({ variant = 'primary', icon, children, className = '', ...props }: ButtonProps) {
  return (
    <button type="button" {...props} className={`${buttonClass(variant)} ${className}`}>
      {icon}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
}

/** Botón de 44 px con nombre accesible obligatorio. */
export function IconButton({ label, children, className = '', ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      {...props}
      aria-label={label}
      className={`grid size-11 shrink-0 place-items-center rounded-full transition enabled:active:scale-90 hover:bg-raised disabled:opacity-35 disabled:hover:bg-transparent ${className}`}
    >
      {children}
    </button>
  );
}
