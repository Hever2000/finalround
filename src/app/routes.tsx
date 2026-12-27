import { Navigate, createBrowserRouter } from 'react-router';
import { loadBpmPage } from '@/features/bpm';
import { HomePage } from '@/features/home';
import { AllTracksPage, CollectionPage, DancePage, FavoritesPage, FolderPage, LibraryPage, UnclassifiedPage } from '@/features/library';
import { PlayerPage } from '@/features/player';
import { routineRoutes } from '@/features/routine';
import { SettingsPage } from '@/features/settings';
import { loadSimulatorPage } from '@/features/simulator';
import { loadStatsPage } from '@/features/stats';
import { AppShell } from './AppShell';
import { ErrorScreen, NotFoundPage } from './ErrorScreen';

/** History API y no hash: en iOS, cambiar el hash revoca el permiso del micrófono. */
export const router = createBrowserRouter([
  {
    element: <AppShell />,
    errorElement: <ErrorScreen />,
    // Entrar directo a una ruta diferida: el código ya está en el dispositivo y tarda un instante.
    hydrateFallbackElement: <></>,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/library', element: <LibraryPage /> },
      { path: '/library/all', element: <AllTracksPage /> },
      { path: '/library/favorites', element: <FavoritesPage /> },
      { path: '/library/unclassified', element: <UnclassifiedPage /> },
      { path: '/library/dance/:danceId', element: <DancePage /> },
      { path: '/library/folder/:folderId', element: <FolderPage /> },
      { path: '/library/collection/:collectionId', element: <CollectionPage /> },
      { path: '/player', element: <PlayerPage /> },
      ...routineRoutes,
      { path: '/training/stats', lazy: loadStatsPage },
      // La dirección de la 0.3.0.
      { path: '/training/history', element: <Navigate to="/training/stats" replace /> },
      { path: '/simulator', lazy: loadSimulatorPage },
      { path: '/bpm', lazy: loadBpmPage },
      { path: '/settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
