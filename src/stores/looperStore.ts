import { create } from 'zustand';

export interface LoopPad {
  id: number;
  audioBuffer: AudioBuffer | null;
  isRecording: boolean;
  isPlaying: boolean;
  volume: number;
  /** Where its recording began, in seconds from the Loop Station's clock zero. */
  phase: number;
}

interface LooperState {
  pads: LoopPad[];
  isGlobalPlaying: boolean;
  tempo: number;
  bars: number;
  isMetronomeOn: boolean;
  masterVolume: number;
  setPadRecording: (id: number, isRecording: boolean) => void;
  setPadPlaying: (id: number, isPlaying: boolean) => void;
  setPadBuffer: (id: number, buffer: AudioBuffer | null, phase?: number) => void;
  setPadVolume: (id: number, volume: number) => void;
  clearPad: (id: number) => void;
  clearAllPads: () => void;
  addPad: () => void;
  setGlobalPlaying: (playing: boolean) => void;
  setTempo: (tempo: number) => void;
  setBars: (bars: number) => void;
  setMetronome: (on: boolean) => void;
  setMasterVolume: (volume: number) => void;
}

export const MIN_TEMPO = 60;
export const MAX_TEMPO = 200;

/** Keeps a tempo within MIN_TEMPO to MAX_TEMPO BPM. */
export const clampTempo = (tempo: number): number =>
  Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, tempo));

const createInitialPads = (): LoopPad[] => 
  Array.from({ length: 8 }, (_, i) => ({
    id: i,
    audioBuffer: null,
    isRecording: false,
    isPlaying: false,
    volume: 1,
    phase: 0,
  }));

export const useLooperStore = create<LooperState>((set) => ({
  pads: createInitialPads(),
  isGlobalPlaying: false,
  tempo: 120,
  bars: 2,  // 2 bars = 4 seconds at 120 BPM (most loop stations default to 1-2 bars)
  isMetronomeOn: false,
  masterVolume: 1,

  setPadRecording: (id, isRecording) =>
    set((state) => ({
      pads: state.pads.map((pad) =>
        pad.id === id ? { ...pad, isRecording } : pad
      ),
    })),

  setPadPlaying: (id, isPlaying) =>
    set((state) => ({
      pads: state.pads.map((pad) =>
        pad.id === id ? { ...pad, isPlaying } : pad
      ),
    })),

  setPadBuffer: (id, buffer, phase = 0) =>
    set((state) => ({
      pads: state.pads.map((pad) =>
        pad.id === id ? { ...pad, audioBuffer: buffer, isRecording: false, phase } : pad
      ),
    })),

  setPadVolume: (id, volume) =>
    set((state) => ({
      pads: state.pads.map((pad) =>
        pad.id === id ? { ...pad, volume } : pad
      ),
    })),

  clearPad: (id) =>
    set((state) => ({
      pads: state.pads.map((pad) =>
        pad.id === id
          ? { ...pad, audioBuffer: null, isPlaying: false, isRecording: false, phase: 0 }
          : pad
      ),
    })),

  clearAllPads: () => set({ pads: createInitialPads(), isGlobalPlaying: false }),

  addPad: () => set((state) => ({
    pads: [...state.pads, {
      id: state.pads.length,
      audioBuffer: null,
      isRecording: false,
      isPlaying: false,
      volume: 1,
      phase: 0,
    }],
  })),

  setGlobalPlaying: (playing) => set({ isGlobalPlaying: playing }),
  // A tempo that is not a number keeps the current one.
  setTempo: (tempo) =>
    set((state) => ({
      tempo: Number.isFinite(tempo) ? clampTempo(tempo) : state.tempo,
    })),
  setBars: (bars) => set({ bars }),
  setMetronome: (on) => set({ isMetronomeOn: on }),
  setMasterVolume: (volume) => set({ masterVolume: volume }),
}));
