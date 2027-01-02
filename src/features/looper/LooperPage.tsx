import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Square, Trash2, Volume2, Plus, Download, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLooperStore, MIN_TEMPO, MAX_TEMPO } from '../../stores/looperStore';
import { Button } from '../../components/ui/Button';
import { ExportDialog } from '../../components/ui/ExportDialog';
import { LoopPad } from './LoopPad';
import { exportAudioBuffer, type ExportFormat } from '../../services/audioExporter';
import { runExport } from '../../services/exportTask';
import { mixLoops } from '../../services/loopMix';
import { loopOffset, phaseOf } from './loopClock';
import { fillLoopTail } from './loopFill';

export function LooperPage() {
  const { t } = useTranslation();
  const {
    pads,
    isGlobalPlaying,
    tempo,
    bars,
    masterVolume,
    setPadRecording,
    setPadPlaying,
    setPadBuffer,
    setPadVolume,
    clearPad,
    clearAllPads,
    addPad,
    setGlobalPlaying,
    setTempo,
    setBars,
    setMasterVolume,
  } = useLooperStore();

  // The text in the tempo field while it is being typed: `9` on the way
  // to `90` stays on screen, while the tempo stored is kept in range.
  const [tempoText, setTempoText] = useState(String(tempo));
  const [isEditingTempo, setIsEditingTempo] = useState(false);

  const [isExporting, setIsExporting] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportName, setExportName] = useState('');
  const [micPermission, setMicPermission] = useState<'granted' | 'denied' | 'prompt'>('prompt');
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const sourceNodesRef = useRef<Map<number, AudioBufferSourceNode>>(new Map());
  const gainNodesRef = useRef<Map<number, GainNode>>(new Map());
  const masterGainRef = useRef<GainNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  // The Loop Station's clock zero, on the audio clock: set by the loop
  // started when none plays, forgotten when the last loop stops.
  const clockZeroRef = useRef<number | null>(null);

  // Initialize audio context
  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext();
      masterGainRef.current = audioContextRef.current.createGain();
      masterGainRef.current.connect(audioContextRef.current.destination);
    }
    return audioContextRef.current;
  }, []);

  // Calculate loop duration based on tempo and bars
  const loopDuration = (60 / tempo) * 4 * bars; // 4 beats per bar

  // Check microphone permission on mount
  useEffect(() => {
    navigator.permissions?.query({ name: 'microphone' as PermissionName })
      .then((result) => {
        setMicPermission(result.state as 'granted' | 'denied' | 'prompt');
        result.onchange = () => setMicPermission(result.state as 'granted' | 'denied' | 'prompt');
      })
      .catch(() => setMicPermission('prompt'));
  }, []);

  // Get or create microphone stream (keep it alive to avoid interrupting audio)
  const getMicStream = useCallback(async () => {
    if (micStreamRef.current && micStreamRef.current.active) {
      return micStreamRef.current;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ 
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      } 
    });
    micStreamRef.current = stream;
    setMicPermission('granted');
    return stream;
  }, []);

  const requestMicPermission = useCallback(async () => {
    try {
      await getMicStream();
      setError(null);
      return true;
    } catch {
      setMicPermission('denied');
      setError(t('looper.micDenied'));
      return false;
    }
  }, [getMicStream, t]);

  // Start actual recording (called after countdown)
  const startActualRecording = useCallback(async (padId: number) => {
    try {
      const ctx = getAudioContext();
      const stream = await getMicStream();

      recordingChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          recordingChunksRef.current.push(e.data);
        }
      };

      let phase = 0;

      mediaRecorder.onstop = async () => {
        const blob = new Blob(recordingChunksRef.current, { type: 'audio/webm' });
        const arrayBuffer = await blob.arrayBuffer();
        const rawBuffer = await ctx.decodeAudioData(arrayBuffer);
        
        const targetSamples = Math.floor(loopDuration * ctx.sampleRate);
        const normalizedBuffer = ctx.createBuffer(
          rawBuffer.numberOfChannels,
          targetSamples,
          ctx.sampleRate
        );
        
        const copyLength = Math.min(rawBuffer.length, targetSamples);
        const targets: Float32Array[] = [];
        for (let channel = 0; channel < rawBuffer.numberOfChannels; channel++) {
          const sourceData = rawBuffer.getChannelData(channel);
          const targetData = normalizedBuffer.getChannelData(channel);
          targetData.set(sourceData.subarray(0, copyLength));
          targets.push(targetData);
        }
        // The recorder returns a little less than the loop's length:
        // its end is filled with the sound before it, not left silent.
        fillLoopTail(targets, copyLength, ctx.sampleRate);

        setPadBuffer(padId, normalizedBuffer, phase);
      };

      mediaRecorder.start();
      // Where the recording begins in the loops playing: 0 in silence.
      const isAnyLoopPlaying = sourceNodesRef.current.size > 0;
      phase = phaseOf(
        ctx.currentTime,
        isAnyLoopPlaying ? clockZeroRef.current : null,
        loopDuration
      );
      setPadRecording(padId, true);

      setTimeout(() => {
        if (mediaRecorder.state === 'recording') {
          mediaRecorder.stop();
        }
      }, loopDuration * 1000);

    } catch (error) {
      console.error('Failed to start recording:', error);
      setPadRecording(padId, false);
    }
  }, [getAudioContext, getMicStream, loopDuration, setPadBuffer, setPadRecording]);

  // Handle record with countdown
  const handleRecord = useCallback(async (padId: number) => {
    try {
      setError(null);
      const ctx = getAudioContext();
      
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      // Pre-acquire mic stream before countdown
      await getMicStream();
      
      // Start 3-second countdown
      setCountdown(3);
      
      const countdownInterval = setInterval(() => {
        setCountdown((prev) => {
          if (prev === null || prev <= 1) {
            clearInterval(countdownInterval);
            setCountdown(null);
            startActualRecording(padId);
            return null;
          }
          return prev - 1;
        });
      }, 1000);

    } catch (error) {
      console.error('Failed to start recording:', error);
      setCountdown(null);
    }
  }, [getAudioContext, getMicStream, startActualRecording]);

  const handleStopRecord = useCallback((padId: number) => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setPadRecording(padId, false);
  }, [setPadRecording]);

  const handlePlayPad = useCallback((padId: number) => {
    const pad = pads.find((p) => p.id === padId);
    if (!pad?.audioBuffer) return;

    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    // Stop existing source if playing
    const existingSource = sourceNodesRef.current.get(padId);
    if (existingSource) {
      existingSource.stop();
      sourceNodesRef.current.delete(padId);
    }

    // Create new source
    const source = ctx.createBufferSource();
    source.buffer = pad.audioBuffer;
    source.loop = true;

    // Create gain node for this pad
    let gainNode = gainNodesRef.current.get(padId);
    if (!gainNode) {
      gainNode = ctx.createGain();
      gainNode.connect(masterGainRef.current!);
      gainNodesRef.current.set(padId, gainNode);
    }
    gainNode.gain.value = pad.volume;

    source.connect(gainNode);
    // The first loop sets the clock; the others join it in time.
    const now = ctx.currentTime;
    if (sourceNodesRef.current.size === 0 || clockZeroRef.current === null) {
      clockZeroRef.current = now - pad.phase;
      source.start();
    } else {
      source.start(
        0,
        loopOffset(now, clockZeroRef.current, pad.phase, pad.audioBuffer.duration)
      );
    }

    sourceNodesRef.current.set(padId, source);
    setPadPlaying(padId, true);
  }, [pads, getAudioContext, setPadPlaying]);

  const handleStopPad = useCallback((padId: number) => {
    const source = sourceNodesRef.current.get(padId);
    if (source) {
      source.stop();
      sourceNodesRef.current.delete(padId);
    }
    if (sourceNodesRef.current.size === 0) {
      clockZeroRef.current = null;
    }
    setPadPlaying(padId, false);
  }, [setPadPlaying]);

  const handleClearPad = useCallback((padId: number) => {
    handleStopPad(padId);
    clearPad(padId);
  }, [handleStopPad, clearPad]);

  const handleVolumeChange = useCallback((padId: number, volume: number) => {
    setPadVolume(padId, volume);
    const gainNode = gainNodesRef.current.get(padId);
    if (gainNode) {
      gainNode.gain.value = volume;
    }
  }, [setPadVolume]);

  const handlePlayAll = useCallback(() => {
    pads.forEach((pad) => {
      if (pad.audioBuffer && !pad.isPlaying) {
        handlePlayPad(pad.id);
      }
    });
    setGlobalPlaying(true);
  }, [pads, handlePlayPad, setGlobalPlaying]);

  const handleStopAll = useCallback(() => {
    pads.forEach((pad) => {
      if (pad.isPlaying) {
        handleStopPad(pad.id);
      }
    });
    setGlobalPlaying(false);
  }, [pads, handleStopPad, setGlobalPlaying]);

  const handleClearAll = useCallback(() => {
    handleStopAll();
    clearAllPads();
  }, [handleStopAll, clearAllPads]);

  // Export all pads mixed together with format choice
  const doExport = useCallback(async (filename: string, format: ExportFormat) => {
    const padsWithAudio = pads.filter((p) => p.audioBuffer !== null);
    if (padsWithAudio.length === 0) return;

    await runExport(setIsExporting, async () => {
      const ctx = getAudioContext();

      // The file starts where Play starts: at the first sample of the
      // first pad with a loop, which Play starts from its beginning and
      // which sets the clock. Each loop falls at its phase counted from
      // that pad's, as on Play, and every shorter loop repeats until the
      // end of the longest.
      const playStartPhase = padsWithAudio[0].phase;
      const layers = padsWithAudio.map((pad) => {
        const buffer = pad.audioBuffer!;
        const channels: Float32Array[] = [];
        for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) {
          channels.push(buffer.getChannelData(c));
        }
        return {
          channels,
          volume: pad.volume,
          startSample: Math.round((pad.phase - playStartPhase) * buffer.sampleRate),
        };
      });
      const [left, right] = mixLoops(layers, masterVolume);

      const mixBuffer = ctx.createBuffer(2, Math.max(1, left.length), ctx.sampleRate);
      mixBuffer.getChannelData(0).set(left);
      mixBuffer.getChannelData(1).set(right);
      await exportAudioBuffer(mixBuffer, filename, format);
    });
  }, [pads, masterVolume, getAudioContext]);

  // Update master volume
  useEffect(() => {
    if (masterGainRef.current) {
      masterGainRef.current.gain.value = masterVolume;
    }
  }, [masterVolume]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      sourceNodesRef.current.forEach((source) => source.stop());
      audioContextRef.current?.close();
      // Stop mic stream on unmount
      micStreamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  const hasAnyPad = pads.some((p) => p.audioBuffer !== null);
  const isAnyRecording = pads.some((p) => p.isRecording);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">{t('looper.title')}</h2>
          <p className="text-[var(--color-text-muted)] text-sm mt-1">
            {t('looper.subtitle')}
          </p>
        </div>
        {hasAnyPad && (
          <Button variant="ghost" size="sm" onClick={handleClearAll}>
            <Trash2 className="w-4 h-4" />
            {t('looper.clearAll')}
          </Button>
        )}
      </div>

      {/* Microphone permission warning */}
      {micPermission === 'denied' && (
        <div className="bg-red-500/20 border border-red-500 rounded-xl p-4 text-center">
          <p className="text-red-400">{t('looper.micDenied')}</p>
          <p className="text-sm text-[var(--color-text-muted)] mt-1">{t('looper.micDeniedHelp')}</p>
        </div>
      )}

      {micPermission === 'prompt' && (
        <div className="bg-[var(--color-surface)] rounded-xl p-4 text-center">
          <p className="text-[var(--color-text-muted)] mb-3">{t('looper.micRequired')}</p>
          <Button onClick={requestMicPermission}>
            {t('looper.allowMic')}
          </Button>
        </div>
      )}

      {error && (
        <div className="bg-red-500/20 border border-red-500 rounded-xl p-3 text-red-400 text-center">
          {error}
        </div>
      )}

      {/* Settings */}
      <div className="flex flex-wrap items-center gap-6 bg-[var(--color-surface)] rounded-xl p-4">
        {/* Tempo */}
        <div className="flex items-center gap-3">
          <label className="text-sm text-[var(--color-text-muted)]">{t('looper.tempo')}</label>
          <input
            type="number"
            min={MIN_TEMPO}
            max={MAX_TEMPO}
            value={isEditingTempo ? tempoText : String(tempo)}
            onFocus={() => {
              setTempoText(String(tempo));
              setIsEditingTempo(true);
            }}
            onChange={(e) => {
              setTempoText(e.target.value);
              setTempo(parseInt(e.target.value) || 120);
            }}
            onBlur={() => {
              setIsEditingTempo(false);
            }}
            className="w-20 bg-[var(--color-background)] border border-[var(--color-border)] rounded-lg px-3 py-1.5 text-white text-center"
          />
          <span className="text-sm text-[var(--color-text-muted)]">{t('looper.bpm')}</span>
        </div>

        {/* Bars */}
        <div className="flex items-center gap-3">
          <label className="text-sm text-[var(--color-text-muted)]">{t('looper.bars')}</label>
          <select
            value={bars}
            onChange={(e) => setBars(parseInt(e.target.value))}
            className="bg-[var(--color-background)] border border-[var(--color-border)] rounded-lg px-3 py-1.5 text-white"
          >
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={4}>4</option>
            <option value={8}>8</option>
          </select>
        </div>

        {/* Loop duration display */}
        <div className="text-sm text-[var(--color-accent)] font-medium">
          {loopDuration.toFixed(1)}s {t('looper.perLoop')}
        </div>

        {/* Master Volume */}
        <div className="flex items-center gap-2 ml-auto">
          <Volume2 className="w-4 h-4 text-[var(--color-text-muted)]" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.1}
            value={masterVolume}
            onChange={(e) => setMasterVolume(parseFloat(e.target.value))}
            className="w-24 h-2 accent-[var(--color-accent)]"
          />
        </div>
      </div>

      {/* Pad Grid - responsive: 2 cols on mobile, 4 on tablet+ */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {pads.map((pad) => (
          <LoopPad
            key={pad.id}
            pad={pad}
            tempo={tempo}
            bars={bars}
            onRecord={() => handleRecord(pad.id)}
            onStopRecord={() => handleStopRecord(pad.id)}
            onPlay={() => handlePlayPad(pad.id)}
            onStop={() => handleStopPad(pad.id)}
            onClear={() => handleClearPad(pad.id)}
            onVolumeChange={(vol) => handleVolumeChange(pad.id, vol)}
            disabled={isAnyRecording && !pad.isRecording}
          />
        ))}
      </div>

      {/* Add Pad Button */}
      <button
        onClick={addPad}
        className="flex items-center justify-center gap-2 p-4 border-2 border-dashed border-[var(--color-border)] rounded-xl hover:border-[var(--color-accent)] hover:bg-[var(--color-surface)] transition-all active:scale-[0.98]"
      >
        <Plus className="w-5 h-5 text-[var(--color-text-muted)]" />
        <span className="text-[var(--color-text-muted)]">{t('looper.addPad')}</span>
      </button>

      {/* Global Controls */}
      <div className="flex flex-wrap items-center gap-4 bg-[var(--color-surface)] rounded-xl p-4">
        {isGlobalPlaying ? (
          <Button onClick={handleStopAll} size="lg" variant="danger">
            <Square className="w-5 h-5" />
            {t('common.stop')}
          </Button>
        ) : (
          <Button onClick={handlePlayAll} size="lg" disabled={!hasAnyPad}>
            <Play className="w-5 h-5" />
            {t('common.play')}
          </Button>
        )}

        <div className="text-sm text-[var(--color-text-muted)]">
          {pads.filter((p) => p.audioBuffer).length} / {pads.length} pads
        </div>

        {/* Export button */}
        <Button
          variant="secondary"
          size="lg"
          className="ml-auto"
          onClick={() => {
            setExportName(`loop_mix_${Date.now()}`);
            setShowExportDialog(true);
          }}
          disabled={isExporting || !hasAnyPad}
        >
          {isExporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
          {isExporting ? t('ringtone.exporting') : t('looper.exportMix')}
        </Button>
      </div>

      {/* Countdown overlay */}
      {countdown !== null && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="text-center">
            <div className="text-8xl font-bold text-white mb-4">{countdown}</div>
            <div className="text-xl text-[var(--color-text-muted)]">{t('looper.countdown')}</div>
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
