// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import {
  connectSiteIcons,
  fillSiteIcons,
  iconCandidates,
  iconSiteOf,
  iconSites,
  ICON_REFRESH_MS,
  ICON_RETRY_MS,
  withoutLegacyFavicons,
} from '../../app/siteIcons';
import { VaultApp } from '../../app/VaultApp';
import { normalizeSettings } from '../../app/settings';
import type { VaultRecord } from '../../core';
import {
  followRedirects,
  ICON_REQUEST_TIMEOUT_MS,
  isIconData,
  isPublicHttpUrl,
  NATIVE_REQUEST_OPTIONS,
} from '../../services/siteIcon/SiteIconService';
import type { RawImage, SiteIconService } from '../../services/siteIcon/SiteIconService';
import { kayit, testPlatform, waitFor } from './appTestHelpers';

const acik: VaultApp[] = [];

afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

const SIMGE_A = 'data:image/png;base64,QUFB';
const SIMGE_B = 'data:image/png;base64,QkJC';

/** Sitenin kendisi yerine: her sitenin sayfası /simge.png'yi gösterir; sorulan adresler kaydedilir. */
function sahteSiteler(simgeler: Record<string, string | undefined> = {}) {
  const sorulanSayfalar: string[] = [];
  const sorulanGorseller: string[] = [];
  const service: SiteIconService = {
    supported: true,
    page: async (url) => {
      sorulanSayfalar.push(url);
      return { url, html: '<link rel="icon" href="/simge.png" sizes="64x64">' };
    },
    image: async (url) => {
      sorulanGorseller.push(url);
      const host = new URL(url).hostname;
      return host in simgeler && simgeler[host] === undefined ? undefined : { type: 'image/png', data: host };
    },
  };
  // Kodlayıcı: tarayıcıda görseli 64 px PNG'ye çevirir; burada siteye göre sabit simge
  const encode = async (image: RawImage) => simgeler[image.data] ?? SIMGE_A;
  return { service, encode, sorulanSayfalar, sorulanGorseller };
}

async function kasa(now: () => number = Date.now) {
  const test = testPlatform();
  const app = new VaultApp(test.platform, { now });
  acik.push(app);
  await app.start();
  await app.createVault('MacBook');
  return { app, storage: test.storage };
}

const damgalar = (app: VaultApp) => app.getState().records.map((record) => `${record.id}@${record.hlc}`).sort();

describe('Site simgeleri: hangi sitelere sorulur', () => {
  it('kayıt edilebilir alan adı; IP, localhost ve gerçek uzantısı olmayan yerel adlar hiç sorulmaz', () => {
    expect(iconSiteOf('https://www.github.com/login')).toBe('github.com');
    expect(iconSiteOf('us04web.zoom.us/signin')).toBe('zoom.us');
    expect(iconSiteOf('https://deniz.github.io/')).toBe('deniz.github.io');
    for (const yerel of ['http://192.168.1.1', 'https://10.0.0.5:8443', 'http://localhost:3000', 'router.lan', 'nas.local', 'http://[::1]/', '']) {
      expect(iconSiteOf(yerel)).toBeUndefined();
    }
  });

  it('istek sadece http(s) ve herkese açık adrese gider; adreste kullanıcı bilgisi olamaz', () => {
    expect(isPublicHttpUrl('https://github.com/favicon.ico')).toBe(true);
    expect(isPublicHttpUrl('http://example.com.tr/')).toBe(true);
    expect(isPublicHttpUrl('ftp://github.com/')).toBe(false);
    expect(isPublicHttpUrl('https://kullanici:parola@github.com/')).toBe(false);
    expect(isPublicHttpUrl('http://192.168.1.1/favicon.ico')).toBe(false);
    expect(isPublicHttpUrl('file:///etc/passwd')).toBe(false);
  });

  it('yalnız varsayılan port: 80 ve 443 yazılsa da geçer, başkası aynı adresteki başka hizmetlere kapı açar (inceleme bulgusu G7)', () => {
    expect(isPublicHttpUrl('https://github.com:443/favicon.ico')).toBe(true);
    expect(isPublicHttpUrl('http://github.com:80/')).toBe(true);
    for (const adres of ['https://github.com:8443/', 'http://github.com:8080/', 'http://github.com:443/', 'https://github.com:80/', 'http://github.com:22/']) {
      expect(isPublicHttpUrl(adres), adres).toBe(false);
    }
  });

  it('her site bir kez, sunucunun kökünden sorulur (yol ve sorgu gönderilmez); http korunur', () => {
    const kayitlar = [
      'https://github.com/login?ref=abc',
      'gist.github.com/deniz',
      'http://eski-site.com.tr/giris',
      'http://192.168.1.1',
      undefined,
    ].map((url, index) => ({ id: String(index), hlc: '1', deleted: false, payload: kayit('x', 'u', 'p', url) }) as VaultRecord).map((record) => ({ metadata: record.payload?.metadata }));

    expect([...iconSites(kayitlar)]).toEqual([
      ['github.com', 'https://github.com/'],
      ['eski-site.com.tr', 'http://eski-site.com.tr/'],
    ]);
  });
});

