// @vitest-environment node
import { chmodSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { connect, Socket } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserError } from '../../core/errors';
import { setLanguage } from '../../i18n/locale';
import { errorReply, localizeReply } from '../../services/desktopLink/protocol';
import { AutofillBridge, socketDescriptor } from '../../../desktop/src/mac/autofillBridge';
import { APPROVAL_COOLDOWN_MS, DEVELOPMENT_EXTENSION_ORIGIN, ExtensionBridge, extensionOrigins, extensionSocketPath, STORE_EXTENSION_ORIGIN } from '../../../desktop/src/extensionBridge';
import { ExtensionClients } from '../../../desktop/src/extensionClients';
import { UnpairedExtensionMark } from '../../../desktop/src/unpairedExtension';
import { encodeFrame, readFrame } from '../../../desktop/src/framing';
import type { ExtensionRequest } from '../../services/desktopLink/protocol';

const temizlik: Array<() => void> = [];

afterEach(() => {
  temizlik.splice(0).forEach((temizle) => temizle());
});

function klasor(): string {
  const yol = mkdtempSync(path.join(os.tmpdir(), 'ck-'));
  temizlik.push(() => rmSync(yol, { recursive: true, force: true }));
  return yol;
}

/** Köprü programı ve uzantı gibi: bağlan, tek mesaj gönder, cevabı oku. */
function sor(soket: string, mesaj: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const baglanti: Socket = connect(soket, () => baglanti.write(encodeFrame(mesaj)));
    readFrame(baglanti).then(resolve, reject).finally(() => baglanti.destroy());
  });
}

/**
 * Bağlanan süreç bizim uzantımız mı: gerçekte yerel modül imzaya bakar, burada karar verilir. Dizi verilirse her denetim
 * sıradaki kararı alır (son karar tekrarlanır): bağlanan süreç bağlantı sürerken değişmiş gibi.
 */
async function uzantiSoketi(uzantimiz: boolean | boolean[] = true, hata?: unknown) {
  const sorulan: ExtensionRequest[] = [];
  const dogrulanan: Array<number | undefined> = [];
  const soket = path.join(klasor(), 'doldurma.sock');
  const kopru = new AutofillBridge(soket, {
    answer: async (request) => {
      sorulan.push(request);
      if (hata) throw hata;
      return { result: request.type };
    },
    verifyPeer: async (baglanti) => {
      dogrulanan.push(socketDescriptor(baglanti));
      if (!Array.isArray(uzantimiz)) return uzantimiz;
      return uzantimiz[Math.min(dogrulanan.length, uzantimiz.length) - 1];
    },
  });
  await kopru.start();
  temizlik.push(() => kopru.stop());
  return { soket, sorulan, dogrulanan };
}

// Otomatik doldurma uzantısı sadece Mac'te; Unix soketi ve süreç imzası da
const mac = process.platform === 'darwin';

