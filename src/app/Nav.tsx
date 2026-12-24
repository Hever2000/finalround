import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { NAV_ENTRIES } from './navigation';

export function BottomNav() {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('nav.label')} className="border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid h-(--nav-height) grid-cols-5">
        {NAV_ENTRIES.map(({ id, path, Icon }) => (
          <li key={id}>
            <NavLink
              to={path}
              end={path === '/'}
              aria-label={t(`nav.${id}`)}
              className={({ isActive }) =>
                `flex h-full flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium ${isActive ? 'text-text' : 'text-muted'}`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`grid h-7 w-12 place-items-center rounded-full ${isActive ? 'bg-action text-on-action' : ''}`}>
                    <Icon className="size-[1.375rem]" />
                  </span>
                  <span className="max-w-full truncate">{t(`nav.short.${id}`)}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SideNav() {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('nav.label')} className="hidden w-60 shrink-0 overflow-y-auto px-3 py-6 lg:block">
      <p className="mb-6 flex items-center gap-3 px-3 font-display text-2xl font-extrabold tracking-tight">
        <img src="/icons/app.svg" alt="" className="size-9" />
        FinalRound
      </p>
      <ul className="space-y-1">
        {NAV_ENTRIES.map(({ id, path, Icon }) => (
          <li key={id}>
            <NavLink
              to={path}
              end={path === '/'}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-md px-3 font-medium ${isActive ? 'bg-action text-on-action' : 'text-muted hover:bg-surface hover:text-text'}`
              }
            >
              <Icon className="size-[1.375rem]" />
              {t(`nav.${id}`)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
