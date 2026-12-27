// @vitest-environment node
/**
 * Eşitlemenin yükü (inceleme bulguları E2–E6; Ek A'daki benzetim). Dört Apple cihazı (Mac, iPhone, iPad,
 * MacBook), 50 kayıt, gerçek VaultApp, SyncEngine ve SyncCoordinator; ağ ve iCloud bellek içi. 30 sn'lik zamanlayıcılar
 * elle sürülür, saat ileri alınarak. Her senaryo gerekenden fazlasını yapmamalı: boşta konuşulmaz, değişiklik bir kez
 * gider, bütün kasa yeniden çözülmez, değişmeyen şey diske yazılmaz. ESITLEME_RAPOR=1 ile rakamlar yazdırılır.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PeerTalks } from '../../app/peerTalks';
import { VaultApp } from '../../app/VaultApp';
import { isPostFrame, SyncEngine } from '../../core';
import type { CloudPostService } from '../../services/cloudPost/CloudPostService';
import { kayit, konusmuyor, MemoryCloud, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

const KAYIT = 50;
const TICK_MS = 30_000;

let offset = 0;
const now = () => Date.now() + offset;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface Sayac {
  /** Posta istekleri (getir, bırak) ve etkileşimli turun mesajları. */
  posta: number;
  zarf: number;
  agBayt: number;
  bulutMektup: number;
  bulutBayt: number;
  /** Depoya yazma (silme dahil), anahtar başına. */
  yazma: Record<string, number>;
  /** Arayüze giden durum bildirimi (her biri bir yeniden çizim). */
  bildirim: number;
}

const yeniSayac = (): Sayac => ({ posta: 0, zarf: 0, agBayt: 0, bulutMektup: 0, bulutBayt: 0, yazma: {}, bildirim: 0 });

interface Cihaz {
  ad: string;
  app: VaultApp;
  sayac: Sayac;
  depo: Map<string, string>;
}

const casus = {
  /** Etkileşimli tur (bütün kasanın özetiyle başlar). */
  tur: vi.spyOn(SyncEngine.prototype, 'startSync'),
  /** Bütün kasayı çözmek. */
  cozme: vi.spyOn(SyncEngine.prototype, 'list'),
  mektup: vi.spyOn(SyncEngine.prototype, 'sealUpdate'),
  durum: vi.spyOn(SyncEngine.prototype, 'sealStatus'),
  /** Yerel ağda başlatılan konuşmalar (true dönen: aynı eşle süren yoksa). */
  konusma: vi.spyOn(PeerTalks.prototype, 'start'),
};

/** Cihazın bu ölçümde başlattığı konuşmalar. */
const konusma = (c: Cihaz) => {
  const talks = (c.app as unknown as { link?: { talks: PeerTalks } }).link?.talks;
  return casus.konusma.mock.contexts.filter((ctx, i) => ctx === talks && casus.konusma.mock.results[i]?.value === true).length;
};

const acik: Cihaz[] = [];

afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async ({ app }) => {
      app.lock();
      await app.updateSettings({ autoSync: false });
    })
  );
});

/**
 * kuantum: karma mühür (ML-KEM-1024) ve ML-DSA-87 imzası açık (KARMA_MUHUR.md 3.14). Varsayılan kapalı: mesaj sayıları
 * ikisinden bağımsızdır, boyut ölçümleri klasik zarfla; kuantuma dayanıklı zarfın boyutu ayrı senaryoda ölçülür.
 */
