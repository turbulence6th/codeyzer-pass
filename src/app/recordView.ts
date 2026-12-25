import { getDomain } from 'tldts';
import type { RecordSummary, StrengthLevel } from './recordSummary';
import { publicSiteOf } from '../services/siteIcon/SiteIconService';
import { androidAppsOf, isWarningHidden } from '../types/Parola';
import type { ParolaMetadata } from '../types/Parola';
import { analyzePasswordStrength, getStrengthText, PasswordStrength } from '../utils/passwordUtils';
import { t, tCount } from '../i18n/locale';

/** Avatar renk tonu sayısı; arayüz her tona bir zemin/yazı çifti verir. */
export const AVATAR_TONES = 5;

/** Kaydın adı: özetten ya da tam içerikten (ikisinde de metadata aynıdır). */
export function recordTitle(record?: { metadata?: ParolaMetadata }): string {
  const meta = record?.metadata;
  return meta?.serviceName?.trim() || hostOf(meta?.url) || androidAppsOf(meta)[0] || t('Adsız kayıt');
}

export function hostOf(url?: string): string | undefined {
  if (!url?.trim()) return undefined;
  try {
    const value = url.includes('://') ? url : `https://${url}`;
    return new URL(value).hostname.replace(/^www\./, '') || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Kayıt edilebilir alan adı: accounts.github.com ve github.com aynı sitedir. Herkesin alt alan adı aldığı ortak alanlar
 * (github.io, vercel.app, blogspot.com) site sayılmaz: deniz.github.io ile ali.github.io ayrı sitelerdir.
 */
export function siteOf(url?: string): string | undefined {
  const host = hostOf(url);
  return host ? getDomain(host, { allowPrivateDomains: true }) ?? host : undefined;
}

/**
 * Formun hedeflerinden (formun gönderileceği kökenler; eklentinin içerik betiği verir: contentScript/fields.ts ›
 * formTargets) sayfanın sitesinden başka bir sitede olanın sitesi; hepsi aynı sitedeyse undefined. Başka siteye gönderen
 * forma eklenti kendiliğinden yazmaz, kullanıcıya sorar (inceleme bulgusu H14): sayfaya form ekleyebilen biri parolayı
 * kendi sitesine gönderen bir form koyabilir.
 */
export function otherSiteOf(pageUrl: string, targets: readonly string[] | undefined): string | undefined {
  const site = siteOf(pageUrl);
  for (const target of targets ?? []) {
    const targetSite = siteOf(target);
    if (targetSite !== site) return targetSite ?? target;
  }
  return undefined;
}

/**
 * Sayfa şifrelenmemiş bağlantılı (http) herkese açık bir site: ağı dinleyen biri sayfaya yazılanı okur, sayfayı da
 * değiştirebilir. Bu bilgisayardaki ve yerel ağdaki adresler (localhost, IP, nas.local, router.lan, tek etiketli ad)
 * sayılmaz: tarayıcılar bu bilgisayardakini güvenli sayar, yerel ağdaki cihazlar (modem, NAS) https sunmaz ve her
 * seferinde çıkan uyarı uyarıyı değersizleştirirdi.
 */
export function isUnsecuredPage(url: string): boolean {
  try {
    return new URL(url).protocol === 'http:' && publicSiteOf(url) !== undefined;
  } catch {
    return false;
  }
}

/** Hesap şifrelenmemiş bağlantıyla kaydedilmiş: adresi açıkça http:// ile başlıyor (eski bir site, modem). */
export function savedOverHttp(recordUrl?: string): boolean {
  return /^\s*http:\/\//i.test(recordUrl ?? '');
}

/**
 * Hesap bu sayfaya ancak kullanıcı ayrıca onaylarsa doldurulur: sayfa şifrelenmemiş, hesap ise http ile kaydedilmemiş
 * (https ya da şemasız adres: siteler bugün https'tir). Chrome'un kendi parola yöneticisi https'te kaydedileni http
 * sayfasına hiç doldurmaz.
 */
export function unsecuredFill(pageUrl: string, recordUrl?: string): boolean {
  return isUnsecuredPage(pageUrl) && !savedOverHttp(recordUrl);
}

/** Simgedeki baş harf, büyük harfle (adsız kaydın adresinden gelen "reddit.com" → R; iPhone uzantısındaki gibi Türkçe kurallarla). */
export function recordInitial(title: string): string {
  return (Array.from(title.trim())[0] ?? '?').toLocaleUpperCase('tr');
}

/** Başlığa göre sabit kalan renk tonu: aynı site her cihazda aynı renkte görünür. */
export function avatarTone(title: string): number {
  let hash = 0;
  for (const char of title.toLocaleLowerCase('tr')) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash % AVATAR_TONES;
}

export function hasApps(record: RecordSummary): boolean {
  return androidAppsOf(record.metadata).length > 0;
}

/** Formdaki bağlı uygulamalar: paket adları virgülle, noktalı virgülle, boşlukla ya da satırla ayrılır; tekrarsız. */
export function parseAndroidApps(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
}

/** Formda her uygulama kendi satırında (alan çok satırlıdır). */
export function formatAndroidApps(apps: readonly string[]): string {
  return apps.join('\n');
}

export function strengthOf(password: string): PasswordStrength {
  return analyzePasswordStrength(password);
}

const weakPassword = (record: RecordSummary): boolean => record.parola && record.guc === 'zayif';
const reusedPassword = (record: RecordSummary): boolean => record.parola && (record.reusedWith?.length ?? 0) > 0;

/**
 * Zayıf parola uyarısı: listenin "Zayıf" etiketi ve süzgeci (güç düzeyi özette; parola okunmaz). Kullanıcı kaydın uyarısını
 * gizlediyse (uyariGizli) yoktur; ayrıntıdaki güç göstergesi yine düzeyi gösterir.
 */
export function isWeak(record: RecordSummary): boolean {
  return weakPassword(record) && !isWarningHidden(record.metadata);
}

/** Aynı parolayı başka kayıt da kullanıyor: listenin "Tekrar eden" etiketi ve süzgeci (izden; parola okunmaz); gizlenmiş uyarıda yok. */
export function isReused(record: RecordSummary): boolean {
  return reusedPassword(record) && !isWarningHidden(record.metadata);
}

/**
 * Ayrıntıdaki sessiz eylem (ARAYUZ_KURALLARI.md 5.16): parolası zayıf ya da tekrar eden kayıtta "Bu uyarıyı gösterme"
 * (gizle), gizlenmiş uyarıda "Uyarıyı yeniden göster" (goster). Uyarılacak bir şey kalmadıysa (parola güçlendi, artık
 * tekrar etmiyor) eylem yoktur.
 */
export function warningAction(record: RecordSummary): 'gizle' | 'goster' | undefined {
  if (!weakPassword(record) && !reusedPassword(record)) return undefined;
  return isWarningHidden(record.metadata) ? 'goster' : 'gizle';
}

/**
 * Satırdaki tek parola etiketi (ARAYUZ_KURALLARI.md 5.18): zayıf ve tekrar eden ikisi birden ise "Zayıf" (adı kesmesin diye
 * satırda tek etiket); ikisinin de süzgeci ve sayısı ayrı kalır. Gizlenmiş uyarıda etiket yok.
 */
export function recordBadge(record: RecordSummary): 'zayif' | 'tekrar' | undefined {
  if (isWeak(record)) return 'zayif';
  if (isReused(record)) return 'tekrar';
  return undefined;
}

/**
 * Ayrıntıdaki tek uyarı satırı (ARAYUZ_KURALLARI.md 5.18): tekrar eden parolada kaç hesapta kullanıldığı (bu kayıt dahil),
 * yalnız zayıfta "zayif". Satıra dokununca eylemleri ("Sitede değiştir", aynı parolalı hesaplar, "Bu uyarıyı gösterme")
 * açılır. Gizlenmiş uyarıda ve uyarısız kayıtta satır yok.
 */
export function passwordWarning(record: RecordSummary): { kind: 'tekrar'; count: number } | { kind: 'zayif' } | undefined {
  if (isReused(record)) return { kind: 'tekrar', count: (record.reusedWith?.length ?? 0) + 1 };
  if (isWeak(record)) return { kind: 'zayif' };
  return undefined;
}

/**
 * Sitenin parola değiştirme sayfası (`/.well-known/change-password`, W3C; Safari, Chrome ve parola yöneticileri bu adresi
 * kullanır): site onu kendi değiştirme sayfasına yönlendirir, desteklemiyorsa çoğunlukla ana sayfasına ya da "bulunamadı"
 * sayfasına düşülür. Yalnız herkese açık sitenin web adresinde (publicSiteOf), varsayılan portta ve kullanıcı bilgisi
 * olmadan; her zaman https (masaüstü yalnız https bağlantısını tarayıcıda açar). Uygulama adrese kendisi istek göndermez:
 * kullanıcının tarayıcısında açılır (ARAYUZ_KURALLARI.md 5.16).
 */
export function changePasswordUrl(url?: string): string | undefined {
  const value = url?.trim();
  if (!value || !publicSiteOf(value)) return undefined;
  try {
    const parsed = new URL(value.includes('://') ? value : `https://${value}`);
    if (!/^https?:$/.test(parsed.protocol) || parsed.port || parsed.username || parsed.password) return undefined;
    return `https://${parsed.hostname}/.well-known/change-password`;
  } catch {
    return undefined;
  }
}

/** Ayrıntıdaki "Sitede değiştir": parolası zayıf ya da başka hesapta da kullanılan, web adresi olan kayıtta. */
export function changePasswordAction(record: RecordSummary): string | undefined {
  return isWeak(record) || isReused(record) ? changePasswordUrl(record.metadata.url) : undefined;
}

/** Açık parolanın parçası: harf, rakam ya da sembol (boşluk ve emoji dahil her şey). */
export interface PasswordPart {
  text: string;
  kind: 'harf' | 'rakam' | 'sembol';
}

/**
 * Açık gösterilen parolayı harf, rakam ve sembol dizilerine böler (1Password ve Bitwarden gibi rakamlar ve semboller ayrı
 * renkte: 0 ile O, 1 ile l ayırt edilir). Parçalar birleşince parolanın kendisidir: seçip kopyalanan metin değişmez.
 */
export function passwordParts(password: string): PasswordPart[] {
  const parts: PasswordPart[] = [];
  for (const char of password) {
    const kind: PasswordPart['kind'] = /\p{L}/u.test(char) ? 'harf' : /[0-9]/.test(char) ? 'rakam' : 'sembol';
    const last = parts[parts.length - 1];
    if (last?.kind === kind) last.text += char;
    else parts.push({ text: char, kind });
  }
  return parts;
}

/** Dört çubuklu güç göstergesi: güç düzeyinden dolu çubuk sayısı, renk ve metin (kayıt ayrıntısı, özetteki düzey). */
export function strengthBars(level: StrengthLevel): { bars: number; label: string; tone: 'danger' | 'warning' | 'success' } {
  const bars = { zayif: 1, orta: 2, guclu: 3, 'cok-guclu': 4 }[level];
  const tone = bars === 1 ? 'danger' : bars === 2 ? 'warning' : 'success';
  return { bars, tone, label: t(getStrengthText(level)) };
}

/** Yazılan parolanın gücü (form): düzeyi ve uzunluğuyla. */
export function strengthSummary(password: string): { bars: number; label: string; tone: 'danger' | 'warning' | 'success' } {
  const summary = strengthBars(strengthOf(password).level);
  return {
    ...summary,
    label: tCount(Array.from(password).length, '{strength} · {count} karakter·tekil', '{strength} · {count} karakter', { strength: summary.label }),
  };
}

export function matchesQuery(record: RecordSummary, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase('tr');
  if (!needle) return true;
  const meta = record.metadata;
  return [recordTitle(record), record.kullaniciAdi, meta.url, ...androidAppsOf(meta)]
    .filter((value): value is string => Boolean(value))
    .some((value) => value.toLocaleLowerCase('tr').includes(needle));
}

export function sortRecords<R extends { metadata?: ParolaMetadata }>(records: R[]): R[] {
  return [...records].sort((a, b) =>
    // Sayılar sayı gibi: "Kargo 26", "Kargo 104"ün önünde
    recordTitle(a).localeCompare(recordTitle(b), 'tr', { sensitivity: 'base', numeric: true })
  );
}
