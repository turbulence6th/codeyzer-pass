// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExtensionGateway } from '../../app/extensionGateway';
import { parseOtpAuth, totp } from '../../core';
import { UNDO_WINDOW_MS, VaultApp } from '../../app/VaultApp';
import { isExtensionRequest } from '../../services/desktopLink/protocol';
import type { CapturedCredentials } from '../../services/desktopLink/protocol';
import { kayit, testPlatform } from './appTestHelpers';

const acik: VaultApp[] = [];

afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

async function acikKasa() {
  const test = testPlatform();
  const app = new VaultApp(test.platform);
  acik.push(app);
  await app.start();
  await app.createVault('MacBook');
  await app.saveRecord(kayit('GitHub', 'deniz@ornek.com', 'gh-parola', 'https://github.com'));
  await app.saveRecord(kayit('GitHub iş', 'deniz-is@ornek.com', 'gh-is-parola', 'github.com/login'));
  await app.saveRecord(kayit('Gmail', 'deniz@gmail.com', 'gm-parola', 'mail.google.com'));
  return { app, secrets: test.secrets, clipboard: test.clipboard, gateway: createExtensionGateway(app) };
}

describe('Eklenti geçidi', () => {
  it('hesaplar (Mac otomatik doldurma): bütün hesaplar, parola ve kod anahtarı olmadan; kilitliyken verilmemeli', async () => {
    const { app, gateway } = await acikKasa();
    await app.saveRecord({
      data: { kullaniciAdi: '', parola: '', otp: 'otpauth://totp/Banka?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP' },
      metadata: { serviceName: 'Banka' },
    });
    const reply = await gateway({ type: 'hesaplar' });
    const hesaplar = reply.result as Array<{ title: string; username: string; host?: string; password?: boolean; otp?: boolean }>;
    expect(hesaplar.map((hesap) => hesap.title).sort()).toEqual(['Banka', 'GitHub', 'GitHub iş', 'Gmail']);
    expect(hesaplar.find((hesap) => hesap.title === 'GitHub iş')).toMatchObject({ username: 'deniz-is@ornek.com', host: 'github.com', password: true });
    expect(hesaplar.find((hesap) => hesap.title === 'Banka')).toEqual(expect.objectContaining({ otp: true }));
    expect(hesaplar.find((hesap) => hesap.title === 'Banka')).not.toHaveProperty('password');
    expect(hesaplar.find((hesap) => hesap.title === 'Banka')).not.toHaveProperty('host');
    for (const gizli of ['gh-parola', 'gh-is-parola', 'gm-parola', 'JBSWY3DP']) expect(JSON.stringify(reply)).not.toContain(gizli);

    app.lock();
    expect(await gateway({ type: 'hesaplar' })).toEqual({ error: 'Kasa kilitli.', key: 'Kasa kilitli.', code: 'kilitli' });
  });

  it('durum: kasa açıkken cihaz adını, kilitliyken kilitli olduğunu bildirmeli', async () => {
    const { app, gateway } = await acikKasa();
    expect(await gateway({ type: 'durum' })).toEqual({ result: { unlocked: true, deviceName: 'MacBook', unlockMethod: 'face' } });

    app.lock();
    expect(await gateway({ type: 'durum' })).toEqual({ result: { unlocked: false, deviceName: 'MacBook', unlockMethod: 'face' } });
  });

  it('durum: bu cihazda henüz kasa yokken noVault bildirmeli (isteğe bağlı alan; kasa varken hiç yok)', async () => {
    const test = testPlatform();
    const app = new VaultApp(test.platform);
    acik.push(app);
    await app.start();
    const gateway = createExtensionGateway(app);
    expect(app.getState().phase).toBe('setup');
    expect(await gateway({ type: 'durum' })).toEqual({ result: { unlocked: false, deviceName: '', unlockMethod: 'face', noVault: true } });
    // Kilit açmayı denemek boşa: aynı ileti
    expect(await gateway({ type: 'kilit-ac' })).toMatchObject({ key: 'Bu cihazda henüz kasa yok.' });

    await app.createVault('MacBook');
    expect((await gateway({ type: 'durum' })).result).not.toHaveProperty('noVault');
  });

  it('doğrulama kodu: o anki kod verilmeli, anahtar hiçbir cevapta olmamalı; kodu olmayan hesap için hata', async () => {
    const { app, gateway } = await acikKasa();
    const id = await app.saveRecord({
      data: { kullaniciAdi: 'deniz', parola: 's', otp: 'otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=GitHub' },
      metadata: { serviceName: 'GitHub 2FA', url: 'github.com' },
    });
    const params = parseOtpAuth('otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=GitHub');
    const once = await totp(params, Date.now());
    const reply = await gateway({ type: 'dogrulama-kodu', accountId: id });
    const sonra = await totp(params, Date.now());
    const result = reply.result as { code: string; expiresAt: number; period: number };
    // Dönem sınırında iki kodtan biri
    expect([once.code, sonra.code]).toContain(result.code);
    expect(result.period).toBe(30);
    expect(result.expiresAt % 30_000).toBe(0);

    const listeler = [
      await gateway({ type: 'site-hesaplari', url: 'https://github.com' }),
      await gateway({ type: 'ara', query: 'GitHub' }),
      await gateway({ type: 'kayit-getir', accountId: id }),
      reply,
    ];
    for (const cevap of listeler) expect(JSON.stringify(cevap)).not.toContain('JBSWY3DP');
    const hesap = (listeler[0].result as Array<{ id: string; otp?: boolean }>).find((account) => account.id === id);
    expect(hesap?.otp).toBe(true);

    const kodsuz = app.getState().records.find((record) => record.metadata.serviceName === 'Gmail')?.id as string;
    expect(await gateway({ type: 'dogrulama-kodu', accountId: kodsuz })).toEqual({ error: 'Bu hesapta doğrulama kodu yok.', key: 'Bu hesapta doğrulama kodu yok.' });
    expect(isExtensionRequest({ type: 'dogrulama-kodu', accountId: id })).toBe(true);
    expect(isExtensionRequest({ type: 'dogrulama-kodu' })).toBe(false);
  });

  it('sitenin hesapları kayıt edilebilir alan adına göre bulunmalı; başka sitenin hesabı gelmemeli', async () => {
    const { gateway } = await acikKasa();
    const { result } = await gateway({ type: 'site-hesaplari', url: 'https://gist.github.com/deniz' });

    expect((result as Array<{ username: string }>).map((account) => account.username).sort()).toEqual([
      'deniz-is@ornek.com',
      'deniz@ornek.com',
    ]);
    expect(JSON.stringify(result)).not.toContain('parola');
  });

  it('şifrelenmemiş (http) sayfada güvenli bağlantılı sitede kaydedilen hesap işaretli gelmeli; http\'de kaydedilen ve bu bilgisayardaki sayfa işaretsiz', async () => {
    const { app, gateway } = await acikKasa();
    await app.saveRecord(kayit('GitHub eski', 'eski', 'eski-parola', 'http://github.com/login'));
    await app.saveRecord(kayit('Geliştirme', 'ben', 'gelistirme-parola', 'localhost:3000'));
    const isaretler = async (url: string) => {
      const { result } = await gateway({ type: 'site-hesaplari', url });
      return Object.fromEntries((result as Array<{ title: string; unsecured?: boolean }>).map((hesap) => [hesap.title, hesap.unsecured === true]));
    };

    // https ile ya da şemasız kaydedilen (şemasız https sayılır) hesap http sayfasında işaretli
    expect(await isaretler('http://github.com/login')).toEqual({ GitHub: true, 'GitHub iş': true, 'GitHub eski': false });
    expect(await isaretler('https://github.com/login')).toEqual({ GitHub: false, 'GitHub iş': false, 'GitHub eski': false });
    // Bu bilgisayardaki sayfa (localhost) ağdan geçmez
    expect(await isaretler('http://localhost:3000/giris')).toEqual({ Geliştirme: false });
  });

  it('hesap listeleri sitenin simgesini taşımalı; Chrome\'un gönderdiği simge kayda değil cihazın önbelleğine yazılmalı', async () => {
    const { app, gateway } = await acikKasa();
    const simge = 'data:image/png;base64,QUFB';
    await app.saveIcons({ 'github.com': { icon: simge, checkedAt: 1 } });

    // Aramanın sonuçları farklı sitelerden: her hesap kendi sitesinin simgesiyle
    const { result } = await gateway({ type: 'ara', query: 'github' });
    expect((result as Array<{ icon?: string }>).map((account) => account.icon)).toEqual([simge, simge]);

    const yeni = 'data:image/png;base64,QkJC';
    const kayit = { serviceName: 'Zoom', url: 'https://us04web.zoom.us', username: 'deniz', password: 'z', icon: yeni };
    expect(isExtensionRequest({ type: 'kaydet', record: kayit })).toBe(true);
    const { result: kaydedilen } = await gateway({ type: 'kaydet', record: kayit });
    expect(app.getState().icons['zoom.us']).toBe(yeni);
    expect(JSON.stringify(await app.revealRecord((kaydedilen as { id: string }).id))).not.toContain('QkJC');

    // Simge sadece boyutu sınırlı düz PNG olabilir
    expect(isExtensionRequest({ type: 'kaydet', record: { ...kayit, icon: 'https://evil.example/x.png' } })).toBe(false);
    expect(isExtensionRequest({ type: 'kaydet', record: { ...kayit, icon: 'data:image/svg+xml;base64,PHN2Zz4=' } })).toBe(false);
  });

  it("site simgeleri kapalıyken (masaüstünün ayarı) listelerde simge olmamalı, Chrome'un gönderdiği simge yazılmamalı (3.11)", async () => {
    const { app, gateway } = await acikKasa();
    await app.saveIcons({ 'github.com': { icon: 'data:image/png;base64,QUFB', checkedAt: 1 } });
    await app.updateSettings({ siteIcons: false });

    const { result: arama } = await gateway({ type: 'ara', query: 'github' });
    expect((arama as Array<{ icon?: string }>).every((account) => account.icon === undefined)).toBe(true);
    const { result: hesaplar } = await gateway({ type: 'site-hesaplari', url: 'https://github.com' });
    expect((hesaplar as Array<{ icon?: string }>).every((account) => account.icon === undefined)).toBe(true);

    // Eklenti siteye istek atmaz, simgeyi Chrome'un önbelleğinden gönderir: ayar kapalıyken masaüstü onu da saklamaz
    await gateway({ type: 'kaydet', record: { serviceName: 'Zoom', url: 'https://zoom.us', username: 'deniz', password: 'z', icon: 'data:image/png;base64,QkJC' } });
    expect(app.getState().icons).toEqual({});
    expect(app.iconCache()).toEqual({});
  });

  it("sitenin hesaplarında simge bir kez gelir (hepsi aynı sitenin): onlarca hesap Chrome'un 1 MB sınırını aşmaz; özet ve doldurma simgesiz ister (inceleme bulgusu C11)", async () => {
    const { app, gateway } = await acikKasa();
    const simge = 'data:image/png;base64,QUFB';
    await app.saveIcons({ 'github.com': { icon: simge, checkedAt: 1 } });

    const { result } = await gateway({ type: 'site-hesaplari', url: 'https://github.com' });
    const hesaplar = result as Array<{ title: string; icon?: string }>;
    expect(hesaplar.map((hesap) => hesap.title).sort()).toEqual(['GitHub', 'GitHub iş']);
    expect(hesaplar[0].icon).toBe(simge);
    expect(JSON.stringify(result).split('QUFB')).toHaveLength(2);

    const simgesiz = { type: 'site-hesaplari', url: 'https://github.com', simgesiz: true } as const;
    expect(isExtensionRequest(simgesiz)).toBe(true);
    expect(isExtensionRequest({ ...simgesiz, simgesiz: 'evet' })).toBe(false);
    const { result: duz } = await gateway(simgesiz);
    expect(duz).toHaveLength(2);
    expect(JSON.stringify(duz)).not.toContain('QUFB');
  });

  describe('bağlı siteler (CHROME_EKLENTISI.md 6.15)', () => {
    async function steamKasasi() {
      const kasa = await acikKasa();
      await kasa.app.saveRecord(kayit('Steam', 'oyuncu', 'steam-parola', 'https://store.steampowered.com/login'));
      await kasa.app.saveRecord(kayit('Topluluk', 'topluluk', 'topluluk-parola', 'steamcommunity.com'));
      await kasa.app.saveRecord(kayit('Discord eski', 'eski', 'discord-parola', 'discordapp.com'));
      return kasa;
    }

    it('bağlı sitenin hesabı isteyen eklentiye gelir: önce sitenin kendi hesapları, sonra bağlılar kendi siteleriyle', async () => {
      const { gateway } = await steamKasasi();
      const istek = { type: 'site-hesaplari', url: 'https://steamcommunity.com/login', bagli: true } as const;
      expect(isExtensionRequest(istek)).toBe(true);
      expect(isExtensionRequest({ ...istek, bagli: 'evet' })).toBe(false);

      const { result } = await gateway(istek);
      expect((result as Array<{ title: string; linkedSite?: string }>).map(({ title, linkedSite }) => [title, linkedSite])).toEqual([
        ['Topluluk', undefined],
        ['Steam', 'steampowered.com'],
      ]);
      expect(JSON.stringify(result)).not.toContain('parola');
    });

    it('önceki sürüm eklenti (bagli istemez) yalnız sitenin kendi hesaplarını alır: bağlı hesap etiketsiz görünmesin', async () => {
      const { gateway } = await steamKasasi();
      const { result } = await gateway({ type: 'site-hesaplari', url: 'https://steamcommunity.com/login' });
      expect((result as Array<{ title: string }>).map((hesap) => hesap.title)).toEqual(['Topluluk']);
    });

    it('tek yönlü bağ: eski sitenin hesabı yenide gelir, tersi gelmez; bağlı olmayan site gelmez', async () => {
      const { app, gateway } = await steamKasasi();
      await app.saveRecord(kayit('Discord', 'yeni', 'yeni-parola', 'discord.com'));
      const basliklar = async (url: string) =>
        ((await gateway({ type: 'site-hesaplari', url, bagli: true })).result as Array<{ title: string }>).map((hesap) => hesap.title);
      expect(await basliklar('https://discord.com/login')).toEqual(['Discord', 'Discord eski']);
      expect(await basliklar('https://discordapp.com/login')).toEqual(['Discord eski']);
      expect(await basliklar('https://github.com/login')).toEqual(['GitHub', 'GitHub iş']);
    });

    it('simge: sitenin kendi hesaplarında bir kez, bağlı hesapta kendi sitesinin simgesi; http kuralı bağlı hesapta da geçerli', async () => {
      const { app, gateway } = await steamKasasi();
      await app.saveIcons({ 'steamcommunity.com': { icon: 'data:image/png;base64,QUFB', checkedAt: 1 }, 'steampowered.com': { icon: 'data:image/png;base64,QkJC', checkedAt: 1 } });
      const { result } = await gateway({ type: 'site-hesaplari', url: 'https://steamcommunity.com', bagli: true });
      expect((result as Array<{ icon?: string }>).map((hesap) => hesap.icon)).toEqual(['data:image/png;base64,QUFB', 'data:image/png;base64,QkJC']);

      const { result: http } = await gateway({ type: 'site-hesaplari', url: 'http://steamcommunity.com', bagli: true, simgesiz: true });
      expect((http as Array<{ title: string; unsecured?: boolean }>).map((hesap) => [hesap.title, hesap.unsecured])).toEqual([
        ['Topluluk', true],
        ['Steam', true],
      ]);
    });

    it('Mac uzantısının listesi: bağlı hesap uyanlardandır ve bağlı diye işaretlidir', async () => {
      const { gateway } = await steamKasasi();
      const { result } = await gateway({ type: 'hesaplar', urls: ['https://steamcommunity.com'] });
      const hesaplar = result as Array<{ title: string; matched?: true; linked?: true }>;
      expect(hesaplar.find((hesap) => hesap.title === 'Topluluk')).toMatchObject({ matched: true });
      expect(hesaplar.find((hesap) => hesap.title === 'Topluluk')).not.toHaveProperty('linked');
      expect(hesaplar.find((hesap) => hesap.title === 'Steam')).toMatchObject({ matched: true, linked: true, site: 'steampowered.com' });
      expect(hesaplar.find((hesap) => hesap.title === 'GitHub')).not.toHaveProperty('matched');
    });

    it('Apple yalnız alt alanı yazdıysa (verify.salesforce.com) bağ sitenin geri kalanına genişlemez: başka kiracıya gelmez', async () => {
      const { app, gateway } = await acikKasa();
      await app.saveRecord(kayit('Heroku', 'gelistirici', 'heroku-parola', 'https://dashboard.heroku.com/'));
      const basliklar = async (url: string) =>
        ((await gateway({ type: 'site-hesaplari', url, bagli: true })).result as Array<{ title: string }>).map((hesap) => hesap.title);
      expect(await basliklar('https://verify.salesforce.com/')).toEqual(['Heroku']);
      expect(await basliklar('https://evilcorp.my.salesforce.com/')).toEqual([]);
      expect(await basliklar('https://login.salesforce.com/')).toEqual([]);

      const liste = async (url: string) =>
        ((await gateway({ type: 'hesaplar', urls: [url] })).result as Array<{ title: string; matched?: true }>).find((hesap) => hesap.title === 'Heroku');
      expect(await liste('https://verify.salesforce.com/')).toMatchObject({ matched: true, linked: true });
      expect(await liste('https://evilcorp.my.salesforce.com/')).not.toHaveProperty('matched');

      const karar = async (url: string) =>
        (await gateway({ type: 'kaydetme-karari', login: { url, kind: 'giris', username: 'gelistirici', password: 'heroku-parola', trusted: true } })).result;
      expect(await karar('https://verify.salesforce.com/')).toEqual({ state: 'yok' });
      expect(await karar('https://evilcorp.my.salesforce.com/')).toEqual({ state: 'yeni' });
    });

    it('kaydetme: bağlı sitedeki aynı kullanıcı adı ve parola sorulmaz; başka parola bağlı kaydı güncellemez, yeni kayıt önerilir', async () => {
      const { gateway } = await steamKasasi();
      const karar = async (username: string, password: string) =>
        (await gateway({ type: 'kaydetme-karari', login: { url: 'https://steamcommunity.com/login', kind: 'giris', username, password, trusted: true } })).result;
      // steampowered.com'un hesabıyla steamcommunity.com'da giriş: zaten kayıtlı
      expect(await karar('oyuncu', 'steam-parola')).toEqual({ state: 'yok' });
      // Kaydın sitesi değişmez, bağlı sitenin kaydı güncellenmez: sayfanın sitesine yeni kayıt
      expect(await karar('oyuncu', 'baska-parola')).toEqual({ state: 'yeni' });
    });
  });

  it('github.io gibi herkesin alt alan adı aldığı alanlarda her alt alan ayrı site sayılmalı', async () => {
    const { app, gateway } = await acikKasa();
    await app.saveRecord(kayit('Deniz blog', 'deniz', 'blog-parola', 'https://deniz.github.io/yonetim'));
    await app.saveRecord(kayit('Ali blog', 'ali', 'ali-parola', 'ali.github.io'));

    const { result } = await gateway({ type: 'site-hesaplari', url: 'https://deniz.github.io/' });
    expect((result as Array<{ username: string }>).map((account) => account.username)).toEqual(['deniz']);
  });

  it('önerileri yenile (Mac otomatik doldurma uzantısı): kasa kilitliyken de kabul edilmeli; liste açılınca ancak eskiyse, ayar ekranında her zaman', async () => {
    const { app } = await acikKasa();
    const istenen: Array<{ ifStale?: boolean } | undefined> = [];
    const gateway = createExtensionGateway(app, { refreshAutofill: (options) => istenen.push(options) });

    expect(await gateway({ type: 'oneriler-tazele' })).toEqual({ result: true });
    expect(await gateway({ type: 'oneriler-tazele', ifStale: true })).toEqual({ result: true });
    app.lock();
    expect(await gateway({ type: 'oneriler-tazele' })).toEqual({ result: true });
    expect(istenen).toEqual([{ ifStale: false }, { ifStale: true }, { ifStale: false }]);
  });

  it('hesaplar sayfanın kökenleriyle sorulunca siteye uyanlar işaretlenmeli, simge gitmemeli (inceleme bulgusu O6)', async () => {
    const { app, gateway } = await acikKasa();
    await app.saveRecord(kayit('Blog', 'deniz', 'b-parola', 'https://deniz.github.io'));
    await app.saveIcons({ 'github.com': { icon: 'data:image/png;base64,QUFB', checkedAt: 1 } });
    const isaretli = async (urls?: string[]) => {
      const { result } = await gateway({ type: 'hesaplar', ...(urls && { urls }) });
      const hesaplar = result as Array<{ title: string; matched?: true }>;
      expect(hesaplar).toHaveLength(4);
      expect(JSON.stringify(result)).not.toContain('data:image');
      return hesaplar.filter((hesap) => hesap.matched).map((hesap) => hesap.title).sort();
    };

    // Chrome eklentisiyle aynı eşleştirme: kayıt edilebilir alan adı
    expect(await isaretli(['https://gist.github.com'])).toEqual(['GitHub', 'GitHub iş']);
    // Uygulamalar birden çok alan adı bildirebilir
    expect(await isaretli(['https://github.com', 'https://mail.google.com'])).toEqual(['GitHub', 'GitHub iş', 'Gmail']);
    // Ortak alanlarda (github.io) her alt alan ayrı site
    expect(await isaretli(['https://deniz.github.io'])).toEqual(['Blog']);
    expect(await isaretli(['https://kotu.github.io'])).toEqual([]);
    // Web adresi olmayan kimlik: site eşleşmesi yok, liste yine gelir
    expect(await isaretli([''])).toEqual([]);
    expect(await isaretli()).toEqual([]);
  });

  it('arama ve kimlik bilgisi: parola sadece istenen hesap için verilmeli', async () => {
    const { gateway } = await acikKasa();
    const { result } = await gateway({ type: 'ara', query: 'gmail' });
    const [gmail] = result as Array<{ id: string; title: string }>;
    expect(gmail.title).toBe('Gmail');

    expect(await gateway({ type: 'kimlik-bilgisi', accountId: gmail.id })).toEqual({
      result: { username: 'deniz@gmail.com', password: 'gm-parola' },
    });
    expect(await gateway({ type: 'kimlik-bilgisi', accountId: 'yok' })).toEqual({ error: 'Kayıt bulunamadı.', key: 'Kayıt bulunamadı.' });
  });

  it('kopyalama masaüstünde: parola ve kod eklentiye gelmez, panoya gizli ve süreli yazılır (inceleme bulgusu H6)', async () => {
    const { app, clipboard, gateway } = await acikKasa();
    const gmail = app.getState().records.find((record) => record.metadata.serviceName === 'Gmail') as { id: string };
    const parola = await gateway({ type: 'kopyala', accountId: gmail.id, field: 'parola' });
    expect(parola).toEqual({ result: true });
    expect(JSON.stringify(parola)).not.toContain('gm-parola');
    expect(clipboard.value).toBe('gm-parola');
    expect(clipboard.options).toMatchObject({ localOnly: true });

    const kodlu = await app.saveRecord({
      data: { kullaniciAdi: 'deniz', parola: 's', otp: 'otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=GitHub' },
      metadata: { serviceName: 'GitHub 2FA', url: 'github.com' },
    });
    expect(await gateway({ type: 'kopyala', accountId: kodlu, field: 'kod' })).toEqual({ result: true });
    expect(clipboard.value).toMatch(/^\d{6}$/);
    expect(await gateway({ type: 'kopyala', accountId: gmail.id, field: 'kod' })).toMatchObject({ error: 'Bu hesapta doğrulama kodu yok.' });
    expect(await gateway({ type: 'kopyala', accountId: 'yok', field: 'parola' })).toMatchObject({ error: 'Kayıt bulunamadı.' });

    // Kilitliyken kayıttan kopyalanmaz; üretip kopyalamak kasaya dokunmaz, olur
    app.lock();
    expect(await gateway({ type: 'kopyala', accountId: gmail.id, field: 'parola' })).toMatchObject({ code: 'kilitli' });
    expect(await gateway({ type: 'uret-kopyala' })).toEqual({ result: true });
    expect(clipboard.value).toHaveLength(20);
    expect(clipboard.options).toMatchObject({ localOnly: true });
  });

  it('kasa kilitliyken hesap ve parola verilmemeli', async () => {
    const { app, gateway } = await acikKasa();
    const [kayitId] = app.getState().records.map((record) => record.id);
    app.lock();

    // Kodlu: eklenti kilitli kasayı ayrıca durum sormadan tanır (inceleme bulgusu C11)
    expect(await gateway({ type: 'site-hesaplari', url: 'https://github.com' })).toEqual({ error: 'Kasa kilitli.', key: 'Kasa kilitli.', code: 'kilitli' });
    expect(await gateway({ type: 'kimlik-bilgisi', accountId: kayitId })).toEqual({ error: 'Kasa kilitli.', key: 'Kasa kilitli.', code: 'kilitli' });
  });

  it('eklentiden kilit açma kasayı açmalı; doğrulama reddedilirse kasa kilitli kalmalı', async () => {
    const { app, secrets, gateway } = await acikKasa();
    expect(await gateway({ type: 'kilit-ac' })).toEqual({ result: true });

    app.lock();
    secrets.deny = true;
    expect(await gateway({ type: 'kilit-ac' })).toEqual({ error: 'Kimlik doğrulanamadı.', key: 'Kimlik doğrulanamadı.' });
    expect(app.getState().phase).toBe('locked');

    secrets.deny = false;
    expect(await gateway({ type: 'kilit-ac' })).toEqual({ result: true });
    expect(app.getState().phase).toBe('unlocked');
    expect(app.getState().records.length).toBeGreaterThan(0);
  });

  it('kilit açılırken sistemin teknik hatası eklentiye gitmemeli: Türkçe ileti, ayrıntı günlükte (inceleme bulgusu A7)', async () => {
    const gunluk = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { app, secrets, gateway } = await acikKasa();
    app.lock();
    const technical = new Error('The operation couldn’t be completed. (OSStatus error -25293.)');
    secrets.failure = technical;
    expect(await gateway({ type: 'kilit-ac' })).toEqual({ error: 'Kasa açılamadı.', key: 'Kasa açılamadı.' });
    expect(gunluk).toHaveBeenCalledWith(technical);
    gunluk.mockRestore();
  });

  it('kilitle isteği kasayı kilitlemeli', async () => {
    const { app, gateway } = await acikKasa();
    await gateway({ type: 'kilitle' });
    expect(app.getState().phase).toBe('locked');
  });

  it('eklentiden yeni kayıt eklenebilmeli ve kasada görünmeli', async () => {
    const { app, gateway } = await acikKasa();
    const yeni = { serviceName: 'Figma', url: 'https://www.figma.com/login', username: 'deniz@figma.com', password: 'fg-parola' };

    const { result } = await gateway({ type: 'kaydet', record: yeni });
    const id = (result as { id: string }).id;

    expect(await gateway({ type: 'kayit-getir', accountId: id })).toEqual({ result: yeni });
    expect(app.getState().records.map((record) => record.metadata.serviceName)).toContain('Figma');
  });

  it('güncellemede eklentinin göstermediği alanlar (doğrulama kodu, uygulama bağlantısı) korunmalı', async () => {
    const { app, gateway } = await acikKasa();
    const id = await app.saveRecord({
      data: { kullaniciAdi: 'deniz', parola: 'eski', otp: 'otpauth://totp/Slack:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Slack' },
      metadata: { serviceName: 'Slack', url: 'slack.com', android: 'com.Slack' },
    });

    await gateway({ type: 'kaydet', accountId: id, record: { serviceName: 'Slack', url: 'slack.com', username: 'deniz-yeni', password: 'yeni' } });

    const kayit = await app.revealRecord(id);
    expect(kayit.data).toEqual({ kullaniciAdi: 'deniz-yeni', parola: 'yeni', otp: 'otpauth://totp/Slack:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Slack' });
    expect(kayit.metadata.android).toBe('com.Slack');
  });

  it('doğrulama kodu olan kayıt eklentiden parolasız düzenlenebilmeli; anahtar eklentiye gitmemeli (inceleme bulgusu A10)', async () => {
    const { app, gateway } = await acikKasa();
    const otp = 'otpauth://totp/AWS:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=AWS';
    const id = await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: '', otp }, metadata: { serviceName: 'AWS', url: 'aws.amazon.com' } });

    // Eklenti gizli alanın kendisini değil, olduğunu öğrenir: parola boş kalabilir
    const getir = await gateway({ type: 'kayit-getir', accountId: id });
    expect(getir).toEqual({ result: { serviceName: 'AWS', url: 'aws.amazon.com', username: 'deniz', password: '', otherSecret: true } });
    expect(JSON.stringify(getir)).not.toContain('JBSWY3DP');

    const kaydet = await gateway({ type: 'kaydet', accountId: id, record: { serviceName: 'AWS Konsol', url: 'aws.amazon.com', username: 'deniz', password: '' } });
    expect(kaydet).toEqual({ result: { id } });
    const kayit = await app.revealRecord(id);
    expect(kayit.metadata.serviceName).toBe('AWS Konsol');
    expect(kayit.data.otp).toBe(otp);
  });

  it('eklenti var olmayan kimlikle kayıt oluşturamamalı; eksik kayıt reddedilmeli', async () => {
    const { app, gateway } = await acikKasa();
    const once = app.getState().records.length;
    const kayit = { serviceName: 'X', url: '', username: 'x', password: 'x' };

    expect(await gateway({ type: 'kaydet', accountId: 'uydurma-kimlik', record: kayit })).toEqual({ error: 'Kayıt bulunamadı.', key: 'Kayıt bulunamadı.' });
    expect(await gateway({ type: 'kaydet', record: { ...kayit, password: '' } })).toEqual({
      error: 'Site adı ya da adresi ve parola gerekli.',
      key: 'Site adı ya da adresi ve parola gerekli.',
    });
    expect(await gateway({ type: 'kaydet', record: { ...kayit, serviceName: ' ' } })).toEqual({
      error: 'Site adı ya da adresi ve parola gerekli.',
      key: 'Site adı ya da adresi ve parola gerekli.',
    });
    expect(app.getState().records).toHaveLength(once);
  });

  it('eklentiden kayıt silinebilmeli; kilitliyken değişiklik yapılamamalı', async () => {
    const { app, gateway } = await acikKasa();
    const [ilk] = app.getState().records;

    expect(await gateway({ type: 'sil', accountId: ilk.id })).toEqual({ result: true });
    expect(app.getState().records.find((record) => record.id === ilk.id)).toBeUndefined();
    expect(await gateway({ type: 'sil', accountId: ilk.id })).toEqual({ error: 'Kayıt bulunamadı.', key: 'Kayıt bulunamadı.' });

    app.lock();
    expect(await gateway({ type: 'kaydet', record: { serviceName: 'Y', url: '', username: 'y', password: 'y' } })).toEqual({
      error: 'Kasa kilitli.',
      key: 'Kasa kilitli.',
      code: 'kilitli',
    });
  });

  describe('kaydetme önerisi (inceleme bulgusu H16)', () => {
    const giris = (username: string, password: string, extra: Partial<CapturedCredentials> = {}): CapturedCredentials => ({
      url: 'https://github.com',
      kind: 'giris',
      username,
      password,
      ...extra,
    });
    const idOf = (app: VaultApp, title: string) => app.getState().records.find((record) => record.metadata.serviceName === title)?.id as string;

    it('karar için yalnız sitenin aynı kullanıcılı kayıtları çözülür; değiştirmede kullanıcı adı yoksa sitenin kayıtları', async () => {
      const { app, gateway } = await acikKasa();
      const reveal = vi.spyOn(app, 'revealRecords');

      await gateway({ type: 'kaydetme-karari', login: giris('deniz@ornek.com', 'yeni-parola', { trusted: true }) });
      expect(reveal).toHaveBeenLastCalledWith([idOf(app, 'GitHub')]);
      await gateway({ type: 'kaydetme-karari', login: { ...giris('', 'yeni'), kind: 'degistir', currentPassword: 'gh-parola' } });
      expect(new Set(reveal.mock.lastCall?.[0])).toEqual(new Set([idOf(app, 'GitHub'), idOf(app, 'GitHub iş')]));
      await gateway({ type: 'kaydetme-karari', login: giris('yeni@ornek.com', 'x') });
      expect(reveal).toHaveBeenCalledTimes(2);
    });

    it('karar masaüstünde: kasadaki parola eklentiye gitmez, öneri otomatik kilidi ertelemez', async () => {
      const { app, gateway } = await acikKasa();
      const touch = vi.spyOn(app, 'touch');
      const karar = async (login: CapturedCredentials) => (await gateway({ type: 'kaydetme-karari', login })).result;
      const github = idOf(app, 'GitHub');

      // Aynı kullanıcı adı ve parola: sorulmaz (büyük küçük harf ve boşluk fark etmez)
      expect(await karar(giris(' Deniz@ornek.com', 'gh-parola', { trusted: true }))).toEqual({ state: 'yok' });
      // Parolası farklı: kullanıcı adını kullanıcı yazdıysa ya da eklenti doldurduysa güncelleme
      expect(await karar(giris('deniz@ornek.com', 'yeni-parola', { trusted: true }))).toEqual({
        state: 'guncelle',
        accountId: github,
        title: 'GitHub',
        username: 'deniz@ornek.com',
      });
      // Kullanıcı adını sayfa yazdıysa var olan kayıt seçilmez: yeni kayıt, o kayıt değişmez
      expect(await karar(giris('deniz@ornek.com', 'yeni-parola'))).toEqual({ state: 'yeni', existing: true });
      expect(await karar(giris('yeni@ornek.com', 'yeni-parola', { trusted: true }))).toEqual({ state: 'yeni' });
      // Başka sitenin kaydı aday değil; alt alan adı aynı sitedir
      expect(await karar(giris('deniz@gmail.com', 'gm-parola', { trusted: true }))).toEqual({ state: 'yeni' });
      expect(await karar({ ...giris('deniz-is@ornek.com', 'gh-is-parola'), url: 'https://gist.github.com' })).toEqual({ state: 'yok' });
      // Üyelik formu da kullanıcı adıyla karar verir
      expect(await karar(giris('deniz@ornek.com', 'yeni-parola', { kind: 'kayit', trusted: true }))).toMatchObject({ state: 'guncelle', accountId: github });

      const replies = [
        await gateway({ type: 'kaydetme-karari', login: giris('deniz@ornek.com', 'yeni-parola', { trusted: true }) }),
        await gateway({ type: 'kaydetme-karari', login: giris('deniz-is@ornek.com', 'x') }),
      ];
      for (const gizli of ['gh-parola', 'gh-is-parola', 'gm-parola']) expect(JSON.stringify(replies)).not.toContain(gizli);
      expect(touch).not.toHaveBeenCalled();

      app.lock();
      expect(await gateway({ type: 'kaydetme-karari', login: giris('deniz@ornek.com', 'x') })).toMatchObject({ code: 'kilitli' });
    });

    it('parola değiştirmede kaydı mevcut parola seçer: kullanıcının yazdığı ya da eklentinin doldurduğu; kullanıcı adı varsa yalnız onun kayıtları', async () => {
      const { app, gateway } = await acikKasa();
      const karar = async (login: CapturedCredentials) => (await gateway({ type: 'kaydetme-karari', login })).result;
      const degistir = (username: string, currentPassword: string, extra: Partial<CapturedCredentials> = {}) =>
        giris(username, 'yepyeni', { kind: 'degistir', currentPassword, ...extra });

      expect(await karar(degistir('', 'gh-is-parola', { trusted: true }))).toMatchObject({ state: 'guncelle', accountId: idOf(app, 'GitHub iş') });
      // Mevcut parolayı sayfa yazdıysa güncellenmez; kullanıcı adı yoksa önerilecek bir şey yok
      expect(await karar(degistir('', 'gh-is-parola'))).toEqual({ state: 'yok' });
      expect(await karar(degistir('deniz-is@ornek.com', 'gh-is-parola'))).toEqual({ state: 'yeni', existing: true });
      // Kullanıcı adı varsa yalnız onun kaydı: başka hesabın parolası tutsa da
      expect(await karar(degistir('deniz@ornek.com', 'gh-is-parola', { trusted: true }))).toEqual({ state: 'yeni', existing: true });
      expect(await karar(degistir('', 'bilinmeyen', { trusted: true }))).toEqual({ state: 'yok' });
      // Yeni parola zaten kayıtlıysa (başka cihazda güncellendi) sorulmaz
      expect(await karar(giris('', 'gh-parola', { kind: 'degistir', currentPassword: 'eski', trusted: true }))).toEqual({ state: 'yok' });
    });

    it('"Güncelle": karar yeniden verilir; yalnız parola değişir, diğer alanlar korunur, birkaç dakika geri alınabilir', async () => {
      const { app, gateway } = await acikKasa();
      const otp = 'otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=GitHub';
      const id = await app.saveRecord({
        data: { kullaniciAdi: 'deniz', parola: 'eski-parola', otp },
        metadata: { serviceName: 'GitHub kod', url: 'https://github.com/login', android: 'com.github.android' },
      });
      const touch = vi.spyOn(app, 'touch');
      const payload = () => app.revealRecord(id);

      const reply = await gateway({ type: 'parola-guncelle', accountId: id, login: giris('deniz', 'yeni-parola', { trusted: true }) });
      expect(reply).toEqual({ result: { updated: true, id, undoMs: UNDO_WINDOW_MS } });
      expect(JSON.stringify(reply)).not.toContain('eski-parola');
      expect((await payload()).data).toEqual({ kullaniciAdi: 'deniz', parola: 'yeni-parola', otp });
      expect((await payload()).metadata).toMatchObject({ serviceName: 'GitHub kod', url: 'https://github.com/login', android: 'com.github.android' });
      expect(touch).toHaveBeenCalledTimes(1);

      // Geri al: önceki parola masaüstünün belleğinden; bir kez
      expect(await gateway({ type: 'geri-al', accountId: id })).toEqual({ result: 'undone' });
      expect((await payload()).data.parola).toBe('eski-parola');
      expect(await gateway({ type: 'geri-al', accountId: id })).toEqual({ result: 'expired' });
      expect(touch).toHaveBeenCalledTimes(3);
    });

    it('"Güncelle" eklentinin dediğine güvenmez: karar o kaydın güncellenmesi değilse bir şey yazılmaz', async () => {
      const { app, gateway } = await acikKasa();
      const github = idOf(app, 'GitHub');
      const gmail = idOf(app, 'Gmail');
      const tamlar = async () => JSON.stringify(await Promise.all(app.getState().records.map((record) => app.revealRecord(record.id))));
      const once = await tamlar();
      const attempts: Array<[string, CapturedCredentials]> = [
        // Başka sitenin kaydı
        [gmail, giris('deniz@ornek.com', 'yeni-parola', { trusted: true })],
        // Kullanıcı adını sayfa yazdı
        [github, giris('deniz@ornek.com', 'yeni-parola')],
        // Parola zaten aynı
        [github, giris('deniz@ornek.com', 'gh-parola', { trusted: true })],
        // Başka kullanıcının kaydı
        [github, giris('deniz-is@ornek.com', 'yeni-parola', { trusted: true })],
        ['yok', giris('deniz@ornek.com', 'yeni-parola', { trusted: true })],
      ];
      for (const [accountId, login] of attempts) {
        expect(await gateway({ type: 'parola-guncelle', accountId, login })).toEqual({ result: { updated: false } });
      }
      expect(await tamlar()).toBe(once);
      expect(app.canUndoUpdate(github)).toBe(false);
    });

    it('"Geri al": kayıt bu arada değiştiyse sonraki değişiklik ezilmez; kilitliyken kilitli', async () => {
      const { app, gateway } = await acikKasa();
      const github = idOf(app, 'GitHub');
      await gateway({ type: 'parola-guncelle', accountId: github, login: giris('deniz@ornek.com', 'yeni-parola', { trusted: true }) });
      await gateway({
        type: 'kaydet',
        accountId: github,
        record: { serviceName: 'GitHub', url: 'https://github.com', username: 'deniz@ornek.com', password: 'elle-3' },
      });
      expect(await gateway({ type: 'geri-al', accountId: github })).toEqual({ result: 'changed' });
      expect((await app.revealRecord(github)).data.parola).toBe('elle-3');

      await gateway({ type: 'parola-guncelle', accountId: github, login: giris('deniz@ornek.com', 'yeni-4', { trusted: true }) });
      app.lock();
      expect(await gateway({ type: 'geri-al', accountId: github })).toMatchObject({ code: 'kilitli' });
    });
  });

  it('geçersiz istekler sözleşme kontrolünden geçmemeli', () => {
    expect(isExtensionRequest({ type: 'kaydet', record: { serviceName: 'a', url: '', username: '', password: 'p' } })).toBe(true);
    expect(isExtensionRequest({ type: 'kaydet', record: { serviceName: 'a' } })).toBe(false);
    expect(isExtensionRequest({ type: 'sil' })).toBe(false);
    expect(isExtensionRequest({ type: 'durum' })).toBe(true);
    expect(isExtensionRequest({ type: 'oneriler-tazele' })).toBe(true);
    expect(isExtensionRequest({ type: 'oneriler-tazele', ifStale: true })).toBe(true);
    expect(isExtensionRequest({ type: 'oneriler-tazele', ifStale: 'evet' })).toBe(false);
    expect(isExtensionRequest({ type: 'hesaplar', urls: ['https://github.com', ''] })).toBe(true);
    expect(isExtensionRequest({ type: 'hesaplar', urls: 'https://github.com' })).toBe(false);
    expect(isExtensionRequest({ type: 'hesaplar', urls: [1] })).toBe(false);
    expect(isExtensionRequest({ type: 'hesaplar', urls: ['https://a.com'.padEnd(3000, 'a')] })).toBe(false);
    expect(isExtensionRequest({ type: 'hesaplar', urls: Array.from({ length: 16 }, (_, i) => `https://s${i}.com`) })).toBe(true);
    expect(isExtensionRequest({ type: 'hesaplar', urls: Array.from({ length: 17 }, (_, i) => `https://s${i}.com`) })).toBe(false);
    expect(isExtensionRequest({ type: 'kimlik-bilgisi', accountId: 'x' })).toBe(true);
    expect(isExtensionRequest({ type: 'kimlik-bilgisi' })).toBe(false);
    expect(isExtensionRequest({ type: 'ara', query: 'x'.repeat(5000) })).toBe(false);
    expect(isExtensionRequest({ type: 'disaAktar' })).toBe(false);
    expect(isExtensionRequest({ type: 'kopyala', accountId: 'x', field: 'parola' })).toBe(true);
    expect(isExtensionRequest({ type: 'kopyala', accountId: 'x', field: 'kod' })).toBe(true);
    expect(isExtensionRequest({ type: 'kopyala', accountId: 'x', field: 'kullanici' })).toBe(false);
    expect(isExtensionRequest({ type: 'kopyala', field: 'parola' })).toBe(false);
    expect(isExtensionRequest({ type: 'uret-kopyala' })).toBe(true);
    const login = { url: 'https://github.com', kind: 'giris', username: 'deniz', password: 'p' };
    expect(isExtensionRequest({ type: 'kaydetme-karari', login })).toBe(true);
    expect(isExtensionRequest({ type: 'kaydetme-karari', login: { ...login, trusted: true } })).toBe(true);
    expect(isExtensionRequest({ type: 'kaydetme-karari', login: { ...login, trusted: false } })).toBe(false);
    expect(isExtensionRequest({ type: 'kaydetme-karari', login: { ...login, password: '' } })).toBe(false);
    expect(isExtensionRequest({ type: 'kaydetme-karari', login: { ...login, kind: 'kullanici-adi' } })).toBe(false);
    expect(isExtensionRequest({ type: 'kaydetme-karari', login: { ...login, currentPassword: 'eski' } })).toBe(false);
    expect(isExtensionRequest({ type: 'kaydetme-karari', login: { ...login, kind: 'degistir' } })).toBe(false);
    expect(isExtensionRequest({ type: 'kaydetme-karari', login: { ...login, kind: 'degistir', currentPassword: 'eski' } })).toBe(true);
    expect(isExtensionRequest({ type: 'kaydetme-karari', login: { ...login, url: 'x'.repeat(3000) } })).toBe(false);
    expect(isExtensionRequest({ type: 'kaydetme-karari' })).toBe(false);
    expect(isExtensionRequest({ type: 'parola-guncelle', accountId: 'x', login })).toBe(true);
    expect(isExtensionRequest({ type: 'parola-guncelle', login })).toBe(false);
    expect(isExtensionRequest({ type: 'geri-al', accountId: 'x' })).toBe(true);
    expect(isExtensionRequest({ type: 'geri-al' })).toBe(false);
    expect(isExtensionRequest(null)).toBe(false);
  });
});
