import { create } from 'zustand';

export interface MixerTrack {
  id: string;
  name: string;
  file: File | null;
  url: string | null;
  duration: number;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  startOffset: number;
  fadeIn: number;
  fadeOut: number;
}

interface MixerState {
  tracks: MixerTrack[];
  isPlaying: boolean;
  currentTime: number;
  totalDuration: number;
  addTrack: (file: File) => void;
  removeTrack: (id: string) => void;
  updateTrack: (id: string, updates: Partial<MixerTrack>) => void;
  setIsPlaying: (playing: boolean) => void;
  setCurrentTime: (time: number) => void;
  reorderTracks: (fromIndex: number, toIndex: number) => void;
  clearTracks: () => void;
}

let trackCounter = 0;

// The length of the mix: the end of the track that ends last.
const mixDuration = (tracks: MixerTrack[]): number =>
  Math.max(...tracks.map((t) => t.startOffset + t.duration), 0);

export const useMixerStore = create<MixerState>((set, get) => ({
  tracks: [],
  isPlaying: false,
  currentTime: 0,
  totalDuration: 0,

  addTrack: (file: File) => {
    const url = URL.createObjectURL(file);
    const newTrack: MixerTrack = {
      id: `track-${++trackCounter}`,
      name: file.name.replace(/\.[^/.]+$/, ''),
      file,
      url,
      duration: 0,
      volume: 1,
      pan: 0,
      muted: false,
      solo: false,
      startOffset: 0,
      fadeIn: 0,
      fadeOut: 0,
    };
    
    set((state) => ({
      tracks: [...state.tracks, newTrack],
    }));
  },

  removeTrack: (id: string) => {
    const track = get().tracks.find((t) => t.id === id);
    if (track?.url) {
      URL.revokeObjectURL(track.url);
    }
    set((state) => {
      const tracks = state.tracks.filter((t) => t.id !== id);
      return { tracks, totalDuration: mixDuration(tracks) };
    });
  },

  updateTrack: (id: string, updates: Partial<MixerTrack>) => {
    set((state) => {
      const tracks = state.tracks.map((t) =>
        t.id === id ? { ...t, ...updates } : t
      );
      return { tracks, totalDuration: mixDuration(tracks) };
    });
  },

  setIsPlaying: (playing: boolean) => set({ isPlaying: playing }),
  setCurrentTime: (time: number) => set({ currentTime: time }),

  reorderTracks: (fromIndex: number, toIndex: number) => {
    set((state) => {
      const newTracks = [...state.tracks];
      const [removed] = newTracks.splice(fromIndex, 1);
      newTracks.splice(toIndex, 0, removed);
      return { tracks: newTracks };
    });
  },

  clearTracks: () => {
    get().tracks.forEach((track) => {
      if (track.url) {
        URL.revokeObjectURL(track.url);
      }
    });
    set({ tracks: [], currentTime: 0, totalDuration: 0 });
  },
}));