function cihaz(ad: string, platform: 'macos' | 'ios', ag: NetworkHub, bulut: MemoryCloud, kuantum = false): Cihaz {
  const sayac = yeniSayac();
  const c = { ad, sayac } as Cihaz;
  const baglanti = ag.join();
  const exchange = baglanti.exchange.bind(baglanti);
  baglanti.exchange = async (endpoint, message) => {
    if (isPostFrame(message)) c.sayac.posta++;
    else c.sayac.zarf++;
    c.sayac.agBayt += JSON.stringify(message).length;
    const reply = await exchange(endpoint, message);
    if (reply) c.sayac.agBayt += JSON.stringify(reply).length;
    return reply;
  };
  const icloud: CloudPostService = bulut.join();
  const send = icloud.send.bind(icloud);
  icloud.send = async (recipient, letters) => {
    c.sayac.bulutMektup += letters.length;
    c.sayac.bulutBayt += JSON.stringify(letters).length;
    return send(recipient, letters);
  };
  const test = testPlatform({ network: baglanti, cloud: icloud, platform, name: ad });
  const { storage } = test;
  const setItem = storage.setItem.bind(storage);
  const removeItem = storage.removeItem.bind(storage);
  const say = (key: string) => (c.sayac.yazma[key.replace('test.', '')] = (c.sayac.yazma[key.replace('test.', '')] ?? 0) + 1);
  storage.setItem = async (key, value) => {
    say(key);
    return setItem(key, value);
  };
  storage.removeItem = async (key) => {
    say(key);
    return removeItem(key);
  };
  c.depo = storage.items;
  c.app = new VaultApp(test.platform, { now, ...(!kuantum && { unsupported: ['ML-KEM-1024', 'ML-DSA-87'] }) });
  c.app.subscribe(() => c.sayac.bildirim++);
  acik.push(c);
  return c;
}

/** Testin dışarıdan sürdüğü koordinatör: zamanlayıcısı ve tek turu. */
const koordinator = (c: Cihaz) =>
  (c.app as unknown as { link: { tickTimer?: ReturnType<typeof setInterval>; tick(): Promise<void> } }).link;

function sifirla(cihazlar: Cihaz[]): void {
  cihazlar.forEach((c) => (c.sayac = yeniSayac()));
  Object.values(casus).forEach((spy) => spy.mockClear());
}

const anlik = (cihazlar: Cihaz[]) =>
  JSON.stringify([cihazlar.map((c) => c.sayac), Object.values(casus).map((spy) => spy.mock.calls.length)]);

/**
 * Cihaz bir iş ortasında değil: yerel ağda konuşmuyor, bulut turu sürmüyor, arayüz yenilemesi beklemiyor. Sayaçların durması
 * tek başına yetmez: süren bir adım (mühürleme, buluta bırakma) sessizlik süresinden uzun sürebilir, artığı sonraki ölçüme girer.
 */
const isteBos = (c: Cihaz) => {
  const ic = c.app as unknown as { renderRequested: boolean; link?: { cloudRunning: boolean } };
  return konusmuyor(c.app) && !ic.link?.cloudRunning && !ic.renderRequested;
};

/** İş bitene kadar bekler: hiçbir cihaz bir iş ortasında değilken sayaçlar bir süre değişmeyince. */
async function sessiz(cihazlar: Cihaz[], kararliMs = 300, enCokMs = 30_000): Promise<void> {
  const basla = Date.now();
  let onceki = anlik(cihazlar);
  let degisti = Date.now();
  while (Date.now() - basla < enCokMs) {
    await sleep(20);
    const simdiki = anlik(cihazlar);
    if (simdiki !== onceki || !cihazlar.every(isteBos)) {
      onceki = simdiki;
      degisti = Date.now();
    } else if (Date.now() - degisti >= kararliMs) {
      return;
    }
  }
  throw new Error('Cihazlar sessizleşmedi.');
}

/** Gerçek 30 sn'lik zamanlayıcılar yerine elle tur: saat ilerler, her cihazın turu aynı anda çalışır. */
async function zaman(cihazlar: Cihaz[], turlar: number): Promise<void> {
  for (let i = 0; i < turlar; i++) {
    offset += TICK_MS;
    await Promise.all(cihazlar.map((c) => koordinator(c).tick().catch(() => undefined)));
    await sessiz(cihazlar);
  }
}

