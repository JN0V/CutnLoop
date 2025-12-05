import { useEffect, useCallback, useState } from 'react';
import { Play, Pause, Square, RotateCcw, Loader2, Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRingtoneStore } from '../../stores/ringtoneStore';
import { useAppStore } from '../../stores/appStore';
import { useAudioEngine } from '../../hooks/useAudioEngine';
import { FileDropzone } from '../../components/ui/FileDropzone';
import { Button } from '../../components/ui/Button';
import { Slider } from '../../components/ui/Slider';
import { ExportDialog } from '../../components/ui/ExportDialog';
import { Waveform } from './Waveform';
import { exportAudio, type ExportFormat } from '../../services/audioExporter';

export function RingtonePage() {
  const { t } = useTranslation();
  const {
    audioFile,
    audioUrl,
    duration,
    region,
    fadeIn,
    fadeOut,
    setAudioFile,
    setAudioUrl,
    setDuration,
    setRegion,
    setFadeIn,
    setFadeOut,
    reset,
  } = useRingtoneStore();

  const { sharedAudio, setSharedAudio } = useAppStore();

  const [currentTime, setCurrentTime] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  
  const audioEngine = useAudioEngine({
    onTimeUpdate: setCurrentTime,
    onEnded: () => setCurrentTime(region.start),
  });

  // Load shared audio on mount
  useEffect(() => {
    if (sharedAudio.url && sharedAudio.file && !audioUrl) {
      setAudioFile(sharedAudio.file);
      setAudioUrl(sharedAudio.url);
      audioEngine.loadAudio(sharedAudio.url);
    }
  }, []);

  const handleFileSelect = useCallback(async (file: File) => {
    // Cleanup previous
    if (audioUrl && audioUrl !== sharedAudio.url) {
      URL.revokeObjectURL(audioUrl);
    }
    audioEngine.dispose();

    const url = URL.createObjectURL(file);
    setAudioFile(file);
    setAudioUrl(url);
    // Share audio with other modes
    setSharedAudio({ file, url, name: file.name });
    await audioEngine.loadAudio(url);
  }, [audioUrl, sharedAudio.url, audioEngine, setAudioFile, setAudioUrl, setSharedAudio]);

  const handleReady = useCallback((dur: number) => {
    setDuration(dur);
  }, [setDuration]);

  const handleRegionChange = useCallback((start: number, end: number) => {
    setRegion({ start, end });
  }, [setRegion]);

  const handleSeek = useCallback((time: number) => {
    setCurrentTime(time);
  }, []);

  const handlePlay = useCallback(() => {
    audioEngine.play(region.start, region.end, fadeIn, fadeOut);
  }, [audioEngine, region, fadeIn, fadeOut]);

  const handlePause = useCallback(() => {
    audioEngine.pause();
  }, [audioEngine]);

  const handleStop = useCallback(() => {
    audioEngine.stop();
    setCurrentTime(region.start);
  }, [audioEngine, region.start]);

  const handleReset = useCallback(() => {
    audioEngine.dispose();
    if (audioUrl && audioUrl !== sharedAudio.url) {
      URL.revokeObjectURL(audioUrl);
    }
    reset();
    setCurrentTime(0);
  }, [audioEngine, audioUrl, sharedAudio.url, reset]);

  const getDefaultFilename = useCallback(() => {
    if (!audioFile) return 'ringtone';
    return audioFile.name.replace(/\.[^/.]+$/, '') + '_cut';
  }, [audioFile]);

  const doExport = useCallback(async (filename: string, format: ExportFormat) => {
    if (!audioUrl) return;
    
    setIsExporting(true);
    try {
      await exportAudio(audioUrl, {
        startTime: region.start,
        endTime: region.end,
        fadeIn,
        fadeOut,
        format,
        filename,
        quality: 192,
      });
    } catch (error) {
      console.error('Export failed:', error);
    } finally {
      setIsExporting(false);
    }
  }, [audioUrl, region, fadeIn, fadeOut]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `${mins}:${secs.toString().padStart(2, '0')}.${ms}`;
  };

  const selectionDuration = region.end - region.start;

  // Cleanup on unmount - but don't revoke shared URL
  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">{t('ringtone.title')}</h2>
          <p className="text-[var(--color-text-muted)] text-sm mt-1">
            {t('ringtone.subtitle')}
          </p>
        </div>
        {audioFile && (
          <Button variant="ghost" size="sm" onClick={handleReset}>
            <RotateCcw className="w-4 h-4" />
            {t('common.newFile')}
          </Button>
        )}
      </div>

      {/* File Upload or Waveform */}
      {!audioUrl ? (
        <FileDropzone onFileSelect={handleFileSelect} />
      ) : (
        <div className="flex flex-col gap-4">
          {/* Waveform */}
          <div className="bg-[var(--color-surface)] rounded-xl p-4">
            <Waveform
              audioUrl={audioUrl}
              regionStart={region.start}
              regionEnd={region.end}
              currentTime={currentTime}
              onReady={handleReady}
              onRegionChange={handleRegionChange}
              onSeek={handleSeek}
            />
            
            {/* Mobile-friendly selection controls */}
            <div className="grid grid-cols-2 gap-4 mt-4">
              {/* Start time control */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setRegion({ start: Math.max(0, region.start - 0.5) })}
                  className="w-12 h-12 flex items-center justify-center bg-[var(--color-background)] rounded-lg text-xl font-bold hover:bg-[var(--color-surface-hover)] active:scale-95"
                >
                  −
                </button>
                <div className="flex-1 text-center">
                  <div className="text-xs text-[var(--color-text-muted)]">{t('common.start')}</div>
                  <div className="text-white font-mono">{formatTime(region.start)}</div>
                </div>
                <button
                  onClick={() => setRegion({ start: Math.min(region.end - 0.5, region.start + 0.5) })}
                  className="w-12 h-12 flex items-center justify-center bg-[var(--color-background)] rounded-lg text-xl font-bold hover:bg-[var(--color-surface-hover)] active:scale-95"
                >
                  +
                </button>
              </div>
              
              {/* End time control */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setRegion({ end: Math.max(region.start + 0.5, region.end - 0.5) })}
                  className="w-12 h-12 flex items-center justify-center bg-[var(--color-background)] rounded-lg text-xl font-bold hover:bg-[var(--color-surface-hover)] active:scale-95"
                >
                  −
                </button>
                <div className="flex-1 text-center">
                  <div className="text-xs text-[var(--color-text-muted)]">{t('common.end')}</div>
                  <div className="text-white font-mono">{formatTime(region.end)}</div>
                </div>
                <button
                  onClick={() => setRegion({ end: Math.min(duration, region.end + 0.5) })}
                  className="w-12 h-12 flex items-center justify-center bg-[var(--color-background)] rounded-lg text-xl font-bold hover:bg-[var(--color-surface-hover)] active:scale-95"
                >
                  +
                </button>
              </div>
            </div>
            
            {/* Selection duration */}
            <div className="text-center mt-3 text-[var(--color-primary)] font-medium">
              {t('common.selection')}: {formatTime(selectionDuration)}
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Playback controls */}
            <div className="flex gap-2">
              {audioEngine.isPlaying ? (
                <Button onClick={handlePause} size="lg">
                  <Pause className="w-5 h-5" />
                  {t('common.pause')}
                </Button>
              ) : (
                <Button onClick={handlePlay} size="lg">
                  <Play className="w-5 h-5" />
                  {t('ringtone.playSelection')}
                </Button>
              )}
              <Button variant="secondary" onClick={handleStop} size="lg">
                <Square className="w-5 h-5" />
              </Button>
            </div>

            {/* Export button */}
            <div className="flex items-center gap-2 sm:ml-auto">
              <Button 
                variant="secondary" 
                size="lg" 
                onClick={() => setShowExportDialog(true)}
                disabled={isExporting}
              >
                {isExporting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Download className="w-5 h-5" />
                )}
                {isExporting ? t('ringtone.exporting') : t('common.export')}
              </Button>
            </div>
          </div>

          {/* Fade controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 bg-[var(--color-surface)] rounded-xl p-4">
            <Slider
              label={t('ringtone.fadeIn')}
              value={fadeIn}
              min={0}
              max={Math.min(5, selectionDuration / 2)}
              step={0.1}
              onChange={setFadeIn}
            />
            <Slider
              label={t('ringtone.fadeOut')}
              value={fadeOut}
              min={0}
              max={Math.min(5, selectionDuration / 2)}
              step={0.1}
              onChange={setFadeOut}
            />
          </div>

        </div>
      )}

      {/* Export Dialog */}
      <ExportDialog
        isOpen={showExportDialog}
        onClose={() => setShowExportDialog(false)}
        onExport={doExport}
        defaultFilename={getDefaultFilename()}
      />
    </div>
  );
}
