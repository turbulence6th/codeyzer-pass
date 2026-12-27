import { UserError } from '../../core/errors';
import { isSealedEnvelope } from '../../core/sync/validation';
import type { DevicePlatform, SealedEnvelope } from '../../core';
import type { MsgId } from '../../i18n';

/** Posta kutusunun bulutu: iCloud (iPhone ve Mac) ya da Google Drive (isteğe bağlı, kullanıcı açar). */
export type CloudKind = 'icloud' | 'drive';

/** iCloud'u Apple cihazları okur (iPhone, iPad, Mac): okur işareti olmayan iCloud servislerinin presumedReader'ı. */
export function icloudReads(platform: DevicePlatform): boolean {
  return platform === 'ios' || platform === 'macos';
}

/** Bulut kutusundaki bir mektup; kimliği zarfın geçici anahtarıdır (epk). */
export interface CloudLetter {
  id: string;
  envelope: SealedEnvelope;
  /** Gönderen cihaz; zarf açılırken ayrıca doğrulanır. */
  from: string;
  /**
   * Bu cihaz mektubu daha önce gelen kutusuna alıp bulutta "alındı" diye işaretlemişti ama mektup gelen kutusunda yok (kutu
   * kayboldu ya da hesaba giren biri işaretledi): yeniden alınır, bir daha işaretlenmez (POSTA_VE_BULUT.md 3.12 › Alındı işareti).
   */
  held?: true;
}

/** Yerel katmanın taşıdığı biçim: zarf JSON metnidir, içine bakılmaz. */
export interface RawCloudLetter {
  id: string;
  envelope: string;
  from: string;
  held?: boolean;
}

/** Alıcının kutusundaki mektupların hali (gönderen sorar): bekleyenler ve alıcının "alındı" diye işaretledikleri. */
export interface CloudBoxState {
  waiting: string[];
  held: string[];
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
/**
 * Bir bakışta listelenen en çok dosya: bekleyen mektuplar ve "alındı" diye işaretlenip gelen kutusunda duranlar (en çok gelen
 * kutusunun sınırı, 500; POSTA_VE_BULUT.md 3.12 › Alındı işareti). İşaretliler indirilmez, mektup sınırına girmez. Swift
 * (CloudFetchLimit.listed) ve Kotlin (FetchLimit.LISTED) aynı sayıyı kullanır.
 */
export const CLOUD_LIST_FILES = 1000;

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

export const toRaw = (letter: CloudLetter): RawCloudLetter => ({ id: letter.id, envelope: JSON.stringify(letter.envelope), from: letter.from });

/** Okunamayan kayıt atlanır; zarf açılırken zaten doğrulanır. */
export function fromRaw(raw: RawCloudLetter[]): CloudLetter[] {
  return raw.flatMap((letter) => {
    try {
      const envelope = JSON.parse(letter.envelope) as SealedEnvelope;
      return isSealedEnvelope(envelope) ? [{ id: letter.id, envelope, from: letter.from, ...(letter.held === true && { held: true as const }) }] : [];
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
   * CLOUD_FETCH_BYTES (en az bir mektup); gerisi kutuda kalır. have: bu cihazın gelen kutusundaki mektuplar; "alındı" diye
   * işaretli mektuplardan bunlar indirilmez, ötekiler `held` ile döner (hold'u olan bulut; POSTA_VE_BULUT.md 3.12 › Alındı
   * işareti).
   */
  fetch(self: string, have?: ReadonlySet<string>): Promise<CloudLetter[]>;
  /** İşlenen mektuplar kutudan silinir ("alındı" diye işaretli olanlar da). */
  remove(self: string, ids: string[]): Promise<void>;
  /**
   * Verilen mektuplardan alıcının kutusunda hâlâ (işaretsiz) duranlar. Alıcı aldığı mektubu kutusundan siler ya da kasası
   * kilitliyse işaretler: kaybolan ya da işaretlenen mektup ona ulaşmıştır.
   */
  remaining(recipient: string, ids: string[]): Promise<string[]>;
  /**
   * Kasası kilitli cihaz gelen kutusuna aldığı mektupları silmez, "alındı" diye işaretler (POSTA_VE_BULUT.md 3.12 › Alındı
   * işareti; 27 Aralık 2026): gönderen mektubun gelen kutusunda beklediğini görür. Kasa açılıp mektup işlenince silinir
   * (remove). Tanımsızsa (bellek içi bulut, önceki sürümün yerel katmanı) alınan mektup silinir. Kalıcı olarak işaretlenemeyen
   * mektubu servis kendisi siler; geçici hatada (ağ) mektup işaretsiz kalır ve hata döner (27 Aralık 2026 incelemesi, bulgu D).
   */
  hold?(self: string, ids: string[]): Promise<void>;
  /**
   * Alıcının kutusundaki hal: bekleyenler ve "alındı" diye işaretliler (hold'u olan bulut). İkisinde de olmayan mektup alınıp
   * işlenmiştir (ya da kutuya erişen biri sildi). Tanımsızsa remaining.
   */
  lookup?(recipient: string, ids: string[]): Promise<CloudBoxState>;
  /** Kutuya mektup gelince bulutun bildirimi istenir (tekrar istemek zararsızdır; bildirimi olmayan bulutta boş). */
  subscribe(self: string): Promise<void>;
  /** Bulut yeni mektup bildirdi (uygulama açıkken); dönen fonksiyon dinlemeyi bırakır. */
  onIncoming(handler: () => void): () => void;
  /**
   * Bu kutudan okuyan cihazlar: Google Drive'ı açan cihaz kendini duyurur. Tanımsızsa (iCloud) okuyucu presumedReader'la
   * varsayılır.
   */
  readers?(): Promise<string[]>;
  /**
   * Okur işareti olmayan bulutta (readers yok) bu platformdaki eşin kutudan okuduğu varsayılır mı: iCloud'u Apple cihazları
   * okur (icloudReads). Tanımsızsa varsayılmaz. Ortak kod platformun adını bilmez, kararı bulut verir (AGENTS.md, 4.1).
   */
  presumedReader?(platform: DevicePlatform): boolean;
  /**
   * Alıcının kutusunda mektubu bekleyen gönderenler (onarım, Z1; POSTA_VE_BULUT.md 3.8 › Onarım): yazanın mektubu hâlâ
   * kutudaysa onun değişikliği yeniden yollanmaz. Tanımsızsa (iCloud: başka kutunun gönderenleri sorulmaz) bilinmez, onarım
   * yine yollar (çift mektup zararsız, son yazan kazanır).
   */
  senders?(recipient: string): Promise<string[]>;
  /**
   * Bu cihaz kutusundan okur (okur işareti; tekrar çağırmak zararsızdır). readers'ı olan bulutta vardır. İşaret zaten
   * duruyorsa true.
   */
  announce?(self: string): Promise<boolean>;
  /** Cihazın kutusu ve okur işareti silinir (bağlantı kesildi ya da cihaz listeden çıkarıldı). */
  clear?(deviceId: string): Promise<void>;
  /**
   * Alıcısı verilen cihazlardan biri olmayan "alındı" işaretli mektuplar silinir (kasa açılınca bir kez; 27 Aralık 2026
   * incelemesi, bulgu D): cihazı listeden önceki sürüm çıkardıysa onun clear'ı işaretlileri görmez, kutuda kalırlardı. İşaretli
   * mektup alıcının gelen kutusundadır: listeye henüz girmemiş cihazınki silinse de mektup kaybolmaz.
   */
  clearUnlisted?(deviceIds: string[]): Promise<void>;
}
