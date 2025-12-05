import { useCallback, useRef, useState } from 'react';
import * as Tone from 'tone';

interface UseAudioEngineOptions {
  onTimeUpdate?: (time: number) => void;
  onEnded?: () => void;
}

export function useAudioEngine(options: UseAudioEngineOptions = {}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  
  const playerRef = useRef<Tone.Player | null>(null);
  const fadeInRef = useRef<Tone.Gain | null>(null);
  const fadeOutRef = useRef<Tone.Gain | null>(null);
  const rafRef = useRef<number | null>(null);

  const loadAudio = useCallback(async (url: string) => {
    // Cleanup previous player
    if (playerRef.current) {
      playerRef.current.dispose();
    }

    await Tone.start();
    
    const player = new Tone.Player({
      url,
      onload: () => {
        setDuration(player.buffer.duration);
      },
    }).toDestination();

    playerRef.current = player;
    
    return player;
  }, []);

  const play = useCallback(async (startTime = 0, endTime?: number, fadeIn = 0, fadeOut = 0) => {
    if (!playerRef.current || !playerRef.current.loaded) return;

    await Tone.start();
    
    const player = playerRef.current;
    const actualEndTime = endTime ?? player.buffer.duration;
    const playDuration = actualEndTime - startTime;

    // Setup fade nodes
    if (fadeInRef.current) fadeInRef.current.dispose();
    if (fadeOutRef.current) fadeOutRef.current.dispose();

    const fadeGain = new Tone.Gain(fadeIn > 0 ? 0 : 1).toDestination();
    player.disconnect();
    player.connect(fadeGain);

    // Start playback
    player.start(Tone.now(), startTime, playDuration);
    setIsPlaying(true);

    // Fade in
    if (fadeIn > 0) {
      fadeGain.gain.linearRampTo(1, fadeIn, Tone.now());
    }

    // Fade out
    if (fadeOut > 0) {
      fadeGain.gain.linearRampTo(0, fadeOut, Tone.now() + playDuration - fadeOut);
    }

    // Track current time
    const startRealTime = Tone.now();
    const updateTime = () => {
      const elapsed = Tone.now() - startRealTime;
      const current = startTime + elapsed;
      
      if (current >= actualEndTime) {
        setIsPlaying(false);
        setCurrentTime(startTime);
        options.onEnded?.();
        return;
      }
      
      setCurrentTime(current);
      options.onTimeUpdate?.(current);
      rafRef.current = requestAnimationFrame(updateTime);
    };
    
    rafRef.current = requestAnimationFrame(updateTime);
  }, [options]);

  const stop = useCallback(() => {
    if (playerRef.current) {
      playerRef.current.stop();
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
    }
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const pause = useCallback(() => {
    if (playerRef.current) {
      playerRef.current.stop();
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
    }
    setIsPlaying(false);
  }, []);

  const dispose = useCallback(() => {
    stop();
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    if (fadeInRef.current) {
      fadeInRef.current.dispose();
      fadeInRef.current = null;
    }
    if (fadeOutRef.current) {
      fadeOutRef.current.dispose();
      fadeOutRef.current = null;
    }
  }, [stop]);

  return {
    loadAudio,
    play,
    stop,
    pause,
    dispose,
    isPlaying,
    duration,
    currentTime,
    setCurrentTime,
  };
}
