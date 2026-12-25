// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { AUTOFILL_STALE_MS, connectAutofill } from '../../app/autofill';
import { VaultApp } from '../../app/VaultApp';
import type { RecordSummary } from '../../app/recordSummary';
import type { AutofillIdentity, AutofillService } from '../../services/autofill/AutofillService';
import { SystemAutofillService } from '../../services/autofill/autofillServiceFactory';
import { kayit, testPlatform } from './appTestHelpers';

const acik: VaultApp[] = [];

/** Bekletme yok: yazma sırasını ve içeriği deneyen testler için (bekletme ayrıca denenir). */
const ANINDA = { intervalMs: 0 };

const bitti = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

function sahteDoldurma({ appSuggestions = false, passkeySuggestions = false, linkedSiteIdentities = false } = {}) {
  const yazilanlar: AutofillIdentity[][] = [];
  let sorulan = 0;
  const service: AutofillService = {
    supported: true,
    appSuggestions,
    passkeySuggestions,
    linkedSiteIdentities,
    status: async () => {
      sorulan++;
      return { enabled: true };
    },
    updateIdentities: async (identities) => {
      yazilanlar.push(identities);
      return true;
    },
    requestEnable: async () => true,
    openSettings: async () => undefined,
    onEnabled: () => () => undefined,
    browsers: async () => [],
    openBrowserSettings: async () => undefined,
    approvedBrowsers: async () => [],
    revokeBrowser: async () => undefined,
  };
  return { service, yazilanlar, sorulan: () => sorulan };
}

/** iOS eklentisinin yerine: otomatik doldurma kapalıyken sistem kimlikleri kabul etmez. */
function sahteEklenti() {
  const sistem = { enabled: false, yazilan: [] as AutofillIdentity[][] };
  const plugin = {
    status: async () => ({ enabled: sistem.enabled }),
    updateIdentities: async ({ identities }: { identities: AutofillIdentity[] }) => {
      if (!sistem.enabled) return { stored: false };
      sistem.yazilan.push(identities);
      return { stored: true };
    },
    requestEnable: async () => {
      sistem.enabled = true;
      return { enabled: true };
    },
    openSettings: async () => undefined,
  };
  return { sistem, service: new SystemAutofillService(plugin) };
}

async function kasa() {
  const app = new VaultApp(testPlatform().platform);
  acik.push(app);
  await app.start();
  await app.createVault('iPhone');
  return app;
}

