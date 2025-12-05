import { Music, Sliders, Repeat } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore, type AppMode } from '../../stores/appStore';

interface ModeCardProps {
  mode: AppMode;
  icon: React.ReactNode;
  title: string;
  description: string;
  color: string;
  onClick: () => void;
}

function ModeCard({ icon, title, description, color, onClick }: ModeCardProps) {
  return (
    <button
      onClick={onClick}
      className="
        flex flex-col items-center p-6 sm:p-8 rounded-2xl
        bg-[var(--color-surface)] border-2 border-transparent
        hover:bg-[var(--color-surface-hover)]
        transition-all transform hover:scale-[1.02] active:scale-[0.98]
        text-center min-h-[160px] sm:min-h-[200px]
      "
      style={{ borderColor: 'transparent' }}
    >
      <div 
        className="w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center mb-3 sm:mb-4"
        style={{ backgroundColor: `${color}20` }}
      >
        <div style={{ color }} className="scale-90 sm:scale-100">{icon}</div>
      </div>
      <h3 className="text-lg sm:text-xl font-bold text-white mb-1 sm:mb-2">{title}</h3>
      <p className="text-xs sm:text-sm text-[var(--color-text-muted)] leading-relaxed line-clamp-2">{description}</p>
    </button>
  );
}

export function HomePage() {
  const { t } = useTranslation();
  const { setMode } = useAppStore();

  const modes: Array<{
    mode: AppMode;
    icon: React.ReactNode;
    titleKey: string;
    descKey: string;
    color: string;
  }> = [
    {
      mode: 'ringtone',
      icon: <Music className="w-10 h-10" />,
      titleKey: 'ringtone.title',
      descKey: 'ringtone.subtitle',
      color: '#8b5cf6', // purple
    },
    {
      mode: 'mixer',
      icon: <Sliders className="w-10 h-10" />,
      titleKey: 'mixer.title',
      descKey: 'mixer.subtitle',
      color: '#06b6d4', // cyan
    },
    {
      mode: 'looper',
      icon: <Repeat className="w-10 h-10" />,
      titleKey: 'looper.title',
      descKey: 'looper.subtitle',
      color: '#f59e0b', // amber
    },
  ];

  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] gap-8 px-4">
      {/* Logo / Title */}
      <div className="text-center">
        <img src="/logo.svg" alt="CutnLoop" className="w-24 h-24 sm:w-32 sm:h-32 mx-auto mb-4" />
        <h1 className="text-3xl sm:text-4xl font-bold">
          <span className="text-[#8b5cf6]">Cut</span>
          <span className="text-[#06b6d4]">n</span>
          <span className="text-[#f59e0b]">Loop</span>
        </h1>
        <p className="text-[var(--color-text-muted)] mt-2 text-sm sm:text-base">{t('home.subtitle')}</p>
      </div>

      {/* Mode Selection */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-4xl">
        {modes.map((m) => (
          <ModeCard
            key={m.mode}
            mode={m.mode}
            icon={m.icon}
            title={t(m.titleKey)}
            description={t(m.descKey)}
            color={m.color}
            onClick={() => setMode(m.mode)}
          />
        ))}
      </div>

      {/* Tip */}
      <p className="text-xs text-[var(--color-text-muted)] text-center max-w-md">
        {t('home.tip')}
      </p>
    </div>
  );
}
