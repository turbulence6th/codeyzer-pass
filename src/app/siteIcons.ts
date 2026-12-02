import type { VaultRecord } from '../core';
import type { ParolaMetadata } from '../types/Parola';
import { ICON_SIZE, isIconData, MAX_ICON_CHARS, MAX_PAGE_CHARS, publicSiteOf } from '../services/siteIcon/SiteIconService';
import type { RawImage, SiteIconService } from '../services/siteIcon/SiteIconService';
import type { VaultApp } from './VaultApp';

/**
 * Site simgeleri. Kayda yazılmaz: kayıtları arka planda yeniden yazmak, başka cihazda henüz eşitlenmemiş bir düzenlemeyi
 * "son yazan kazanır" kuralıyla ezebilirdi. Her cihaz simgeyi doğrudan sitenin kendisinden alır (aracı servis yok) ve
 * kendi şifreli önbelleğinde tutar (VaultApp › simgeler); site listesi de gizli bilgidir. Simgesi alınan site 90 günde
 * bir yeniden kontrol edilir, alınamayan site haftada bir. Yerel ağ adresleri, IP'ler ve localhost hiç sorulmaz.
 * Ayarlar › Genel › "Site simgelerini göster" kapalıyken hiçbir siteye sorulmaz (iconRequestsAllowed).
 */
export { ICON_SIZE, MAX_ICON_CHARS };
const DAY_MS = 24 * 60 * 60 * 1000;
export const ICON_REFRESH_MS = 90 * DAY_MS;
/** Önbelleğin biçimi; simgelerin çizimi değişince artar, eski önbellek atılıp simgeler yeniden hazırlanır. */
export const ICON_CACHE_VERSION = 3;
export const ICON_RETRY_MS = 7 * DAY_MS;
/** Bu kadar yakında değişen kayıtta v3'ün simge adresi bir sonraki kaydedişe bırakılır (eşitleme yarışı). */
export const LEGACY_FAVICON_QUIET_MS = 7 * DAY_MS;
const MAX_CANDIDATES = 6;
const BATCH = 10;
const CONCURRENCY = 3;

export interface SiteIconEntry {
  /** Simge alınamadıysa yok; kontrol zamanı yine yazılır, hemen tekrar sorulmaz. */
  icon?: string;
  checkedAt: number;
}

export type SiteIconCache = Record<string, SiteIconEntry>;

/** Görseli 180 px kare simgeye çevirir (src/services/siteIcon/encodeIcon.ts); çözülemezse undefined. */
export type IconEncoder = (image: RawImage) => Promise<string | undefined>;

export const isIcon = isIconData;

/**
 * Simgesi alınabilecek site: kayıt edilebilir alan adı (Chrome eklentisi ve otomatik doldurmayla aynı kural). IP,
 * localhost ve gerçek bir alan uzantısı olmayan adlar (router.lan, nas.local) yok: onlara istek gitmez.
 */
export function iconSiteOf(url?: string): string | undefined {
  return publicSiteOf(url);
}

/** Kaydın simgesi (cihazın önbelleğinden). */
export function recordIcon(icons: Record<string, string>, record: { metadata?: ParolaMetadata } | undefined): string | undefined {
  const site = iconSiteOf(record?.metadata?.url);
  return site ? icons[site] : undefined;
}

/**
 * Sayfadaki simge bağlantıları, tercih sırasıyla: 180 px'e en yakın büyük raster simge (apple-touch-icon 180 px sayılır),
 * sonra sitenin kökündeki apple-touch-icon.png ve favicon.ico. SVG alınmaz.
 */
