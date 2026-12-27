import { isDigest } from './knowledge';
import { isObject, isString, isSummaryEntry } from './validation';

/**
 * Gönderenin bilgi tablosu (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi, 3.12 › Okunan kutular; 26 Aralık 2026): eşler hakkındaki
 * geçişli iddiaları (`seen`), o an okuduğu bulut kutuları (`boxes`), kilitli eşlerin gelen kutusuna bıraktığı, henüz
 * açılmayan kayıtlar ve başkalarından duyduğu aynı bilgi (`inbox`). Mektuplarda (SyncEngine) ve aynı ağdaki posta çerçevelerinde
 * (post.ts) isteğe bağlı alanlardır; önceki sürüm yazmaz, okurken atar. Motor ve çerçeve yalnız taşır ve okur,
 * ne anlama geldiğine uygulama karar verir (src/app/seen.ts, SyncCoordinator).
 */

/**
 * Geçişli bilgi (25 Aralık 2026): `by`'daki her cihaz, alıcının kısa özeti `d` olan halini (ya da fazlasını) taşıyor. Gönderen
 * bunu alıcının özetlerinden ve cihazların sırasından kurar (src/app/seen.ts). Alan `by`'dan kendini ve listede olmayan
 * cihazları çıkarır.
 */
export interface SeenClaim {
  d: string;
  by: string[];
  /**
   * Kaynak (26 Aralık 2026; isteğe bağlı): gönderenin yalnız geçişli bilgisiyle yazdığı cihazlar için, o bilgiyi ilk söyleyen
   * cihaz (kendi ölçtüğü). Alıcı, kaynağı bir eş olan bilgiyi o eşe geri yazmaz (birkaç adımda dönen yankı; seen.ts). Yalnız
   * dışarıda bırakmak için kullanılır: yanlış kaynak bilgiyi azaltır, budamayı artırmaz. Önceki sürüm okurken atar.
   */
  origin?: Record<string, string>;
}

/**
 * Gelen kutularında bekleyenler (26 Aralık 2026; POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli): eşin kimliği → [kayıt kimliği,
 * hlc] çiftleri, "bu kayıt bu sürümüyle (ya da yenisiyle) o eşin gelen kutusunda". Gönderenin kendi bıraktıkları ve
 * başkalarından duyduğu aynı olgular tek alanda (27 Aralık 2026): olgu yalnız büyür (kayıt başına en yeni hlc), eş onu açınca
 * bilenlerde kendiliğinden düşer (src/app/seen.ts). Boş ya da olmayan alan bilgi değildir. Yalnız göstergeler içindir: alıcı o
 * kayıtları o eşte "gelen kutusunda" sayar, eşitleme kararlarını değiştirmez. 26 Aralık'ın denemesindeki zincir alanı
 * (`inboxRelay`, damgalı raporlar) okunmaz, yazılmaz.
 */
export type InboxReport = Record<string, Array<[string, string]>>;

/**
 * Bekleyen çiftlerin en fazla sayısı (bütün cihazlar birlikte): bekleyen yalnız kilitli eşin açmadığı mektuplardır, eş
 * açınca düşer. Fazlası yazılmaz, okunmaz: o kayıtlar bugünkü gibi gösterilir (güvenli yön).
 */
export const MAX_INBOX_RECORDS = 512;

/**
 * Geçişli bilginin en fazla girdisi: gönderenin alıcı hakkında tuttuğu özetler (arrivals.MAX_ANCHORS, dört) ve gönderenin
 * kendi son hali (seen.deriveSeen). Her cihaz tek girdide yazılır; girdi sayısı cihaz sayısıyla değil özet sayısıyla büyür.
 * Önceki sürüm (dört) fazlasını okumaz: en eski özetin girdisi düşer, güvenli yön.
 */
export const MAX_SEEN_CLAIMS = 5;
/** Girdi başına cihaz sınırı (mektuptaki yolda listesiyle aynı): cihaz listesi bundan küçüktür, fazlası kırpılır. */
export const MAX_CLAIM_DEVICES = 256;
/** Okunan kutu adlarının sınırı: bugün iki kutu var (iCloud, Drive); yeni kutu eklenebilsin diye birkaç yer. */
export const MAX_BOXES = 8;
const BOX_PATTERN = /^[a-z][a-z0-9-]{0,15}$/;
/** Kaynak bir cihaz kimliğidir (DeviceIdentity: 16 baytın base64url'i): başka biçim ve boy taşınmaz. */
const ORIGIN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/** Yazılan geçişli bilgi: boş girdi düşer, sınırlar uygulanır; kalmazsa undefined (alan yazılmaz). */
export function limitSeen(seen: readonly SeenClaim[] | undefined): SeenClaim[] | undefined {
  const claims = (seen ?? [])
    .filter((claim) => claim.by.length > 0)
    .slice(0, MAX_SEEN_CLAIMS)
    .map((claim) => withOrigin(claim.d, claim.by.slice(0, MAX_CLAIM_DEVICES), claim.origin));
  return claims.length > 0 ? claims : undefined;
}