/** Mac kasayı kurar, 50 kayıt yükler, diğerleri QR'la katılır; sonra kurulumun artıkları biter. */
async function kasa(cihazlar: Cihaz[]): Promise<void> {
  const [mac, ...digerleri] = cihazlar;
  await mac.app.start();
  await mac.app.createVault(mac.ad);
  await mac.app.importRecords(
    Array.from({ length: KAYIT }, (_, i) => ({
      id: `kayit-${i}`,
      ...kayit(`Site ${i}`, `kullanici${i}`, `parola-${i}-uzunca-bir-deger`, `https://site${i}.com`),
    }))
  );
  for (const yeni of digerleri) {
    await yeni.app.start();
    await mac.app.startInvite();
    const davet = mac.app.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı.');
    const katilim = yeni.app.joinWithCode(yeni.ad, davet.qr);
    await waitFor(() => mac.app.getState().pairing?.stage === 'confirm', 30_000);
    mac.app.confirmPairing(true);
    await katilim;
  }
  for (const c of cihazlar) await c.app.updateSettings({ autoLockMinutes: 0 });
  await waitFor(
    () => cihazlar.every((c) => c.app.getState().devices.length === cihazlar.length && c.app.getState().records.length === KAYIT),
    60_000
  );
  // Gerçek zamanlayıcılar ölçümü bozmasın: turlar elle atılır
  cihazlar.forEach((c) => clearInterval(koordinator(c).tickTimer));
  await sessiz(cihazlar);
  // Herkes herkesi duysun, kurulumdan kalan mektuplar gitsin, güvenlik turları bir kez dönsün
  await zaman(cihazlar, 20);
}

function appleCihazlari(kuantum = false): Cihaz[] {
  const ag = new NetworkHub();
  const bulut = new MemoryCloud();
  return [
    cihaz('Mac', 'macos', ag, bulut, kuantum),
    cihaz('iPhone', 'ios', ag, bulut, kuantum),
    cihaz('iPad', 'ios', ag, bulut, kuantum),
    cihaz('MacBook', 'macos', ag, bulut, kuantum),
  ];
}

const toplam = (cihazlar: Cihaz[], alan: (s: Sayac) => number) => cihazlar.reduce((sum, c) => sum + alan(c.sayac), 0);
const yazma = (c: Cihaz, anahtar: string) => c.sayac.yazma[anahtar] ?? 0;
const gelen = (c: Cihaz) => (c.depo.get('test.gelen')?.match(/"epk"/g) ?? []).length;
const yeniKayit = () => kayit('Yeni', 'deniz', 'yeni-parola-1234', 'https://yeni.com');

/** Senaryonun rakamları: toplamlar ve cihaz başına disk yazmaları. */
function olcum(cihazlar: Cihaz[]) {
  return {
    tur: casus.tur.mock.calls.length,
    cozme: casus.cozme.mock.calls.length,
    mektup: casus.mektup.mock.calls.length,
    durum: casus.durum.mock.calls.length,
    posta: toplam(cihazlar, (s) => s.posta),
    zarf: toplam(cihazlar, (s) => s.zarf),
    agKB: Math.round(toplam(cihazlar, (s) => s.agBayt) / 1024),
    bulutMektup: toplam(cihazlar, (s) => s.bulutMektup),
    bulutKB: Math.round(toplam(cihazlar, (s) => s.bulutBayt) / 1024),
    bildirim: Object.fromEntries(cihazlar.map((c) => [c.ad, c.sayac.bildirim])),
    yazma: Object.fromEntries(cihazlar.map((c) => [c.ad, c.sayac.yazma])),
  };
}

function rapor(baslik: string, cihazlar: Cihaz[]) {
  const sonuc = olcum(cihazlar);
  if (process.env.ESITLEME_RAPOR) console.log(`\n=== ${baslik} ===\n${JSON.stringify(sonuc, null, 2)}`);
  return sonuc;
}

