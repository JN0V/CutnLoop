import { useEffect, useRef, useCallback, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin, { type Region } from 'wavesurfer.js/dist/plugins/regions.js';

interface WaveformProps {
  audioUrl: string | null;
  regionStart: number;
  regionEnd: number;
  currentTime: number;
  onReady: (duration: number) => void;
  onRegionChange: (start: number, end: number) => void;
  onSeek: (time: number) => void;
}

export function Waveform({
  audioUrl,
  regionStart,
  regionEnd,
  currentTime,
  onReady,
  onRegionChange,
  onSeek,
}: WaveformProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const regionsRef = useRef<RegionsPlugin | null>(null);
  const activeRegionRef = useRef<Region | null>(null);
  const [isWaveformReady, setIsWaveformReady] = useState(false);
  const [duration, setDuration] = useState(0);

  const updateRegion = useCallback((start: number, end: number) => {
    if (!regionsRef.current) return;
    
    // Remove existing region
    if (activeRegionRef.current) {
      activeRegionRef.current.remove();
    }
    
    // Add new region
    activeRegionRef.current = regionsRef.current.addRegion({
      id: 'selection',
      start,
      end,
      color: 'rgba(139, 92, 246, 0.3)',
      drag: true,
      resize: true,
    });
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const regions = RegionsPlugin.create();
    regionsRef.current = regions;

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#4a4a5a',
      progressColor: '#8b5cf6',
      cursorColor: '#ffffff',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      height: 120,
      normalize: true,
      plugins: [regions],
    });

    ws.on('ready', () => {
      const dur = ws.getDuration();
      setDuration(dur);
      onReady(dur);
      setIsWaveformReady(true);
      
      // Create initial region
      const end = Math.min(regionEnd, dur);
      updateRegion(regionStart, end);
    });

    ws.on('click', (relativeX) => {
      const time = relativeX * ws.getDuration();
      onSeek(time);
    });

    regions.on('region-updated', (region) => {
      if (region.id === 'selection') {
        onRegionChange(region.start, region.end);
      }
    });

    wavesurferRef.current = ws;

    return () => {
      ws.destroy();
      wavesurferRef.current = null;
      regionsRef.current = null;
      activeRegionRef.current = null;
    };
  }, []);

  // Load audio when URL changes
  useEffect(() => {
    if (audioUrl && wavesurferRef.current) {
      wavesurferRef.current.load(audioUrl);
    }
  }, [audioUrl]);

  // Sync region from props (only when not dragging)
  useEffect(() => {
    if (activeRegionRef.current && isWaveformReady) {
      const current = activeRegionRef.current;
      if (Math.abs(current.start - regionStart) > 0.1 || Math.abs(current.end - regionEnd) > 0.1) {
        updateRegion(regionStart, regionEnd);
      }
    }
  }, [regionStart, regionEnd, updateRegion, isWaveformReady]);

  // Update cursor position based on currentTime
  useEffect(() => {
    if (wavesurferRef.current && duration > 0 && currentTime >= 0) {
      // Move wavesurfer's cursor to current playback position
      const progress = currentTime / duration;
      wavesurferRef.current.seekTo(Math.max(0, Math.min(1, progress)));
    }
  }, [currentTime, duration]);

  // Calculate progress within the selection only
  const selectionDuration = regionEnd - regionStart;
  const progressInSelection = selectionDuration > 0 
    ? Math.max(0, Math.min(100, ((currentTime - regionStart) / selectionDuration) * 100))
    : 0;
  const isPlayingInSelection = currentTime >= regionStart && currentTime <= regionEnd;

  return (
    <div className="w-full">
      <div
        ref={containerRef}
        className="w-full bg-[var(--color-surface)] rounded-lg overflow-hidden"
      />
      {/* Playback progress bar - shows progress within selection only */}
      <div className="relative w-full h-3 mt-3 bg-[var(--color-background)] rounded-full overflow-hidden">
        <div 
          className="absolute top-0 left-0 h-full bg-[var(--color-primary)] rounded-full"
          style={{ width: `${progressInSelection}%` }}
        />
        {isPlayingInSelection && (
          <div 
            className="absolute top-1/2 -translate-y-1/2 w-4 h-4 bg-white rounded-full shadow-lg border-2 border-[var(--color-primary)]"
            style={{ left: `calc(${progressInSelection}% - 8px)` }}
          />
        )}
      </div>
      {/* Time labels */}
      <div className="flex justify-between mt-1 text-xs text-[var(--color-text-muted)]">
        <span>0:00</span>
        <span className="text-[var(--color-primary)] font-medium">
          {isPlayingInSelection ? formatTime(currentTime - regionStart) : '0:00'} / {formatTime(selectionDuration)}
        </span>
        <span>{formatTime(selectionDuration)}</span>
      </div>
    </div>
  );
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
