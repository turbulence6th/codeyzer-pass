import type { PermissionItem } from './permissions';

/**
 * Kasa ekranının ipucu şeritleri (ARAYUZ_KURALLARI.md 5.13 ve 5.14): kasa doluyken, ilk adımlar (5.12) gittikten sonra da
 * kaybolmaması gereken birkaç öneri. Aynı anda tek şerit çıkar; masaüstünün güncelleme şeridi hepsinden önce gelir
 * (arayüzde, DesktopShell). Sıra (saf, testi src/__tests__/app/vaultHint.test.ts):
 *
 *  · extension: eklenti köprüsü olan cihazda (masaüstü) bağlı tarayıcı yok: "Tarayıcında otomatik doldursun" (23 Aralık 2026).
 *  · autofill: sistemin otomatik doldurması kapalı (Ayarlar › İzinler'deki satırın aynısı, oradan açılır).
 *  · browser: otomatik doldurma açık ama kendi ayarı olan tarayıcı (Android'de Chrome) Codeyzer Pass'e sormuyor.
 *  · pair: kasada bu cihazdan başka cihaz yok: "Kayıtların yalnız bu cihazda" (22 Aralık 2026).
 *  · safety: kasa hâlâ yalnız bu cihazda ve son SAFETY_DAYS günde yedek alınmamış: "Yedek al ya da ikinci cihaz ekle"
 *    (23 Aralık 2026). "pair" iki kez kapatılıp emekli olduktan SAFETY_DAYS gün sonra başlar; kapatılınca en erken
 *    SAFETY_DAYS gün sonra yeniden çıkar, kaç kez kapatıldığına bakılmaz (kayıtları kaybettirebilecek tek durum).
 *
 * Hiçbiri boş kasada (İlk adımlar aynı işi yapar, ikisi çakışmaz) ve kasadan çıkarılmış cihazda (orada kendi notu var)
 * çıkmaz. Durumu bilinmeyen izin ya da henüz okunmamış tarayıcı listesi şerit çıkarmaz; onu bekleyen, kapatılmamış bir şerit
 * sıradakilerden önceyse onlar da çıkmaz: yoksa kilit açılınca önce "Kayıtların yalnız bu cihazda" çıkıp okuma bitince
 * yerini eklentiye bırakırdı, erken basılan "Şimdi değil" de yanlış şeridi kapatırdı.
 *
 * Kapatma şerit başına ayrıdır ve cihaza özel ayarda durur (KASA_VE_ANAHTARLAR.md 3.4): ilk "Şimdi değil"den
 * HINT_REAPPEAR_DAYS gün sonra bir kez daha çıkar, ikinci kapatmada bir daha çıkmaz; kapatılan şeridin yerine sıradaki
 * çıkar. "pair"in kapatılması önceki sürümün alanında kalır (AppSettings.pairHint), diğerleri AppSettings.hints'te.
 */
export type VaultHint =
  /** installed: bağlanmamış bir eklenti masaüstüne ulaştı; şerit kurmayı değil bağlamayı söyler. */
  | { kind: 'extension'; installed?: true }
  | { kind: 'autofill'; saveLogins: boolean }
  | { kind: 'browser'; browser: string; target: string }
  | { kind: 'pair' }
  | { kind: 'safety' };

export type VaultHintKind = VaultHint['kind'];

/** AppSettings.hints'te kapatılması tutulan şeritler ("pair" önceki sürümün alanında: AppSettings.pairHint). */
export const SETTINGS_HINTS = ['extension', 'autofill', 'browser', 'safety'] as const;
export type SettingsHint = (typeof SETTINGS_HINTS)[number];
export type HintDismissals = Partial<Record<SettingsHint, HintDismissal>>;

export interface HintDismissal {
  /** Son kapatmanın zamanı (ms). */
  at: number;
  /** Kaç kez kapatıldı. */
  count: number;
}

export interface VaultHintInput {
  /** Kasadaki kayıt sayısı. */
  records: number;
  /** Kasada bu cihazdan başka cihaz var mı. */
  paired: boolean;
  /** Bu cihaz başka bir cihazdan kasadan çıkarıldı mı (artık eşitlenmiyor). */
  selfRemoved: boolean;
  /** Ayarlar › İzinler'in satırları (PermissionMonitor). */
  permissions: readonly PermissionItem[];
  /** Sistem girilen parolayı kaydetmeyi öneriyor mu (AutofillService.saveLogins). */
  saveLogins: boolean;
  /** Bu cihaz eklentiye hizmet veriyor mu (ExtensionLinkService.isSupported); yoksa tarayıcı listesi beklenmez. */
  extensionSupported?: boolean;
  /** Eklentisi bağlı tarayıcı sayısı; liste henüz okunmamışken yok. */
  browserClients?: number;
  /** Bağlanmamış bir eklenti masaüstüne ulaştı (eklenti kurulu, bağlı değil; ExtensionLinkService.unpairedSeen). */
  extensionUnpaired?: boolean;
  /** Bu cihazda son yedeğin kaydedildiği zaman (AppSettings.lastBackupAt); hiç yoksa yok. */
  lastBackupAt?: number;
  /** Şerit başına kapatma. */
  dismissed: Partial<Record<VaultHintKind, HintDismissal>>;
  now: number;
}