describe('Site simgeleri: telefonda yönlendirmeler elle izlenir (inceleme bulgusu G7)', () => {
  /** Sahte yerel HTTP: adres başına cevap, sorulan adresler kaydedilir. */
  function sahteHttp(cevaplar: Record<string, { status: number; location?: string }>) {
    const sorulan: string[] = [];
    const get = async (url: string) => {
      sorulan.push(url);
      const { status, location } = cevaplar[url] ?? { status: 404 };
      return { status, headers: location ? { Location: location } : ({} as Record<string, string>), data: 'sayfa' };
    };
    return { get, sorulan };
  }

  it('yerel HTTP yönlendirmeyi kendisi izlemez: her adım istek gitmeden önce denetlenir', () => {
    expect(NATIVE_REQUEST_OPTIONS).toMatchObject({ disableRedirects: true, connectTimeout: ICON_REQUEST_TIMEOUT_MS });
  });

  it('herkese açık adrese yönlendirme izlenir; göreli adres bulunulan adrese göre çözülür', async () => {
    const { get, sorulan } = sahteHttp({
      'http://github.com/': { status: 301, location: 'https://github.com/' },
      'https://github.com/': { status: 302, location: '/giris?ref=1' },
      'https://github.com/giris?ref=1': { status: 200 },
    });

    const sonuc = await followRedirects('http://github.com/', get);

    expect(sonuc?.url).toBe('https://github.com/giris?ref=1');
    expect(sonuc?.response.status).toBe(200);
    expect(sorulan).toEqual(['http://github.com/', 'https://github.com/', 'https://github.com/giris?ref=1']);
  });

  it('yerel ağa, IPye, yerel ada ya da başka porta yönlendiren sitenin isteği oraya hiç gitmez', async () => {
    for (const hedef of [
      'http://192.168.1.1/',
      'http://router.lan/',
      'http://localhost/',
      'http://[::1]/',
      'https://github.com:8443/',
      'file:///etc/passwd',
      'https://kullanici:parola@github.com/',
    ]) {
      const { get, sorulan } = sahteHttp({ 'https://kotu.example.com/': { status: 302, location: hedef } });
      expect(await followRedirects('https://kotu.example.com/', get), hedef).toBeUndefined();
      expect(sorulan, hedef).toEqual(['https://kotu.example.com/']);
    }
  });

  it('en çok beş yönlendirme; adressiz yönlendirme ve 2xx olmayan cevap alınmaz', async () => {
    const zincir = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [`https://site.example.com/${i}`, { status: 302, location: `/${i + 1}` }])
    );
    const uzun = sahteHttp(zincir);
    expect(await followRedirects('https://site.example.com/0', uzun.get)).toBeUndefined();
    expect(uzun.sorulan).toHaveLength(6);

    const besAdim = sahteHttp({ ...zincir, 'https://site.example.com/5': { status: 200 } });
    expect((await followRedirects('https://site.example.com/0', besAdim.get))?.url).toBe('https://site.example.com/5');

    expect(await followRedirects('https://site.example.com/', sahteHttp({ 'https://site.example.com/': { status: 301 } }).get)).toBeUndefined();
    expect(await followRedirects('https://site.example.com/', sahteHttp({ 'https://site.example.com/': { status: 403 } }).get)).toBeUndefined();
    expect(await followRedirects('https://192.168.1.1/', sahteHttp({}).get)).toBeUndefined();
  });

  it('toplam süre sınırı: süre dolunca sonraki adım istenmez', async () => {
    let simdi = 0;
    const { get, sorulan } = sahteHttp({
      'https://site.example.com/': { status: 302, location: '/yavas' },
      'https://site.example.com/yavas': { status: 302, location: '/son' },
      'https://site.example.com/son': { status: 200 },
    });
    const yavas = async (url: string) => {
      const cevap = await get(url);
      simdi += ICON_REQUEST_TIMEOUT_MS / 2;
      return cevap;
    };

    expect(await followRedirects('https://site.example.com/', yavas, () => simdi)).toBeUndefined();
    expect(sorulan).toEqual(['https://site.example.com/', 'https://site.example.com/yavas']);
  });
});

