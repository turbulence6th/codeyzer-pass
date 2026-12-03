import { UserError } from '../../src/core/errors';
import type { MsgId } from '../../src/i18n';
import type { UnlockReadiness } from '../../src/services/secretStore/SecretStore';
import type { KeyBinding } from './boundSecret';

/*
 * Doğrulamanın hataları kullanıcı içindir (UserError: köprüden geçip arayüzde olduğu gibi gösterilir; inceleme bulgusu
 * A7): vazgeçmek AuthCancelledError (arayüz hata gibi göstermez), ret ve tutmayan doğrulama "Kimlik doğrulanamadı.",
 * kurulu değilse ne yapılacağı, açılamadıysa sebebi (7.9, 7.10).
 */

/** Sistemin doğrulaması sorulamıyor (kurulu değil, kapalı, pencereyi açacak program yok): ne yapılacağı iletide. */
export class AuthUnavailableError extends UserError {}

/** Doğrulamayı soran program çalışmadı ya da beklenmeyen bir şey döndü: sebep iletide (iptal değil). */
export class AuthFailedError extends UserError {}

/**
 * Sırrın bağlı olduğu anahtar sistemde yok (Windows'ta Windows Hello'nun PIN'i kaldırılınca anahtarları da silinir; Mac'te
 * dosyalar başka bir Mac'ten gelince çipte anahtar yoktur): sır bu cihazda artık açılamaz. İleti ne olduğunu ve ne
 * yapılacağını söyler; kod köprüden geçer (bridgeErrors.ts).
 */
export class AuthKeyLostError extends UserError {
  readonly code = 'anahtar-kayip';
}

/** Reddedildi ya da doğrulama tutmadı (parola, parmak izi; deneme hakkı bitti). */
export const authDenied = (): UserError => new UserError('Kimlik doğrulanamadı.');

/**
 * Kullanıcı sistemin sorusundan vazgeçti (pencereyi kapattı, İptal'e bastı): hata değildir. Kod köprüden geçer, arayüz
 * bildirim çıkarmaz, ekran olduğu gibi kalır (src/app/errorMessages.ts › isVerificationCancelled; kullanıcı, 3 Aralık 2026:
 * kurulumda reddetmek "beklenmeyen hata" gösteriyordu).
 */
const CANCELLED: MsgId = 'Doğrulama iptal edildi.';

export class AuthCancelledError extends UserError {
  readonly code = 'dogrulama-iptal';
  constructor() {
    super(CANCELLED);
  }
}

export const authCancelled = (): UserError => new AuthCancelledError();

/**
 * Kasanın kilidini açmadan önce sistemin kendi doğrulama penceresi: macOS'ta Touch ID (mac/touchId.ts), Windows'ta Windows
 * Hello (windowsHello.ts), Linux'ta polkit (polkit.ts); main.ts platforma göre kurar. Uygulama parolayı ya da PIN'i hiç
 * görmez: pencereyi sistem açar, uygulama yalnızca sonucu alır.
 */
export interface SystemAuth {
  /** Doğrulanmazsa hata fırlatır: vazgeçmek AuthCancelledError, ret "Kimlik doğrulanamadı.", sorulamıyorsa AuthUnavailableError. */
  verify(message: string): Promise<void>;
  /** Doğrulama kurulu mu, pencere açmadan (SecretStore.unlockReadiness, 3.2). */
  readiness(): Promise<UnlockReadiness>;
  /** Doğrulamanın kurulduğu sistem ayarını açar; yoksa tanımlanmaz. */
  openSetup?(): Promise<void>;
  /**
   * Sistem anahtarı doğrulamaya bağlayabiliyorsa (Windows Hello'nun TPM'deki anahtarı, Mac'in güvenlik çipi, Linux'ta
   * root'un açtığı systemd-creds mühürü): kasa anahtarları bağlı anahtarla şifreli yazılır, açmak doğrulamanın
   * kendisidir (boundSecret.ts, inceleme bulguları G2, H10). Yoksa doğrulama uygulamanın kodunda bir kapıdır (verify).
   */
  binding?: KeyBinding;
}
