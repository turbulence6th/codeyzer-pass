/**
 * Kullanıcıya hangi iletinin gösterileceği (teknik ayrıntı ana sürecin günlüğüne gider): güncellemenin imzası doğrulanmadı
 * (Mac'te Squirrel'in Developer ID denetimi, Windows'ta IV imzası, Linux'ta kendi imzamız; dosya silinir, kurulmaz), kurulum
 * başlatılamadı ya da başka bir sebep (ağ, disk).
 */
export type UpdateFailure = 'signature' | 'install' | 'other';

/**
 * Güncellemenin durumu: masaüstünün ana süreci yayınlar (desktop/src/updateFlow.ts), arayüz şeritte ve Ayarlar › Hakkında'da
 * gösterir (src/app/updates.ts). Otomatik indirme yoktur: yeni sürüm bulununca kullanıcı "İndir"e basar.
 */
export interface UpdateStatus {
  status: 'checking' | 'available' | 'none' | 'downloading' | 'ready' | 'error';
  version?: string;
  /** İndirmenin yüzdesi (downloading). */
  percent?: number;
  /** Hatanın doğduğu iş: arka plan denetiminin hatası sessiz kalır, kullanıcının başlattığı indirme ve kurulum "Tekrar dene" ister. */
  during?: 'check' | 'download';
  failure?: UpdateFailure;
  /** Kullanıcının dilindeki özet maddeleri (sürümün release-notes.<dil>.md dosyasından); alınamadıysa yok. */
  notes?: string[];
  /** Sürüm sayfası (bütün notlar). */
  notesUrl?: string;
  /** Kullanıcının elle başlattığı denetimin sonucu: kapatılmış şerit yeniden gösterilir. */
  manual?: boolean;
}

export interface UpdateState {
  /** Bu kurulum kendini güncelleyebilir mi (masaüstünün paketli sürümü; geliştirme çalıştırmasında yalnız sahte akışla). */
  supported: boolean;
  /** Kurulu sürüm. */
  currentVersion: string;
  /** Son durum; henüz denetlenmediyse null. */
  status: UpdateStatus | null;
  /**
   * Güncellemeyi mağaza yapar (iPhone ve Android; storeUpdateService.ts): yeni sürüm olduğu söylenir, "Güncelle" mağazayı açar;
   * indirme, hazır ve kurulum aşamaları yok. Yoksa uygulama kendini günceller (masaüstü).
   */
  store?: boolean;
}

/**
 * Uygulamanın güncellenmesi. Masaüstü kendini günceller (GitHub Releases ve electron-updater; MASAUSTU_UYGULAMASI.md 7.11; ağ
 * istekleri yalnız ana süreçte). iPhone ve Android'de mağaza günceller, uygulama yalnız yeni sürümü denetler (store: true;
 * DUYURU_BILDIRIMLERI.md 17). Chrome eklentisinde ve tarayıcıda desteklenmez: supported false, işler bir şey yapmaz.
 */
export interface UpdateService {
  state(): Promise<UpdateState>;
  /** Durum değişince çağrılır; dönen fonksiyon dinlemeyi bırakır. */
  onStatus(listener: (status: UpdateStatus) => void): () => void;
  /** Elle denetim: kendiliğinden denetim kapalıyken de çalışır. Sonuç döner ve manual: true ile yayınlanır. */
  check(): Promise<UpdateStatus | null>;
  /** Bulunan sürümü indirir; yalnız kullanıcı isteyince. */
  download(): Promise<void>;
  /** İndirilen sürümü kurup yeniden başlatır. */
  install(): Promise<void>;
  /**
   * Kendiliğinden denetim (Ayarlar › Hakkında, cihaza özel; varsayılan açık). Ana süreç bu bildirilene kadar ve kapalıyken
   * GitHub'a kendiliğinden hiç bağlanmaz.
   */
  setAutoCheck(enabled: boolean): Promise<void>;
}
