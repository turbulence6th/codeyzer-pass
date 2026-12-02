import { UserError } from '../../core/errors';
import type { MsgId } from '../../i18n';

/**
 * Kilidi açarken kullanıcıdan istenen doğrulama. system: hangisinin sorulacağına işletim sisteminin penceresi karar verir
 * (macOS: Touch ID, Apple Watch ya da Mac parolası); uygulama biyometrinin o an kullanılabilir olup olmadığına bakmaz.
 */
export type UnlockMethod = 'face' | 'fingerprint' | 'biometric' | 'passcode' | 'system' | 'none';

/**
 * Kilidi açacak doğrulama bu cihazda kurulu mu. Kurulu değilse kasa kurulmaz: kurulsaydı ilk kilitten sonra açılamazdı
 * (ana parola yok, sırlar doğrulamasız verilmez). Çoğu platformda hep hazırdır; hazır olmayabilen platformun
 * implementasyonu ne yapılacağını kendi adlarıyla söyler.
 */
export interface UnlockReadiness {
  ready: boolean;
  /** Hazır değilse ne yapılacağı. */
  message?: string;
  /** Doğrulamanın kurulduğu sistem ayarını açan düğmenin yazısı (openUnlockSetup); yoksa açılacak ayar yok. */
  setupAction?: string;
}

export const UNLOCK_READY: UnlockReadiness = { ready: true };

/**
 * Cihaz anahtarlarını işletim sisteminin güvenli deposunda saklar (Keychain, Keystore, safeStorage).
 * Okumadan önce, platform destekliyorsa kullanıcı doğrulanır (biyometri veya cihaz parolası).
 */
export interface SecretStore {
  unlockMethod(): Promise<UnlockMethod>;
  unlockReadiness(): Promise<UnlockReadiness>;
  /** Doğrulamanın kurulduğu sistem ayarını açar (UnlockReadiness.setupAction varsa). */
  openUnlockSetup(): Promise<void>;
  /**
   * Sırrı okur. Doğrulama reddedilir veya iptal edilirse SecretAccessDeniedError, sırrın bağlı olduğu anahtarı sistem
   * silmişse (sır bu cihazda artık açılamaz) SecretLostError fırlatır.
   */
  load(key: string, reason: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
  /**
   * Kullanıcı doğrulaması istemeyen sırlar: kasa kilitliyken ve arka planda da okunur (cihazın kilidi bir kez
   * açıldıktan sonra). Sadece ağ sırları içindir (keşif ve posta anahtarları); kasa anahtarları buraya yazılmaz.
   */
  loadBackground(key: string): Promise<string | null>;
  saveBackground(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Kullanıcı kimliğini doğrulamadı (vazgeçti ya da doğrulama tutmadı). */
export class SecretAccessDeniedError extends UserError {
  constructor(key: MsgId = 'Kimlik doğrulanamadı.') {
    super(key);
  }
}

/**
 * Sır bu cihazda artık açılamaz: bağlı olduğu anahtarı sistem silmiş (ör. cihazın kilit ekranı ya da PIN'i kaldırıldı).
 * İleti platformun metnidir: ne olduğunu ve ne yapılacağını söyler. Doğrulama sorulmadan anlaşılır (anahtar yoktur); kasa
 * diğer cihazlarda ve yedekte durur, bu cihazdaki kasa kimlik sorulmadan silinebilir (VaultApp › keysLost).
 */
export class SecretLostError extends UserError {}
