import { UserError } from '../../core/errors';
import { isSealedEnvelope } from '../../core/sync/validation';
import type { SealedEnvelope } from '../../core';
import type { MsgId } from '../../i18n';

/** Posta kutusunun bulutu: iCloud (iPhone ve Mac) ya da Google Drive (isteğe bağlı, kullanıcı açar). */
export type CloudKind = 'icloud' | 'drive';

/** Bulut kutusundaki bir mektup; kimliği zarfın geçici anahtarıdır (epk). */
export interface CloudLetter {
  id: string;
  envelope: SealedEnvelope;
  /** Gönderen cihaz; zarf açılırken ayrıca doğrulanır. */
  from: string;
}

/** Yerel katmanın taşıdığı biçim: zarf JSON metnidir, içine bakılmaz. */
export interface RawCloudLetter {
  id: string;
  envelope: string;
  from: string;
}

/**
 * Bulut hesabı. iCloud: giriş yapılmamış, kısıtlı (yönetilen cihaz) ya da geçici olarak kullanılamıyor (ör. parola
 * bekliyor). Google Drive: bağlı (available) ya da bağlı değil (noAccount).
 */
export type CloudAccount = 'available' | 'noAccount' | 'restricted' | 'unavailable' | 'unknown';

/** Bulutun kalıcı olarak reddettiği gönderim: depolama alanı dolu ya da hesap yok. Ağ hataları geçicidir, sayılmaz. */
export type CloudIssue = 'full' | 'account';

/**
 * Yerel katman reddi koduyla bildirir: icloud-dolu, icloud-hesap (apple/Sources/CodeyzerBulut), drive-dolu, drive-hesap
 * (Google Drive: depolama dolu; bağlı değil ya da izin kaldırıldı).
 */
export function cloudIssueOf(error: unknown): CloudIssue | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'icloud-dolu' || code === 'drive-dolu') return 'full';
  if (code === 'icloud-hesap' || code === 'drive-hesap') return 'account';
  return undefined;
}

/** Drive'a bağlanılamadı; sebebi (Play hizmetlerinin, sistemin, Google'ın iletisi) günlüğe gider (inceleme bulgusu A7). */
export const DRIVE_CONNECT_FAILED: MsgId = "Google Drive'a bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene.";

/**
 * Google Drive bağlı değil ya da izin kaldırıldı (cloudIssueOf: 'account'): telefonun, masaüstünün ve Drive'sız cihazın
 * belirteç sarmalayıcıları bunu verir. İleti kullanıcı içindir. Geçici hata (ağ yok) bu hatayı vermez: bağlantı koptu
 * sayılmaz (inceleme bulgusu E11).
 */
export function driveAccountError(message: MsgId = 'Google Drive bağlı değil.', options?: { cause?: unknown }): UserError & { code: 'drive-hesap' } {
  return Object.assign(new UserError(message, options), { code: 'drive-hesap' as const });
}

/**
 * Bir bakışta buluttan alınan en çok mektup ve zarfların toplam boyutu: gelen kutusunun sınırı (inceleme bulgusu H7,
 * postOffice.ts). Bulut hesabına giren biri kutuyu binlerce büyük dosyayla doldurursa uygulama, iPhone uzantısı ve Mac'in
 * ağ yardımcısı belleği aşmasın; gerisi kutuda kalır, sonraki bakışta gelir. Swift (CodeyzerKasa.CloudFetchLimit) ve
 * Kotlin (posta.FetchLimit) aynı sayıları kullanır.
 */
export const CLOUD_FETCH_LETTERS = 500;
export const CLOUD_FETCH_BYTES = 16 * 1024 * 1024;
/** Tek mektubun en büyük boyutu: eşitleme motorunun zarf sınırı. Daha büyüğü açılamaz, indirilmeden silinir. */
export const CLOUD_LETTER_BYTES = 16 * 1024 * 1024;

/** Buluta bırakmanın sınırları (zarfın JSON metni, karakter): tek mektup, bir `send`'in toplamı ve mektup sayısı. */
export interface CloudSendLimits {
  letterChars: number;
  batchChars: number;
  batchLetters: number;
}

