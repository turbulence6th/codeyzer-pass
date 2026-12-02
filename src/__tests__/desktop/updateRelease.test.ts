// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  channelFileName,
  chooseFromFeed,
  chooseRelease,
  isNewer,
  parseAtomTags,
  parseReleaseList,
  parseRepo,
  rateLimited,
  releaseAssetUrl,
  releaseDownloadBase,
  releaseFeedUrl,
  releaseListUrl,
  releasePageUrl,
  type ReleaseEntry,
} from '../../../desktop/src/updateRelease';

/**
 * Güncellemenin hangi sürümden alınacağı (MASAUSTU_UYGULAMASI.md 7.11). Bir sürüm her platformu taşımak zorunda değil
 * (kullanıcı kararı, 29 Kasım 2026): bu platformun listesini taşıyan en yeni sürüm seçilir. Taslak ve ön sürüm atlanır,
 * kurulu sürümden eskiye inilmez; hiçbir sürümde yoksa güncel sayılır, hata gösterilmez.
 */
const repo = { owner: 'turbulence6th', repo: 'codeyzer-pass' };
const release = (tag: string, assets: string[], flags: Partial<Pick<ReleaseEntry, 'draft' | 'prerelease'>> = {}): ReleaseEntry => ({
  tag,
  draft: false,
  prerelease: false,
  assets,
  ...flags,
});
const all = ['latest-mac.yml', 'latest.yml', 'latest-linux.yml'];

describe('sürüm seçimi (API listesi)', () => {
  it('son sürümde Mac dosyası yoksa bir öncekinden', () => {
    const releases = [release('v4.0.3', ['latest.yml']), release('v4.0.2', all), release('v4.0.1', all)];
    expect(chooseRelease(releases, 'latest-mac.yml', '4.0.0')).toEqual({ tag: 'v4.0.2', version: '4.0.2' });
    expect(chooseRelease(releases, 'latest.yml', '4.0.0')).toEqual({ tag: 'v4.0.3', version: '4.0.3' });
  });

  it('hiçbir sürümde bu platformun dosyası yoksa güncel (null, hata yok)', () => {
    expect(chooseRelease([release('v4.0.3', ['latest.yml'])], 'latest-linux.yml', '4.0.0')).toBeNull();
    expect(chooseRelease([], 'latest-mac.yml', '4.0.0')).toBeNull();
  });

  it('taslak ve ön sürüm atlanır (bayrakla ya da etiketin ön sürüm ekiyle)', () => {
    const releases = [
      release('v4.1.0', all, { draft: true }),
      release('v4.0.9', all, { prerelease: true }),
      release('v4.0.8-beta.1', all),
      release('v4.0.2', all),
    ];
    expect(chooseRelease(releases, 'latest-mac.yml', '4.0.0')).toEqual({ tag: 'v4.0.2', version: '4.0.2' });
  });

  it('kurulu sürümden eskiye ve aynısına inilmez', () => {
    const releases = [release('v4.0.2', ['latest.yml']), release('v4.0.1', all), release('v3.9.0', all)];
    expect(chooseRelease(releases, 'latest-mac.yml', '4.0.1')).toBeNull();
    expect(chooseRelease(releases, 'latest-mac.yml', '4.0.5')).toBeNull();
  });

  it('listenin sırasına değil sürüme bakılır', () => {
    const releases = [release('v4.0.1', all), release('v4.0.10', all), release('v4.0.9', all)];
    expect(chooseRelease(releases, 'latest-linux.yml', '4.0.0')?.tag).toBe('v4.0.10');
  });

  it('API cevabı güvenle okunur: bozuk öğe atlanır, bayrak yoksa taslak ve ön sürüm sayılır', () => {
    const entries = parseReleaseList([
      { tag_name: 'v4.0.2', draft: false, prerelease: false, assets: [{ name: 'latest-mac.yml' }, { name: 3 }, null] },
      { tag_name: 'v4.0.3', assets: [{ name: 'latest-mac.yml' }] },
      { tag_name: 7, assets: [] },
      'yok',
      null,
    ]);
    expect(entries).toEqual([
      { tag: 'v4.0.2', draft: false, prerelease: false, assets: ['latest-mac.yml'] },
      { tag: 'v4.0.3', draft: true, prerelease: true, assets: ['latest-mac.yml'] },
    ]);
    expect(chooseRelease(entries, 'latest-mac.yml', '4.0.0')?.tag).toBe('v4.0.2');
    expect(parseReleaseList({ message: 'Not Found' })).toEqual([]);
  });
});

