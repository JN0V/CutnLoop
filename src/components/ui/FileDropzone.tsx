import { useCallback } from 'react';
import { Upload, Music } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface FileDropzoneProps {
  onFileSelect: (file: File) => void;
  accept?: string;
  fileName?: string;
}

export function FileDropzone({ onFileSelect, accept = 'audio/mpeg,audio/wav,audio/ogg,audio/mp3,.mp3,.wav,.ogg,.m4a,audio/m4a', fileName }: FileDropzoneProps) {
  const { t } = useTranslation();
  
  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      if (file && file.type.startsWith('audio/')) {
        onFileSelect(file);
      }
    },
    [onFileSelect]
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        onFileSelect(file);
      }
    },
    [onFileSelect]
  );

  return (
    <label
      onDrop={handleDrop}
      onDragOver={(e) => e.preventDefault()}
      className="flex flex-col items-center justify-center w-full min-h-[200px] p-6 border-2 border-dashed border-[var(--color-border)] rounded-xl cursor-pointer hover:border-[var(--color-primary)] hover:bg-[var(--color-surface)] transition-all active:scale-[0.98]"
    >
      <input
        type="file"
        accept={accept}
        onChange={handleChange}
        className="hidden"
      />
      {fileName ? (
        <div className="flex flex-col items-center gap-3 text-center px-4">
          <Music className="w-12 h-12 text-[var(--color-primary)]" />
          <span className="text-white font-medium truncate max-w-full text-lg">{fileName}</span>
          <span className="text-[var(--color-text-muted)] text-sm">{t('ringtone.clickToChange')}</span>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <Upload className="w-12 h-12 text-[var(--color-text-muted)]" />
          <span className="text-[var(--color-text-muted)] text-center">{t('ringtone.dropzone')}</span>
          <span className="text-[var(--color-text-muted)] text-sm">{t('ringtone.dropzoneFormats')}</span>
        </div>
      )}
    </label>
  );
}
