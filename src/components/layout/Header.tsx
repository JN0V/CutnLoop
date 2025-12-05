import { Scissors, Sliders, Repeat } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../stores/appStore';
import { LanguageSelector } from '../ui/LanguageSelector';
import type { AppMode } from '../../types/audio';

export function Header() {
  const { t } = useTranslation();
  const { mode, setMode } = useAppStore();

  const modes: { id: AppMode; labelKey: string; icon: React.ReactNode }[] = [
    { id: 'ringtone', labelKey: 'nav.ringtone', icon: <Scissors className="w-5 h-5" /> },
    { id: 'mixer', labelKey: 'nav.mixer', icon: <Sliders className="w-5 h-5" /> },
    { id: 'looper', labelKey: 'nav.looper', icon: <Repeat className="w-5 h-5" /> },
  ];

  return (
    <header className="bg-[var(--color-surface)] border-b border-[var(--color-border)] px-4 py-3">
      <div className="max-w-6xl mx-auto flex items-center justify-between">
        <button 
          onClick={() => setMode('home')}
          className="text-xl font-bold hover:opacity-80 transition-opacity"
        >
          <span className="text-[#8b5cf6]">Cut</span>
          <span className="text-[#06b6d4]">n</span>
          <span className="text-[#f59e0b]">Loop</span>
        </button>
        
        <nav className="flex gap-1 bg-[var(--color-background)] rounded-lg p-1">
          {modes.map(({ id, labelKey, icon }) => (
            <button
              key={id}
              onClick={() => setMode(id)}
              className={`
                flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all
                ${mode === id 
                  ? 'bg-[var(--color-primary)] text-white' 
                  : 'text-[var(--color-text-muted)] hover:text-white hover:bg-[var(--color-surface-hover)]'
                }
              `}
            >
              {icon}
              <span className="hidden sm:inline">{t(labelKey)}</span>
            </button>
          ))}
        </nav>

        <LanguageSelector />
      </div>
    </header>
  );
}
