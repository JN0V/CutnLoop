import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Play, Pause, Square, Download, Trash2, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import * as Tone from 'tone';
import { useMixerStore, type MixerTrack as MixerTrackType } from '../../stores/mixerStore';
import { useAppStore } from '../../stores/appStore';
import { Button } from '../../components/ui/Button';
import { FileDropzone } from '../../components/ui/FileDropzone';
import { ExportDialog } from '../../components/ui/ExportDialog';
import { MixerTrack } from './MixerTrack';
import { exportAudioBuffer, type ExportFormat } from '../../services/audioExporter';
import { runExport } from '../../services/exportTask';
import { applyGainPoints, trackGainPoints } from '../../services/fades';

export function MixerPage() {
  const { t } = useTranslation();
  const { tracks, isPlaying, currentTime, totalDuration, addTrack, removeTrack, updateTrack, setIsPlaying, setCurrentTime, clearTracks } = useMixerStore();
  const { sharedAudio, setSharedAudio } = useAppStore();
  
  const [isExporting, setIsExporting] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportName, setExportName] = useState('');
  const playersRef = useRef<Map<string, Tone.Player>>(new Map());
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  // Each start of playback, and each Pause or Stop, opens a new session:
  // a start still loading when its session is over never sounds.
  const sessionRef = useRef(0);
  // True while a tap on Play is still loading its tracks: a second tap
  // then starts nothing more.
  const startingRef = useRef(false);

  // Load shared audio on mount
  useEffect(() => {
    if (sharedAudio.file && sharedAudio.url && tracks.length === 0) {
      addTrack(sharedAudio.file);
    }
  }, []);

  const handleAddTrack = useCallback((file: File) => {
    addTrack(file);
    setSharedAudio({ file, url: URL.createObjectURL(file), name: file.name });
  }, [addTrack, setSharedAudio]);

  const handleTrackReady = useCallback((trackId: string, duration: number) => {
    updateTrack(trackId, { duration });
  }, [updateTrack]);

  const gainNodesRef = useRef<Map<string, Tone.Gain>>(new Map());
  const panNodesRef = useRef<Map<string, Tone.Panner>>(new Map());

  // Ends the current session: stops every player, those still loading
  // included, and the clock.
  const haltPlayback = useCallback(() => {
    sessionRef.current += 1;
    startingRef.current = false;
    playersRef.current.forEach((player) => player.stop());
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  const handleStop = useCallback(() => {
    haltPlayback();
    setIsPlaying(false);
    setCurrentTime(0);
  }, [haltPlayback, setIsPlaying, setCurrentTime]);

  const startPlayback = useCallback(async (isCurrent: () => boolean) => {
    await Tone.start();
    if (!isCurrent()) return;
    
    // Create players for all tracks
    const chains: Array<{ track: MixerTrackType; player: Tone.Player; gainNode: Tone.Gain }> = [];
    for (const track of tracks) {
      if (!track.url || track.muted) continue;
      
      // Clean up existing nodes
      playersRef.current.get(track.id)?.dispose();
      gainNodesRef.current.get(track.id)?.dispose();
      panNodesRef.current.get(track.id)?.dispose();
      
      // Create audio chain: Player -> Gain -> Panner -> Destination
      const player = new Tone.Player(track.url);
      const gainNode = new Tone.Gain(track.fadeIn > 0 ? 0 : track.volume);
      const panNode = new Tone.Panner(track.pan);
      
      player.connect(gainNode);
      gainNode.connect(panNode);
      panNode.toDestination();
      
      // Known before it loads, so Pause, Stop and leaving the page reach it.
      playersRef.current.set(track.id, player);
      gainNodesRef.current.set(track.id, gainNode);
      panNodesRef.current.set(track.id, panNode);
      chains.push({ track, player, gainNode });
    }

    // Every track loads before any starts: the audio clock moves on while
    // they load, so a track started as soon as it loads would come in
    // late against those loaded before it.
    await Promise.all(chains.map(({ track, player }) => player.load(track.url!)));
    // Paused, stopped or left while loading: this start is over.
    if (!isCurrent()) return;

    // One time for all: each track is placed against it as in the export.
    const now = Tone.now();

    for (const { track, player, gainNode } of chains) {
      // Calculate when this track should start based on offset
      const trackStartTime = track.startOffset - currentTime;
      const audioOffset = currentTime > track.startOffset ? currentTime - track.startOffset : 0;
      
      if (trackStartTime > 0) {
        // Track starts later - schedule it
        player.start(now + trackStartTime, 0);
        // Schedule fade in
        if (track.fadeIn > 0) {
          gainNode.gain.setValueAtTime(0, now + trackStartTime);
          gainNode.gain.linearRampToValueAtTime(track.volume, now + trackStartTime + track.fadeIn);
        }
      } else if (audioOffset < track.duration) {
        // Track should be playing now - start with offset
        player.start(now, audioOffset);
        // Apply fade in if we're still within fade range
        if (track.fadeIn > 0 && audioOffset < track.fadeIn) {
          const fadeProgress = audioOffset / track.fadeIn;
          gainNode.gain.setValueAtTime(track.volume * fadeProgress, now);
          gainNode.gain.linearRampToValueAtTime(track.volume, now + (track.fadeIn - audioOffset));
        } else {
          gainNode.gain.setValueAtTime(track.volume, now);
        }
      }
      
      // Schedule fade out
      if (track.fadeOut > 0) {
        const fadeOutStart = track.startOffset + track.duration - track.fadeOut;
        const fadeOutStartTime = fadeOutStart - currentTime;
        if (fadeOutStartTime > 0) {
          gainNode.gain.setValueAtTime(track.volume, now + fadeOutStartTime);
          gainNode.gain.linearRampToValueAtTime(0, now + fadeOutStartTime + track.fadeOut);
        }
      }
    }

    setIsPlaying(true);
    startTimeRef.current = now - currentTime;

    const updateTime = () => {
      if (!isCurrent()) return;
      const elapsed = Tone.now() - startTimeRef.current;
      if (elapsed >= totalDuration) {
        handleStop();
        return;
      }
      setCurrentTime(elapsed);
      rafRef.current = requestAnimationFrame(updateTime);
    };
    rafRef.current = requestAnimationFrame(updateTime);
  }, [tracks, currentTime, totalDuration, setIsPlaying, setCurrentTime, handleStop]);

  const handlePlay = useCallback(async () => {
    // A second tap while the first is still loading starts nothing more.
    if (startingRef.current) return;
    haltPlayback();
    const session = sessionRef.current;
    startingRef.current = true;
    const isCurrent = () => sessionRef.current === session;
    try {
      await startPlayback(isCurrent);
    } finally {
      // A start that failed leaves Play free for the next tap.
      if (isCurrent()) startingRef.current = false;
    }
  }, [haltPlayback, startPlayback]);

  // Update volume/pan in real-time
  const handleTrackUpdate = useCallback((trackId: string, updates: Partial<MixerTrackType>) => {
    updateTrack(trackId, updates);
    
    // Update gain node in real-time
    if ('volume' in updates && updates.volume !== undefined) {
      const gainNode = gainNodesRef.current.get(trackId);
      if (gainNode) {
        gainNode.gain.rampTo(updates.volume, 0.1);
      }
    }
    
    // Update pan node in real-time
    if ('pan' in updates && updates.pan !== undefined) {
      const panNode = panNodesRef.current.get(trackId);
      if (panNode) {
        panNode.pan.rampTo(updates.pan, 0.1);
      }
    }
    
    // Handle mute
    if ('muted' in updates) {
      const gainNode = gainNodesRef.current.get(trackId);
      const track = tracks.find(t => t.id === trackId);
      if (gainNode && track) {
        gainNode.gain.rampTo(updates.muted ? 0 : track.volume, 0.1);
      }
    }
  }, [updateTrack, tracks]);

  const handlePause = useCallback(() => {
    haltPlayback();
    setIsPlaying(false);
  }, [haltPlayback, setIsPlaying]);

  // Clear All takes the controls away: the sound goes with them.
  const handleClearAll = useCallback(() => {
    handleStop();
    playersRef.current.forEach((player) => player.dispose());
    playersRef.current.clear();
    gainNodesRef.current.forEach((node) => node.dispose());
    gainNodesRef.current.clear();
    panNodesRef.current.forEach((node) => node.dispose());
    panNodesRef.current.clear();
    clearTracks();
  }, [handleStop, clearTracks]);

  // Stop playback and clean up when removing a track
  const handleRemoveTrack = useCallback((trackId: string) => {
    // Stop and dispose player for this track
    const player = playersRef.current.get(trackId);
    if (player) {
      player.stop();
      player.dispose();
      playersRef.current.delete(trackId);
    }
    gainNodesRef.current.get(trackId)?.dispose();
    gainNodesRef.current.delete(trackId);
    panNodesRef.current.get(trackId)?.dispose();
    panNodesRef.current.delete(trackId);
    
    // Stop all playback if currently playing
    if (isPlaying) {
      handleStop();
    }
    
    removeTrack(trackId);
  }, [isPlaying, handleStop, removeTrack]);

  const doExport = useCallback(async (filename: string, format: ExportFormat) => {
    if (tracks.length === 0) return;
    await runExport(setIsExporting, async () => {
      const sampleRate = 44100;
      const offlineContext = new OfflineAudioContext(2, Math.ceil(totalDuration * sampleRate), sampleRate);

      for (const track of tracks) {
        if (!track.url || track.muted) continue;

        const response = await fetch(track.url);
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await offlineContext.decodeAudioData(arrayBuffer);

        const source = offlineContext.createBufferSource();
        source.buffer = audioBuffer;

        const gainNode = offlineContext.createGain();
        const points = trackGainPoints({
          volume: track.volume,
          startOffset: track.startOffset,
          duration: track.duration || audioBuffer.duration,
          fadeIn: track.fadeIn,
          fadeOut: track.fadeOut,
        });
        applyGainPoints(gainNode.gain, points);

        const panNode = offlineContext.createStereoPanner();
        panNode.pan.value = track.pan;

        source.connect(gainNode);
        gainNode.connect(panNode);
        panNode.connect(offlineContext.destination);

        source.start(track.startOffset);
      }

      const renderedBuffer = await offlineContext.startRendering();
      await exportAudioBuffer(renderedBuffer, filename, format);
    });
  }, [tracks, totalDuration]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      playersRef.current.forEach((player) => player.dispose());
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">{t('mixer.title')}</h2>
          <p className="text-[var(--color-text-muted)] text-sm mt-1">
            {t('mixer.subtitle')}
          </p>
        </div>
        {tracks.length > 0 && (
          <Button variant="ghost" size="sm" onClick={handleClearAll}>
            <Trash2 className="w-4 h-4" />
            {t('looper.clearAll')}
          </Button>
        )}
      </div>

      {/* Tracks */}
      {tracks.length === 0 ? (
        <FileDropzone onFileSelect={handleAddTrack} />
      ) : (
        <div className="flex flex-col gap-4">
          {/* Track list */}
          <div className="flex flex-col gap-3">
            {tracks.map((track) => (
              <MixerTrack
                key={track.id}
                track={track}
                maxDuration={totalDuration}
                onUpdate={(updates) => handleTrackUpdate(track.id, updates)}
                onRemove={() => handleRemoveTrack(track.id)}
                onReady={(duration) => handleTrackReady(track.id, duration)}
              />
            ))}
          </div>

          {/* Add track button */}
          <label className="flex items-center justify-center gap-2 p-4 border-2 border-dashed border-[var(--color-border)] rounded-xl cursor-pointer hover:border-[var(--color-secondary)] hover:bg-[var(--color-surface)] transition-all">
            <Plus className="w-5 h-5 text-[var(--color-text-muted)]" />
            <span className="text-[var(--color-text-muted)]">{t('mixer.addTrack')}</span>
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleAddTrack(e.target.files[0])}
            />
          </label>

          {/* Timeline */}
          <div className="bg-[var(--color-surface)] rounded-xl p-4">
            <div className="flex items-center gap-4 mb-3">
              <span className="text-sm font-mono text-white">{formatTime(currentTime)}</span>
              <div className="flex-1 h-2 bg-[var(--color-background)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--color-secondary)] transition-all"
                  style={{ width: totalDuration > 0 ? `${(currentTime / totalDuration) * 100}%` : '0%' }}
                />
              </div>
              <span className="text-sm font-mono text-[var(--color-text-muted)]">{formatTime(totalDuration)}</span>
            </div>

            {/* Controls */}
            <div className="flex items-center gap-4">
              <div className="flex gap-2">
                {isPlaying ? (
                  <Button onClick={handlePause} size="lg">
                    <Pause className="w-5 h-5" />
                    {t('common.pause')}
                  </Button>
                ) : (
                  <Button onClick={handlePlay} size="lg" disabled={tracks.length === 0}>
                    <Play className="w-5 h-5" />
                    {t('common.play')}
                  </Button>
                )}
                <Button variant="secondary" onClick={handleStop} size="lg">
                  <Square className="w-5 h-5" />
                </Button>
              </div>

              <Button
                variant="secondary"
                size="lg"
                className="ml-auto"
                onClick={() => {
                  setExportName(`mix_${Date.now()}`);
                  setShowExportDialog(true);
                }}
                disabled={isExporting || tracks.length === 0}
              >
                {isExporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
                {isExporting ? t('ringtone.exporting') : t('common.export')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Export dialog */}
      <ExportDialog
        isOpen={showExportDialog}
        onClose={() => setShowExportDialog(false)}
        onExport={doExport}
        defaultFilename={exportName}
      />
    </div>
  );
}