describe('Otomatik doldurma önerileri', () => {
  it('öneriler site ve kullanıcı adından oluşmalı; parola hiç gitmemeli, adressiz kayıt atlanmalı', async () => {
    const app = await kasa();
    const github = await app.saveRecord(kayit('GitHub', 'deniz@ornek.com', 'gh-gizli', 'https://www.github.com/login'));
    await app.saveRecord(kayit('Adressiz', 'deniz', 'a-gizli'));
    // Kullanıcı adı olmayan (yalnız parolalı, banka PIN'i gibi) kayıt kaydın adıyla önerilir (iPhone: passwordLabel)
    const kullanicisiz = await app.saveRecord(kayit('Kullanıcısız', '  ', 'k-gizli', 'ornek.com'));
    const { service, yazilanlar } = sahteDoldurma();

    connectAutofill(app, service, ANINDA);

    expect(yazilanlar.at(-1)).toEqual([
      { id: github, user: 'deniz@ornek.com', host: 'github.com' },
      { id: kullanicisiz, user: '', host: 'ornek.com', passwordLabel: 'Kullanıcısız' },
    ]);
    expect(JSON.stringify(yazilanlar)).not.toMatch(/gizli/);
  });

  it('site kayıt edilebilir alan adı olmalı: uygulamanın ilişkili alanı (Zoom: zoom.us) alt alan adlı kayıtla eşleşsin', async () => {
    const app = await kasa();
    const zoom = await app.saveRecord(kayit('Zoom', 'deniz@ornek.com', 'z-gizli', 'https://us04web.zoom.us/signin'));
    const { service, yazilanlar } = sahteDoldurma();

    connectAutofill(app, service, ANINDA);

    expect(yazilanlar.at(-1)).toEqual([{ id: zoom, user: 'deniz@ornek.com', host: 'zoom.us' }]);
  });

  it('iPhone ve Mac: bağlı sitelerde de öneri; öneride kaydın kendi sitesi yazar, parola ve kod anahtarı gitmez (CHROME_EKLENTISI.md 6.15)', async () => {
    const app = await kasa();
    const otp = 'otpauth://totp/Steam:oyuncu?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const steam = await app.saveRecord({ data: { kullaniciAdi: 'oyuncu', parola: 's-gizli', otp }, metadata: { serviceName: 'Steam', url: 'https://store.steampowered.com' } });
    const pin = await app.saveRecord(kayit('Discord PIN', '', 'd-gizli', 'discordapp.com'));
    const github = await app.saveRecord(kayit('GitHub', 'deniz', 'g-gizli', 'github.com'));
    const { service, yazilanlar } = sahteDoldurma({ linkedSiteIdentities: true });

    connectAutofill(app, service, ANINDA);

    expect(yazilanlar.at(-1)).toEqual(
      expect.arrayContaining([
        { id: steam, user: 'oyuncu', host: 'steampowered.com', otpLabel: 'oyuncu' },
        { id: steam, user: 'oyuncu · steampowered.com', host: 'steamcommunity.com', otpLabel: 'oyuncu · steampowered.com' },
        { id: steam, user: 'oyuncu · steampowered.com', host: 'steamgames.com', otpLabel: 'oyuncu · steampowered.com' },
        { id: pin, user: '', host: 'discordapp.com', passwordLabel: 'Discord PIN' },
        // Tek yönlü bağ: discordapp.com'un hesabı discord.com'da önerilir, tersi değil
        { id: pin, user: '', host: 'discord.com', passwordLabel: 'Discord PIN · discordapp.com' },
        { id: github, user: 'deniz', host: 'github.com' },
      ]),
    );
    expect(yazilanlar.at(-1)).toHaveLength(6);
    expect(JSON.stringify(yazilanlar)).not.toMatch(/gizli|JBSWY3DP/);

    // Android kendi eşleştirir (autofill/LinkedSites.kt): bağlı siteler için ayrı kimlik yazılmaz
    const android = sahteDoldurma({ appSuggestions: true });
    connectAutofill(app, android.service, ANINDA);
    expect(android.yazilanlar.at(-1)).toHaveLength(3);
    expect(sahteEklenti().service.linkedSiteIdentities).toBe(true);
    expect(new SystemAutofillService({} as never, true).linkedSiteIdentities).toBe(false);
  });

  it('iPhone ve Mac: Apple yalnız alt alanı yazdıysa öneri o alan adıyla yazılır, siteye genişlemez; kaydın alanı da o alan olmalı', async () => {
    const app = await kasa();
    const heroku = await app.saveRecord(kayit('Heroku', 'gelistirici', 'h-gizli', 'https://dashboard.heroku.com/'));
    const soundok = await app.saveRecord(kayit('Soundok', 'dinleyici', 's-gizli', 'https://soundok.koivis.com/'));
    const koivis = await app.saveRecord(kayit('Koivis', 'deniz', 'k-gizli', 'koivis.com'));
    const { service, yazilanlar } = sahteDoldurma({ linkedSiteIdentities: true });

    connectAutofill(app, service, ANINDA);

    expect(yazilanlar.at(-1)).toEqual(
      expect.arrayContaining([
        { id: heroku, user: 'gelistirici', host: 'heroku.com' },
        // salesforce.com değil: sistem öneriyi alan adının bütün alt alanlarında gösterir (evilcorp.my.salesforce.com)
        { id: heroku, user: 'gelistirici · heroku.com', host: 'verify.salesforce.com' },
        { id: soundok, user: 'dinleyici', host: 'koivis.com' },
        { id: soundok, user: 'dinleyici · koivis.com', host: 'soundok.music' },
        { id: koivis, user: 'deniz', host: 'koivis.com' },
      ]),
    );
    expect(yazilanlar.at(-1)).toHaveLength(5);
  });

  it('Android: öneride hesabın adı ve bağlı uygulaması olmalı; sadece uygulaması olan kayıt da önerilmeli', async () => {
    const app = await kasa();
    const linkedin = await app.saveRecord({
      data: { kullaniciAdi: 'deniz@ornek.com', parola: 'l-gizli' },
      metadata: { serviceName: 'LinkedIn', url: 'https://www.linkedin.com/login', android: 'com.linkedin.android' },
    });
    // Birden çok uygulamaya bağlı kayıt (O4): öneride hepsi
    // İmza özeti olan bağlantı (O11): öneride uygulamanın özeti de
    const imza = Array(32).fill('AB').join(':');
    const banka = await app.saveRecord({
      data: { kullaniciAdi: '12345678901', parola: 'b-gizli' },
      metadata: { serviceName: 'Banka', android: 'com.ornek.banka', androidApps: ['com.ornek.banka.kurumsal'], androidCerts: { 'com.ornek.banka': [imza] } },
    });
    await app.saveRecord(kayit('Adressiz', 'deniz', 'a-gizli'));
    // http ile kaydedilen: şifrelenmemiş sayfada kilit açılmadan önerilebilir, öbürleri önerilmez (C2)
    const eski = await app.saveRecord(kayit('Eski site', 'deniz', 'e-gizli', 'http://eskisite.com/giris'));
    const { service, yazilanlar } = sahteDoldurma({ appSuggestions: true });

    connectAutofill(app, service, ANINDA);

    expect(yazilanlar.at(-1)).toHaveLength(3);
    expect(yazilanlar.at(-1)).toEqual(
      expect.arrayContaining([
        { id: linkedin, user: 'deniz@ornek.com', host: 'linkedin.com', title: 'LinkedIn', apps: ['com.linkedin.android'] },
        { id: banka, user: '12345678901', host: '', title: 'Banka', apps: ['com.ornek.banka', 'com.ornek.banka.kurumsal'], appCerts: { 'com.ornek.banka': [imza] } },
        { id: eski, user: 'deniz', host: 'eskisite.com', title: 'Eski site', http: true },
      ]),
    );
    expect(JSON.stringify(yazilanlar)).not.toMatch(/gizli/);
  });

  it('doğrulama kodu olan kayıt kod önerisi de almalı; parolasız kayda parola önerisi yazılmamalı; anahtar gitmemeli', async () => {
    const app = await kasa();
    const otp = 'otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=GitHub';
    const ikisi = await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: 'gh-gizli', otp }, metadata: { serviceName: 'GitHub', url: 'github.com' } });
    const sadeceKod = await app.saveRecord({ data: { kullaniciAdi: '', parola: '', otp }, metadata: { serviceName: 'AWS', url: 'aws.amazon.com' } });
    const { service, yazilanlar } = sahteDoldurma();

    connectAutofill(app, service, ANINDA);

    expect(yazilanlar.at(-1)).toEqual(
      expect.arrayContaining([
        { id: ikisi, user: 'deniz', host: 'github.com', otpLabel: 'deniz' },
        { id: sadeceKod, user: '', host: 'amazon.com', password: false, otpLabel: 'AWS' },
      ])
    );
    expect(JSON.stringify(yazilanlar)).not.toMatch(/gizli|JBSWY3DP/);
  });

  it('iOS: geçiş anahtarı olan kayıt anahtarın kimliğiyle önerilmeli (adressiz olsa da); özel anahtar gitmemeli', async () => {
    const app = await kasa();
    const anahtar = (rpId: string, credentialId: string) => ({
      credentialId,
      rpId,
      userHandle: 'ZGVuaXo',
      userName: 'deniz',
      privateKey: 'OZEL-ANAHTAR-GIZLI',
      createdAt: 1_790_000_000_000,
    });
    const whatsapp = await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: '', passkey: anahtar('whatsapp.com', 'QUFB') }, metadata: {} });
    const github = await app.saveRecord({
      data: { kullaniciAdi: 'deniz', parola: 'gh-gizli', passkey: anahtar('github.com', 'QkJC') },
      metadata: { serviceName: 'GitHub', url: 'github.com' },
    });
    const ios = sahteDoldurma({ passkeySuggestions: true });
    const diger = sahteDoldurma();

    connectAutofill(app, ios.service, ANINDA);
    connectAutofill(app, diger.service, ANINDA);

    const kimlik = (rpId: string, credentialId: string) => ({ rpId, userName: 'deniz', credentialId, userHandle: 'ZGVuaXo' });
    expect(ios.yazilanlar.at(-1)).toEqual(
      expect.arrayContaining([
        { id: whatsapp, user: '', host: '', password: false, passkey: kimlik('whatsapp.com', 'QUFB') },
        { id: github, user: 'deniz', host: 'github.com', passkey: kimlik('github.com', 'QkJC') },
      ])
    );
    // Geçiş anahtarı sağlayıcısı olmayan platformda anahtar önerisi yok, adressiz kayıt atlanır
    expect(diger.yazilanlar.at(-1)).toEqual([{ id: github, user: 'deniz', host: 'github.com' }]);
    expect(JSON.stringify([ios.yazilanlar, diger.yazilanlar])).not.toMatch(/gizli|GIZLI/);
  });

  it('kayıt değişince güncellenmeli, kilitliyken dokunulmamalı, kilit açılınca yeniden yazılmalı, kasa silinince temizlenmeli', async () => {
    const app = await kasa();
    const { service, yazilanlar } = sahteDoldurma();
    connectAutofill(app, service, ANINDA);
    expect(yazilanlar).toEqual([[]]);

    await app.saveRecord(kayit('Gmail', 'deniz@gmail.com', 'gm', 'mail.google.com'));
    expect(yazilanlar).toHaveLength(2);

    app.lock();
    expect(yazilanlar).toHaveLength(2);

    await app.unlock();
    expect(yazilanlar).toHaveLength(3);
    expect(yazilanlar[2]).toEqual(yazilanlar[1]);

    await app.resetDevice();
    expect(yazilanlar.at(-1)).toEqual([]);
  });

  it('uygulama öne gelince durum sorulmalı (Ayarlar\'dan dönüş)', async () => {
    const app = await kasa();
    const { service, sorulan } = sahteDoldurma();
    let gorunur: (() => void) | undefined;
    const { stop } = connectAutofill(app, service, {
      ...ANINDA,
      visibility: {
        isVisible: async () => true,
        onVisible: (handler) => {
          gorunur = handler;
          return () => (gorunur = undefined);
        },
      },
    });

    gorunur?.();
    expect(sorulan()).toBe(1);
    stop();
    expect(gorunur).toBeUndefined();
  });

  it('yenileme (Mac uzantısı açılınca) değişiklik olmasa da yeniden yazmalı; kilitliyken kilit açılınca yazmalı', async () => {
    const app = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gizli', 'github.com'));
    const { service, yazilanlar } = sahteDoldurma();
    const autofill = connectAutofill(app, service, ANINDA);
    expect(yazilanlar).toHaveLength(1);

    // Sağlayıcı kapatılıp açılınca sistem önerileri siler; uygulama bunu göremez, uzantı yeniletir
    autofill.refresh();
    await bitti();
    expect(yazilanlar).toHaveLength(2);
    expect(yazilanlar[1]).toEqual(yazilanlar[0]);

    app.lock();
    autofill.refresh();
    expect(yazilanlar).toHaveLength(2);
    await app.unlock();
    expect(yazilanlar).toHaveLength(3);
  });

  it('desteklemeyen platformda hiçbir şey yapmamalı', async () => {
    const app = await kasa();
    const { service, yazilanlar } = sahteDoldurma();

    connectAutofill(app, { ...service, supported: false }, ANINDA);
    await app.saveRecord(kayit('GitHub', 'deniz', 'x', 'github.com'));

    expect(yazilanlar).toEqual([]);
  });
});

