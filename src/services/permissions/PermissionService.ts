/**
 * Sistemin uygulamaya verdiği iznin durumu. notSetUp: cihazda kurulu değil (Face ID kaydı yok); unavailable: donanım yok;
 * unknown: okunamadı (güvenlik duvarını başka bir program yönetiyor ya da kurallar okunamadı). unknown hiçbir zaman izin
 * verilmiş sayılmaz: engellenmiş kullanıcıya "sorun yok" denmez.
 */
export type PermissionState = 'granted' | 'denied' | 'notDetermined' | 'restricted' | 'notSetUp' | 'unavailable' | 'unknown';

/**
 * Platformun durumunu sorabildiği izinler: kamera (QR okuma), Face ID / Touch ID, arka planda yenileme (iPhone; Android'de
 * pil kısıtlaması), otomatik başlatma (Xiaomi: kapalıyken sistem arka plan işini hiç başlatmaz) ve güvenlik duvarı
 * (masaüstü: aynı ağdaki cihazların bu bilgisayara bağlanması; macOS ve Windows).
 */
export type PermissionKind = 'camera' | 'biometry' | 'backgroundRefresh' | 'autostart' | 'firewall';

/** Sistem ayarlarında açılabilen sayfalar. iPhone'da hepsi uygulamanın kendi ayar sayfasıdır (iCloud hariç). */
export type SettingsPage = 'localNetwork' | 'camera' | 'icloud' | 'app' | 'firewall';

/**
 * Arka planda eşitleme satırına dokununca açılan sistem sayfası (Android; ANDROID_UYGULAMASI.md 14.2): appBattery
 * uygulamanın pil sayfası, batterySaver üreticinin uygulama başına pil tasarrufu sayfası, appLaunch üreticinin uygulama
 * başlatma listesi, batteryOptimization Android'in Pil optimizasyonu listesi (satırın ölçtüğü ayar), appDetails uygulama
 * bilgisi. Satırın metni o sayfanın adlarıyla ne seçileceğini söyler.
 */
export type BackgroundPage = 'appBattery' | 'batterySaver' | 'appLaunch' | 'batteryOptimization' | 'appDetails' | 'autostartList';

export interface PermissionStatus {
  state: PermissionState;
  /** Arka planda yenileme: dokununca açılacak sayfa (platform bildiriyorsa). */
  opens?: BackgroundPage;
  /** Biyometrinin türü: düğmede "Face ID" ya da "Touch ID" yazar. */
  biometry?: 'face' | 'touch';
  /** Güvenlik duvarının engeli ya da bilinmezliği: satır sebebi ve yolu yazar. */
  firewall?: FirewallDetail;
}

/**
 * Güvenlik duvarının ayrıntısı. reason: app (uygulamaya engel kuralı var ya da izin kuralı yok), blockAll ("Gelen tüm
 * bağlantıları engelle" açık: kural eklemek onu aşamaz), thirdParty (güvenlik duvarını başka bir program yönetiyor; product
 * adı), policy (kurum politikası yönetiyor), unreadable (durum okunamadı). canAllow: "İzin ver" kuralı kendisi yazabilir
 * (Windows: tek yönetici onayıyla); yazamıyorsa satır ilgili ayarı açar ya da yolu tarif eder.
 */
export interface FirewallDetail {
  reason?: 'app' | 'blockAll' | 'thirdParty' | 'policy' | 'unreadable';
  product?: string;
  canAllow?: boolean;
}

/**
 * İşletim sisteminin izinleri (Ayarlar › İzinler). Yerel ağ izni ağ katmanında (PeerNetworkService), iCloud hesabı posta
 * kutusunda (CloudPostService) öğrenilir; burada kalanların durumu ve ilgili sistem ayarını açmak.
 */
export interface PermissionService {
  /** Bu platformda durumu sorulabilen izinler. */
  readonly kinds: readonly PermissionKind[];
  /** Açılabilen ayar sayfaları; açılamayan sayfa için arayüz yolu tarif eder. */
  readonly pages: readonly SettingsPage[];
  status(kind: PermissionKind): Promise<PermissionStatus>;
  /**
   * Sorulmadıysa sistem penceresiyle sorar, sorulduysa ilgili ayarı açar (sistem ikinci kez sordurmaz); yeni durumu döner.
   * Güvenlik duvarı: kural yazılabiliyorsa yönetici onayıyla yazar, yazılamıyorsa ilgili ayarı açar.
   */
  request(kind: PermissionKind): Promise<PermissionStatus>;
  openSettings(page: SettingsPage): Promise<void>;
}
