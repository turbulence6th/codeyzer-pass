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
  /** İstekleri bu işleyiciye verir; undefined verilirse dinleme bırakılır. */
  listen(handler: ExtensionRequestHandler | undefined): void;
  /** Bağlanma onayını isteyen arayüz; undefined verilirse istekler reddedilir. */
  onApproval(handler: ((approval: ExtensionApproval) => Promise<boolean>) | undefined): void;
  /** Onaylanmış tarayıcılar, en yenisi önce. */
  clients(): Promise<ExtensionConnection[]>;
  /** Tek bir tarayıcının onayını kaldırır; o tarayıcı yeniden eşleştirme ister. */
  removeClient(id: string): Promise<void>;
  /** Bütün onayları kaldırır; yalnız bu cihazdaki kasa silinince (3.16), ayarlarda toplu sıfırlama yok. */
  resetClients(): Promise<void>;
}