describe('iOS: otomatik doldurma sonradan açılınca', () => {
  /** Ayarlar'dan açılıp uygulamaya dönüldü: uygulama öne gelir, durum sorulur. */
  function gorunurluk() {
    let handler: (() => void) | undefined;
    return {
      service: { isVisible: async () => true, onVisible: (next: () => void) => ((handler = next), () => (handler = undefined)) },
      oneGel: async () => {
        handler?.();
        await new Promise((resolve) => setTimeout(resolve, 0));
      },
    };
  }

  it('kasa açıkken Ayarlar\'dan açılınca öneriler uygulama öne gelince yazılmalı', async () => {
    const app = await kasa();
    const github = await app.saveRecord(kayit('GitHub', 'deniz', 'gizli', 'github.com'));
    const { sistem, service } = sahteEklenti();
    const ekran = gorunurluk();
    connectAutofill(app, service, { ...ANINDA, visibility: ekran.service });
    await ekran.oneGel();
    expect(sistem.yazilan).toEqual([]);

    sistem.enabled = true;
    await ekran.oneGel();
    expect(sistem.yazilan).toEqual([[{ id: github, user: 'deniz', host: 'github.com' }]]);

    // Açık kaldıkça öne gelmek yeniden yazdırmaz
    await ekran.oneGel();
    expect(sistem.yazilan).toHaveLength(1);
  });

  it('uygulamanın içinden açtırınca (iOS 18) öneriler hemen yazılmalı', async () => {
    const app = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gizli', 'github.com'));
    const { sistem, service } = sahteEklenti();
    connectAutofill(app, service, ANINDA);

    expect(await service.requestEnable()).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sistem.yazilan).toHaveLength(1);
  });

  it('kasa kilitliyken açılırsa öneriler kilit açılınca yazılmalı', async () => {
    const app = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gizli', 'github.com'));
    const { sistem, service } = sahteEklenti();
    const ekran = gorunurluk();
    connectAutofill(app, service, { ...ANINDA, visibility: ekran.service });
    app.lock();

    sistem.enabled = true;
    await ekran.oneGel();
    expect(sistem.yazilan).toEqual([]);

    await app.unlock();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sistem.yazilan).toHaveLength(1);
  });

  it('kapatılıp yeniden açılınca öneriler yeniden yazılmalı', async () => {
    const app = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'gizli', 'github.com'));
    const { sistem, service } = sahteEklenti();
    sistem.enabled = true;
    const ekran = gorunurluk();
    connectAutofill(app, service, { ...ANINDA, visibility: ekran.service });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sistem.yazilan).toHaveLength(1);

    sistem.enabled = false;
    await ekran.oneGel();
    sistem.enabled = true;
    await ekran.oneGel();
    expect(sistem.yazilan).toHaveLength(2);
  });
});

