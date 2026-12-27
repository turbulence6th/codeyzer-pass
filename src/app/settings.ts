import { isLanguageMode, LanguageMode } from '../i18n';
import { HintDismissal, HintDismissals, normalizeHintDismissal, normalizeHintDismissals } from './vaultHint';
import { GeneratorPreferences, normalizeGeneratorPreferences } from '../utils/passwordGenerator';
import { normalizeReviewHistory, ReviewHistory } from './reviewPrompt';

/** Cihaza özel, gizli olmayan tercihler. Eşitlenmez: her cihaz kendi kilit ve pano davranışını seçer. */
export interface AppSettings {
  /**
   * Hareketsiz geçen bu süreden sonra kasa kilitlenir (dakika, 0 = kapalı). lockOnLeave seçiliyken saklanır ama yerine
   * LEAVE_IDLE_MINUTES geçer (idleLockMinutes).
   */
  autoLockMinutes: number;
  /**
   * Otomatik kilit "Uygulamadan çıkınca" (src/app/leaveLock.ts; KASA_VE_ANAHTARLAR.md 3.2): telefonda uygulama arka plana
   * geçince, masaüstünde pencere küçültülünce ya da gizlenince kasa kilitlenir; ayrıca LEAVE_IDLE_MINUTES hareketsizlik
   * (autoLockMinutes korunur, öbür seçeneğe dönünce o süre geçerli olur). Önceki sürümün ayarında yok: kapalı.
   */
  lockOnLeave?: boolean;
  /** Kopyalanan parola bu süre sonunda panodan silinir (saniye, 0 = kapalı). */
  clipboardClearSeconds: number;
  /** Aynı ağdaki cihazlarla kendiliğinden eşitle. */
  autoSync: boolean;
  /** Mektupları iCloud üzerinden de taşı (iPhone ve Mac): evden uzaktayken de gelir. */
  icloudSync: boolean;
  /**
   * Mektupları Google Drive üzerinden de taşı (Android ve masaüstü). Varsayılan kapalı: kullanıcı açıp Google'a bağlanınca
   * açılır (Google'ın izin ekranı ancak o zaman çıkar).
   */
  driveSync: boolean;
  /**
   * Arayüzün dili: sistemin dili ya da seçilen dil (AGENTS.md 16.3). Kasa açılmadan da okunur (kilit ekranı, kurulum).
   * Önceki sürümün ayarında yok: sistemin dili.
   */
  language: LanguageMode;
  /**
   * Uygulamanın ekranına ekran görüntüsü ve ekran kaydı izni (Android; inceleme bulgusu H21, ScreenCaptureService).
   * Varsayılan kapalı: uygulama korumalı açılır, izin verildiyse koruma kasa kilitliyken de kalkar. Önceki sürümün
   * ayarında yok: kapalı.
   */
  allowScreenCapture: boolean;
  /**
   * Güncellemeleri kendiliğinden kontrol et (masaüstü; MASAUSTU_UYGULAMASI.md 7.11): açılışta ve 6 saatte bir GitHub'a bakılır.
   * Kapalıyken uygulama GitHub'a kendiliğinden hiç bağlanmaz, elle denetim yine çalışır. Varsayılan açık; önceki sürümün
   * ayarında yok: açık.
   */
  autoUpdateCheck: boolean;
  /**
   * Site simgelerini göster (SITE_SIMGELERI.md 3.11): simge her sitenin kendisinden alınır, site bu cihazın IP adresini
   * görür. Kapalıyken hiçbir siteye simge isteği gitmez, kayıtlarda baş harf görünür; kapatınca bu cihazın simge önbelleği
   * silinir. Varsayılan açık; önceki sürümün ayarında yok: açık.
   */
  siteIcons: boolean;
  /**
   * "Kayıtların yalnız bu cihazda" şeridinin kapatılması (src/app/vaultHint.ts › pair; alanın adı ilk sürümünden). Önceki
   * sürümün ayarında yok: şerit kapatılmamış sayılır.
   */
  pairHint?: HintDismissal;
  /**
   * Kasa ekranının diğer ipucu şeritlerinin kapatılması, şerit başına (src/app/vaultHint.ts: eklenti, otomatik doldurma,
   * tarayıcının ayarı, tek cihazlı kasanın güvencesi). Önceki sürümün ayarında yok: hiçbiri kapatılmamış sayılır.
   */
  hints?: HintDismissals;
  /**
   * Üreticinin son kullanılan ayarları (kayıt formunun "Üret" seçenekleri ve Üretici ekranı; ARAYUZ_KURALLARI.md 5.16).
   * Önceki sürümün ayarında yok: varsayılanlar (karışık, 20 karakter, sembollü).
   */
  generator?: GeneratorPreferences;
  /**
   * Bu cihazda son şifreli yedeğin kaydedildiği zaman (ms; YEDEK_VE_KURTARMA.md 3.13): Ayarlar › Yedekleme "Son yedek"
   * yazar, tek cihazlı kasanın güvence şeridi (vaultHint.ts › safety) ona bakar. Yalnız dosya gerçekten kaydedilince yazılır.
   * Önceki sürümün ayarında yok: hiç yedek alınmamış sayılır.
   */
  lastBackupAt?: number;
  /**
   * Mağaza değerlendirmesinin sayaçları (src/app/reviewPrompt.ts; iPhone ve Android, ARAYUZ_KURALLARI.md 5.19): sayacın
   * başladığı an, kullanım günleri, son istek ve o anki sürüm. Değerlendirme penceresi olmayan platformda yazılmaz. Önceki
   * sürümün ayarında yok: sayaç ilk açılışta başlar; bozuk değer yok sayılır.
   */
  review?: ReviewHistory;
}

