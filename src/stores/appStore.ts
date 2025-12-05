import { create } from 'zustand';
import type { AppMode } from '../types/audio';

export type { AppMode };

interface SharedAudio {
  file: File | null;
  url: string | null;
  name: string | null;
}

interface AppState {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  currentTime: number;
  setCurrentTime: (time: number) => void;
  sharedAudio: SharedAudio;
  setSharedAudio: (audio: Partial<SharedAudio>) => void;
  clearSharedAudio: () => void;
}

const initialSharedAudio: SharedAudio = {
  file: null,
  url: null,
  name: null,
};

export const useAppStore = create<AppState>((set) => ({
  mode: 'home',
  setMode: (mode) => set({ mode }),
  isPlaying: false,
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  currentTime: 0,
  setCurrentTime: (time) => set({ currentTime: time }),
  sharedAudio: initialSharedAudio,
  setSharedAudio: (audio) => set((state) => ({ 
    sharedAudio: { ...state.sharedAudio, ...audio } 
  })),
  clearSharedAudio: () => set({ sharedAudio: initialSharedAudio }),
}));
