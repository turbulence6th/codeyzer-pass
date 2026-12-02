/**
 * Güncellemenin hangi GitHub sürümünden alınacağı (MASAUSTU_UYGULAMASI.md 7.11). Saf: ağ yok, testli
 * (`src/__tests__/desktop/updateRelease.test.ts`).
 *
 * Bir sürüm her platformu taşımak zorunda değil (kullanıcı kararı, 29 Kasım 2026): yalnız Windows'u düzelten bir sürüm
 * çıkabilir. electron-updater'ın GitHub sağlayıcısı yalnız en son sürüme bakar, orada platformun listesi yoksa hata verir;
 * bu yüzden önce sürümler listelenir ve bu platformun listesini (latest-mac.yml, latest.yml, latest-linux.yml) taşıyan en
 * yeni sürüm seçilir. Güncelleyici o sürüme yöneltilir (generic sağlayıcı, adres sürümün indirme klasörü).
 *
 * Sürüm listesi GitHub'ın API'sinden gelir (tek istek; taslak ve ön sürüm bayrağı, dosya adları birlikte). API'nin oturumsuz
 * kotası ağ adresi başına saatte 60 istektir: aynı adresi paylaşan kurum ağında başka programlarla dolabilir. O zaman
 * github.com'daki sürüm akışına (releases.atom; electron-updater'ın kendi yolu, API kotası yok) düşülür: akışta son 10
 * yayımlanmış sürüm vardır, ön sürüm bayrağı yoktur; etiketi ön sürüm eki taşıyanlar (v4.1.0-beta.1) atlanır, adaylar
 * yeniden eskiye sorulur (dosya var mı).
 */

export interface ReleaseRepo {
  owner: string;
  repo: string;
}

/** 'owner/repo'; GitHub'ın izin verdiği karakterler dışında bir şey varsa null. */
export function parseRepo(text: string): ReleaseRepo | null {
  const match = /^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/.exec(text);
  return match ? { owner: match[1]!, repo: match[2]! } : null;
}

/**
 * Bu platformun güncelleme listesi, electron-builder'ın verdiği adla. Linux'ta yalnız x64 paketlenir; başka mimaride
 * güncelleme yok (null).
 */
export function channelFileName(platform: string, arch: string): string | null {
  if (platform === 'darwin') return 'latest-mac.yml';
  if (platform === 'win32') return 'latest.yml';
  if (platform === 'linux' && arch === 'x64') return 'latest-linux.yml';
  return null;
}

type Version = readonly [number, number, number];

