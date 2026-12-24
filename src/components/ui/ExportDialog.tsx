import { useState } from 'react';
import { X, Download, Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import type { ExportFormat } from '../../services/audioExporter';

interface ExportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (filename: string, format: ExportFormat) => Promise<void>;
  defaultFilename: string;
}

type ExportStatus = 'idle' | 'exporting' | 'success' | 'error';

export function ExportDialog({ isOpen, onClose, onExport, defaultFilename }: ExportDialogProps) {
  const { t } = useTranslation();
  const [filename, setFilename] = useState(defaultFilename);
  const [format, setFormat] = useState<ExportFormat>('mp3');
  const [status, setStatus] = useState<ExportStatus>('idle');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Reset state when the dialog opens (or its default filename changes while open),
  // adjusted during render rather than in an effect.
  const [shown, setShown] = useState({ isOpen, defaultFilename });
  if (shown.isOpen !== isOpen || shown.defaultFilename !== defaultFilename) {
    setShown({ isOpen, defaultFilename });
    if (isOpen) {
      setFilename(defaultFilename);
      setStatus('idle');
      setErrorMsg('');
    }
  }

  if (!isOpen) return null;

  const handleExport = async () => {
    if (!filename.trim()) return;
    setStatus('exporting');
    setErrorMsg('');
    
    try {
      console.log('[ExportDialog] Starting export:', filename, format);
      await onExport(filename.trim(), format);
      console.log('[ExportDialog] Export completed');
      setStatus('success');
      // Auto-close after success
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (error) {
      console.error('[ExportDialog] Export failed:', error);
      setStatus('error');
      setErrorMsg(error instanceof Error ? error.message : 'Export failed');
    }
  };

  const handleClose = () => {
    if (status !== 'exporting') {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-[var(--color-surface)] rounded-2xl p-6 w-full max-w-md">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-xl font-bold">{t('common.export')}</h3>
          {status !== 'exporting' && (
            <button
              onClick={handleClose}
              className="p-2 hover:bg-white/10 rounded-full transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Exporting overlay */}
        {status === 'exporting' && (
          <div className="absolute inset-0 bg-[var(--color-surface)]/95 rounded-2xl flex flex-col items-center justify-center z-10">
            <Loader2 className="w-16 h-16 text-[var(--color-primary)] animate-spin mb-4" />
            <p className="text-lg font-medium">{t('ringtone.exporting')}</p>
            <p className="text-sm text-[var(--color-text-muted)] mt-2">
              {format === 'mp3' ? 'Encoding MP3...' : 'Creating WAV...'}
            </p>
          </div>
        )}

        {/* Success overlay */}
        {status === 'success' && (
          <div className="absolute inset-0 bg-[var(--color-surface)]/95 rounded-2xl flex flex-col items-center justify-center z-10">
            <CheckCircle className="w-16 h-16 text-green-500 mb-4" />
            <p className="text-lg font-medium text-green-500">{t('ringtone.exportSuccess')}</p>
          </div>
        )}

        {/* Error message */}
        {status === 'error' && (
          <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-red-400 font-medium">{t('ringtone.exportError')}</p>
              <p className="text-sm text-red-400/80 mt-1">{errorMsg}</p>
            </div>
          </div>
        )}

        <div className="space-y-4">
          {/* Filename */}
          <div>
            <label className="block text-sm text-[var(--color-text-muted)] mb-2">
              {t('export.filename')}
            </label>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              disabled={status === 'exporting'}
              className="w-full bg-[var(--color-bg)] border border-[var(--color-border)] rounded-lg px-4 py-3 text-white focus:outline-none focus:border-[var(--color-primary)] disabled:opacity-50"
              placeholder={t('export.filenamePlaceholder')}
            />
          </div>

          {/* Format */}
          <div>
            <label className="block text-sm text-[var(--color-text-muted)] mb-2">
              {t('export.format')}
            </label>
            <div className="flex gap-3">
              <button
                onClick={() => setFormat('mp3')}
                disabled={status === 'exporting'}
                className={`flex-1 py-3 px-4 rounded-lg border-2 transition-all disabled:opacity-50 ${
                  format === 'mp3'
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/20'
                    : 'border-[var(--color-border)] hover:border-[var(--color-primary)]/50'
                }`}
              >
                <span className="font-medium">MP3</span>
                <span className="block text-xs text-[var(--color-text-muted)] mt-1">
                  {t('export.mp3Desc')}
                </span>
              </button>
              <button
                onClick={() => setFormat('wav')}
                disabled={status === 'exporting'}
                className={`flex-1 py-3 px-4 rounded-lg border-2 transition-all disabled:opacity-50 ${
                  format === 'wav'
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/20'
                    : 'border-[var(--color-border)] hover:border-[var(--color-primary)]/50'
                }`}
              >
                <span className="font-medium">WAV</span>
                <span className="block text-xs text-[var(--color-text-muted)] mt-1">
                  {t('export.wavDesc')}
                </span>
              </button>
            </div>
          </div>

          {/* Export button */}
          <Button
            onClick={handleExport}
            disabled={status === 'exporting' || !filename.trim()}
            className="w-full mt-4"
            size="lg"
          >
            {status === 'exporting' ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin mr-2" />
                {t('ringtone.exporting')}
              </>
            ) : (
              <>
                <Download className="w-5 h-5 mr-2" />
                {t('common.export')}
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
