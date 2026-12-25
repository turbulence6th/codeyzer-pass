import type { LocalFingerprint, RecordPayload, RecordSummarizer } from '../core';
import { isPasskeyData, normalizeParolaData, withoutLegacyFavicon } from '../types/Parola';
import type { ParolaMetadata, PasskeyData } from '../types/Parola';
import { analyzePasswordStrength } from '../utils/passwordUtils';
import type { PasswordStrength } from '../utils/passwordUtils';

/**
 * Özet kuralının sürümü: güç kuralı (analyzePasswordStrength) ya da özetin alanları değişince artar; daha eski sürümle
 * yazılmış özet açılışta tam içerikten yeniden kurulur (SyncEngine.open, geri doldurma: aynı damga, olay ve mektup yok).
 * Biçim değişmez, alanlar yalnız genişler: iPhone ve Android sürüme bakmaz. 2 (Aralık 2026): güç kuralı kalıplara bakan
 * tahminciye geçti ("Parola1!" artık zayıf), parolanın yerel izi (iz) eklendi. 3 (Aralık 2026): kaydın notu var mı (not);
 * önceki sürümün yazdığı özette bayrak olmaz, notlu kayıt yeniden kurulunca görünür.
 */
export const SUMMARY_VERSION = 3;

/** Parolanın yerel izinin amacı (LocalFingerprint.fromVaultKey). */
export const PASSWORD_FINGERPRINT = 'parola';
const FINGERPRINT_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export type StrengthLevel = PasswordStrength['level'];
const LEVELS: readonly StrengthLevel[] = ['zayif', 'orta', 'guclu', 'cok-guclu'];

/** Geçiş anahtarının listede görünen alanları: özel anahtar yok. */
export type PasskeyInfo = Omit<PasskeyData, 'privateKey'>;

/**
 * Kaydın liste bilgisi (özet): diskte kaydın yanında ayrı şifreli durur (StoredRecord.summary), kasa açıkken bellekte
 * yalnız bu tutulur (KASA_VE_ANAHTARLAR.md 3.6, mimari 4.2). Gizli alan taşımaz: parolanın ve kodun yalnız olup olmadığı,
 * parolanın güç düzeyi, geçiş anahtarının açık alanları. Biçimin ortak örnekleri: test-verileri/yerel-kasa.
 */
export interface RecordInfo {
  v: number;
  /** Kaydın metadata'sı olduğu gibi (site, adres, uygulamalar, son değişiklik; bilinmeyen alanlar dahil). */
  metadata: ParolaMetadata;
  kullaniciAdi: string;
  /** Parolası var. */
  parola: boolean;
  /** Parolanın güç düzeyi (yalnız parolası varsa). */
  guc?: StrengthLevel;
  /**
   * Parolanın bu cihazdaki yerel izi (LocalFingerprint; yalnız parolası varsa): aynı parolalı kayıtları parolaları
   * çözmeden bulmak için. Diskte özetle şifreli durur, bellekte motorun özetlerindedir; arayüzün listesine, eklentiye ve
   * sistem önerilerine çıkmaz (toRecordSummaries yalnız hangi kayıtların aynı parolayı paylaştığını verir).
   */
  iz?: string;
  /** Doğrulama kodu var. */
  otp: boolean;
  passkey?: PasskeyInfo;
  /** Kaydın notu var (yalnız varsa yazılır); notun kendisi özete girmez. */
  not?: true;
}

/**
 * Arayüzün, eklentinin ve otomatik doldurmanın listesindeki kayıt: kimlik, damga ve liste bilgisi; gizli alan ve iz yok.
 */
