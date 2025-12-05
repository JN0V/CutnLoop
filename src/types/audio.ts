export interface AudioRegion {
  id: string;
  start: number;
  end: number;
  fadeIn: number;
  fadeOut: number;
}

export interface AudioTrack {
  id: string;
  name: string;
  url: string;
  duration: number;
  volume: number;
  muted: boolean;
  regions: AudioRegion[];
}

export interface LoopPad {
  id: string;
  name: string;
  audioBuffer: AudioBuffer | null;
  isRecording: boolean;
  isPlaying: boolean;
  volume: number;
}

export type AppMode = 'home' | 'ringtone' | 'mixer' | 'looper';

export interface ExportOptions {
  format: 'mp3' | 'wav';
  quality: number;
  normalize: boolean;
}
