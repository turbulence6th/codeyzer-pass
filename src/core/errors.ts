import type { MsgId } from '../i18n';
import { I18nParams, interpolate, stripContext } from '../i18n/text';

/**
 * Çekirdek katmanın hata türleri. Platform katmanı bunları kullanıcıya uygun mesaja çevirebilir.
 */
class CoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/**
 * Kullanıcı için yazılmış hata: arayüz iletisini o anki dilde gösterir (`src/app/errorMessages.ts` › `messageOf`). İleti
 * kataloğun anahtarıdır (Türkçe metin, AGENTS.md 16), değerleri `params`'ta; `message` Türkçesidir ve günlüğe gider.
 * Diğer hataların iletisi teknik ayrıntıdır (tarayıcının, yerel katmanın İngilizce iletisi, çekirdeğin iç hataları):
 * arayüz genel bir ileti gösterir, ayrıntıyı günlüğe yazar (inceleme bulgusu A7). Teknik sebep `cause`'da taşınır.
 */
export interface UserErrorOptions {
  cause?: unknown;
  params?: I18nParams;
}

export class UserError extends Error {
  /**
   * Kataloğun anahtarı. Başka uçtan gelen hatada (masaüstünün cevabı, köprü) karşı tarafın gönderdiği metindir: bu sürümün
   * kataloğunda yoksa (eklenti ile uygulama ayrı güncellenir) `messageOf` iletiyi olduğu gibi gösterir.
   */
  readonly key: string;
  readonly params: I18nParams | undefined;

  constructor(key: MsgId, options?: UserErrorOptions) {
    super(interpolate(stripContext(key), options?.params), options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.key = key;
    this.params = options?.params;
  }

  /**
   * Kataloğun dışından gelen, gösterilmeye hazır ileti: platformun o anki dilde yazdığı (masaüstünün ana süreci kendisi
   * çevirir) ya da başka sürümün gönderdiği metin. `messageOf` onu olduğu gibi gösterir.
   */
  static text(message: string, options?: UserErrorOptions): UserError {
    return new UserError(message as MsgId, options);
  }
}

/** Kullanıcı hatası olduğu gibi kalır; teknik hata verilen iletiyle sarılır, kendisi sebep olarak günlüğe gider. */
export function asUserError(error: unknown, key: MsgId, params?: I18nParams): UserError {
  return error instanceof UserError ? error : new UserError(key, { cause: error, params });
}

/** Uzak bir zaman damgası izin verilen saat kaymasını aşıyor. */
export class ClockDriftError extends CoreError {}

/** Yerel kayıt çözülemedi (yanlış anahtar veya değiştirilmiş veri). */
export class DecryptionError extends CoreError {}

/** Cihaz kimliği oluşturulamadı, geri yüklenemedi veya doğrulanamadı. */
export class IdentityError extends CoreError {}

/** Zarf açılamadı veya doğrulanamadı. */
export class EnvelopeError extends CoreError {}

/** Mesajın göndereni veya hedefi güvenilir cihaz listesinde değil. */
export class UntrustedDeviceError extends CoreError {}

/** Eşitleme mesajı bozuk, eski, tekrarlanmış veya çok büyük. */
export class SyncProtocolError extends CoreError {}

/**
 * Kuantuma dayanıklı bir imza (bugün ML-DSA-87) doğrulanamadı çünkü doğrulayıcı çalışmadı (iPhone'da köprünün hatası gibi;
 * KARMA_MUHUR.md 3.14): imzanın geçersiz olduğu anlamına gelmez. Birleştirme ya da açılış iptal edilir, hiçbir şey silinmez; sonra yeniden denenir.
 */
const DSA_UNAVAILABLE: MsgId = 'İmzalar şu an doğrulanamadı. Biraz sonra yeniden dene.';

export class DsaUnavailableError extends UserError {
  constructor(options?: UserErrorOptions) {
    super(DSA_UNAVAILABLE, options);
  }
}

/**
 * Eşitleme motoru kapandı (kasa kilitlendi; inceleme bulgusu S11): kapandıktan sonra başlayan iş yapılmaz, diske bir şey
 * yazılmaz. Geçicidir: işlenmeyen mektup yerinde kalır, kasa açılınca yeniden gelir.
 */
export class EngineClosedError extends UserError {
  constructor() {
    super('Kasa kilitli.');
  }
}

/** QR eşleştirmesi geçersiz, süresi dolmuş veya zaten kullanılmış. */
export class PairingError extends UserError {}

/** Eşleşmenin kullanıcıya gösterilen tek iletisi: sebep ne olursa olsun yapılacak iş aynıdır. */
export const PAIRING_FAILED: MsgId = 'Bağlanılamadı. Yeni bir kodla yeniden dene.';

/**
 * Eşleştirmenin teknik sebebi (bozuk, sırasız ya da açılamayan istek, geçersiz kanıt, doğrulanamayan cihaz bilgisi): kullanıcı
 * sebebe göre farklı bir şey yapamaz, arayüz tek ileti gösterir (`PAIRING_FAILED`; 23 Aralık 2026 metin incelemesi, önceden
 * "Eşleştirme kanıtı geçersiz." gibi teknik iletiler çıkıyordu). Sebep `message`'da kalır (günlük, testler) ve `cause` olarak
 * `messageOf` ile günlüğe yazılır. Protokolün davranışı değişmez, yalnız ileti.
 */
export class PairingFaultError extends PairingError {
  constructor(reason: string) {
    super(PAIRING_FAILED, { cause: new Error(reason) });
    this.message = reason;
  }
}

/** Dosya Codeyzer Pass yedeği değil, desteklenmeyen bir sürümde ya da bozuk. */
export class BackupFormatError extends UserError {}

/** Yedek bu parolayla açılmadı: parola yanlış ya da dosya değiştirilmiş. */
export class BackupPasswordError extends UserError {}