export interface RecordSummary extends Omit<RecordInfo, 'iz'> {
  id: string;
  hlc: string;
  /** Aynı parolayı kullanan diğer kayıtlar (silinmemiş; kimlikleri, başlığa göre değil listedeki sırayla). */
  reusedWith?: string[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Tam içerikten özet (izsiz: iz createRecordSummarizer'da eklenir); bozuk içerikte de hata fırlatmaz (eksik alan boş sayılır). */
export function summarizeRecord(payload: RecordPayload): RecordInfo {
  const raw: unknown = payload;
  const data = isObject(raw) && isObject(raw.data) ? (normalizeParolaData(raw.data) as Record<string, unknown>) : {};
  const metadata = isObject(raw) && isObject(raw.metadata) ? withoutLegacyFavicon(raw.metadata as ParolaMetadata) : {};
  const parola = passwordOf(payload);
  const passkey = isPasskeyData(data.passkey) ? passkeyInfo(data.passkey) : undefined;
  return {
    v: SUMMARY_VERSION,
    metadata,
    kullaniciAdi: typeof data.kullaniciAdi === 'string' ? data.kullaniciAdi : '',
    parola: parola !== undefined,
    ...(parola !== undefined && { guc: analyzePasswordStrength(parola).level }),
    otp: typeof data.otp === 'string' && data.otp.length > 0,
    ...(passkey && { passkey }),
    ...(typeof data.not === 'string' && data.not.length > 0 && { not: true as const }),
  };
}

/**
 * Motorun özet kuralı (SyncEngine.open › summarizer): tam içerikten özet ve parolanın yerel izi. İz kayıt yazılırken
 * (kaydetme, eşitlemeden gelen kayıt) ve geri doldurmada hesaplanır; parola değişince yeni özetle değişir.
 */
export function createRecordSummarizer(fingerprint: LocalFingerprint): RecordSummarizer<RecordPayload, RecordInfo> {
  return {
    async summarize(payload) {
      const info = summarizeRecord(payload);
      const parola = passwordOf(payload);
      return parola === undefined ? info : { ...info, iz: await fingerprint.of(parola) };
    },
    read: readRecordInfo,
  };
}

/**
 * Listedeki kayıtlar (arayüzün durumu): motorun özetlerinden, iz çıkarılmış; aynı izli (aynı parolalı) kayıtlar
 * birbirinin kimliğini taşır (reusedWith). Silinen kayıt motorun özetlerinde yoktur, sayılmaz.
 */
export function toRecordSummaries(entries: ReadonlyArray<{ id: string; hlc: string; summary: RecordInfo }>): RecordSummary[] {
  const groups = new Map<string, string[]>();
  for (const { id, summary } of entries) {
    if (summary.iz === undefined || !summary.parola) continue;
    const group = groups.get(summary.iz);
    if (group) group.push(id);
    else groups.set(summary.iz, [id]);
  }
  return entries.map(({ id, hlc, summary }): RecordSummary => {
    const { iz, ...info } = summary;
    const group = iz !== undefined && info.parola ? groups.get(iz) : undefined;
    return { ...info, id, hlc, ...(group && group.length > 1 && { reusedWith: group.filter((other) => other !== id) }) };
  });
}

function passwordOf(payload: RecordPayload): string | undefined {
  const raw: unknown = payload;
  const data = isObject(raw) && isObject(raw.data) ? (normalizeParolaData(raw.data) as Record<string, unknown>) : {};
  return typeof data.parola === 'string' && data.parola.length > 0 ? data.parola : undefined;
}

/** Diskten okunan özet: bu sürümün ya da sonrakinin kuralıyla yazılmış ve biçimi tutuyorsa; değilse undefined. */
export function readRecordInfo(value: unknown): RecordInfo | undefined {
  if (!isObject(value) || typeof value.v !== 'number' || value.v < SUMMARY_VERSION) return undefined;
  const { metadata, kullaniciAdi, parola, guc, iz, otp, passkey, not } = value;
  if (!isObject(metadata) || typeof kullaniciAdi !== 'string' || typeof parola !== 'boolean' || typeof otp !== 'boolean') return undefined;
  if (not !== undefined && typeof not !== 'boolean') return undefined;
  if (guc !== undefined && !LEVELS.includes(guc as StrengthLevel)) return undefined;
  if (iz !== undefined && (typeof iz !== 'string' || !FINGERPRINT_PATTERN.test(iz))) return undefined;
  const info = passkey === undefined ? undefined : readPasskeyInfo(passkey);
  if (passkey !== undefined && !info) return undefined;
  return {
    v: value.v,
    metadata: withoutLegacyFavicon(metadata as ParolaMetadata),
    kullaniciAdi,
    parola,
    ...(parola && guc !== undefined && { guc: guc as StrengthLevel }),
    ...(parola && iz !== undefined && { iz: iz as string }),
    otp,
    ...(info && { passkey: info }),
    ...(not === true && { not: true as const }),
  };
}

function passkeyInfo({ credentialId, rpId, userHandle, userName, createdAt }: PasskeyData): PasskeyInfo {
  return { credentialId, rpId, userHandle, userName, createdAt };
}

function readPasskeyInfo(value: unknown): PasskeyInfo | undefined {
  if (!isObject(value)) return undefined;
  const { credentialId, rpId, userHandle, userName, createdAt } = value;
  if ([credentialId, rpId, userHandle, userName].some((field) => typeof field !== 'string') || typeof createdAt !== 'number') return undefined;
  return passkeyInfo({ credentialId, rpId, userHandle, userName, createdAt, privateKey: '' } as PasskeyData);
}