export function iconCandidates(html: string, pageUrl: string): string[] {
  const base = new URL(pageUrl);
  const found: Array<{ url: string; score: number }> = [];
  for (const tag of html.slice(0, MAX_PAGE_CHARS).match(/<link\b[^>]*>/gi) ?? []) {
    const attrs = attributesOf(tag);
    const rel = (attrs.rel ?? '').toLowerCase().split(/\s+/);
    const touch = rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed');
    if (!touch && !rel.includes('icon')) continue;
    const href = attrs.href?.trim();
    if (!href || (attrs.type ?? '').toLowerCase().includes('svg') || /\.svg([?#]|$)/i.test(href)) continue;
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (url.protocol === 'data:' ? !/^data:image\/(png|x-icon|vnd\.microsoft\.icon|jpeg|gif|webp)[;,]/i.test(href) : !/^https?:$/.test(url.protocol)) {
      continue;
    }
    const size = sizeOf(attrs.sizes) ?? (touch ? 180 : url.pathname.toLowerCase().endsWith('.ico') ? 32 : 48);
    // Simge boyutuna (180) eşit ya da büyük olanların en küçüğü en iyisi; küçükler boyutlarına göre geride
    found.push({ url: url.href, score: size >= ICON_SIZE ? 10_000 - size : size });
  }
  const ordered = found.sort((a, b) => b.score - a.score).map(({ url }) => url);
  const fallbacks = [`${base.origin}/apple-touch-icon.png`, `${base.origin}/favicon.ico`];
  return [...new Set([...ordered, ...fallbacks])].slice(0, MAX_CANDIDATES);
}

function attributesOf(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const [, name, , double, single, bare] of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attrs[name.toLowerCase()] = (double ?? single ?? bare ?? '').replace(/&amp;/g, '&');
  }
  return attrs;
}

function sizeOf(sizes?: string): number | undefined {
  const values = (sizes ?? '').match(/(\d+)x\d+/gi)?.map((size) => parseInt(size, 10)) ?? [];
  return values.length > 0 ? Math.max(...values) : undefined;
}

/**
 * Simge istenecek siteler ve sitenin sayfası: kaydın adresindeki sunucunun kökü (yol ve sorgu gönderilmez). Sitenin
 * kendi adresli kaydı (github.com, www.github.com) varsa o, yoksa ilk kayıt (us04web.zoom.us).
 */
export function iconSites(records: ReadonlyArray<{ metadata?: ParolaMetadata }>): Map<string, string> {
  const sites = new Map<string, string>();
  const exact = new Set<string>();
  for (const record of records) {
    const url = record.metadata?.url;
    const site = iconSiteOf(url);
    if (!site || exact.has(site)) continue;
    const value = (url as string).trim();
    const parsed = new URL(value.includes('://') ? value : `https://${value}`);
    const own = parsed.hostname.replace(/^www\./, '') === site;
    if (sites.has(site) && !own) continue;
    sites.set(site, `${parsed.protocol === 'http:' ? 'http' : 'https'}://${parsed.hostname}/`);
    if (own) exact.add(site);
  }
  return sites;
}

export function iconDue(entry: SiteIconEntry | undefined, now: number): boolean {
  return !entry || now - entry.checkedAt >= (entry.icon ? ICON_REFRESH_MS : ICON_RETRY_MS);
}

/** Sitenin simgesi: sayfadaki bağlantılar sırayla denenir; ilk çözülebilen görsel simge olur. */
export async function fetchSiteIcon(fetcher: SiteIconService, encode: IconEncoder, pageUrl: string): Promise<string | undefined> {
  const page = await fetcher.page(pageUrl).catch(() => undefined);
  for (const url of iconCandidates(page?.html ?? '', page?.url ?? pageUrl)) {
    const image = url.startsWith('data:') ? dataImage(url) : await fetcher.image(url).catch(() => undefined);
    if (!image) continue;
    const icon = await encode(image).catch(() => undefined);
    if (isIcon(icon)) return icon;
  }
  return undefined;
}

function dataImage(url: string): RawImage | undefined {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  return match ? { type: match[1], data: match[2] } : undefined;
}

/**
 * Sitelere istek gidebilir mi: kasa açık ve "Site simgelerini göster" açık (cihaza özel ayar; KASA_VE_ANAHTARLAR.md
 * 3.4). Ortak kodda sitelere istek atan tek yol simgelerdir; ayar her istekten hemen önce okunur.
 */
export function iconRequestsAllowed(app: Pick<VaultApp, 'getState'>): boolean {
  const { phase, settings } = app.getState();
  return phase === 'unlocked' && settings.siteIcons;
}

/**
 * Kasadaki sitelerin simgelerini tamamlar ve eskiyenleri yeniler; artık kasada olmayan sitelerin simgesini siler.
 * Alınamayan simgede eskisi kalır. Kasa kilitlenirse ya da site simgeleri kapatılırsa durur: sonraki istek gitmez
 * (yoldaki istek tamamlanır, sonucu yazılmaz).
 */
export async function fillSiteIcons(app: VaultApp, fetcher: SiteIconService, encode: IconEncoder, now: () => number = Date.now): Promise<void> {
  if (!iconRequestsAllowed(app)) return;
  const gated: SiteIconService = {
    supported: fetcher.supported,
    page: async (url) => (iconRequestsAllowed(app) ? fetcher.page(url) : undefined),
    image: async (url) => (iconRequestsAllowed(app) ? fetcher.image(url) : undefined),
  };
  const sites = iconSites(app.getState().records);
  const cache = app.iconCache();
  const gone = Object.keys(cache).filter((site) => !sites.has(site));
  if (gone.length > 0) await app.saveIcons(Object.fromEntries(gone.map((site) => [site, null])));
  const due = [...sites].filter(([site]) => iconDue(cache[site], now()));
  for (let index = 0; index < due.length; index += BATCH) {
    if (!iconRequestsAllowed(app)) return;
    const batch = due.slice(index, index + BATCH);
    const icons = await inParallel(batch, CONCURRENCY, ([, pageUrl]) => fetchSiteIcon(gated, encode, pageUrl));
    if (!iconRequestsAllowed(app)) return;
    await app.saveIcons(
      Object.fromEntries(batch.map(([site], position) => [site, { icon: icons[position] ?? cache[site]?.icon, checkedAt: now() }]))
    );
  }
}

async function inParallel<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const position = next++;
        results[position] = await work(items[position]);
      }
    })
  );
  return results;
}

