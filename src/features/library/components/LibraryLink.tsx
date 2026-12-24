import type { ReactNode } from 'react';
import { Link } from 'react-router';

interface LibraryLinkProps {
  to: string;
  icon: ReactNode;
  label: string;
  count: number;
}

export function LibraryLink({ to, icon, label, count }: LibraryLinkProps) {
  return (
    <li>
      <Link to={to} viewTransition className="-mx-2 flex min-h-13 items-center gap-3 rounded-md px-2 hover:bg-surface">
        <span className="grid w-11 shrink-0 place-items-center text-muted">{icon}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{label}</span>{' '}
        <span className="tabular text-sm text-muted">{count}</span>
      </Link>
    </li>
  );
}
