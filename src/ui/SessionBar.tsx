import type { ReactNode } from 'react';
import { Link } from 'react-router';

interface SessionBarProps {
  /** Nombre de la región. */
  label: string;
  to: string;
  openLabel: string;
  art: ReactNode;
  title: string;
  detail: string;
  action?: ReactNode;
}

/** Ocupa el lugar del mini reproductor mientras suena una final o una rutina. */
export function SessionBar({ label, to, openLabel, art, title, detail, action }: SessionBarProps) {
  return (
    <section aria-label={label} className="flex h-(--mini-height) items-center gap-1 border-t border-line bg-surface pr-[calc(env(safe-area-inset-right)+0.5rem)] pl-[calc(env(safe-area-inset-left)+1rem)]">
      <Link to={to} viewTransition aria-label={`${openLabel}: ${title}`} className="flex h-full min-w-0 flex-1 items-center gap-3">
        {art}
        <span className="min-w-0">
          <span className="block truncate text-[0.9375rem] font-semibold">{title}</span>
          <span className="tabular block truncate text-sm text-muted">{detail}</span>
        </span>
      </Link>
      {action}
    </section>
  );
}
