import { create } from 'zustand';
import type { AudioRegion } from '../types/audio';

interface RingtoneState {
  audioFile: File | null;
  audioUrl: string | null;
  duration: number;
  region: AudioRegion;
  fadeIn: number;
  fadeOut: number;
  setAudioFile: (file: File | null) => void;
  setAudioUrl: (url: string | null) => void;
  setDuration: (duration: number) => void;
  setRegion: (region: Partial<AudioRegion>) => void;
  setFadeIn: (fadeIn: number) => void;
  setFadeOut: (fadeOut: number) => void;
  reset: () => void;
}

const initialRegion: AudioRegion = {
  id: 'main',
  start: 0,
  end: 30,
  fadeIn: 0,
  fadeOut: 0,
};

export const useRingtoneStore = create<RingtoneState>((set) => ({
  audioFile: null,
  audioUrl: null,
  duration: 0,
  region: initialRegion,
  fadeIn: 0,
  fadeOut: 0,
  setAudioFile: (file) => set({ audioFile: file }),
  setAudioUrl: (url) => set({ audioUrl: url }),
  setDuration: (duration) => set({ duration, region: { ...initialRegion, end: Math.min(30, duration) } }),
  setRegion: (region) => set((state) => ({ region: { ...state.region, ...region } })),
  setFadeIn: (fadeIn) => set({ fadeIn }),
  setFadeOut: (fadeOut) => set({ fadeOut }),
  reset: () => set({ audioFile: null, audioUrl: null, duration: 0, region: initialRegion, fadeIn: 0, fadeOut: 0 }),
}));
