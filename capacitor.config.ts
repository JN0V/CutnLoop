import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cutnloop.app',
  appName: 'CutnLoop',
  webDir: 'dist',
  android: {
    // Enable edge-to-edge display
    backgroundColor: '#0f0f0f',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0f0f0f',
    },
  },
};

export default config;