/** X.Y.Z, önünde v olabilir; ön sürüm eki (-beta.1) ya da derleme eki taşıyan sürüm null (güncelleme olarak sunulmaz). */
export function parseVersion(text: string): Version | null {
  const match = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/.exec(text);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function compareVersions(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** a, b'den yeni mi; ikisinden biri geçersizse hayır. */
export function isNewer(a: string, b: string): boolean {
  const left = parseVersion(a);
  const right = parseVersion(b);
  return left !== null && right !== null && compareVersions(left, right) > 0;
}

export interface ReleaseEntry {
  tag: string;
  draft: boolean;
  prerelease: boolean;
  assets: readonly string[];
}

/** API'nin cevabı (GET /repos/{owner}/{repo}/releases) güvenle okunur; biçimi tutmayan öğe atlanır. */
export function parseReleaseList(json: unknown): ReleaseEntry[] {
  if (!Array.isArray(json)) return [];
  const entries: ReleaseEntry[] = [];
  for (const item of json) {
    if (typeof item !== 'object' || item === null) continue;
    const { tag_name: tag, draft, prerelease, assets } = item as Record<string, unknown>;
    if (typeof tag !== 'string' || !Array.isArray(assets)) continue;
    entries.push({
      tag,
      draft: draft !== false,
      prerelease: prerelease !== false,
      assets: assets.flatMap((asset) => (typeof asset === 'object' && asset !== null && typeof (asset as { name?: unknown }).name === 'string' ? [(asset as { name: string }).name] : [])),
    });
  }
  return entries;
}

export interface ChosenRelease {
  tag: string;
  version: string;
}

/** Sürüm adayı: yayımlanmış, ön sürüm değil, etiketi X.Y.Z ve kurulu sürümden yeni. */
function candidate(tag: string, currentVersion: string): Version | null {
  const version = parseVersion(tag);
  const current = parseVersion(currentVersion);
  return version && current && compareVersions(version, current) > 0 ? version : null;
}

const versionText = (version: Version): string => version.join('.');

/**
 * API'nin listesinden: bu platformun listesini taşıyan en yeni sürüm. Taslak ve ön sürüm atlanır, kurulu sürümden yeni
 * olmayan da (eskiye inilmez). Hiçbirinde yoksa null: güncel sayılır, hata gösterilmez.
 */
export function chooseRelease(entries: readonly ReleaseEntry[], channelFile: string, currentVersion: string): ChosenRelease | null {
  let best: { tag: string; version: Version } | null = null;
  for (const entry of entries) {
    if (entry.draft || entry.prerelease || !entry.assets.includes(channelFile)) continue;
    const version = candidate(entry.tag, currentVersion);
    if (version && (!best || compareVersions(version, best.version) > 0)) best = { tag: entry.tag, version };
  }
  return best ? { tag: best.tag, version: versionText(best.version) } : null;
}

/** releases.atom'daki sürümlerin etiketleri, akıştaki sırayla (yalnız bu deponun sürüm sayfası bağlantıları). */
export function parseAtomTags(xml: string, repo: ReleaseRepo): string[] {
  const prefix = `https://github.com/${repo.owner}/${repo.repo}/releases/tag/`;
  const tags: string[] = [];
  for (const entry of xml.match(/<entry[\s>][\s\S]*?<\/entry>/g) ?? []) {
    const href = /<link\b[^>]*\bhref="([^"]+)"/.exec(entry)?.[1];
    if (!href?.startsWith(prefix)) continue;
    try {
      const tag = decodeURIComponent(href.slice(prefix.length));
      if (tag && !tag.includes('/') && !tags.includes(tag)) tags.push(tag);
    } catch {
      // bozuk kodlanmış etiket atlanır
    }
  }
  return tags;
}

/**
 * Akıştan (API'nin kotası dolunca): adaylar yeniden eskiye, bu platformun listesi olan ilki. Ön sürüm eki taşıyan ve kurulu
 * sürümden yeni olmayan etiket sorulmaz. exists ağ hatasında atar: denetim başarısız sayılır.
 */
export async function chooseFromFeed(tags: readonly string[], currentVersion: string, exists: (tag: string) => Promise<boolean>): Promise<ChosenRelease | null> {
  const ordered = tags
    .flatMap((tag) => {
      const version = candidate(tag, currentVersion);
      return version ? [{ tag, version }] : [];
    })
    .sort((a, b) => compareVersions(b.version, a.version));
  for (const { tag, version } of ordered) {
    if (await exists(tag)) return { tag, version: versionText(version) };
  }
  return null;
}

/** API'nin oturumsuz kotası doldu mu: 429, ya da kalan istek 0 iken 403. */
export function rateLimited(status: number, remaining: string | null): boolean {
  return status === 429 || (status === 403 && remaining === '0');
}

export function releaseListUrl(repo: ReleaseRepo): string {
  return `https://api.github.com/repos/${repo.owner}/${repo.repo}/releases?per_page=20`;
}

export function releaseFeedUrl(repo: ReleaseRepo): string {
  return `https://github.com/${repo.owner}/${repo.repo}/releases.atom`;
}

/** Sürümün indirme klasörü (sonunda /): güncelleyicinin generic sağlayıcısı listeyi ve dosyaları buradan alır. */
export function releaseDownloadBase(repo: ReleaseRepo, tag: string): string {
  return `https://github.com/${repo.owner}/${repo.repo}/releases/download/${encodeURIComponent(tag)}/`;
}

export function releaseAssetUrl(repo: ReleaseRepo, tag: string, file: string): string {
  return `${releaseDownloadBase(repo, tag)}${encodeURIComponent(file)}`;
}

export function releasePageUrl(repo: ReleaseRepo, tag: string): string {
  return `https://github.com/${repo.owner}/${repo.repo}/releases/tag/${encodeURIComponent(tag)}`;
}