export const HINT_REAPPEAR_DAYS = 14;
export const HINT_MAX_DISMISSALS = 2;
/** Güvence şeridi: bu kadar günde yedek alınmadıysa çıkar, kapatılınca bu kadar gün sonra yeniden çıkar. */
export const SAFETY_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;

/** Bir şeridin durumu: çıkar, çıkmaz ya da girdisi henüz bilinmiyor (sıradakiler de bekler). */
type Candidate = VaultHint | 'pending' | undefined;

export function vaultHint({ records, paired, selfRemoved, permissions, saveLogins, extensionSupported, browserClients, extensionUnpaired, lastBackupAt, dismissed, now }: VaultHintInput): VaultHint | undefined {
  if (records === 0 || selfRemoved) return undefined;
  const autofill = permissions.find((item) => item.id === 'autofill');
  const extension = (): Candidate => {
    if (!extensionSupported) return undefined;
    if (browserClients === undefined) return 'pending';
    if (browserClients !== 0) return undefined;
    return extensionUnpaired ? { kind: 'extension', installed: true } : { kind: 'extension' };
  };
  const autofillOff = (): Candidate => {
    if (autofill?.status === 'unknown') return 'pending';
    return autofill?.status === 'denied' ? { kind: 'autofill', saveLogins } : undefined;
  };
  const browserSetting = (): Candidate => {
    if (autofill?.status === 'unknown') return 'pending';
    if (autofill?.status !== 'granted') return undefined;
    const browsers = permissions.filter((item) => item.id === 'browserAutofill');
    const browser = browsers.find((item) => item.status === 'denied' && item.target);
    if (browser?.target) return { kind: 'browser', browser: browser.detail ?? browser.target, target: browser.target };
    return browsers.some((item) => item.status === 'unknown') ? 'pending' : undefined;
  };
  const order: [VaultHintKind, () => Candidate][] = [
    ['extension', extension],
    ['autofill', autofillOff],
    ['browser', browserSetting],
    ['pair', () => (paired ? undefined : { kind: 'pair' })],
    ['safety', () => (paired || !safetyDue(dismissed.pair, lastBackupAt, now) ? undefined : { kind: 'safety' })],
  ];
  for (const [kind, candidate] of order) {
    // Kapatılmış şeridin girdisi beklenmez
    const shown = kind === 'safety' ? since(dismissed.safety, now) : visible(dismissed[kind], now);
    if (!shown) continue;
    const hint = candidate();
    if (hint === 'pending') return undefined;
    if (hint) return hint;
  }
  return undefined;
}

function visible(dismissed: HintDismissal | undefined, now: number): boolean {
  if (!dismissed) return true;
  if (dismissed.count >= HINT_MAX_DISMISSALS) return false;
  return now - dismissed.at >= HINT_REAPPEAR_DAYS * DAY;
}

/** Güvence şeridi kapatıldıysa SAFETY_DAYS gün geçti mi (kapatma sayısına bakılmaz). */
function since(dismissed: HintDismissal | undefined, now: number): boolean {
  return !dismissed || now - dismissed.at >= SAFETY_DAYS * DAY;
}

/**
 * Güvence şeridinin zamanı geldi mi: "pair" emekli (yerini almaz, onun 14 günlük arasına da girmez) ve son kapatılışından
 * beri SAFETY_DAYS gün geçmiş; son SAFETY_DAYS günde yedek yok.
 */
function safetyDue(pair: HintDismissal | undefined, lastBackupAt: number | undefined, now: number): boolean {
  if (!pair || pair.count < HINT_MAX_DISMISSALS || !since(pair, now)) return false;
  return lastBackupAt === undefined || now - lastBackupAt >= SAFETY_DAYS * DAY;
}

/**
 * Kısa ekranın sıkışık kartında açıklama görünür kalır mı (ARAYUZ_KURALLARI.md 5.14; 23 Aralık 2026 incelemesi): sıkışık
 * kart açıklamayı yalnız ekran okuyucuya verir, düğmenin adı işi söyler. Tarayıcının ayarı şeridinde öyle değil: düğme
 * ayarı açar, ne seçileceğini ("Başka bir hizmet kullanarak otomatik doldur") yalnız açıklama söyler; orada iki satıra
 * kadar görünür.
 */
export function compactKeepsDetail(kind: VaultHintKind): boolean {
  return kind === 'browser';
}

/** Kapatınca yazılacak değer. */
export function dismissHint(previous: HintDismissal | undefined, now: number): HintDismissal {
  return { at: now, count: (previous?.count ?? 0) + 1 };
}

/** Ayardan okunan tek kapatma; bozuksa yok sayılır (şerit yeniden çıkar, kayıp yok). */
export function normalizeHintDismissal(raw: unknown): HintDismissal | undefined {
  const value = raw as Partial<HintDismissal> | undefined;
  if (!value || typeof value !== 'object') return undefined;
  if (typeof value.at !== 'number' || !Number.isFinite(value.at)) return undefined;
  if (typeof value.count !== 'number' || !Number.isInteger(value.count) || value.count < 1) return undefined;
  return { at: value.at, count: value.count };
}

/** AppSettings.hints: bilinmeyen şerit ve bozuk değer yok sayılır; hiçbiri kalmazsa alan yok. */
export function normalizeHintDismissals(raw: unknown): HintDismissals | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const result: HintDismissals = {};
  for (const kind of SETTINGS_HINTS) {
    const dismissal = normalizeHintDismissal((raw as Record<string, unknown>)[kind]);
    if (dismissal) result[kind] = dismissal;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}
