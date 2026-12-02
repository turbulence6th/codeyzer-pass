import type { CapacitorConfig } from '@capacitor/cli';

/**
 * iPhone ve Android'in tek yapılandırması (AGENTS.md 10.5). v3'ün dev ve prod kopyaları (dev: yerel sunucuya şifrelenmemiş
 * bağlantı) Kasım 2026'da kaldırıldı: v4'ün sunucusu yok, üstüne kopyalanan dosya commit'ten önce geri alınmayı bekliyordu.
 */
const config: CapacitorConfig = {
  appId: 'com.codeyzer.pass',
  appName: 'Codeyzer Pass',
  webDir: 'dist',
  backgroundColor: '#0E1013',
  // Köprünün günlüğü hata ayıklama derlemesinde de kapalı: eklenti çağrılarının değerleri (kasa, anahtarlar) günlüğe düşmesin
  loggingBehavior: 'none',
  server: {
    androidScheme: 'https',
    iosScheme: 'https'
  },
  plugins: {
    // Arayüz hep koyu: sistem çubuklarının yazısı ve simgeleri açık renk. Capacitor 8'in varsayılanı (DEFAULT) sistemin
    // açık/koyu moduna uyar; açık moddaki cihazda koyu simgeler uygulamanın koyu zemininde görünmüyordu (Android 16
    // emülatöründe görüldü, Kasım 2026). Kenar payları varsayılanla (insetsHandling: 'css'): Chromium 140 öncesinde web
    // görünümü çubukların içine alınır ve env(safe-area-inset-*) 0 olur, sonrasında web görünümü kendisi verir.
    SystemBars: {
      style: 'DARK',
    },
    SplashScreen: {
      launchShowDuration: 500,
      launchAutoHide: true,
      launchFadeOutDuration: 500,
      backgroundColor: "#0E1013",
      androidSplashResourceName: "splash",
      androidScaleType: "FIT_CENTER",
      showSpinner: false,
      androidSpinnerStyle: "large",
      iosSpinnerStyle: "small",
      spinnerColor: "#667eea",
      splashFullScreen: true,
      splashImmersive: true,
    }
  }
};

export default config;