/** Elle ilerleyen saat ve zamanlayıcı. */
function saat() {
  let simdi = 1_000_000;
  let isler: Array<{ zaman: number; calis: () => void }> = [];
  return {
    timing: {
      now: () => simdi,
      schedule: (calis: () => void, ms: number) => {
        const is = { zaman: simdi + ms, calis };
        isler.push(is);
        return () => {
          isler = isler.filter((bekleyen) => bekleyen !== is);
        };
      },
    },
    bekleyen: () => isler.length,
    async ilerle(ms: number) {
      simdi += ms;
      const zamani = isler.filter((is) => is.zaman <= simdi);
      isler = isler.filter((is) => is.zaman > simdi);
      zamani.forEach((is) => is.calis());
      await bitti();
    },
  };
}

/** Yazması elle bitirilen sistem (Mac'te meşgul depo, iOS'ta yavaş öneri deposu); aynı anda kaç yazma sürdüğü sayılır. */
function yavasDoldurma() {
  const yazilanlar: AutofillIdentity[][] = [];
  const surenler: Array<(ok: boolean) => void> = [];
  let enCok = 0;
  const service: AutofillService = {
    ...sahteDoldurma().service,
    updateIdentities: (identities) => {
      yazilanlar.push(identities);
      return new Promise<boolean>((resolve, reject) => {
        surenler.push((ok) => (ok ? resolve(true) : reject(new Error('Depo meşgul'))));
        enCok = Math.max(enCok, surenler.length);
      });
    },
  };
  return {
    service,
    yazilanlar,
    enCok: () => enCok,
    /** En eski yazma biter. */
    async bitir(ok = true) {
      surenler.shift()?.(ok);
      await bitti();
    },
  };
}