describe('Site simgeleri: sayfadaki bağlantının seçimi', () => {
  it('64 px\'e en yakın büyük raster simge önce; SVG alınmaz; göreli adresler çözülür; kökteki yedekler sonda', () => {
    const html = `
      <link rel="icon" href="/favicon-16.png" sizes="16x16">
      <link rel="icon" type="image/svg+xml" href="/simge.svg">
      <link rel="apple-touch-icon" href="https://cdn.github.com/apple.png">
      <link rel="icon" href="simge-192.png" sizes="192x192">
      <link rel='shortcut icon' href='/favicon.ico'>
      <link rel="stylesheet" href="/stil.css">`;

    expect(iconCandidates(html, 'https://github.com/login')).toEqual([
      'https://cdn.github.com/apple.png',
      'https://github.com/simge-192.png',
      'https://github.com/favicon.ico',
      'https://github.com/favicon-16.png',
      'https://github.com/apple-touch-icon.png',
    ]);
  });

  it('sayfa alınamazsa sitenin kökündeki simgeler denenir', () => {
    expect(iconCandidates('', 'https://zoom.us/')).toEqual(['https://zoom.us/apple-touch-icon.png', 'https://zoom.us/favicon.ico']);
  });

  it('sadece boyutu sınırlı düz WebP, JPEG ya da PNG simge kabul edilir', () => {
    expect(isIconData(SIMGE_A)).toBe(true);
    expect(isIconData('data:image/webp;base64,UklGRg==')).toBe(true);
    expect(isIconData('data:image/jpeg;base64,/9j/4A==')).toBe(true);
    expect(isIconData('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isIconData('https://www.google.com/s2/favicons?domain=github.com')).toBe(false);
    expect(isIconData(`data:image/webp;base64,${'A'.repeat(25 * 1024)}`)).toBe(false);
    expect(isIconData('data:image/png;base64,QUFB<script>')).toBe(false);
  });
});

describe('Site simgeleri: cihazın önbelleği', () => {
  it('simgeler cihazın şifreli önbelleğine yazılır; kayıtlara dokunulmaz (eşitlenen bir değişiklik olmaz)', async () => {
    const { app, storage } = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'https://github.com/login'));
    await app.saveRecord(kayit('Gist', 'deniz', 'gh2', 'gist.github.com'));
    await app.saveRecord(kayit('Zoom', 'deniz@ornek.com', 'z', 'us04web.zoom.us/signin'));
    await app.saveRecord(kayit('Modem', 'admin', 'm', 'http://192.168.1.1'));
    const once = damgalar(app);
    const siteler = sahteSiteler();

    await fillSiteIcons(app, siteler.service, siteler.encode);

    expect(app.getState().icons).toEqual({ 'github.com': SIMGE_A, 'zoom.us': SIMGE_A });
    expect(siteler.sorulanSayfalar.sort()).toEqual(['https://github.com/', 'https://us04web.zoom.us/']);
    expect(siteler.sorulanGorseller.every((url) => !url.includes('192.168'))).toBe(true);
    expect(damgalar(app)).toEqual(once);
    // Site listesi de gizli: depoda açık görünmez
    expect(await storage.getItem('test.simgeler')).not.toMatch(/github|zoom/);
  });

  it('kilitlenince bellekten bırakılır; kilit açılınca şifreli depodan geri gelir', async () => {
    const { app } = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'github.com'));
    const siteler = sahteSiteler();
    await fillSiteIcons(app, siteler.service, siteler.encode);

    app.lock();
    expect(app.getState().icons).toEqual({});
    expect(app.iconCache()).toEqual({});
    await app.unlock();
    expect(app.getState().icons).toEqual({ 'github.com': SIMGE_A });
  });

  it('simgesi alınan site 90 günde bir yenilenir: değişmişse yenisi, alınamazsa eskisi kalır', async () => {
    let saat = Date.UTC(2026, 0, 1);
    const { app } = await kasa(() => saat);
    await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'github.com'));
    const ilk = sahteSiteler();
    await fillSiteIcons(app, ilk.service, ilk.encode, () => saat);

    // Süre dolmadan yeniden sorulmaz
    saat += ICON_REFRESH_MS - 1;
    const erken = sahteSiteler();
    await fillSiteIcons(app, erken.service, erken.encode, () => saat);
    expect(erken.sorulanSayfalar).toEqual([]);

    // Site simgesini değiştirdi
    saat += 2;
    const degisen = sahteSiteler({ 'github.com': SIMGE_B });
    await fillSiteIcons(app, degisen.service, degisen.encode, () => saat);
    expect(app.getState().icons['github.com']).toBe(SIMGE_B);

    // Site o an ulaşılamıyor: eski simge kalır
    saat += ICON_REFRESH_MS;
    const kapali = sahteSiteler({ 'github.com': undefined });
    await fillSiteIcons(app, kapali.service, kapali.encode, () => saat);
    expect(kapali.sorulanSayfalar).toEqual(['https://github.com/']);
    expect(app.getState().icons['github.com']).toBe(SIMGE_B);
  });

  it('simgesi alınamayan site hemen tekrar sorulmaz, haftada bir denenir', async () => {
    let saat = Date.UTC(2026, 0, 1);
    const { app } = await kasa(() => saat);
    await app.saveRecord(kayit('Simgesiz', 'deniz', 's', 'simgesiz.com'));
    const yok = sahteSiteler({ 'simgesiz.com': undefined });
    await fillSiteIcons(app, yok.service, yok.encode, () => saat);
    expect(app.getState().icons).toEqual({});
    expect(app.iconCache()['simgesiz.com']).toEqual({ checkedAt: saat });

    saat += ICON_RETRY_MS - 1;
    const erken = sahteSiteler();
    await fillSiteIcons(app, erken.service, erken.encode, () => saat);
    expect(erken.sorulanSayfalar).toEqual([]);

    saat += 2;
    const sonra = sahteSiteler();
    await fillSiteIcons(app, sonra.service, sonra.encode, () => saat);
    expect(app.getState().icons).toEqual({ 'simgesiz.com': SIMGE_A });
  });

  it('kasada artık olmayan sitenin simgesi önbellekten silinir', async () => {
    const { app } = await kasa();
    const id = await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'github.com'));
    const siteler = sahteSiteler();
    await fillSiteIcons(app, siteler.service, siteler.encode);

    await app.deleteRecord(id);
    await fillSiteIcons(app, siteler.service, siteler.encode);
    expect(app.iconCache()).toEqual({});
  });

  it('kasa açıkken ve yeni site eklenince kendiliğinden doldurulur; site değişmediyse sorulmaz', async () => {
    const { app } = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'github.com'));
    const siteler = sahteSiteler();
    const stop = connectSiteIcons(app, siteler.service, siteler.encode, { delayMs: 0 });
    await waitFor(() => Boolean(app.getState().icons['github.com']));

    await app.saveRecord(kayit('Zoom', 'deniz', 'z', 'zoom.us'));
    await waitFor(() => Boolean(app.getState().icons['zoom.us']));
    expect(siteler.sorulanSayfalar.sort()).toEqual(['https://github.com/', 'https://zoom.us/']);
    stop();
  });

  it('platform desteklemiyorsa (Chrome eklentisi, web) hiçbir şey sorulmaz', async () => {
    const { app } = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'github.com'));
    const siteler = sahteSiteler();
    connectSiteIcons(app, { ...siteler.service, supported: false }, siteler.encode, { delayMs: 0 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(siteler.sorulanSayfalar).toEqual([]);
  });
});

