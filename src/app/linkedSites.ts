import list from './linkedSitesList.json';
import { hostOf, siteOf } from './recordView';

/**
 * Bağlı siteler (CHROME_EKLENTISI.md 6.15): aynı hesap sistemini paylaşan siteler, Apple'ın açık listesinden (MIT;
 * veri/bagli-siteler/, scripts/bagli-siteler.mjs bu kopyayı yazar). Liste uygulamanın içindedir, indirilmez. Adlar
 * kayıt edilebilir alan adıdır (siteOf; sitenin her alt alanı uyar); başında "=" olan ad Apple'ın yalnız o alt alanını
 * yazdığı addır (=verify.salesforce.com): sayfada o alan ve alt alanları uyar, kayıtta kaydın alanı o alan ya da alt alanı
 * olmalı; sitenin geri kalanı (evilcorp.my.salesforce.com) uymaz. Aynı site her zaman aynıdır: alt alan ve ortak sonek
 * kuralları (deniz.github.io ≠ kotu.github.io) ve http kuralları değişmez; liste yalnız eşdeğerlik ekler.
 * - shared: grubun her sitesinin hesabı öbürlerinde önerilir.
 * - oneWay: `from` listesindeki sitenin hesabı `to` listesindekinde önerilir, tersi değil (discordapp.com → discord.com).
 * Android (autofill/LinkedSites.kt) ve iPhone (CodeyzerKasa/BagliSiteler.swift) aynı kuralı aynı örneklerle sınar
 * (test-verileri/bagli-siteler/eslesme.json).
 */
export interface LinkedSitesData {
  shared: readonly (readonly string[])[];
  oneWay: readonly { from: readonly string[]; to: readonly string[] }[];
}

/** 'ayni': kaydın sitesi sayfanınki; 'bagli': listede bağlı (öneride kaydın kendi sitesi gösterilir). */
export type SiteMatch = 'ayni' | 'bagli';

export interface LinkedSites {
  /** Kaydın adresi (record; alan adı ya da adres) sayfanınkine (page) uyuyor mu; uymuyorsa undefined. */
  match(record: string | undefined, page: string | undefined): SiteMatch | undefined;
  /** Kaydın (adresi) önerilebileceği bağlı alan adları, sıralı; kaydın kendi sitesindekiler hariç. */
  targets(record: string | undefined): string[];
}

/**
 * Alanın listedeki adları: sitesi ve siteden uzun her son eki "=" ile (giris.verify.salesforce.com →
 * salesforce.com, =verify.salesforce.com, =giris.verify.salesforce.com). Alan sitesiyle bitmiyorsa yalnız site.
 */
function namesOf(host: string, site: string): string[] {
  const names = [site];
  for (let name = host; name !== site && name.endsWith(`.${site}`); name = name.slice(name.indexOf('.') + 1)) names.push(`=${name}`);
  return names;
}

export function linkedSites(data: LinkedSitesData): LinkedSites {
  const reach = new Map<string, Set<string>>();
  const add = (from: string, to: string) => {
    if (from === to) return;
    let set = reach.get(from);
    if (!set) reach.set(from, (set = new Set()));
    set.add(to);
  };
  const lower = (names: readonly string[]) => names.map((name) => name.toLowerCase()).filter(Boolean);
  for (const group of data.shared) for (const from of lower(group)) for (const to of lower(group)) add(from, to);
  for (const { from, to } of data.oneWay) for (const source of lower(from)) for (const target of lower(to)) add(source, target);
  const place = (address: string | undefined) => {
    const host = hostOf(address)?.toLowerCase().replace(/\.+$/, '');
    const site = siteOf(address);
    return host && site ? { site, names: namesOf(host, site) } : undefined;
  };
  return {
    match: (record, page) => {
      const from = place(record);
      const to = place(page);
      if (!from || !to) return undefined;
      if (from.site === to.site) return 'ayni';
      return from.names.some((name) => to.names.some((target) => reach.get(name)?.has(target))) ? 'bagli' : undefined;
    },
    targets: (record) => {
      const from = place(record);
      if (!from) return [];
      const hosts = from.names.flatMap((name) => [...(reach.get(name) ?? [])].map((target) => target.replace(/^=/, '')));
      const own = (host: string) => host === from.site || host.endsWith(`.${from.site}`);
      return [...new Set(hosts)].filter((host) => !own(host)).sort();
    },
  };
}

const bundled = linkedSites(list);

/** Paketteki listeyle: kaydın adresi (alan adı ya da adres) sayfanınkine uyuyor mu. */
export function siteMatch(record: string | undefined, page: string | undefined): SiteMatch | undefined {
  return bundled.match(record, page);
}

/** Paketteki listeyle: kaydın (adresi) önerilebileceği bağlı alan adları. */
export function linkedTargets(record: string | undefined): string[] {
  return bundled.targets(record);
}