describe('Mac otomatik doldurma uzantısının soketi', () => {
  it.runIf(mac)('izinli istekler açık kasaya sorulmalı; soket sadece bu kullanıcıya açık olmalı', async () => {
    const { soket, sorulan } = await uzantiSoketi();
    const izinli: ExtensionRequest[] = [
      { type: 'durum' },
      { type: 'kilit-ac' },
      { type: 'hesaplar' },
      { type: 'hesaplar', urls: ['https://github.com'] },
      { type: 'kimlik-bilgisi', accountId: 'gh' },
      { type: 'dogrulama-kodu', accountId: 'gh' },
      { type: 'oneriler-tazele' },
      { type: 'oneriler-tazele', ifStale: true },
    ];
    for (const request of izinli) expect(await sor(soket, { request })).toEqual({ result: request.type });
    expect(sorulan).toEqual(izinli);
    expect(statSync(soket).mode & 0o777).toBe(0o600);
  });

  it.runIf(mac)('bağlanan süreç bizim uzantımız değilse istek okunmamalı, kasaya sorulmamalı, cevap verilmemeli', async () => {
    const { soket, sorulan, dogrulanan } = await uzantiSoketi(false);

    // Bağlantı cevapsız kapanır (zamanlamaya göre yazarken ya da okurken)
    await expect(sor(soket, { request: { type: 'kimlik-bilgisi', accountId: 'gh' } })).rejects.toThrow();
    expect(sorulan).toEqual([]);
    // İmza denetimi karşı ucu bağlantının dosya numarasıyla bulur
    expect(dogrulanan).toEqual([expect.any(Number)]);
  });

  it.runIf(mac)('imza denetimi istek okununca ve cevaptan önce yinelenmeli: bağlanan süreç bu arada değiştiyse kasaya sorulmamalı ya da cevap gitmemeli (inceleme bulgusu G5)', async () => {
    const istek = { type: 'kimlik-bilgisi', accountId: 'gh' } as const;
    // Bağlanırken uzantımız, istek okununca değil (bağlantıyı başka bir sürece devredip kapandı ya da exec etti)
    const okununca = await uzantiSoketi([true, false]);
    await expect(sor(okununca.soket, { request: istek })).rejects.toThrow();
    expect(okununca.sorulan).toEqual([]);
    expect(okununca.dogrulanan).toHaveLength(2);

    // İstek okunurken uzantımız, cevaptan önce değil: kasaya sorulur ama parola gitmez
    const cevaptan = await uzantiSoketi([true, true, false]);
    await expect(sor(cevaptan.soket, { request: istek })).rejects.toThrow();
    expect(cevaptan.sorulan).toEqual([istek]);
    expect(cevaptan.dogrulanan).toHaveLength(3);
    // Üç denetim de aynı bağlantının dosya numarasıyla
    expect(new Set(cevaptan.dogrulanan).size).toBe(1);

    // Uzantı baştan sona aynı: üç denetim, cevap gider
    const surekli = await uzantiSoketi(true);
    expect(await sor(surekli.soket, { request: istek })).toEqual({ result: 'kimlik-bilgisi' });
    expect(surekli.dogrulanan).toHaveLength(3);
  });

  it.runIf(mac)('kayıt yazan, silen, kilitleyen ve eşleştiren istekler ile bozuk mesajlar reddedilmeli; kasaya hiç sorulmamalı', async () => {
    const { soket, sorulan } = await uzantiSoketi();
    const yasak: unknown[] = [
      { request: { type: 'kaydet', record: { serviceName: 'x', url: '', username: 'u', password: 'p' } } },
      { request: { type: 'sil', accountId: 'gh' } },
      { request: { type: 'kilitle' } },
      { request: { type: 'eslestir' } },
      { request: { type: 'kayit-getir', accountId: 'gh' } },
      { request: { type: 'ara', query: 'git' } },
      // Siteye uyanlar hesap listesinde işaretlenir (inceleme bulgusu O6): uzantının bu isteğe (simgeli cevaba) işi yok
      { request: { type: 'site-hesaplari', url: 'https://github.com/login' } },
      { request: { type: 'bilinmeyen' } },
      { request: { type: 'kimlik-bilgisi' } },
      'bozuk',
    ];
    for (const mesaj of yasak) expect(await sor(soket, mesaj)).toEqual({ error: 'Geçersiz istek.', key: 'Geçersiz istek.', code: 'gecersiz' });
    expect(sorulan).toEqual([]);
  });

  it.runIf(mac)('kasanın kullanıcı iletisi uzantıya gitmeli; teknik ileti gitmemeli, günlükte kalmalı (inceleme bulgusu A7)', async () => {
    const gunluk = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    temizlik.push(() => gunluk.mockRestore());
    const kullanici = await uzantiSoketi(true, new UserError('Kasa cevap vermedi.'));
    expect(await sor(kullanici.soket, { request: { type: 'durum' } })).toEqual({ error: 'Kasa cevap vermedi.', key: 'Kasa cevap vermedi.' });
    const teknik = new Error("Cannot read properties of undefined (reading 'records')");
    const { soket } = await uzantiSoketi(true, teknik);
    expect(await sor(soket, { request: { type: 'durum' } })).toEqual({ error: 'İstek işlenemedi.', key: 'İstek işlenemedi.' });
    expect(gunluk).toHaveBeenCalledWith(teknik);
  });

  it('uzantıya giden ileti uygulamanın dilinde: cevap başka bir dilde kurulmuş olsa da anahtarından yeniden (AGENTS.md 16)', async () => {
    const turkce = errorReply('Kasa kilitli.', { code: 'kilitli' });
    const bilinmeyen = { error: 'Yerel katmanın iletisi', key: 'Yerel katmanın iletisi' };
    setLanguage('en', 'tr-TR');
    temizlik.push(() => setLanguage('tr'));
    expect(turkce).toEqual({ error: 'Kasa kilitli.', key: 'Kasa kilitli.', code: 'kilitli' });
    expect(localizeReply(turkce)).toEqual({ error: 'The vault is locked.', key: 'Kasa kilitli.', code: 'kilitli' });
    expect(errorReply('{device} eklendi', { params: { device: 'Mac' } })).toMatchObject({ error: 'Mac added', params: { device: 'Mac' } });
    // Katalogda olmayan ileti ve hatasız cevap olduğu gibi
    expect(localizeReply(bilinmeyen)).toBe(bilinmeyen);
    expect(localizeReply({ result: 1 })).toEqual({ result: 1 });
  });

  it.runIf(mac)('Mac soketinde kullanıcı iletisi uygulamanın dilinde gider', async () => {
    setLanguage('en', 'tr-TR');
    temizlik.push(() => setLanguage('tr'));
    const { soket } = await uzantiSoketi(true, new UserError('Kasa cevap vermedi.'));
    expect(await sor(soket, { request: { type: 'durum' } })).toMatchObject({ key: 'Kasa cevap vermedi.', error: expect.not.stringMatching(/[çğıöşü]/) });
  });

  it('Chrome köprüsü bütün hesapların listesini ve önerileri yenilemeyi onaylı tarayıcıya bile vermemeli', async () => {
    const yer = klasor();
    const istemciler = new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json'));
    const chrome = { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'Chrome' };
    await istemciler.approve(chrome);
    const sorulan: ExtensionRequest[] = [];
    // Uygulamanın kullandığı yer: macOS ve Linux'ta Unix soketi, Windows'ta named pipe
    const soket = extensionSocketPath(yer);
    const kopru = new ExtensionBridge(soket, istemciler, {
      answer: async (request) => {
        sorulan.push(request);
        return { result: request.type };
      },
      approve: async () => false,
    });
    await kopru.start();
    temizlik.push(() => kopru.stop());

    const origin = STORE_EXTENSION_ORIGIN;
    // Geçersiz istek "masaüstü kapalı"dan ayrı bir koddur: eklenti uygulamanın çalışmadığını söylememeli (C3)
    const gecersiz = { error: 'Geçersiz istek.', key: 'Geçersiz istek.', code: 'gecersiz' };
    expect(await sor(soket, { origin, client: chrome, request: { type: 'hesaplar' } })).toEqual(gecersiz);
    expect(await sor(soket, { origin, client: chrome, request: { type: 'hesaplar', urls: ['https://github.com'] } })).toEqual(gecersiz);
    expect(await sor(soket, { origin, client: chrome, request: { type: 'oneriler-tazele' } })).toEqual(gecersiz);
    expect(await sor(soket, { origin, client: chrome, request: { type: 'oneriler-tazele', ifStale: true } })).toEqual(gecersiz);
    expect(await sor(soket, { origin, client: chrome, request: { type: 'site-hesaplari', url: `https://ornek.com/?${'a'.repeat(3000)}` } })).toEqual(gecersiz);
    expect(await sor(soket, { origin, client: chrome, request: { type: 'bilinmeyen' } })).toEqual(gecersiz);
    expect(await sor(soket, { origin, client: chrome, request: { type: 'durum' } })).toEqual({ result: 'durum' });
    expect(sorulan).toEqual([{ type: 'durum' }]);
  });

  it('Chrome köprüsü: reddedilen eşleştirme onayından sonra bir süre yeni onay penceresi açılmamalı (ikinci inceleme, 6.8)', async () => {
    const yer = klasor();
    const istemciler = new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json'));
    const soket = extensionSocketPath(yer);
    let simdi = 1_000_000;
    let onay = false;
    const sorulan: string[] = [];
    const kopru = new ExtensionBridge(
      soket,
      istemciler,
      {
        answer: async () => ({ result: 'durum' }),
        approve: async (client) => {
          sorulan.push(client.id);
          return onay;
        },
      },
      { now: () => simdi },
    );
    await kopru.start();
    temizlik.push(() => kopru.stop());
    const birinci = '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f';
    const ikinci = '7a2d3c9f-2e3b-4d4c-8f5a-6b7c8d9e0f1a';
    const eslestir = (id: string) =>
      sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: { id, key: 'b'.repeat(43), name: 'Chrome' }, request: { type: 'eslestir' } });

    expect(await eslestir(birinci)).toMatchObject({ key: 'Bağlantı reddedildi.', code: 'reddedildi' });
    // Başka bir istemci de olsa pencere açılmaz: art arda açılan pencereler kullanıcıyı onaylamaya itmesin
    simdi += 10_000;
    expect(await eslestir(ikinci)).toMatchObject({ key: 'Bağlantı az önce reddedildi; biraz sonra yeniden dene.', code: 'reddedildi' });
    expect(sorulan).toEqual([birinci]);

    // Süre dolunca yeniden sorulur
    simdi += APPROVAL_COOLDOWN_MS;
    onay = true;
    expect(await eslestir(ikinci)).toEqual({ result: true });
    expect(sorulan).toEqual([birinci, ikinci]);
  });

  it('Chrome köprüsü: arayüz henüz hazır değilse ret sayılmamalı, bekleme süresi başlamamalı (6.6, karşılama sekmesi)', async () => {
    const yer = klasor();
    const istemciler = new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json'));
    const soket = extensionSocketPath(yer);
    const cevaplar: Array<boolean | 'hazir-degil'> = ['hazir-degil', true];
    const kopru = new ExtensionBridge(
      soket,
      istemciler,
      { answer: async () => ({ result: 'durum' }), approve: async () => cevaplar.shift() ?? false },
      { now: () => 1_000_000 },
    );
    await kopru.start();
    temizlik.push(() => kopru.stop());
    const chrome = { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'b'.repeat(43), name: 'Chrome' };
    const eslestir = () => sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: chrome, request: { type: 'eslestir' } });

    // Uygulama açılırken pencere yüklenmedi: kullanıcı bir şey reddetmedi, ayrı kodla cevaplanır
    expect(await eslestir()).toMatchObject({ key: 'Uygulama henüz açılıyor; birazdan yeniden dene.', code: 'hazir-degil' });
    // Hemen yeniden sorulabilir: 30 sn'lik bekleme yalnız reddedilen ya da cevapsız kalan onaydan sonra
    expect(await eslestir()).toEqual({ result: true });
    expect(await istemciler.isApproved(chrome)).toBe(true);
  });

  it('Chrome köprüsü: dağıtılan paket geliştirme eklentisine hizmet vermemeli; geliştirme kurulumu vermeli (inceleme bulgusu H17)', async () => {
    const yer = klasor();
    const istemciler = new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json'));
    const chrome = { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'Chrome' };
    await istemciler.approve(chrome);
    const yanit = { answer: async () => ({ result: 'durum' }), approve: async () => false };
    const reddedildi = { error: 'Bu eklentiye izin verilmiyor.', key: 'Bu eklentiye izin verilmiyor.' };

    // Dağıtım: varsayılan ve bayraksız derleme yalnız mağaza eklentisi
    const soket = extensionSocketPath(yer);
    const dagitim = new ExtensionBridge(soket, istemciler, yanit);
    await dagitim.start();
    expect(await sor(soket, { origin: DEVELOPMENT_EXTENSION_ORIGIN, client: chrome, request: { type: 'durum' } })).toEqual(reddedildi);
    expect(await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: chrome, request: { type: 'durum' } })).toEqual({ result: 'durum' });
    dagitim.stop();

    // Geliştirme çalıştırması ya da CZ_GELISTIRME_EKLENTISI=1 ile derlenen kendi kurulumu: ikisi de
    const gelistirme = new ExtensionBridge(soket, istemciler, yanit, { origins: extensionOrigins(true) });
    await gelistirme.start();
    temizlik.push(() => gelistirme.stop());
    expect(await sor(soket, { origin: DEVELOPMENT_EXTENSION_ORIGIN, client: chrome, request: { type: 'durum' } })).toEqual({ result: 'durum' });
    expect(await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: chrome, request: { type: 'durum' } })).toEqual({ result: 'durum' });
  });

  it('Chrome köprüsü: kasanın kullanıcı iletisi eklentiye gitmeli; teknik ileti gitmemeli, günlükte kalmalı (inceleme bulgusu A7)', async () => {
    const gunluk = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    temizlik.push(() => gunluk.mockRestore());
    const yer = klasor();
    const istemciler = new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json'));
    const chrome = { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'Chrome' };
    await istemciler.approve(chrome);
    const soket = extensionSocketPath(yer);
    let hata: unknown;
    const kopru = new ExtensionBridge(soket, istemciler, {
      answer: async () => {
        throw hata;
      },
      approve: async () => false,
    });
    await kopru.start();
    temizlik.push(() => kopru.stop());
    const iste = () => sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: chrome, request: { type: 'durum' } });

    hata = new UserError('Kasa açık değil.');
    expect(await iste()).toEqual({ error: 'Kasa açık değil.', key: 'Kasa açık değil.' });
    hata = Object.assign(new Error('EPIPE: broken pipe, write'), { code: 'EPIPE' });
    expect(await iste()).toEqual({ error: 'İstek işlenemedi.', key: 'İstek işlenemedi.' });
    expect(gunluk).toHaveBeenCalledWith(hata);
  });
});