/** Okunan geçişli bilgi: bozuk girdi atlanır, sınırlar uygulanır; kalmazsa undefined. */
export function parseSeen(value: unknown): SeenClaim[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const claims = value
    .filter(isObject)
    .map((entry) => ({
      d: entry.d,
      by: Array.isArray(entry.by) ? entry.by.filter((id): id is string => isString(id) && id.length > 0).slice(0, MAX_CLAIM_DEVICES) : [],
      origin: entry.origin,
    }))
    .filter((claim): claim is { d: string; by: string[]; origin: unknown } => isDigest(claim.d) && claim.by.length > 0)
    .slice(0, MAX_SEEN_CLAIMS)
    .map((claim) => withOrigin(claim.d, claim.by, claim.origin));
  return claims.length > 0 ? claims : undefined;
}

/**
 * Girdi, kaynağıyla (SeenClaim.origin): yalnız `by`'daki cihazların kimlik biçimindeki kaynakları kalır (keep verilirse yalnız
 * onun kabul ettikleri: alan listede olmayanı atar); kalmazsa ya da bozuksa alan yok. Alan `by`'ı süzünce de bununla kurar.
 */
export function withOrigin(d: string, by: string[], origin: unknown, keep?: (id: string) => boolean): SeenClaim {
  if (!isObject(origin)) return { d, by };
  const kept = by.flatMap((id) => {
    const source = Object.prototype.hasOwnProperty.call(origin, id) ? origin[id] : undefined;
    return isString(source) && ORIGIN_PATTERN.test(source) && (keep?.(source) ?? true) ? [[id, source] as const] : [];
  });
  return kept.length > 0 ? { d, by, origin: Object.fromEntries(kept) } : { d, by };
}

/**
 * Alanın gözüyle geçişli bilgi (mektup ve tablo aynı yoldan): bu cihaz ve listede olmayanlar `by`'dan, listede olmayan kaynak
 * `origin`'den çıkar; boş kalan girdi düşer. Kalmazsa undefined.
 */
export function listedSeen(seen: readonly SeenClaim[] | undefined, self: string, isTrusted: (id: string) => boolean): SeenClaim[] | undefined {
  const listed = (seen ?? [])
    .map((claim) => withOrigin(claim.d, claim.by.filter((id) => id !== self && isTrusted(id)), claim.origin, isTrusted))
    .filter((claim) => claim.by.length > 0);
  return listed.length > 0 ? listed : undefined;
}

/** Okunan kutular: dizi değilse undefined (bilgi yok); geçersiz ad atlanır, tekrar düşer, en çok MAX_BOXES. Boş dizi bilgidir. */
export function parseBoxes(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  if (!value.every((entry) => isString(entry))) return undefined;
  return [...new Set(value.filter((entry) => BOX_PATTERN.test(entry)))].slice(0, MAX_BOXES);
}

/**
 * Gelen kutularında bekleyenler, yazarken ve okurken: nesne değilse undefined (bilgi yok); kimlik biçiminde olmayan cihaz ve
 * bozuk çift atlanır, çift olmayan cihaz yazılmaz; bütün cihazlarda en çok MAX_INBOX_RECORDS çift.
 */
export function parseInbox(value: unknown): InboxReport | undefined {
  if (!isObject(value) || Array.isArray(value)) return undefined;
  const inbox: InboxReport = {};
  let room = MAX_INBOX_RECORDS;
  for (const [deviceId, pairs] of Object.entries(value)) {
    if (room <= 0) break;
    if (!ORIGIN_PATTERN.test(deviceId) || !Array.isArray(pairs)) continue;
    const kept = pairs.filter(isSummaryEntry).slice(0, room).map(([id, hlc]): [string, string] => [id, hlc]);
    if (kept.length === 0) continue;
    inbox[deviceId] = kept;
    room -= kept.length;
  }
  return inbox;
}

/**
 * Alanın gözüyle gelen kutuları (mektup ve tablo aynı yoldan): bu cihaz, gönderenin kendisi (kasası açık: gelen kutusu onun
 * bildiğidir) ve listede olmayan cihazlar çıkar. Kalmazsa undefined.
 */
export function listedInbox(inbox: InboxReport | undefined, self: string, isTrusted: (id: string) => boolean, sender?: string): InboxReport | undefined {
  if (!inbox) return undefined;
  const listed = Object.entries(inbox).filter(([deviceId]) => deviceId !== self && deviceId !== sender && isTrusted(deviceId));
  return listed.length > 0 ? Object.fromEntries(listed) : undefined;
}

/** Ayrılış mektubunun introduced listesinin sınırı (okurken ve yazarken). */
export const MAX_INTRODUCED = 256;

/**
 * Ayrılış mektubunun introduced alanı (POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu): alıcıyı ekleyen mektubu gelen ya da bulut
 * kutusuna bırakılmış cihazlar. Kimlik biçiminde olmayan atlanır, en çok MAX_INTRODUCED; dizi değilse ya da boşsa undefined.
 */
export function parseIntroduced(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = [...new Set(value.filter((id): id is string => isString(id) && ORIGIN_PATTERN.test(id)))].slice(0, MAX_INTRODUCED);
  return ids.length > 0 ? ids : undefined;
}

/** Tablonun alanları (yazarken ve okurken): olmayan alan yazılmaz. */
export function tableFields(
  seen: SeenClaim[] | undefined,
  boxes: string[] | undefined,
  inbox?: InboxReport
): { seen?: SeenClaim[]; boxes?: string[]; inbox?: InboxReport } {
  return { ...(seen && { seen }), ...(boxes && { boxes }), ...(inbox && { inbox }) };
}