export const DEFAULT_SETTINGS: AppSettings = {
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  autoSync: true,
  icloudSync: true,
  driveSync: false,
  language: 'system',
  allowScreenCapture: false,
  autoUpdateCheck: true,
  siteIcons: true,
};

export const AUTO_LOCK_OPTIONS = [1, 5, 15, 60, 0] as const;

/** Ayarlar › Otomatik kilit'in seçenekleri: "Uygulamadan çıkınca" (leave) en sıkısı olduğu için önce gelir. */
export type AutoLockChoice = 'leave' | (typeof AUTO_LOCK_OPTIONS)[number];
export const AUTO_LOCK_CHOICES: readonly AutoLockChoice[] = ['leave', ...AUTO_LOCK_OPTIONS];

export function autoLockChoice(settings: Pick<AppSettings, 'autoLockMinutes' | 'lockOnLeave'>): AutoLockChoice {
  return settings.lockOnLeave ? 'leave' : (settings.autoLockMinutes as AutoLockChoice);
}

/** Seçimin ayara yazılışı: dakika seçilince "Uygulamadan çıkınca" kalkar, o seçilince dakika ayarı korunur. */
export function autoLockUpdate(choice: AutoLockChoice): { lockOnLeave: true } | { autoLockMinutes: number; lockOnLeave: false } {
  return choice === 'leave' ? { lockOnLeave: true } : { autoLockMinutes: choice, lockOnLeave: false };
}
/**
 * "Uygulamadan çıkınca" seçiliyken de geçen hareketsizlik süresi (dakika): masaüstünde açık bırakılan pencere çıkış
 * sayılmaz, kasa yine kilitlenmeli. Saklanan dakikadan bağımsız ve görünür değil: seçim listesinde tek seçenek olduğu
 * için varsayılanla aynı (KASA_VE_ANAHTARLAR.md 3.2).
 */
export const LEAVE_IDLE_MINUTES = 5;

/** Hareketsizlik kilidinin süresi (dakika, 0 = kapalı): "Uygulamadan çıkınca" seçiliyken LEAVE_IDLE_MINUTES. */
export function idleLockMinutes(settings: Pick<AppSettings, 'autoLockMinutes' | 'lockOnLeave'>): number {
  return settings.lockOnLeave ? LEAVE_IDLE_MINUTES : settings.autoLockMinutes;
}

export const CLIPBOARD_CLEAR_OPTIONS = [15, 30, 60, 0] as const;

export function normalizeSettings(raw: unknown): AppSettings {
  const value = (raw ?? {}) as Partial<AppSettings>;
  return {
    autoLockMinutes: pick(value.autoLockMinutes, AUTO_LOCK_OPTIONS, DEFAULT_SETTINGS.autoLockMinutes),
    clipboardClearSeconds: pick(value.clipboardClearSeconds, CLIPBOARD_CLEAR_OPTIONS, DEFAULT_SETTINGS.clipboardClearSeconds),
    autoSync: typeof value.autoSync === 'boolean' ? value.autoSync : DEFAULT_SETTINGS.autoSync,
    icloudSync: typeof value.icloudSync === 'boolean' ? value.icloudSync : DEFAULT_SETTINGS.icloudSync,
    driveSync: typeof value.driveSync === 'boolean' ? value.driveSync : DEFAULT_SETTINGS.driveSync,
    language: isLanguageMode(value.language) ? value.language : DEFAULT_SETTINGS.language,
    // Yalnız açıkça true izin sayılır: bozuk ya da bilinmeyen değer ekranı korumasız bırakmaz
    allowScreenCapture: value.allowScreenCapture === true,
    autoUpdateCheck: typeof value.autoUpdateCheck === 'boolean' ? value.autoUpdateCheck : DEFAULT_SETTINGS.autoUpdateCheck,
    siteIcons: typeof value.siteIcons === 'boolean' ? value.siteIcons : DEFAULT_SETTINGS.siteIcons,
    // Yalnız açıkça true: bozuk değer kilidi sıkılaştırmaz da gevşetmez de, hareketsizlik süresi geçerli kalır
    ...(value.lockOnLeave === true && { lockOnLeave: true }),
    ...(typeof value.lastBackupAt === 'number' && Number.isFinite(value.lastBackupAt) && value.lastBackupAt > 0 && { lastBackupAt: value.lastBackupAt }),
    ...(normalizeHintDismissal(value.pairHint) && { pairHint: normalizeHintDismissal(value.pairHint) }),
    ...(normalizeHintDismissals(value.hints) && { hints: normalizeHintDismissals(value.hints) }),
    ...(normalizeReviewHistory(value.review) && { review: normalizeReviewHistory(value.review) }),
    ...(typeof value.generator === 'object' && value.generator !== null && { generator: normalizeGeneratorPreferences(value.generator) }),
  };
}

function pick(value: unknown, options: readonly number[], fallback: number): number {
  return typeof value === 'number' && options.includes(value) ? value : fallback;
}