describe('Site simgelerini göster (cihaza özel ayar, KASA_VE_ANAHTARLAR.md 3.4)', () => {
  const bekle = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

  it('varsayılan açık; önceki sürümün ayarında alan yoksa açık, yalnız false kapalı', () => {
    expect(normalizeSettings(undefined).siteIcons).toBe(true);
    expect(normalizeSettings({}).siteIcons).toBe(true);
    expect(normalizeSettings({ siteIcons: 'false' }).siteIcons).toBe(true);
    expect(normalizeSettings({ siteIcons: false }).siteIcons).toBe(false);
  });

  it('kapalıyken hiçbir siteye istek gitmemeli; açılınca simgeler sitelerden yeniden alınmalı', async () => {
    const { app } = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'github.com'));
    await app.updateSettings({ siteIcons: false });
    const siteler = sahteSiteler();
    const stop = connectSiteIcons(app, siteler.service, siteler.encode, { delayMs: 0 });

    await bekle();
    // Yeni site eklense de, doldurma doğrudan çağrılsa da sorulmaz
    await app.saveRecord(kayit('Zoom', 'deniz', 'z', 'zoom.us'));
    await fillSiteIcons(app, siteler.service, siteler.encode);
    await bekle();
    expect(siteler.sorulanSayfalar).toEqual([]);
    expect(siteler.sorulanGorseller).toEqual([]);
    expect(app.getState().icons).toEqual({});

    await app.updateSettings({ siteIcons: true });
    await waitFor(() => Object.keys(app.getState().icons).length === 2);
    expect(siteler.sorulanSayfalar.sort()).toEqual(['https://github.com/', 'https://zoom.us/']);
    stop();
  });

  it('kapatınca önbellek bellekten ve depodan silinmeli (kayıtlarda baş harf); kilit açılınca da yüklenmemeli', async () => {
    const { app, storage } = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'github.com'));
    const siteler = sahteSiteler();
    await fillSiteIcons(app, siteler.service, siteler.encode);
    expect(app.getState().icons).toEqual({ 'github.com': SIMGE_A });
    expect(await storage.getItem('test.simgeler')).not.toBeNull();
    const once = damgalar(app);

    await app.updateSettings({ siteIcons: false });
    expect(app.getState().icons).toEqual({});
    expect(app.iconCache()).toEqual({});
    expect(await storage.getItem('test.simgeler')).toBeNull();
    // Kayıtlara dokunulmaz: ayar eşitlenen bir değişiklik değildir
    expect(damgalar(app)).toEqual(once);

    // Yarıda kalan silmeden kalmış önbellek kilit açılınca okunmaz, silinir
    app.lock();
    await storage.setItem('test.simgeler', JSON.stringify({ kalmis: true }));
    await app.unlock();
    expect(app.getState().icons).toEqual({});
    expect(await storage.getItem('test.simgeler')).toBeNull();
  });

  it('doldurma sürerken kapatılırsa sonraki istek gitmemeli, sonucu yazılmamalı', async () => {
    const { app, storage } = await kasa();
    for (const site of ['a.com', 'b.com', 'c.com', 'd.com', 'e.com']) await app.saveRecord(kayit(site, 'deniz', 'p', site));
    const sayfalar: string[] = [];
    const gorseller: string[] = [];
    let kapandi: Promise<void> | undefined;
    const service: SiteIconService = {
      supported: true,
      page: async (url) => {
        sayfalar.push(url);
        // İlk sayfa geldiğinde kullanıcı ayarı kapatır; aynı anda yolda olan sayfalar onu bekler
        kapandi ??= app.updateSettings({ siteIcons: false });
        await kapandi;
        return { url, html: '<link rel="icon" href="/simge.png" sizes="64x64">' };
      },
      image: async (url) => {
        gorseller.push(url);
        return { type: 'image/png', data: 'x' };
      },
    };

    await fillSiteIcons(app, service, async () => SIMGE_A);

    // Yalnız kapatılmadan önce yola çıkan sayfalar (en çok üçü aynı anda); görsel hiç istenmez
    expect(sayfalar.length).toBeGreaterThan(0);
    expect(sayfalar.length).toBeLessThan(5);
    expect(gorseller).toEqual([]);
    expect(app.iconCache()).toEqual({});
    expect(await storage.getItem('test.simgeler')).toBeNull();
  });

  it('kapalıyken önbelleğe hiçbir şey yazılmamalı (Chrome eklentisinin gönderdiği simge de: saveIcons)', async () => {
    const { app, storage } = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gh', 'github.com'));
    await app.updateSettings({ siteIcons: false });

    await app.saveIcons({ 'github.com': { icon: SIMGE_A, checkedAt: 1 } });
    expect(app.getState().icons).toEqual({});
    expect(await storage.getItem('test.simgeler')).toBeNull();
  });
});

