import type { CapacitorConfig } from '@capacitor/cli';

// NOTE: never change appId after the first install: Android treats a different id as a
// different app, so the guard settings and your quest data would not carry over.
const config: CapacitorConfig = {
  appId: 'io.github.dom1911k.japanquest',
  appName: 'Japan Quest',
  webDir: 'dist',
  android: {
    // The WebView origin (https://localhost) must stay the same between versions so
    // IndexedDB data survives updates.
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      // Dark status-bar icons on the light washi background, even in system dark mode.
      style: 'LIGHT',
    },
  },
};

export default config;
