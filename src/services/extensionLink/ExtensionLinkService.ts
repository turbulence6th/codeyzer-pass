import type { ExtensionRequestHandler } from '../desktopLink/protocol';

/** Yeni bir tarayıcının bağlanma isteği; kullanıcı kodu eklentidekiyle karşılaştırıp onaylar. */
export interface ExtensionApproval {
  name: string;
  code: string;
}

/** Onaylanmış bir tarayıcı eklentisi: adını eklenti verir (Chrome, Brave...), onay zamanı masaüstünün saatidir. */
export interface ExtensionConnection {
  id: string;
  name: string;
  approvedAt: number;
}

/**
 * Masaüstü tarafı: tarayıcı eklentisinden gelen istekleri açık kasaya iletir ve yeni tarayıcıların
 * bağlanmasını kullanıcıya onaylatır. Eklenti tarafının karşılığı DesktopLinkService'tir.
 */
export interface ExtensionLinkService {
  /**
   * Bu cihaz tarayıcı eklentisine hizmet veriyor mu (masaüstü). Arayüz platformun adını değil bunu sorar: eklentiyi kurma
   * önerileri (İlk adımlar, kasa ekranının şeridi, Ayarlar › Tarayıcı bağlantıları; ARAYUZ_KURALLARI.md 5.14) yalnız burada.
   */
  isSupported(): boolean;
  /** İstekleri bu işleyiciye verir; undefined verilirse dinleme bırakılır. */
  listen(handler: ExtensionRequestHandler | undefined): void;
  /**
   * Bağlanma onayını isteyen arayüz; undefined verilirse istekler reddedilir. `ended`e verilen işlev onayın süresi dolunca
   * (masaüstü beklemeyi bıraktı) çağrılır: arayüz onay penceresini kapatır, cevap artık bir şey değiştirmez.
   */
  onApproval(handler: ((approval: ExtensionApproval, ended: (listener: () => void) => void) => Promise<boolean>) | undefined): void;
  /** Onaylanmış tarayıcılar, en yenisi önce. */
  clients(): Promise<ExtensionConnection[]>;
  /**
   * Bağlanmamış bir eklenti son 30 günde masaüstüne ulaştı mı (eklenti kurulu ama bu uygulamaya bağlı değil; yeniden
   * açılışta da bilinir, bir tarayıcı bağlanınca ve kasa silinince unutulur): kasa ekranının şeridi kurmayı değil bağlamayı
   * söyler (ARAYUZ_KURALLARI.md 5.14).
   */
  unpairedSeen(): Promise<boolean>;
  /** Tek bir tarayıcının onayını kaldırır; o tarayıcı yeniden eşleştirme ister. */
  removeClient(id: string): Promise<void>;
  /** Bütün onayları kaldırır; yalnız bu cihazdaki kasa silinince (3.16), ayarlarda toplu sıfırlama yok. */
  resetClients(): Promise<void>;
}