describe('v3\'ten kalan simge alanı', () => {
  const kayitOf = (favicon: string | undefined, lastUpdated: string | undefined): VaultRecord =>
    ({
      id: 'a',
      hlc: '1',
      deleted: false,
      payload: { data: { kullaniciAdi: 'u', parola: 'p' }, metadata: { serviceName: 'GitHub', favicon, lastUpdated } },
    }) as VaultRecord;
  const simdi = Date.UTC(2026, 9, 30);

  it('eski kayıttan silinir, son değişiklik zamanı korunur', () => {
    const temiz = withoutLegacyFavicons([kayitOf('https://www.google.com/s2/favicons?domain=github.com', '2024-03-01T10:00:00.000Z')], simdi);
    expect(temiz).toEqual([
      { id: 'a', payload: { data: { kullaniciAdi: 'u', parola: 'p' }, metadata: { serviceName: 'GitHub', lastUpdated: '2024-03-01T10:00:00.000Z' } } },
    ]);
  });

  it('son bir haftada değişen kayda dokunulmaz (başka cihazda eşitlenmemiş düzenleme olabilir); simge alanı olmayan atlanır', () => {
    expect(withoutLegacyFavicons([kayitOf('https://x/y.png', new Date(simdi - 60_000).toISOString())], simdi)).toEqual([]);
    expect(withoutLegacyFavicons([kayitOf(undefined, '2024-03-01T10:00:00.000Z')], simdi)).toEqual([]);
  });

  it('kaydedilen kayıtta v3\'ün simge alanı tutulmaz', async () => {
    const { app } = await kasa();
    const id = await app.saveRecord({
      data: { kullaniciAdi: 'u', parola: 'p' },
      metadata: { serviceName: 'GitHub', url: 'github.com', favicon: 'https://www.google.com/s2/favicons?domain=github.com' },
    });
    expect(app.getState().records.find((record) => record.id === id)?.metadata).not.toHaveProperty('favicon');
    expect((await app.revealRecord(id)).metadata).not.toHaveProperty('favicon');
  });
});