describe('Chrome köprüsünün imza denetimi (inceleme bulgusu H23)', () => {
  /**
   * Gerçekte macOS'ta yerel modül bağlananın imzasına bakar (codeSignatures.ts); burada karar verilir. Dizi verilirse her
   * denetim sıradaki kararı alır (son karar tekrarlanır): bağlanan süreç bağlantı sürerken değişmiş gibi.
   */
  async function kopruSoketi(koprumuz: boolean | boolean[]) {
    const yer = klasor();
    const istemciler = new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json'));
    const chrome = { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'Chrome' };
    await istemciler.approve(chrome);
    const sorulan: ExtensionRequest[] = [];
    let denetim = 0;
    const soket = extensionSocketPath(yer);
    const kopru = new ExtensionBridge(soket, istemciler, {
      answer: async (request) => {
        sorulan.push(request);
        return { result: request.type };
      },
      approve: async () => false,
      verifyPeer: async () => {
        denetim++;
        return Array.isArray(koprumuz) ? koprumuz[Math.min(denetim, koprumuz.length) - 1]! : koprumuz;
      },
    });
    await kopru.start();
    temizlik.push(() => kopru.stop());
    const mesaj = { origin: STORE_EXTENSION_ORIGIN, client: chrome, request: { type: 'kimlik-bilgisi', accountId: 'gh' } };
    return { soket, sorulan, mesaj, denetimler: () => denetim };
  }

  it('bağlanan süreç bizim imzalı köprümüz değilse istek okunmamalı, kasaya sorulmamalı, cevap verilmemeli', async () => {
    // Aynı kullanıcının programı sokete doğrudan bağlanır: köken ve onaylı istemci anahtarı doğru olsa da
    const yabanci = await kopruSoketi(false);
    await expect(sor(yabanci.soket, yabanci.mesaj)).rejects.toThrow();
    expect(yabanci.sorulan).toEqual([]);
    expect(yabanci.denetimler()).toBe(1);
  });

  it('imza denetimi istek okununca ve cevaptan önce yinelenmeli: bağlanan süreç bu arada değiştiyse kasaya sorulmamalı ya da cevap gitmemeli', async () => {
    const okununca = await kopruSoketi([true, false]);
    await expect(sor(okununca.soket, okununca.mesaj)).rejects.toThrow();
    expect(okununca.sorulan).toEqual([]);

    const cevaptan = await kopruSoketi([true, true, false]);
    await expect(sor(cevaptan.soket, cevaptan.mesaj)).rejects.toThrow();
    expect(cevaptan.sorulan).toEqual([{ type: 'kimlik-bilgisi', accountId: 'gh' }]);

    const surekli = await kopruSoketi(true);
    expect(await sor(surekli.soket, surekli.mesaj)).toEqual({ result: 'kimlik-bilgisi' });
    expect(surekli.denetimler()).toBe(3);
  });
});

