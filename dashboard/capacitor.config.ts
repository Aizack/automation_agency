import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Configuración Hardened de Capacitor Android para Frant ERP (Astryx Field Ops)
 * - Zero-Secret en dispositivo: la app carga siempre contra HTTPS TLS 1.3 en app.diazlab.online
 *   (sin contraseñas almacenadas localmente; sesiones validadas en servidor).
 * - Cleartext HTTP estrictamente deshabilitado.
 */
const config: CapacitorConfig = {
  appId: 'online.diazlab.franterp',
  appName: 'Frant ERP',
  webDir: 'dist',
  server: {
    url: 'https://app.diazlab.online',
    cleartext: false,
    androidScheme: 'https',
    allowNavigation: ['app.diazlab.online'],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#121417',
      overlaysWebView: false,
    },
  },
};

export default config;
