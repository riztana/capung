import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.capung.app',
  appName: 'Capung',
  webDir: 'dist',
  android: { allowMixedContent: false },
};

export default config;
