import { UserError } from '../../src/core/errors';
import type { UnlockReadiness } from '../../src/services/secretStore/SecretStore';
import type { KeyBinding } from './boundSecret';

/*
 * Doğrulamanın hataları kullanıcı içindir (UserError: köprüden geçip arayüzde olduğu gibi gösterilir; inceleme bulgusu
 * A7): iptal ve ret "Kimlik doğrulanamadı.", kurulu değilse ne yapılacağı, açılamadıysa sebebi (7.9, 7.10).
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

/** İptal edildi ya da reddedildi. */
export const authDenied = (): UserError => new UserError('Kimlik doğrulanamadı.');

/**
 * Kasanın kilidini açmadan önce sistemin kendi doğrulama penceresi: macOS'ta Touch ID (mac/touchId.ts), Windows'ta Windows
 * Hello (windowsHello.ts), Linux'ta polkit (polkit.ts); main.ts platforma göre kurar. Uygulama parolayı ya da PIN'i hiç
 * görmez: pencereyi sistem açar, uygulama yalnızca sonucu alır.
 */
export interface SystemAuth {
  /** Doğrulanmazsa hata fırlatır: iptal ve ret "Kimlik doğrulanamadı.", sorulamıyorsa AuthUnavailableError. */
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
