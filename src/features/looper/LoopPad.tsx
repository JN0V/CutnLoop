import { useEffect, useState } from 'react';
import { Mic, Square, Play, Trash2, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LoopPad as LoopPadType } from '../../stores/looperStore';

interface LoopPadProps {
  pad: LoopPadType;
  tempo: number;
  bars: number;
  onRecord: () => void;
  onStopRecord: () => void;
  onPlay: () => void;
  onStop: () => void;
  onClear: () => void;
  onVolumeChange: (volume: number) => void;
  disabled?: boolean;
}

export function LoopPad({
  pad,
  tempo,
  bars,
  onRecord,
  onStopRecord,
  onPlay,
  onStop,
  onClear,
  onVolumeChange,
  disabled,
}: LoopPadProps) {
  const { t } = useTranslation();
  const hasAudio = pad.audioBuffer !== null;
  const [beatIndex, setBeatIndex] = useState(0);
  
  // Beat interval in ms (4 beats per bar)
  const beatInterval = (60 / tempo) * 1000;
  const totalBeats = bars * 4;
  
  // Restart the beat when recording stops, adjusted during render rather than in an effect.
  const [wasRecording, setWasRecording] = useState(pad.isRecording);
  if (wasRecording !== pad.isRecording) {
    setWasRecording(pad.isRecording);
    if (!pad.isRecording) setBeatIndex(0);
  }

  // Sync flash to tempo when recording
  useEffect(() => {
    if (!pad.isRecording) return;
    
    const interval = setInterval(() => {
      setBeatIndex((prev) => (prev + 1) % totalBeats);
    }, beatInterval);
    
    return () => clearInterval(interval);
  }, [pad.isRecording, beatInterval, totalBeats]);

  const getPadColor = () => {
    if (pad.isRecording) {
      // Flash on beat, brighter on first beat of bar
      const isFirstBeat = beatIndex % 4 === 0;
      return isFirstBeat ? 'bg-red-400' : 'bg-red-600';
    }
    if (pad.isPlaying) return 'bg-green-500';
    if (hasAudio) return 'bg-[var(--color-primary)]';
    return 'bg-[var(--color-surface)] hover:bg-[var(--color-surface-hover)]';
  };

  const handleMainClick = () => {
    if (pad.isRecording) {
      onStopRecord();
    } else if (hasAudio) {
      if (pad.isPlaying) {
        onStop();
      } else {
        onPlay();
      }
    } else {
      onRecord();
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Main pad button */}
      <button
        onClick={handleMainClick}
        disabled={disabled && !pad.isRecording}
        className={`
          relative aspect-square rounded-xl transition-all transform active:scale-95
          flex flex-col items-center justify-center gap-2
          ${getPadColor()}
          ${disabled && !pad.isRecording ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
          border-2 border-transparent hover:border-white/20
        `}
      >
        <span className="absolute top-2 left-2 text-xs font-bold opacity-50">
          {pad.id + 1}
        </span>

        {pad.isRecording ? (
          <>
            {/* Beat progress indicator */}
            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-black/30 rounded-b-xl overflow-hidden">
              <div 
                className="h-full bg-white transition-all duration-100"
                style={{ width: `${((beatIndex + 1) / totalBeats) * 100}%` }}
              />
            </div>
            <Square className="w-8 h-8 text-white" />
            <span className="text-xs text-white font-medium">{beatIndex + 1}/{totalBeats}</span>
          </>
        ) : hasAudio ? (
          <>
            {pad.isPlaying ? (
              <Square className="w-8 h-8 text-white" />
            ) : (
              <Play className="w-8 h-8 text-white" />
            )}
          </>
        ) : (
          <>
            <Mic className="w-8 h-8 text-[var(--color-text-muted)]" />
            <span className="text-xs text-[var(--color-text-muted)]">{t('looper.record')}</span>
          </>
        )}
      </button>

      {/* Controls */}
      {hasAudio && (
        <div className="flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-[var(--color-text-muted)] flex-shrink-0" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.1}
            value={pad.volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            className="flex-1 h-2 accent-[var(--color-primary)]"
          />
          <button
            onClick={onClear}
            className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--color-text-muted)] hover:text-red-400 hover:bg-red-500/10 rounded-lg active:scale-95"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}