const kimlikler = (liste: AutofillIdentity[] | undefined) => (liste ?? []).map((kimlik) => kimlik.id).sort();

describe('önerilerin yazımı: bekletme ve sıra (inceleme bulgusu O7)', () => {
  it('art arda değişiklikler tek yazmada toplanmalı; aynı anda tek yazma olmalı, sırada en son liste beklemeli', async () => {
    const app = await kasa();
    const zaman = saat();
    const sistem = yavasDoldurma();
    connectAutofill(app, sistem.service, zaman.timing);
    // İlk yazma beklemez (kilit açılışı, uygulamanın açılışı)
    expect(sistem.yazilanlar).toEqual([[]]);

    const a = await app.saveRecord(kayit('A', 'deniz', 'x', 'a.com'));
    const b = await app.saveRecord(kayit('B', 'deniz', 'x', 'b.com'));
    // Önceki yazma sürerken yenisi başlamaz (aralık dolsa da): eski liste yenisinden sonra inemez
    await zaman.ilerle(5000);
    expect(sistem.yazilanlar).toHaveLength(1);

    // Önceki biter bitmez sıradaki en son liste gider
    await sistem.bitir();
    expect(sistem.yazilanlar).toHaveLength(2);
    expect(kimlikler(sistem.yazilanlar[1])).toEqual([a, b].sort());
    await sistem.bitir();

    // Aralık dolmadan yazılmaz, aradaki değişiklikler tek yazmada toplanır
    const c = await app.saveRecord(kayit('C', 'deniz', 'x', 'c.com'));
    const d = await app.saveRecord(kayit('D', 'deniz', 'x', 'd.com'));
    await zaman.ilerle(1499);
    expect(sistem.yazilanlar).toHaveLength(2);
    await zaman.ilerle(1);
    expect(sistem.yazilanlar).toHaveLength(3);
    expect(kimlikler(sistem.yazilanlar[2])).toEqual([a, b, c, d].sort());
    await sistem.bitir();
    expect(sistem.enCok()).toBe(1);

    // Değişiklik yokken yazılmaz
    await zaman.ilerle(60_000);
    expect(sistem.yazilanlar).toHaveLength(3);
    expect(zaman.bekleyen()).toBe(0);
  });

  it('kasa kilitlenince sırada bekleyen liste bellekte tutulmamalı; kilit açılınca yazılmalı', async () => {
    const app = await kasa();
    const zaman = saat();
    const sistem = yavasDoldurma();
    connectAutofill(app, sistem.service, zaman.timing);
    await sistem.bitir();

    const a = await app.saveRecord(kayit('A', 'deniz', 'x', 'a.com'));
    expect(zaman.bekleyen()).toBe(1);
    app.lock();
    expect(zaman.bekleyen()).toBe(0);
    await zaman.ilerle(1500);
    expect(sistem.yazilanlar).toHaveLength(1);

    await app.unlock();
    expect(sistem.yazilanlar).toHaveLength(2);
    expect(kimlikler(sistem.yazilanlar[1])).toEqual([a]);
  });

  it('başarısız yazma aynı liste için yeniden denenmemeli; liste değişince ve kilit açılınca denenmeli', async () => {
    const app = await kasa();
    const zaman = saat();
    const sistem = yavasDoldurma();
    connectAutofill(app, sistem.service, zaman.timing);
    await sistem.bitir(false);
    await zaman.ilerle(60_000);
    expect(sistem.yazilanlar).toHaveLength(1);

    await app.saveRecord(kayit('A', 'deniz', 'x', 'a.com'));
    expect(sistem.yazilanlar).toHaveLength(2);
    await sistem.bitir(false);
    await zaman.ilerle(60_000);
    expect(sistem.yazilanlar).toHaveLength(2);

    app.lock();
    await app.unlock();
    expect(sistem.yazilanlar).toHaveLength(3);
    expect(sistem.yazilanlar[2]).toEqual(sistem.yazilanlar[1]);
  });

  it('yenileme sürmekte olan yazmadan sonra da yazmalı (sistem o arada önerileri silmiş olabilir)', async () => {
    const app = await kasa();
    await app.saveRecord(kayit('A', 'deniz', 'x', 'a.com'));
    const zaman = saat();
    const sistem = yavasDoldurma();
    const autofill = connectAutofill(app, sistem.service, zaman.timing);

    autofill.refresh();
    await sistem.bitir();
    await zaman.ilerle(1500);

    expect(sistem.yazilanlar).toHaveLength(2);
    expect(sistem.yazilanlar[1]).toEqual(sistem.yazilanlar[0]);
  });

  it('kayıtlar değişmeyince öneriler yeniden hesaplanmamalı; durdurulunca sıradaki yazma gitmemeli', async () => {
    let okunan = 0;
    const kayitOlustur = (id: string): RecordSummary =>
      ({
        id,
        hlc: '0000000000001:0000:cihaz',
        v: 1,
        kullaniciAdi: 'deniz',
        parola: true,
        otp: false,
        get metadata() {
          okunan++;
          return { serviceName: id, url: `${id}.com` };
        },
      }) as RecordSummary;
    const dinleyiciler = new Set<() => void>();
    let durum = { phase: 'unlocked', busy: 0, records: [kayitOlustur('a')] };
    const uygulama = {
      getState: () => durum as unknown as ReturnType<VaultApp['getState']>,
      subscribe: (dinleyici: () => void) => {
        dinleyiciler.add(dinleyici);
        return () => {
          dinleyiciler.delete(dinleyici);
        };
      },
    };
    const degisti = (sonraki: Partial<typeof durum>) => {
      durum = { ...durum, ...sonraki };
      dinleyiciler.forEach((dinleyici) => dinleyici());
    };
    const zaman = saat();
    const { service, yazilanlar } = sahteDoldurma();
    const autofill = connectAutofill(uygulama, service, zaman.timing);
    const ilk = okunan;
    expect(ilk).toBeGreaterThan(0);

    // Yükleme çizgisi, eşitleme durumu: kayıtlar aynı dizi
    degisti({ busy: 1 });
    degisti({ busy: 0 });
    expect(okunan).toBe(ilk);

    await bitti();
    degisti({ records: [kayitOlustur('a'), kayitOlustur('b')] });
    expect(okunan).toBeGreaterThan(ilk);
    expect(zaman.bekleyen()).toBe(1);

    autofill.stop();
    await zaman.ilerle(1500);
    expect(yazilanlar).toHaveLength(1);
  });
});

