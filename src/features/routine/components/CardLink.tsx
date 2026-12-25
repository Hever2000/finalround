import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ForwardIcon } from '@/ui/icons';

interface CardLinkProps {
  to: string;
  icon: ReactNode;
  title: string;
  detail: ReactNode;
  className?: string;
}

export function CardLink({ to, icon, title, detail, className = '' }: CardLinkProps) {
  return (
    <Link to={to} viewTransition className={`flex min-h-18 items-center gap-4 rounded-xl bg-surface p-4 hover:bg-raised ${className}`}>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block font-display text-xl leading-tight font-bold">{title}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
      <ForwardIcon className="size-5 shrink-0 text-muted" />
    </Link>
  );
}
