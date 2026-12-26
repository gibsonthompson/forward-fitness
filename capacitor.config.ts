import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.forwardfitness',
  appName: 'ForwardFit',
  // Capacitor loads the app from the ./mobile folder produced by `CAP=1 vite build`.
  webDir: 'mobile',
  plugins: {
    // The app shows its own message while it's open, so alerts are only for the lock screen.
    LocalNotifications: { presentationOptions: [] },
    PushNotifications: { presentationOptions: [] },
  },
  ios: {
    // The app handles the notch and home bar itself with safe-area-inset, so don't add them twice.
    contentInset: 'never',
  },
};

export default config;