describe('Mac uzantısının listesi açılınca yenileme (inceleme bulgusu O6)', () => {
  it('liste açılınca: son yazma yeni ve başarılıysa yazılmamalı; eskiyse ya da yazılamadıysa yazılmalı; ayar ekranı her zaman yazdırmalı', async () => {
    const app = await kasa();
    await app.saveRecord(kayit('A', 'deniz', 'x', 'a.com'));
    const zaman = saat();
    const sistem = yavasDoldurma();
    const autofill = connectAutofill(app, sistem.service, zaman.timing);
    await sistem.bitir();
    expect(sistem.yazilanlar).toHaveLength(1);

    // Uzantı her açılışta ister; uygulama ancak son yazma eskiyse yazar
    await zaman.ilerle(AUTOFILL_STALE_MS - 1);
    autofill.refresh({ ifStale: true });
    await bitti();
    expect(sistem.yazilanlar).toHaveLength(1);

    await zaman.ilerle(1);
    autofill.refresh({ ifStale: true });
    expect(sistem.yazilanlar).toHaveLength(2);
    await sistem.bitir();

    // Değişiklik yazılamadı (Apple'ın yardımcısı depoyu kilitledi): son başarılı yazma yeni olsa da liste açılınca denenir
    const b = await app.saveRecord(kayit('B', 'deniz', 'x', 'b.com'));
    await zaman.ilerle(1500);
    expect(sistem.yazilanlar).toHaveLength(3);
    await sistem.bitir(false);
    autofill.refresh({ ifStale: true });
    await zaman.ilerle(1500);
    expect(sistem.yazilanlar).toHaveLength(4);
    expect(kimlikler(sistem.yazilanlar[3])).toContain(b);
    await sistem.bitir();

    // Sağlayıcı Sistem Ayarları'nda açıldı: sistem önerileri silmiş olabilir, yeni olsa da yazılır
    await zaman.ilerle(1500);
    autofill.refresh();
    expect(sistem.yazilanlar).toHaveLength(5);
    expect(sistem.yazilanlar[4]).toEqual(sistem.yazilanlar[3]);
  });

  it('yazma sürerken, sıradayken ve kasa kilitliyken liste açılınca fazladan yazma olmamalı', async () => {
    const app = await kasa();
    const zaman = saat();
    const sistem = yavasDoldurma();
    const autofill = connectAutofill(app, sistem.service, zaman.timing);

    // İlk yazma sürüyor: biten yazma yenidir, ardından başka yazma gerekmez
    autofill.refresh({ ifStale: true });
    await sistem.bitir();
    expect(zaman.bekleyen()).toBe(0);

    // Değişiklik sırada bekliyor: o yazılacak
    await app.saveRecord(kayit('A', 'deniz', 'x', 'a.com'));
    expect(zaman.bekleyen()).toBe(1);
    autofill.refresh({ ifStale: true });
    await zaman.ilerle(1500);
    await sistem.bitir();
    await zaman.ilerle(60_000);
    expect(sistem.yazilanlar).toHaveLength(2);

    // Kilitliyken öneriler bellekte değil: kilit açılınca zaten yazılır
    app.lock();
    await zaman.ilerle(AUTOFILL_STALE_MS);
    autofill.refresh({ ifStale: true });
    await bitti();
    expect(sistem.yazilanlar).toHaveLength(2);
    await app.unlock();
    expect(sistem.yazilanlar).toHaveLength(3);
  });
});