describe('sürüm akışı (API kotası dolunca)', () => {
  const feed = (tags: string[]) =>
    `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${tags
      .map((tag) => `<entry><id>tag:github.com,2008:Repository/1/${tag}</id><link rel="alternate" type="text/html" href="https://github.com/turbulence6th/codeyzer-pass/releases/tag/${tag}"/><title>${tag}</title></entry>`)
      .join('')}<entry><link rel="alternate" href="https://github.com/baskasi/depo/releases/tag/v9.9.9"/></entry></feed>`;

  it('etiketler yalnız bu deponun sürüm sayfalarından okunur', () => {
    expect(parseAtomTags(feed(['v4.0.3', 'v4.0.2']), repo)).toEqual(['v4.0.3', 'v4.0.2']);
  });

  it('adaylar yeniden eskiye sorulur, dosyası olan ilki seçilir; ön sürüm eki ve eski sürüm sorulmaz', async () => {
    const asked: string[] = [];
    const exists = async (tag: string) => {
      asked.push(tag);
      return tag === 'v4.0.2';
    };
    const chosen = await chooseFromFeed(['v4.0.2', 'v4.1.0-beta.1', 'v4.0.3', 'v4.0.1', 'v3.0.0'], '4.0.1', exists);
    expect(chosen).toEqual({ tag: 'v4.0.2', version: '4.0.2' });
    expect(asked).toEqual(['v4.0.3', 'v4.0.2']);
  });

  it('hiçbirinde yoksa güncel; ağ hatası denetimi düşürür', async () => {
    expect(await chooseFromFeed(['v4.0.3'], '4.0.0', async () => false)).toBeNull();
    await expect(chooseFromFeed(['v4.0.3'], '4.0.0', async () => Promise.reject(new Error('ağ')))).rejects.toThrow('ağ');
  });

  it('kota: 429 ya da kalan istek 0 iken 403; başka 403 kota değildir', () => {
    expect(rateLimited(429, null)).toBe(true);
    expect(rateLimited(403, '0')).toBe(true);
    expect(rateLimited(403, '12')).toBe(false);
    expect(rateLimited(404, '0')).toBe(false);
  });
});

describe('adresler ve listeler', () => {
  it('platformun listesi electron-builder\'ın adıyla; Linux yalnız x64', () => {
    expect(channelFileName('darwin', 'arm64')).toBe('latest-mac.yml');
    expect(channelFileName('win32', 'x64')).toBe('latest.yml');
    expect(channelFileName('linux', 'x64')).toBe('latest-linux.yml');
    expect(channelFileName('linux', 'arm64')).toBeNull();
  });

  it('GitHub adresleri', () => {
    expect(releaseListUrl(repo)).toBe('https://api.github.com/repos/turbulence6th/codeyzer-pass/releases?per_page=20');
    expect(releaseFeedUrl(repo)).toBe('https://github.com/turbulence6th/codeyzer-pass/releases.atom');
    expect(releaseDownloadBase(repo, 'v4.0.1')).toBe('https://github.com/turbulence6th/codeyzer-pass/releases/download/v4.0.1/');
    expect(releaseAssetUrl(repo, 'v4.0.1', 'release-notes.tr.md')).toBe('https://github.com/turbulence6th/codeyzer-pass/releases/download/v4.0.1/release-notes.tr.md');
    expect(releasePageUrl(repo, 'v4.0.1')).toBe('https://github.com/turbulence6th/codeyzer-pass/releases/tag/v4.0.1');
  });

  it('sürüm karşılaştırması sayısal; ön sürüm ve bozuk sürüm yeni sayılmaz', () => {
    expect(isNewer('4.0.10', '4.0.9')).toBe(true);
    expect(isNewer('v4.1.0', '4.0.99')).toBe(true);
    expect(isNewer('4.0.1', '4.0.1')).toBe(false);
    expect(isNewer('4.1.0-beta.1', '4.0.0')).toBe(false);
    expect(isNewer('dört', '4.0.0')).toBe(false);
  });

  it('yayın deposu tek yerde (package.json › build.publish) ve geçerli', () => {
    const pkg = JSON.parse(readFileSync(path.join(__dirname, '..', '..', '..', 'desktop', 'package.json'), 'utf8'));
    expect(pkg.build.publish.provider).toBe('github');
    expect(parseRepo(`${pkg.build.publish.owner}/${pkg.build.publish.repo}`)).toEqual(repo);
    expect(parseRepo('turbulence6th/codeyzer-pass/x')).toBeNull();
    expect(parseRepo('../etc')).toBeNull();
  });
});
