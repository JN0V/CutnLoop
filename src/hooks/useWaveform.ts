import { useEffect, useRef, useCallback, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.js';

interface UseWaveformOptions {
  container: React.RefObject<HTMLDivElement>;
  onReady?: (duration: number) => void;
  onRegionUpdate?: (start: number, end: number) => void;
  onTimeUpdate?: (time: number) => void;
}

export function useWaveform({ container, onReady, onRegionUpdate, onTimeUpdate }: UseWaveformOptions) {
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const regionsRef = useRef<RegionsPlugin | null>(null);
  const [isReady, setIsReady] = useState(false);
  // The instance as state, so that it can be returned without reading a ref during render.
  const [wavesurfer, setWavesurfer] = useState<WaveSurfer | null>(null);

  const initWaveSurfer = useCallback(() => {
    if (!container.current || wavesurferRef.current) return;

    const regions = RegionsPlugin.create();
    regionsRef.current = regions;

    const ws = WaveSurfer.create({
      container: container.current,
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
      setIsReady(true);
      onReady?.(ws.getDuration());
      
      // Create initial region
      const duration = ws.getDuration();
      const regionEnd = Math.min(30, duration);
      
      regions.addRegion({
        id: 'selection',
        start: 0,
        end: regionEnd,
        color: 'rgba(139, 92, 246, 0.3)',
        drag: true,
        resize: true,
      });
    });

    ws.on('timeupdate', (time) => {
      onTimeUpdate?.(time);
    });

    regions.on('region-updated', (region) => {
      if (region.id === 'selection') {
        onRegionUpdate?.(region.start, region.end);
      }
    });

    wavesurferRef.current = ws;
    setWavesurfer(ws);
  }, [container, onReady, onRegionUpdate, onTimeUpdate]);

  const loadAudio = useCallback(async (url: string) => {
    if (!wavesurferRef.current) {
      initWaveSurfer();
    }
    
    await wavesurferRef.current?.load(url);
  }, [initWaveSurfer]);

  const play = useCallback((start?: number) => {
    if (!wavesurferRef.current) return;
    
    if (start !== undefined) {
      wavesurferRef.current.setTime(start);
    }
    wavesurferRef.current.play();
  }, []);

  const pause = useCallback(() => {
    wavesurferRef.current?.pause();
  }, []);

  const stop = useCallback(() => {
    wavesurferRef.current?.stop();
  }, []);

  const setRegion = useCallback((start: number, end: number) => {
    const regions = regionsRef.current;
    if (!regions) return;

    regions.getRegions().forEach((r) => r.remove());
    regions.addRegion({
      id: 'selection',
      start,
      end,
      color: 'rgba(139, 92, 246, 0.3)',
      drag: true,
      resize: true,
    });
  }, []);

  const destroy = useCallback(() => {
    wavesurferRef.current?.destroy();
    wavesurferRef.current = null;
    regionsRef.current = null;
    setWavesurfer(null);
    setIsReady(false);
  }, []);

  useEffect(() => {
    return () => {
      destroy();
    };
  }, [destroy]);

  return {
    loadAudio,
    play,
    pause,
    stop,
    setRegion,
    destroy,
    isReady,
    wavesurfer,
  };
}
