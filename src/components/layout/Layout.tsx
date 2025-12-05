import { Capacitor } from '@capacitor/core';
import { Header } from './Header';
import { useSafeArea } from '../../hooks/useSafeArea';

interface LayoutProps {
  children: React.ReactNode;
  showHeader?: boolean;
}

export function Layout({ children, showHeader = true }: LayoutProps) {
  const safeArea = useSafeArea();
  const isNative = Capacitor.isNativePlatform();
  
  return (
    <div 
      className="min-h-screen flex flex-col"
      style={isNative ? {
        paddingTop: `${safeArea.top}px`,
        paddingBottom: `${safeArea.bottom}px`,
        paddingLeft: `${safeArea.left}px`,
        paddingRight: `${safeArea.right}px`,
      } : undefined}
    >
      {showHeader && <Header />}
      <main className="flex-1 p-4">
        <div className="max-w-6xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
