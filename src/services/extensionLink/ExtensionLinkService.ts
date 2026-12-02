import type { ExtensionRequestHandler } from '../desktopLink/protocol';

/** Yeni bir tarayıcının bağlanma isteği; kullanıcı kodu eklentidekiyle karşılaştırıp onaylar. */
export interface ExtensionApproval {
  name: string;
  code: string;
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
  /** Onaylanmış tarayıcı sayısı. */
  clientCount(): Promise<number>;
  /** Bütün onayları kaldırır; tarayıcılar yeniden eşleştirme ister. */
  resetClients(): Promise<void>;
}