/**
 * Kasa açıkken ve siteler değişince simgeleri tamamlar (kısa bir beklemeyle; arka arkaya kayıtlar tek turda işlenir).
 * Platform desteklemiyorsa (Chrome eklentisi, web) hiçbir şey yapmaz. "Site simgelerini göster" kapalıyken hiçbir siteye
 * sorulmaz; açılınca simgeler baştan alınır (kapatırken önbellek silinmişti: VaultApp › forgetIcons).
 */
export function connectSiteIcons(
  app: VaultApp,
  fetcher: SiteIconService,
  encode: IconEncoder,
  options: { now?: () => number; delayMs?: number } = {}
): () => void {
  if (!fetcher.supported) return () => undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let pending = false;
  let signature: string | undefined;

  const run = async () => {
    if (running) {
      pending = true;
      return;
    }
    running = true;
    try {
      await fillSiteIcons(app, fetcher, encode, options.now);
    } catch {
      // Bir sonraki değişiklikte ya da kilit açılışında yeniden denenir
    } finally {
      running = false;
      if (pending) {
        pending = false;
        schedule();
      }
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), options.delayMs ?? 2000);
  };
  const check = () => {
    if (!iconRequestsAllowed(app)) {
      signature = undefined;
      clearTimeout(timer);
      return;
    }
    const next = [...iconSites(app.getState().records).keys()].sort().join(' ');
    if (next === signature) return;
    signature = next;
    schedule();
  };

  check();
  const unsubscribe = app.subscribe(check);
  return () => {
    unsubscribe();
    clearTimeout(timer);
  };
}

/**
 * v3'ün kayıtlarda bıraktığı simge alanı (Google'ın simge servisine adres ya da gömülü görsel): v4 simgeyi kayıtta
 * tutmaz. Son değişikliği yakın olan kayıtlar atlanır (başka cihazda eşitlenmemiş düzenleme olabilir); onlar bir sonraki
 * kaydedişte temizlenir. Son değişiklik zamanı korunur.
 */
export function withoutLegacyFavicons(records: VaultRecord[], now: number): Array<{ id: string; payload: NonNullable<VaultRecord['payload']> }> {
  return records.flatMap((record) => {
    const payload = record.payload;
    if (!payload || payload.metadata.favicon === undefined) return [];
    const changed = Date.parse(payload.metadata.lastUpdated ?? '');
    if (Number.isFinite(changed) && now - changed < LEGACY_FAVICON_QUIET_MS) return [];
    const { favicon: _legacy, ...metadata } = payload.metadata;
    return [{ id: record.id, payload: { data: payload.data, metadata } }];
  });
}