describe('Chrome köprüsünün soketi (inceleme bulgusu G10)', () => {
  const ortam = { TMPDIR: process.env.TMPDIR, XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR };
  afterEach(() => {
    for (const [ad, deger] of Object.entries(ortam)) {
      if (deger === undefined) delete process.env[ad];
      else process.env[ad] = deger;
    }
  });

  async function kopruAc(soket: string, yer: string) {
    const kopru = new ExtensionBridge(soket, new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json')), {
      answer: async () => ({ result: 'durum' }),
      approve: async () => false,
    });
    await kopru.start();
    temizlik.push(() => kopru.stop());
    return kopru;
  }

  it.runIf(mac)('veri klasörünün yolu uzunsa soket paylaşımlı geçici klasörde değil, yalnız bu kullanıcının klasöründe açılmalı', async () => {
    const gecici = klasor();
    process.env.TMPDIR = gecici;
    delete process.env.XDG_RUNTIME_DIR;
    const uzun = path.join(klasor(), 'x'.repeat(120));

    const soket = extensionSocketPath(uzun);
    expect(path.dirname(soket)).toBe(path.join(gecici, `codeyzer-pass-${process.getuid?.()}`));
    await kopruAc(soket, klasor());
    expect(statSync(path.dirname(soket)).mode & 0o777).toBe(0o700);
    expect(statSync(soket).mode & 0o777).toBe(0o600);

    // Linux'ta oturumun kendi klasörü varsa o kullanılır
    const oturum = klasor();
    chmodSync(oturum, 0o700);
    process.env.XDG_RUNTIME_DIR = oturum;
    expect(path.dirname(extensionSocketPath(uzun))).toBe(oturum);
  });

  it.runIf(mac)('başkalarına açık klasörde soket açılmamalı (başka bir kullanıcının önceden açtığı klasör gibi)', async () => {
    const gecici = klasor();
    process.env.TMPDIR = gecici;
    delete process.env.XDG_RUNTIME_DIR;
    const soket = extensionSocketPath(path.join(klasor(), 'x'.repeat(120)));
    (await kopruAc(soket, klasor())).stop();

    chmodSync(path.dirname(soket), 0o777);
    await expect(kopruAc(soket, klasor())).rejects.toThrow(/yalnız bu kullanıcıya açık değil/);
    chmodSync(path.dirname(soket), 0o700);
  });
});