describe('eşitlemenin yükü (4 cihaz, 50 kayıt)', () => {
  it('evde, hepsi açık: boşta konuşulmaz, değişiklik bir kez gider', { timeout: 180_000 }, async () => {
    const cihazlar = appleCihazlari();
    await kasa(cihazlar);

    // Boşta 10 dakika: değişiklik yok
    sifirla(cihazlar);
    await zaman(cihazlar, 20);
    const bosta = rapor('evde, boşta 10 dk', cihazlar);
    // E2: etkileşimli tur yok; çift başına güvenlik için en çok iki kısa yoklama (6 çift), kasanın özeti taşınmaz
    expect(bosta.tur, 'etkileşimli tur').toBe(0);
    expect(bosta.zarf, 'etkileşimli turun mesajları').toBe(0);
    expect(bosta.posta, 'posta istekleri').toBeLessThanOrEqual(12);
    expect(bosta.agKB, 'yerel ağda KB').toBeLessThanOrEqual(12);
    expect(bosta.mektup + bosta.durum + bosta.bulutMektup, 'mektup').toBe(0);
    // E5: kasa yeniden çözülmez; arayüz turda değil yalnız konuşmada yeniden çizilir. Özetleri aynı bulan güvenlik konuşması
    // başlatanda bir kez (son eşitleme; değişiklik yokken "Eşitleniyor…" görünmez, peerTalks.ts), eşte bir kez çizer; cihaz çift başına en çok iki konuşmada (yukarıda posta ≤ 12). Kaç kez çizildiği konuşmaları hangi cihazın başlattığına
    // göre değişir (zamanlama): sınır en kötüsü, bütün konuşmalarını cihazın başlatması
    expect(bosta.cozme, 'bütün kasayı çözme').toBe(0);
    for (const c of cihazlar) expect(c.sayac.bildirim, `${c.ad} arayüz bildirimi`).toBeLessThanOrEqual(2 * 2 * (cihazlar.length - 1));
    // E6: değişmeyen kutu ve kayıtlar yazılmaz; eşitleme bilgisi dakikada en çok bir kez
    for (const c of cihazlar) {
      expect(yazma(c, 'giden') + yazma(c, 'gelen') + yazma(c, 'kayitlar'), `${c.ad} kutu ve kayıt yazması`).toBe(0);
      expect(yazma(c, 'esitleme'), `${c.ad} eşitleme bilgisi yazması`).toBeLessThanOrEqual(3);
    }

    // Mac'te bir değişiklik: her eşe bir kez gider, tur gerekmez. Boşta yapılan güvenlik yoklamaları (yukarıda ölçüldü)
    // bu ölçüme karışmasın: herkes herkesle az önce konuştu, sonraki yoklama 5 dakika sonra
    for (const c of cihazlar) await c.app.syncNow();
    await sessiz(cihazlar);
    sifirla(cihazlar);
    await cihazlar[0].app.saveRecord(yeniKayit());
    await waitFor(() => cihazlar.every((c) => c.app.getState().records.length === KAYIT + 1), 30_000);
    await sessiz(cihazlar);
    await zaman(cihazlar, 4);
    const degisiklik = rapor('evde, Mac\'te 1 değişiklik + 2 dk', cihazlar);
    expect(degisiklik.tur, 'etkileşimli tur').toBe(0);
    // E3: Mac herkese ulaşıyor, mektuba da öyle yazıyor: alanlar aktarmaz. Her eşe bir mektup, bir posta isteği
    expect(degisiklik.mektup, 'mühürlenen mektup').toBe(3);
    expect(degisiklik.posta, 'posta istekleri').toBeLessThanOrEqual(3);
    expect(degisiklik.agKB, 'yerel ağda KB').toBeLessThanOrEqual(8);
    expect(degisiklik.durum + degisiklik.bulutMektup, 'durum mektubu ve bulut').toBe(0);
    expect(degisiklik.cozme, 'bütün kasayı çözme').toBe(0);
    expect(yazma(cihazlar[0], 'giden'), 'Mac giden kutusu yazması').toBeLessThanOrEqual(4);
    for (const c of cihazlar.slice(1)) expect(yazma(c, 'giden'), `${c.ad} giden kutusu yazması`).toBe(0);
    for (const c of cihazlar) expect(yazma(c, 'esitleme'), `${c.ad} eşitleme bilgisi yazması`).toBeLessThanOrEqual(2);
  });

  it('evde, iPhone ve iPad kilitli: mektup gelen kutusuna bırakılır, açılınca buluttan bir şey gitmez', { timeout: 180_000 }, async () => {
    const cihazlar = appleCihazlari();
    const [mac, iphone, ipad, macbook] = cihazlar;
    await kasa(cihazlar);
    iphone.app.lock();
    ipad.app.lock();
    await sessiz(cihazlar);
    await zaman(cihazlar, 2);

    sifirla(cihazlar);
    await mac.app.saveRecord(yeniKayit());
    await waitFor(() => macbook.app.getState().records.length === KAYIT + 1 && gelen(iphone) > 0 && gelen(ipad) > 0, 30_000);
    await sessiz(cihazlar);
    await zaman(cihazlar, 4);
    const kilitli = rapor('evde, iPhone ve iPad kilitli: Mac\'te 1 değişiklik + 2 dk', cihazlar);
    expect(kilitli.tur, 'etkileşimli tur').toBe(0);
    expect(kilitli.durum + kilitli.bulutMektup, 'durum mektubu ve bulut').toBe(0);
    // E3: MacBook aktarmaz (Mac kilitli cihazlara da kendisi bırakıyor): kilitli cihazda tek kopya
    expect(kilitli.mektup, 'mühürlenen mektup').toBe(3);
    expect(gelen(iphone), 'iPhone gelen kutusu').toBe(1);
    expect(gelen(ipad), 'iPad gelen kutusu').toBe(1);
    expect(yazma(macbook, 'giden'), 'MacBook giden kutusu yazması').toBe(0);
    expect(kilitli.cozme, 'bütün kasayı çözme').toBe(0);
    expect(yazma(mac, 'giden'), 'Mac giden kutusu yazması').toBeLessThanOrEqual(6);
    expect(yazma(mac, 'esitleme'), 'Mac eşitleme bilgisi yazması').toBeLessThanOrEqual(4);
    // Arayüz yalnız işte çizilir: kaydetme en çok dört kez (meşgul, kayıt, meşgul bitti, giden kutusu), cihazın başlattığı her
    // konuşma en çok üç kez ("Eşitleniyor…" eşin cevabıyla, son eşitleme, bitiş), başkasının konuşması birer kez, duyulan bilgi
    // (gelen kutuları) en çok iki kez. Konuşma sayısı zamanlamaya bağlı (konuşma sürerken yazılan mektup bitince bir konuşma daha
    // açar; 6 ya da 7), arada çizimlerin birleşmesi de: sınır sabit değil, ölçülen konuşmalardan
    const hepsi = cihazlar.reduce((sum, c) => sum + konusma(c), 0);
    for (const c of cihazlar) expect(c.sayac.bildirim, `${c.ad} arayüz bildirimi`).toBeLessThanOrEqual(4 + 3 * konusma(c) + (hepsi - konusma(c)) + 2);

    // Aynı evde ikisinin de kilidi açılır: gelen kutusu birleşir; göndericiler aynı ağda, durum mektubu buluttan gitmez
    sifirla(cihazlar);
    await iphone.app.unlock();
    await ipad.app.unlock();
    await waitFor(() => [iphone, ipad].every((c) => c.app.getState().records.length === KAYIT + 1), 30_000);
    await sessiz(cihazlar);
    await zaman(cihazlar, 4);
    const acilis = rapor('aynı evde iPhone ve iPad kilidi açılınca + 2 dk', cihazlar);
    expect(acilis.tur, 'etkileşimli tur').toBe(0);
    // E3: gelen kutusundaki mektup herkese yolda diyor: kilidi açılan cihaz zaten herkeste olan değişikliği aktarmaz
    expect(acilis.mektup, 'aktarma mektubu').toBe(0);
    expect(acilis.durum + acilis.bulutMektup, 'durum mektubu ve bulut').toBe(0);
    // Kilit açılınca kasa bir kez çözülür (iki cihaz), sonra değişen kayıt
    expect(acilis.cozme, 'bütün kasayı çözme').toBeLessThanOrEqual(2);
    for (const c of cihazlar) expect(gelen(c), `${c.ad} gelen kutusu`).toBe(0);
  });

  it('herkes evden uzakta (sadece iCloud): değişiklik bir kez gider, alan cihaz bir kez ve kısa durum mektubu yollar', { timeout: 180_000 }, async () => {
    const cihazlar = appleCihazlari();
    await kasa(cihazlar);
    for (const c of cihazlar) await c.app.updateSettings({ autoSync: false });
    await sessiz(cihazlar);
    await zaman(cihazlar, 2);

    // İlk kez evden uzakta: cihazlar şimdiye kadar yalnız aynı ağda konuştu, iCloud kutularından okudukları görülmedi (Z4).
    // Mac'in mektubu onları "yolda" saymaz, alan her cihaz diğer ikisine de aktarır (bir kez; 3 + 3 × 2 en çok)
    sifirla(cihazlar);
    await cihazlar[0].app.saveRecord(yeniKayit());
    await waitFor(() => cihazlar.every((c) => c.app.getState().records.length === KAYIT + 1), 30_000);
    await sessiz(cihazlar);
    await zaman(cihazlar, 4);
    const ilk = rapor('evden uzakta ilk kez, sadece iCloud: Mac\'te 1 değişiklik + 2 dk', cihazlar);
    expect(ilk.mektup, 'güncelleme mektubu').toBeLessThanOrEqual(3 + 3 * 2);
    // Aktaran Mac'e borçlu (söyleme kuyruğu, 27 Aralık 2026): aktarılanı alan cihazların hali değişince 10 sn içinde durum mektubu
    // (aktaran başına en çok bir). Eski kodda da 14'tü, ama gerçek zamanlayıcıyla: bu test saati turla ilerlettiği için görmüyordu
    expect(ilk.bulutMektup, 'buluta bırakılan').toBeLessThanOrEqual(6 + 3 * 2 + 3);
    expect(ilk.cozme, 'bütün kasayı çözme').toBe(0);

    // Kutulardan okudukları artık biliniyor. Acil olmayan bilginin beş dakikalık aralığı (LAZY_MS) geçsin: ölçüme karışmasın
    await zaman(cihazlar, 10);
    sifirla(cihazlar);
    await cihazlar[0].app.saveRecord(kayit('Uzak 2', 'deniz', 'uzak-parola-5678', 'https://uzak2.com'));
    await waitFor(() => cihazlar.every((c) => c.app.getState().records.length === KAYIT + 2), 30_000);
    await sessiz(cihazlar);
    await zaman(cihazlar, 4);
    const uzakta = rapor('evden uzakta, sadece iCloud: Mac\'te 1 değişiklik + 2 dk', cihazlar);
    expect(uzakta.tur + uzakta.posta + uzakta.zarf, 'yerel ağ').toBe(0);
    // E3: Mac herkese iCloud'dan ulaşıyor: alanlar aktarmaz, her eşe bir güncelleme mektubu
    expect(uzakta.mektup, 'güncelleme mektubu').toBe(3);
    // E4: durum mektubu yalnız yeni bir şey getiren mektuba, alan cihaz başına bir kez; bütün kasanın özetini taşımaz
    expect(uzakta.durum, 'durum mektubu').toBeLessThanOrEqual(3);
    expect(uzakta.bulutMektup, 'buluta bırakılan').toBeLessThanOrEqual(6);
    expect(uzakta.bulutKB, 'bulut KB').toBeLessThanOrEqual(10);
    expect(uzakta.cozme, 'bütün kasayı çözme').toBe(0);

    // Acil olmayan bilgi (üçüncü cihazların taşıdığı özetler: "iPad yeni hali taşıyor") son söylemeden beş dakika sonra durum
    // mektubuyla (LAZY_MS; söyleme kuyruğu, 27 Aralık 2026): bilgi her adımda bir eşe daha geçer, birkaç aralıkta durulur. Önceden
    // de beş dakikalık gerçek zamanlayıcıyla gidiyordu, bu test saati turla ilerlettiği için görmüyordu (kuyruk her turda da
    // bakar). Eski kodda zamanlayıcı turla çalıştırılınca aynı 22 dakikada 20 durum mektubu buluta bırakılıyordu (4 + 16)
    sifirla(cihazlar);
    await zaman(cihazlar, 40);
    const tembel = rapor('evden uzakta, acil olmayan bilgi: sonraki 20 dk', cihazlar);
    expect(tembel.mektup, 'güncelleme mektubu').toBe(0);
    // Eş çifti başına en çok iki
    expect(tembel.bulutMektup, 'buluta bırakılan').toBeLessThanOrEqual(cihazlar.length * (cihazlar.length - 1) * 2);

    // Sonraki iki dakika: yeni bir şey gitmez
    sifirla(cihazlar);
    await zaman(cihazlar, 4);
    const sonra = rapor('evden uzakta, sonraki 2 dk', cihazlar);
    expect(sonra.mektup + sonra.durum + sonra.bulutMektup, 'mektup').toBe(0);
  });

  it('kuantuma dayanıklı eşitleme (ML-KEM ve ML-DSA): mesaj sayısı aynı, zarf başına yaklaşık 8,3 KB fazla', { timeout: 180_000 }, async () => {
    const cihazlar = appleCihazlari(true);
    await kasa(cihazlar);
    // Herkes herkesin anahtarını bildi: zarflar karma mühürlü ve imzalı
    for (const c of cihazlar) {
      expect(c.app.getState().devices.filter((d) => !d.isSelf).every((d) => d.info.algKeys?.map((k) => k.alg).join() === 'ML-DSA-87,ML-KEM-1024')).toBe(true);
    }

    // Boşta: posta çerçeveleri simetrik anahtarla, boyutları değişmez
    sifirla(cihazlar);
    await zaman(cihazlar, 20);
    const bosta = rapor('kuantuma dayanıklı, evde boşta 10 dk', cihazlar);
    expect(bosta.tur + bosta.zarf + bosta.mektup, 'tur ve mektup').toBe(0);
    expect(bosta.agKB, 'yerel ağda KB').toBeLessThanOrEqual(12);

    // Evde bir değişiklik: yine her eşe bir mektup
    for (const c of cihazlar) await c.app.syncNow();
    await sessiz(cihazlar);
    sifirla(cihazlar);
    await cihazlar[0].app.saveRecord(yeniKayit());
    await waitFor(() => cihazlar.every((c) => c.app.getState().records.length === KAYIT + 1), 30_000);
    await sessiz(cihazlar);
    await zaman(cihazlar, 4);
    const evde = rapor('kuantuma dayanıklı, evde Mac\'te 1 değişiklik + 2 dk', cihazlar);
    expect(evde.tur, 'etkileşimli tur').toBe(0);
    expect(evde.mektup, 'mühürlenen mektup').toBe(3);
    // Klasik zarfla en çok 8 KB. Zarf ML-KEM payıyla ~2,1, imzasıyla ~6,2 KB büyür; yerel ağda zarf posta çerçevesinin
    // şifreli içinde bir kez daha base64'lenir: mektup başına ~11 KB
    expect(evde.agKB, 'yerel ağda KB').toBeGreaterThanOrEqual(28);
    expect(evde.agKB, 'yerel ağda KB').toBeLessThanOrEqual(8 + 3 * 11);

    // Evden uzakta (yalnız iCloud): güncelleme ve kısa durum mektupları imzalı
    for (const c of cihazlar) await c.app.updateSettings({ autoSync: false });
    await sessiz(cihazlar);
    await zaman(cihazlar, 2);
    sifirla(cihazlar);
    await cihazlar[0].app.saveRecord(kayit('Uzak', 'deniz', 'uzak-parola-1234', 'https://uzak.com'));
    await waitFor(() => cihazlar.every((c) => c.app.getState().records.length === KAYIT + 2), 30_000);
    await sessiz(cihazlar);
    await zaman(cihazlar, 4);
    const ilk = rapor('kuantuma dayanıklı, evden uzakta ilk kez: Mac\'te 1 değişiklik + 2 dk', cihazlar);
    // Cihazlar şimdiye kadar yalnız aynı ağda konuştu: iCloud kutularından okudukları henüz görülmedi (Z4), Mac'in mektubu
    // onları "yolda" saymaz, alan her cihaz diğer ikisine de aktarır (bir kez; 3 + 3 × 2 en çok)
    expect(ilk.mektup, 'güncelleme mektubu').toBeLessThanOrEqual(3 + 3 * 2);
    // Aktaranın borçlu bilgisi (yukarıda, sadece iCloud): aktaran başına en çok bir durum mektubu
    expect(ilk.bulutMektup, 'buluta bırakılan').toBeLessThanOrEqual(6 + 3 * 2 + 3);
    expect(ilk.bulutKB, 'bulut KB').toBeLessThanOrEqual(10 + 15 * 9);

    // Kutulardan okudukları artık biliniyor: yine her eşe bir mektup
    sifirla(cihazlar);
    await cihazlar[0].app.saveRecord(kayit('Uzak 2', 'deniz', 'uzak-parola-5678', 'https://uzak2.com'));
    await waitFor(() => cihazlar.every((c) => c.app.getState().records.length === KAYIT + 3), 30_000);
    await sessiz(cihazlar);
    await zaman(cihazlar, 4);
    const uzakta = rapor('kuantuma dayanıklı, evden uzakta: Mac\'te 1 değişiklik + 2 dk', cihazlar);
    expect(uzakta.mektup, 'güncelleme mektubu').toBe(3);
    expect(uzakta.bulutMektup, 'buluta bırakılan').toBeLessThanOrEqual(6);
    // Klasik zarfla en çok 10 KB; buluta bırakılan her mektup ~8,3 KB büyür
    expect(uzakta.bulutKB, 'bulut KB').toBeLessThanOrEqual(10 + 6 * 9);
  });
});
