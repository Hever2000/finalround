import { onBackupRestored } from '@/core/backup';
import { scanCovers } from '@/core/covers';
import { onCoversChanged, onPlaylistsChanged, onTracksAdded, onTracksDeleted, onTracksEdited } from '@/core/db';
import { scanHighlights } from '@/core/highlights';
import { initI18n } from '@/core/i18n';
import { practice } from '@/core/practice';
import { clearAbandonedRenders } from '@/core/render';
import { listenForInstall, registerServiceWorker } from '@/core/pwa';
import { startUsage } from '@/core/usage';
import { player } from '@/features/player';
import { initProfile } from '@/features/profile';
import { activeLanguage, initSettings, reloadSettings } from '@/features/settings';

function save(): void {
  player.save();
  // Lo que no entre ahora queda para el próximo guardado.
  void practice.save().catch(() => undefined);
}

/** Conecta los módulos que no se conocen entre sí. `false` si no hay almacenamiento. */
export async function bootstrap(): Promise<boolean> {
  listenForInstall();
  let storageReady = true;
  try {
    await initSettings();
    await player.restore();
    await initProfile();
  } catch {
    storageReady = false;
  }
  await initI18n(activeLanguage());
  // Restos de una simulación que quedó a medias si la app se cerró de golpe.
  if (storageReady) void clearAbandonedRenders().catch(() => undefined);

  onTracksDeleted((ids) => player.forgetTracks(ids));
  onTracksEdited((ids) => void player.refreshTracks(ids));
  onCoversChanged((ids) => void player.refreshTracks(ids));
  onTracksAdded(scanCovers);
  // También al cambiarle el baile: recién ahí se sabe que es un Paso Doble.
  onTracksAdded(scanHighlights);
  onTracksEdited(scanHighlights);
  onBackupRestored(() => {
    void reloadSettings().catch(() => undefined);
    void initProfile();
    // La copia pudo decir que una canción que ya estaba es un Paso Doble.
    scanHighlights();
  });
  if (storageReady) {
    onPlaylistsChanged(() => void player.refreshOrigins());
    scanCovers();
    scanHighlights();
    startUsage();
    // Al ocultarse, iOS puede cerrar la app sin más avisos. Si no se pudo leer lo
    // guardado, guardar lo reemplazaría por una cola vacía.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') save();
    });
    window.addEventListener('pagehide', save);
  }

  if (import.meta.env.PROD) registerServiceWorker();
  return storageReady;
}