describe('Chrome köprüsünün cevap sınırı', () => {
  /** Kasanın vereceği cevap testte seçilir: köprü onu Chrome'a sığıyor mu diye denetler. */
  async function chromeKoprusu() {
    const yer = klasor();
    const istemciler = new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json'));
    const chrome = { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'Chrome' };
    await istemciler.approve(chrome);
    const soket = extensionSocketPath(yer);
    let sonuc: unknown;
    const kopru = new ExtensionBridge(soket, istemciler, { answer: async () => ({ result: sonuc }), approve: async () => false });
    await kopru.start();
    temizlik.push(() => kopru.stop());
    return (cevap: unknown) => {
      sonuc = cevap;
      return sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: chrome, request: { type: 'site-hesaplari', url: 'https://ornek.com' } });
    };
  }

  // Chrome köprü programından gelen tek mesajı en çok 1 MB alır; aşan cevapta bağlantıyı koparır ve eklenti masaüstünü
  // kapalı sanardı (inceleme bulgusu C11). Mac'in köprü programı cevabı yeniden yazarken her "/"yi "\/" yapar.
  it('Chrome\'a sığmayacak cevabın yerine ayrı kodlu hata gider; sığan cevap olduğu gibi', async () => {
    const MB = 1024 * 1024;
    const iste = await chromeKoprusu();
    const buyuk = { error: expect.stringContaining('büyük'), key: expect.stringContaining('büyük'), code: 'buyuk' };

    expect(await iste([{ id: 'k1', title: 'Örnek' }])).toEqual({ result: [{ id: 'k1', title: 'Örnek' }] });
    expect(await iste('a'.repeat(MB))).toEqual(buyuk);
    expect(await iste('a'.repeat(MB - 4096))).toEqual({ result: 'a'.repeat(MB - 4096) });
    // Yarısı "/": köprü programında her biri iki bayt olur, cevap sınırı aşar
    expect(await iste('/'.repeat(MB / 2 + 4096))).toEqual(buyuk);
    // Türkçe harf UTF-8'de iki bayt: sınır bayt sayısıyladır, karakterle değil
    expect(await iste('ş'.repeat(MB / 2 + 4096))).toEqual(buyuk);
    // Köprü programı cevaba isteğin kimliğini ekler: sınırın hemen altındaki cevaba da pay kalmalı
    expect(await iste('a'.repeat(MB - 200))).toEqual(buyuk);
    // Soketin çerçeve sınırını (17 MB) aşan cevap da bağlantıyı cevapsız bırakmaz
    expect(await iste('a'.repeat(17 * MB + 1))).toEqual(buyuk);
  });
});

