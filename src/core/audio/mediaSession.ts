import type { NowPlaying, PlaybackSnapshot } from './types';

export interface MediaActionHandlers {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  previous?: () => void;
  next?: () => void;
}

/** Controles multimedia del sistema. Cada llamada verifica que la API exista. */
export class MediaSessionBridge {
  private readonly session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;

  setHandlers(handlers: MediaActionHandlers | null): void {
    // seekbackward/seekforward no se registran: iOS los pondría en lugar de
    // anterior/siguiente.
    this.setAction('play', handlers?.play);
    this.setAction('pause', handlers?.pause);
    this.setAction('previoustrack', handlers?.previous);
    this.setAction('nexttrack', handlers?.next);
    this.setAction(
      'seekto',
      handlers &&
        ((details) => {
          if (details.seekTime !== undefined) handlers.seekTo(details.seekTime);
        }),
    );
  }

  setNowPlaying(info: NowPlaying | null): void {
    if (!this.session || typeof MediaMetadata === 'undefined') return;
    this.session.metadata = info ? new MediaMetadata({ ...info, artwork: [...info.artwork] }) : null;
  }

  setStatus(status: PlaybackSnapshot['status']): void {
    if (!this.session) return;
    this.session.playbackState = status === 'idle' ? 'none' : status === 'playing' ? 'playing' : 'paused';
  }

  setPosition(currentTime: number, duration: number, playbackRate: number): void {
    if (!this.session?.setPositionState) return;
    try {
      if (Number.isFinite(duration) && duration > 0) {
        this.session.setPositionState({ duration, playbackRate, position: Math.min(currentTime, duration) });
      } else {
        this.session.setPositionState();
      }
    } catch {
      // Un estado rechazado solo afecta la barra del sistema.
    }
  }

  private setAction(action: MediaSessionAction, handler: MediaSessionActionHandler | null | undefined): void {
    try {
      this.session?.setActionHandler(action, handler ?? null);
    } catch {
      // Acción no soportada en este navegador.
    }
  }
}
