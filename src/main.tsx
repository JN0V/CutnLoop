import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import './i18n'
import './index.css'
import App from './App.tsx'

// Debug: Log platform info
console.log('[CutnLoop] Platform:', Capacitor.getPlatform());
console.log('[CutnLoop] Is Native:', Capacitor.isNativePlatform());

// Initialize Capacitor plugins (status bar only)
async function initCapacitor() {
  if (Capacitor.isNativePlatform()) {
    try {
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.setBackgroundColor({ color: '#0f0f0f' });
      console.log('[CutnLoop] StatusBar configured');
    } catch (e) {
      console.log('[CutnLoop] StatusBar error:', e);
    }
  }
}

initCapacitor();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