describe('bağlanmamış eklentinin ulaşması (kasa şeridi: "Eklentiyi kur" yerine "Eklentiyi bağla", ARAYUZ_KURALLARI.md 5.14)', () => {
  async function kopruKur(onay = false) {
    const yer = klasor();
    const istemciler = new ExtensionClients(path.join(yer, 'eklenti-baglantilari.json'));
    const izDosyasi = path.join(yer, 'eklenti-eslesmemis.json');
    const bagli = { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'Chrome' };
    const yabanci = { id: '0a1b2c3d-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'b'.repeat(43), name: 'Brave' };
    await istemciler.approve(bagli);
    const soket = extensionSocketPath(yer);
    const iz = new UnpairedExtensionMark(izDosyasi);
    const kopru = new ExtensionBridge(soket, istemciler, { answer: async () => ({ result: [] }), approve: async () => onay }, { unpaired: iz });
    await kopru.start();
    temizlik.push(() => kopru.stop());
    return { kopru, iz, izDosyasi, soket, bagli, yabanci };
  }

  it('onaysız istemcinin isteği "eslesmemis" alır ve kaydedilir; onaylı istemci ve izinsiz köken kaydettirmez', async () => {
    const { iz, soket, bagli, yabanci } = await kopruKur();
    expect(await iz.seen()).toBe(false);
    await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: bagli, request: { type: 'durum' } });
    await sor(soket, { origin: 'chrome-extension://baskasi', client: yabanci, request: { type: 'durum' } });
    expect(await iz.seen()).toBe(false);
    expect(await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: yabanci, request: { type: 'durum' } })).toMatchObject({ code: 'eslesmemis' });
    expect(await iz.seen()).toBe(true);
  });

  it('bilgi diske yazılır: uygulama yeniden açılınca (tarayıcı kapalıyken de) eklenti kurulu bilinir', async () => {
    const { soket, izDosyasi, yabanci } = await kopruKur();
    await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: yabanci, request: { type: 'durum' } });
    expect(await new UnpairedExtensionMark(izDosyasi).seen()).toBe(true);
  });

  it('bir tarayıcı bağlanınca bilgi silinir', async () => {
    const { iz, soket, izDosyasi, yabanci } = await kopruKur(true);
    await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: yabanci, request: { type: 'durum' } });
    expect(await iz.seen()).toBe(true);
    expect(await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: yabanci, request: { type: 'eslestir' } })).toEqual({ result: true });
    expect(await iz.seen()).toBe(false);
    expect(await new UnpairedExtensionMark(izDosyasi).seen()).toBe(false);
  });

  it('reddedilen bağlantı bilgiyi silmez', async () => {
    const { iz, soket, yabanci } = await kopruKur(false);
    await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: yabanci, request: { type: 'durum' } });
    expect(await sor(soket, { origin: STORE_EXTENSION_ORIGIN, client: yabanci, request: { type: 'eslestir' } })).toMatchObject({ code: 'reddedildi' });
    expect(await iz.seen()).toBe(true);
  });
});
