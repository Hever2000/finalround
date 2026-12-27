import { useStore } from 'zustand';
import { getAudioEngine } from '@/core/audio';
import { getAudioBlob, getCovers, getOrigin, getTrack, loadPlayerState, savePlayerState } from '@/core/db';
import { PlayerController, type PlayerState } from './PlayerController';

export const player = new PlayerController({
  engine: getAudioEngine(),
  getTrack,
  getBlob: getAudioBlob,
  getCover: async (id) => (await getCovers([id], 'image'))[0] ?? null,
  getOrigin,
  loadState: loadPlayerState,
  saveState: savePlayerState,
});

export function usePlayer<T>(selector: (state: PlayerState) => T): T {
  return useStore(player.store, selector);
}
