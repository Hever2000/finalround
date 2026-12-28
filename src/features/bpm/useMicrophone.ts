import { useCallback, useEffect, useRef, useState } from 'react';
import { getAudioEngine } from '@/core/audio';
import { listenToMicrophone, type MicrophoneFailure, type MicrophoneInterruption, type MicrophoneSession } from '@/core/bpm';
import { countUse } from '@/core/usage';
import { keepScreenAwake } from '@/core/wakeLock';
import type { DanceId } from '@/domain/dances';
import { searchRange } from '@/domain/tempo';
import type { LiveStatus, TempoEstimate } from '@/domain/tempoEstimate';

export interface MicrophoneState {
  phase: 'idle' | 'asking' | 'listening';
  status: LiveStatus;
  /** Último tempo reconocido: se conserva al detenerse. */
  estimate: TempoEstimate | null;
  level: number;
  elapsed: number;
  failure: MicrophoneFailure | null;
  interruption: MicrophoneInterruption | null;
  /** Una escucha nueva descarta las correcciones de la anterior. */
  run: number;
}

const INITIAL: MicrophoneState = {
  phase: 'idle', status: 'listening', estimate: null, level: 0, elapsed: 0, failure: null, interruption: null, run: 0,
};

/** El micrófono se suelta al salir de la pantalla, pase lo que pase. */
export function useMicrophone() {
  const [state, setState] = useState(INITIAL);
  const session = useRef<MicrophoneSession | null>(null);
  const allowSleep = useRef<(() => void) | null>(null);

  const release = useCallback(() => {
    session.current?.stop();
    session.current = null;
    allowSleep.current?.();
    allowSleep.current = null;
  }, []);

  useEffect(() => release, [release]);

  /** El baile define entre qué tempos buscar: sin él, el pulso podría leerse al doble. */
  const start = (danceId: DanceId) => {
    release();
    const update = (change: Partial<MicrophoneState>) => setState((current) => ({ ...current, ...change }));
    const finish = (change: Partial<MicrophoneState>) => {
      release();
      update({ phase: 'idle', level: 0, ...change });
    };
    setState(({ run }) => ({ ...INITIAL, phase: 'asking', run: run + 1 }));
    // Si la pantalla se apagara sola, la app quedaría oculta y dejaría de escuchar.
    allowSleep.current = keepScreenAwake();
    session.current = listenToMicrophone(getAudioEngine(), searchRange(danceId), {
      onListening: () => {
        update({ phase: 'listening' });
        countUse('bpmMic');
      },
      onLevel: (level) => update(level),
      onTempo: ({ status, estimate }) => update(estimate ? { status, estimate } : { status }),
      onFailure: (failure) => finish({ failure }),
      onInterrupted: (interruption) => finish({ interruption }),
    });
  };

  const stop = () => {
    release();
    setState((current) => ({ ...current, phase: 'idle', level: 0 }));
  };

  return { state, start, stop };
}
