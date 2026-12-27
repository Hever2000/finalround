import { useTranslation } from 'react-i18next';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { ImportSheet } from '@/features/library';
import { MiniPlayer, PlayerNotice } from '@/features/player';
import { ProfileButton } from '@/features/profile';
import { RoutineBar, useRoutineActive } from '@/features/routine';
import { SimulationBar, useSimulationActive } from '@/features/simulator';
import { HeaderLeading } from '@/ui/headerLeading';
import { Toaster } from '@/ui/toast';
import { BottomNav, SideNav } from './Nav';
import { UpdateBanner } from './UpdateBanner';
import { UsageNotice } from './UsageNotice';
import { useNavigationMotion } from './useNavigationMotion';

export function AppShell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const simulating = useSimulationActive();
  const training = useRoutineActive();
  useNavigationMotion(pathname);
  return (
    <>
      <a
        href="#main"
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-md bg-action px-4 py-2 text-on-action focus:translate-y-0"
      >
        {t('nav.skip')}
      </a>
      <div className="lg:flex">
        <div className="lg:sticky lg:top-0 lg:flex lg:h-dvh lg:border-r lg:border-line">
          <SideNav />
        </div>
        <main
          id="main"
          tabIndex={-1}
          className={`${pathname === '/player' ? 'player-screen' : ''} pb-shell mx-auto w-full max-w-5xl min-w-0 pt-[calc(env(safe-area-inset-top)+1.5rem)] pr-[calc(env(safe-area-inset-right)+1.25rem)] pl-[calc(env(safe-area-inset-left)+1.25rem)] outline-none lg:px-10 lg:pt-10`}
        >
          <HeaderLeading value={<ProfileButton />}>
            <Outlet />
          </HeaderLeading>
        </main>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30">
        <UsageNotice />
        <UpdateBanner />
        <PlayerNotice />
        <div className="mini-bar">
          {simulating
            ? pathname !== '/simulator' && <SimulationBar />
            : training
              ? pathname !== '/training/run' && <RoutineBar />
              : pathname !== '/player' && <MiniPlayer />}
        </div>
        <BottomNav />
      </div>
      <Toaster />
      <ImportSheet />
      <ScrollRestoration />
    </>
  );
}