/**
 * iCloud: CloudKit kaydı en çok 1 MB (zarf şifreli alanda); bir partinin mektupları tek, atomik işlemde gider ve bir istek
 * de sınırlıdır: sığmayan tek mektup bütün işlemi düşürürdü (inceleme bulgusu S5). Yeniden gönderim zararsızdır (kaydın
 * adı mektubun kimliği). Drive: her mektup ayrı dosyadır (çok parçalı yükleme en çok 5 MB); parti başına kutuya bir kez
 * bakılır, zaten orada olan yeniden yüklenmez (inceleme bulgusu S14).
 */
export const CLOUD_SEND_LIMITS: Record<CloudKind, CloudSendLimits> = {
  icloud: { letterChars: 900 * 1024, batchChars: 900 * 1024, batchLetters: 50 },
  drive: { letterChars: 4 * 1024 * 1024, batchChars: 4 * 1024 * 1024, batchLetters: 20 },
};

export const toRaw = (letter: CloudLetter): RawCloudLetter => ({ ...letter, envelope: JSON.stringify(letter.envelope) });

/** Okunamayan kayıt atlanır; zarf açılırken zaten doğrulanır. */
export function fromRaw(raw: RawCloudLetter[]): CloudLetter[] {
  return raw.flatMap((letter) => {
    try {
      const envelope = JSON.parse(letter.envelope) as SealedEnvelope;
      return isSealedEnvelope(envelope) ? [{ id: letter.id, envelope, from: letter.from }] : [];
    } catch {
      return [];
    }
  });
}

/**
 * Bulut posta kutusu (dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md 13.8): mektuplar alıcının, kullanıcının kendi bulut
 * alanındaki kutusuna da bırakılır; cihaz evden uzaktayken de alır. Mektuplar zaten mühürlüdür, bizim sunucumuz yoktur.
 * iCloud: iPhone ve Mac, yeni mektubu Apple kendi bildirimiyle haber verir. Google Drive: kullanıcı açarsa (Android,
 * masaüstü), bildirim yoktur; kutuya aralıkla bakılır.
 */
export interface CloudPostService {
  readonly kind: CloudKind;
  isSupported(): boolean;
  accountStatus(): Promise<CloudAccount>;
  /** Reddedilen gönderimin hatası kodunu taşır (cloudIssueOf). */
  send(recipient: string, letters: CloudLetter[]): Promise<void>;
  /**
   * Bu cihazın kutusundaki mektuplar (silmez), eskiden yeniye. Bir bakışta en çok CLOUD_FETCH_LETTERS mektup ve
   * CLOUD_FETCH_BYTES (en az bir mektup); gerisi kutuda kalır.
   */
  fetch(self: string): Promise<CloudLetter[]>;
  /** İşlenen mektuplar kutudan silinir. */
  remove(self: string, ids: string[]): Promise<void>;
  /**
   * Verilen mektuplardan alıcının kutusunda hâlâ duranlar. Alıcı aldığı mektubu kutusundan siler (kasası kilitliyken ya
   * da iPhone uygulaması arka plandayken de): kaybolan mektup ona ulaşmıştır.
   */
  remaining(recipient: string, ids: string[]): Promise<string[]>;
  /** Kutuya mektup gelince bulutun bildirimi istenir (tekrar istemek zararsızdır; bildirimi olmayan bulutta boş). */
  subscribe(self: string): Promise<void>;
  /** Bulut yeni mektup bildirdi (uygulama açıkken); dönen fonksiyon dinlemeyi bırakır. */
  onIncoming(handler: () => void): () => void;
  /**
   * Bu kutudan okuyan cihazlar: Google Drive'ı açan cihaz kendini duyurur. Tanımsızsa (iCloud) Apple cihazları okur
   * sayılır.
   */
  readers?(): Promise<string[]>;
  /** Bu cihaz kutusundan okur (okur işareti; tekrar çağırmak zararsızdır). readers'ı olan bulutta vardır. */
  announce?(self: string): Promise<void>;
  /** Cihazın kutusu ve okur işareti silinir (bağlantı kesildi ya da cihaz listeden çıkarıldı). */
  clear?(deviceId: string): Promise<void>;
}
