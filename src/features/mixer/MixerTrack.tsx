import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Trash2, GripVertical } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import WaveSurfer from 'wavesurfer.js';
import type { MixerTrack as MixerTrackType } from '../../stores/mixerStore';

interface MixerTrackProps {
  track: MixerTrackType;
  maxDuration: number;
  onUpdate: (updates: Partial<MixerTrackType>) => void;
  onRemove: () => void;
  onReady: (duration: number) => void;
}

export function MixerTrack({ track, maxDuration, onUpdate, onRemove, onReady }: MixerTrackProps) {
  const { t } = useTranslation();
  const waveformRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  
  // Calculate proportional width based on track duration vs max duration
  const widthPercent = maxDuration > 0 && track.duration > 0 
    ? Math.min(100, (track.duration / maxDuration) * 100) 
    : 100;

  useEffect(() => {
    if (!waveformRef.current || !track.url) return;

    const ws = WaveSurfer.create({
      container: waveformRef.current,
      waveColor: track.muted ? '#4a4a5a' : '#06b6d4',
      progressColor: track.muted ? '#3a3a4a' : '#0891b2',
      cursorWidth: 0,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      height: 60,
      normalize: true,
    });

    ws.load(track.url);

    ws.on('ready', () => {
      setIsLoaded(true);
      onReady(ws.getDuration());
    });

    wavesurferRef.current = ws;

    return () => {
      ws.destroy();
    };
  }, [track.url]);

  // Update colors when muted changes
  useEffect(() => {
    if (wavesurferRef.current) {
      wavesurferRef.current.setOptions({
        waveColor: track.muted ? '#4a4a5a' : '#06b6d4',
        progressColor: track.muted ? '#3a3a4a' : '#0891b2',
      });
    }
  }, [track.muted]);

  return (
    <div className={`bg-[var(--color-surface)] rounded-xl p-4 ${track.muted ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-4">
        {/* Drag handle */}
        <div className="cursor-grab text-[var(--color-text-muted)] hover:text-white">
          <GripVertical className="w-5 h-5" />
        </div>

        {/* Track info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <input
              type="text"
              value={track.name}
              onChange={(e) => onUpdate({ name: e.target.value })}
              className="bg-transparent border-none text-white font-medium focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)] rounded px-1 -ml-1"
            />
            <span className="text-xs text-[var(--color-text-muted)]">
              {isLoaded ? `${track.duration.toFixed(1)}s` : t('common.loading')}
            </span>
          </div>
          
          {/* Waveform - with offset positioning */}
          <div className="w-full bg-[var(--color-background)] rounded overflow-hidden relative">
            <div 
              ref={waveformRef} 
              className="rounded overflow-hidden" 
              style={{ 
                width: `${widthPercent}%`,
                marginLeft: maxDuration > 0 ? `${(track.startOffset / maxDuration) * 100}%` : 0,
              }}
            />
          </div>
          
          {/* Offset & Fade controls */}
          <div className="flex items-center gap-4 mt-2 text-xs">
            <div className="flex items-center gap-1">
              <span className="text-[var(--color-text-muted)]">{t('mixer.startAt')}:</span>
              <input
                type="number"
                min={0}
                max={maxDuration - track.duration}
                step={0.5}
                value={track.startOffset.toFixed(1)}
                onChange={(e) => onUpdate({ startOffset: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-16 bg-[var(--color-background)] border border-[var(--color-border)] rounded px-2 py-1 text-white text-center"
              />
              <span className="text-[var(--color-text-muted)]">s</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[var(--color-text-muted)]">{t('mixer.fadeIn')}:</span>
              <input
                type="number"
                min={0}
                max={track.duration / 2}
                step={0.5}
                value={track.fadeIn.toFixed(1)}
                onChange={(e) => onUpdate({ fadeIn: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-14 bg-[var(--color-background)] border border-[var(--color-border)] rounded px-2 py-1 text-white text-center"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[var(--color-text-muted)]">{t('mixer.fadeOut')}:</span>
              <input
                type="number"
                min={0}
                max={track.duration / 2}
                step={0.5}
                value={track.fadeOut.toFixed(1)}
                onChange={(e) => onUpdate({ fadeOut: Math.max(0, parseFloat(e.target.value) || 0) })}
                className="w-14 bg-[var(--color-background)] border border-[var(--color-border)] rounded px-2 py-1 text-white text-center"
              />
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-col gap-2">
          {/* Volume */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => onUpdate({ muted: !track.muted })}
              className={`p-1.5 rounded ${track.muted ? 'bg-red-500/20 text-red-400' : 'hover:bg-[var(--color-surface-hover)]'}`}
            >
              {track.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={track.volume}
              onChange={(e) => onUpdate({ volume: parseFloat(e.target.value) })}
              className="w-20 h-1.5 accent-[var(--color-secondary)]"
              disabled={track.muted}
            />
          </div>

          {/* Pan */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--color-text-muted)] w-6">L</span>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.1}
              value={track.pan}
              onChange={(e) => onUpdate({ pan: parseFloat(e.target.value) })}
              className="w-16 h-1.5 accent-[var(--color-primary)]"
            />
            <span className="text-xs text-[var(--color-text-muted)] w-6">R</span>
          </div>
        </div>

        {/* Delete */}
        <button
          onClick={onRemove}
          className="p-2 text-[var(--color-text-muted)] hover:text-red-400 hover:bg-red-500/10 rounded"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
