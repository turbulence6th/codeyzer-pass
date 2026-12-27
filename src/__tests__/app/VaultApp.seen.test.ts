// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { DeviceView } from '../../app/VaultApp';
import { peerIntroduction, strandedStatus } from '../../app/introductions';
import { peerHas, reachOf } from '../../app/reach';
import { peerStatusFor } from '../../ui/components/PeerStatus';
import { kayit, konusmuyor, MemoryCloud, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * Geçişli bilgi (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi; 2. aşama, 25 Aralık 2026), gerçek çekirdek ve uygulamalarla. Kullanıcının
 * sorusu: "Redmi ile Fedora, Fedora ile Samsung konuşabiliyor, Redmi ile Samsung teknik sebeplerden hiç konuşamadı: sync sorunu
 * olur mu, arayüzde sorun olur mu?" Eşitleme Fedora üzerinden olur; 1. aşamada Redmi, değişikliğinin Samsung'a ulaştığını hiç
 * bilemiyordu (kart, kaydın satırı ve "N cihazda eşitlendi" Samsung'u saymıyordu). Burada iPhone Redmi'nin, Mac Fedora'nın,
 * iPad Samsung'un yerinde.
 */
const acik: VaultApp[] = [];
afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

function uygulama(platform: ReturnType<typeof testPlatform>['platform']): VaultApp {
  const app = new VaultApp(platform, { backupIterations: async () => 1_000, tickMs: 200, leaveWaitMs: 4_000, lazyMs: 500 });
  acik.push(app);
  return app;
}

const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
const kart = (app: VaultApp, hedef: VaultApp) => app.getState().devices.find((device) => device.info.deviceId === kimlik(hedef)) as DeviceView;
const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
const kayitOf = (app: VaultApp, site: string) => app.getState().records.find((record) => record.metadata.serviceName === site);

/**
 * Hepsi birbirini aynı ağda görsün: ilanı onu tanımadan duyan cihaz yok sayar (eşleşmeden sonra ağ sırları biraz geç yayılır),
 * gerçek mDNS ilanları aralıkla yeniden yayınlar; burada yayın koşul sağlanana dek yinelenir. Değişiklik beklemeden gidince
 * (26 Aralık 2026) kurulumun son ilanları test başlarken duyulabiliyordu.
 */
async function hepsiYakinda(hub: NetworkHub, apps: VaultApp[]) {
  let bakis = 0;
  await waitFor(() => {
    if (apps.every((app) => app.getState().devices.every((device) => device.isSelf || device.nearby))) return true;
    if (bakis++ % 20 === 0) hub.reannounce();
    return false;
  }, 15_000);
}

/** Mac kasayı kurar, verilen cihazları aynı ağda ekler. */
async function eslestir(mac: VaultApp, digerleri: ReadonlyArray<readonly [VaultApp, string]>) {
  for (const [app, ad] of digerleri) {
    await app.start();
    await mac.startInvite();
    const davet = mac.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const katilim = app.joinWithCode(ad, davet.qr);
    await waitFor(() => mac.getState().pairing?.stage === 'confirm');
    mac.confirmPairing(true);
    await katilim;
  }
}

describe('geçişli bilgi: Redmi ile Samsung hiç konuşmuyor, Fedora ikisiyle de konuşuyor', () => {
  it('Redmi değişikliğinin Fedora üzerinden Samsung\'a ulaştığını öğrenmeli: kart, kaydın satırı, sayı; mektup yine teslim edilmeli', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { mac: hub.join(), telefon: hub.join(), ipad: hub.join() };
    const mac = uygulama(testPlatform({ network: aglar.mac, cloud: bulut.join() }).platform);
    const telefon = uygulama(testPlatform({ network: aglar.telefon, cloud: bulut.join(), platform: 'ios' }).platform);
    // iPad başka bir iCloud hesabında: iPhone'la bulut üzerinden de hiç konuşamaz (Mac'le yalnız aynı ağda)
    const ipad = uygulama(testPlatform({ network: aglar.ipad, cloud: new MemoryCloud().join(), platform: 'ios' }).platform);
    await mac.start();
    await mac.createVault('Mac');
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await eslestir(mac, [
      [telefon, 'iPhone'],
      [ipad, 'iPad'],
    ]);
    const hepsi = [mac, telefon, ipad];
    await waitFor(() => hepsi.every((app) => app.getState().devices.length === 3 && app.getState().records.length === 1), 15_000);
    await hepsiYakinda(hub, hepsi);
    await waitFor(() => hepsi.every((app) => konusmuyor(app)), 10_000);

    // iPhone evden uzakta: iPad'le hiç buluşmaz
    hub.leave(aglar.telefon.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(telefon)));
    await waitFor(() => !ipad.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(telefon)));

    await telefon.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const slack = () => kayitOf(telefon, 'Slack') as NonNullable<ReturnType<typeof kayitOf>>;
    // Mac buluttan alır; iPad'in mektubu onun kutusunda bekler (Mac aktarmaz: mektup iPad'i yolda sayar). iPad değişikliği
    // aynı ağda Mac'ten alır
    await waitFor(() => siteler(mac).includes('Slack'), 15_000);
    await mac.syncNow();
    await waitFor(() => siteler(ipad).includes('Slack'), 15_000);

    // iPhone, Mac'in mektubundan öğrenir: iPad değişikliği taşıyor
    await waitFor(() => kart(telefon, ipad)?.transitive !== undefined && reachOf(kart(telefon, ipad), slack()) === 'reached', 20_000);
    expect(kart(telefon, ipad).transitive).toMatchObject({ device: kimlik(mac), deviceName: 'Mac' });
    expect(peerHas(kart(telefon, ipad), slack())).toBe(true);
    // Kart ve kenar çubuğu: nötr, gri saat; yol ve aracı yazılmaz (kullanıcı, 25 ve 26 Aralık 2026)
    const durum = peerStatusFor(telefon.getState(), kart(telefon, ipad), Date.now());
    expect(durum).toMatchObject({ icon: 'saat', text: 'Gidecek değişiklik yok · az önce' });
    // Mektup sayılmaz; üstteki gösterge de eşitlendi der
    expect(kart(telefon, ipad).waiting.lettersInCloud).toBeUndefined();
    expect(kart(telefon, ipad).behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
    expect(telefon.getState().sync.kind).toBe('synced');
    // Geçişli budama (Z2, 25 Aralık 2026): verisi doğrudan bilinen Mac'in (doğrudan sırası) sözüyle iPhone'un iPad'e mektubu
    // atılır, bulut kopyası da silinir (kutuda iPhone'un yalnız kısa durum mektupları kalabilir). Kayıp uyarısı doğrudan bilgiyle
    // kalır: değişiklik Mac'te (doğrudan), sadece bu cihazda değil
    await waitFor(() => telefon.getState().sync.pendingCount === 0, 20_000);
    expect(await telefon.lettersTo(kimlik(ipad))).toEqual([]);
    const silinecek = (telefon as unknown as { post: { expired(kind: string): Promise<Record<string, unknown[]>> } }).post;
    let kalan: Record<string, unknown[]> = { x: [] };
    await waitFor(() => {
      void silinecek.expired('icloud').then((expired) => (kalan = expired));
      return Object.keys(kalan).length === 0;
    }, 20_000);
    // Kurulumdan sonra iPad'le doğrudan konuşulmadı: doğrudan sırası değişikliği kapsamıyor
    expect(reachOf(kart(telefon, ipad), slack(), true)).not.toBe('reached');
  }, 90_000);

  it('ekleyen ayrılırken kalan cihazın yeni cihazı taşıdığını söylemeli: yeni cihaz takıldı sanmamalı (yanlış "Yeniden bağlan" yok)', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { mac: hub.join(), ipad: hub.join() };
    const mac = uygulama(testPlatform({ network: aglar.mac, cloud: bulut.join() }).platform);
    const ipad = uygulama(testPlatform({ network: aglar.ipad, cloud: new MemoryCloud().join(), platform: 'ios' }).platform);
    await mac.start();
    await mac.createVault('Mac');
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await eslestir(mac, [[ipad, 'iPad']]);
    await waitFor(() => [mac, ipad].every((app) => app.getState().devices.length === 2 && app.getState().records.length === 1), 15_000);

    // iPad evden çıkar; Mac yeni telefonu ekler (telefon iPad'le hiç buluşmaz)
    hub.leave(aglar.ipad.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(ipad)));
    const telefonAgi = hub.join();
    const telefon = uygulama(testPlatform({ network: telefonAgi, cloud: bulut.join(), platform: 'ios' }).platform);
    await eslestir(mac, [[telefon, 'iPhone']]);
    await waitFor(() => telefon.getState().devices.length === 3 && telefon.getState().records.length === 1, 15_000);
    await mac.syncNow();
    await waitFor(() => kart(mac, telefon)?.seq !== undefined && konusmuyor(mac), 15_000);
    // Telefon iPad'i yalnız Mac'ten öğrenebilir
    expect(peerIntroduction(kart(telefon, ipad), telefon.getState().devices, Date.now(), false).learnsFrom).toBe('Mac');

    // Telefon çıkar, iPad döner: Mac'le eşitlenir, telefonu öğrenir
    hub.leave(telefonAgi.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(telefon)));
    hub.arrive(aglar.ipad.address);
    await waitFor(() => ipad.getState().devices.some((device) => device.info.deviceId === kimlik(telefon)), 15_000);
    // Mac, iPad'in telefonu taşıdığını iPad'in yeni geliş sırasından öğrenir: "Eşitleniyor…" eş cevap verince başladığı için
    // (27 Aralık 2026) konuşmanın bittiği ondan değil, sıranın ilerlemesinden anlaşılır
    const ipadSirasi = kart(mac, ipad)?.seq;
    await mac.syncNow();
    await waitFor(() => kart(mac, ipad)?.seq !== ipadSirasi && konusmuyor(mac), 15_000);

    // Mac kasasını siler: ayrılış mektubu telefona buluttan gider, "iPad seni taşıyor" bilgisiyle
    await mac.resetDevice();
    await waitFor(() => !telefon.getState().devices.some((device) => device.info.deviceId === kimlik(mac)), 20_000);
    // Ekleyen listeden çıktı, telefon iPad'le hiç konuşmadı: geçişli bilgi olmasaydı "Yeniden bağlan" çıkardı
    expect(strandedStatus(telefon.getState().devices, Date.now())).toBeUndefined();
    expect(kart(telefon, ipad).transitive).toBeDefined();
    expect(peerIntroduction(kart(telefon, ipad), telefon.getState().devices, Date.now(), false)).toEqual({ introducing: [], stranger: false });
    // Aracı artık listede değil: adı yok (kart yine "Eşitlendi" der, aracı yazılmaz; iPad Mac'in ayrıldığını henüz bilmediği
    // için şimdilik çıkarma uyarısı önce gelir)
    expect(kart(telefon, ipad).transitive?.deviceName).toBeUndefined();
  }, 90_000);

  it('ekleyen, eklemeyi uyuyan cihazın bulut kutusuna bırakıp ayrılınca yeni cihaz takıldı sanmamalı (ayrılış mektubu söyler)', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { mac: hub.join(), ipad: hub.join() };
    const mac = uygulama(testPlatform({ network: aglar.mac, cloud: bulut.join() }).platform);
    const ipad = uygulama(testPlatform({ network: aglar.ipad, cloud: bulut.join(), platform: 'ios' }).platform);
    await mac.start();
    await mac.createVault('Mac');
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await eslestir(mac, [[ipad, 'iPad']]);
    await waitFor(() => [mac, ipad].every((app) => app.getState().devices.length === 2 && app.getState().records.length === 1), 15_000);

    // iPad uyur: evden çıktı, iCloud kutusuna bakışı hiç bitmiyor (mektuplar kutuda bekler)
    bulut.hanging.add(kimlik(ipad));
    hub.leave(aglar.ipad.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(ipad)));
    const telefon = uygulama(testPlatform({ network: hub.join(), cloud: bulut.join(), platform: 'ios' }).platform);
    await eslestir(mac, [[telefon, 'iPhone']]);
    await waitFor(() => telefon.getState().devices.length === 3 && telefon.getState().records.length === 1, 15_000);
    // Eklemeyi taşıyan mektup iPad'in iCloud kutusunda: Mac'te yolda sayılmaz (silinse de ulaşır)
    await waitFor(() => bulut.count(kimlik(ipad)) > 0 && !kart(mac, ipad)?.pendingAdds?.length, 15_000);

    await mac.resetDevice();
    await waitFor(() => !telefon.getState().devices.some((device) => device.info.deviceId === kimlik(mac)), 20_000);
    // iPad telefonu henüz tanımıyor ama tanıyacak (ekleme kutusunda): "Yeniden bağlan" yok
    expect(kart(telefon, ipad).transitive).toBeUndefined();
    expect(strandedStatus(telefon.getState().devices, Date.now())).toBeUndefined();
  }, 90_000);

  it('"Önce eşitle": duyurulmamış yeni cihazın kendisine ulaşmak eşitlendi saymaz (syncNow)', async () => {
    const hub = new NetworkHub();
    const aglar = { mac: hub.join(), ipad: hub.join() };
    const mac = uygulama(testPlatform({ network: aglar.mac }).platform);
    const ipad = uygulama(testPlatform({ network: aglar.ipad, platform: 'ios' }).platform);
    await mac.start();
    await mac.createVault('Mac');
    await eslestir(mac, [[ipad, 'iPad']]);
    await waitFor(() => [mac, ipad].every((app) => app.getState().devices.length === 2), 15_000);
    // iPad evden çıkar (bulut yok); Mac yeni telefonu ekler: ekleme iPad'e gidemez
    hub.leave(aglar.ipad.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(ipad)));
    const telefon = uygulama(testPlatform({ network: hub.join(), platform: 'ios' }).platform);
    await eslestir(mac, [[telefon, 'iPhone']]);
    await waitFor(() => (kart(mac, ipad)?.pendingAdds ?? []).includes(kimlik(telefon)), 15_000);
    await waitFor(() => kart(mac, telefon)?.nearby === true, 15_000);
    // Yalnız telefona ulaşılıyor: ekleme kimseye duyurulamaz
    expect(await mac.syncNow()).toBe(false);
  }, 60_000);

  it('takılan yeni cihaz "Sil ve yeniden bağlan"da kendini çıkarmaya çalışmaz: onu tanımayan eşlere bildirilemedi notu yok', async () => {
    const hub = new NetworkHub();
    const aglar = { mac: hub.join(), ipad: hub.join() };
    const mac = uygulama(testPlatform({ network: aglar.mac }).platform);
    const ipad = uygulama(testPlatform({ network: aglar.ipad, platform: 'ios' }).platform);
    await mac.start();
    await mac.createVault('Mac');
    await eslestir(mac, [[ipad, 'iPad']]);
    await waitFor(() => [mac, ipad].every((app) => app.getState().devices.length === 2), 15_000);
    hub.leave(aglar.ipad.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(ipad)));
    const telefon = uygulama(testPlatform({ network: hub.join(), platform: 'ios' }).platform);
    await eslestir(mac, [[telefon, 'iPhone']]);
    await waitFor(() => kart(mac, telefon)?.nearby === true, 15_000);
    // Mac eklemeyi iPad'e iletemeden kasasını siler: telefon takıldı
    await mac.resetDevice();
    await waitFor(() => strandedStatus(telefon.getState().devices, Date.now()) !== undefined, 20_000);
    const once = Date.now();
    await telefon.resetDevice();
    expect(telefon.getState().leftBehind).toBeUndefined();
    // Ayrılış beklenmedi (leaveWaitMs 4 sn)
    expect(Date.now() - once).toBeLessThan(3_000);
  }, 60_000);

  it('takılan yeni cihaz silinirken ayrılışını yine bırakır: eklemeyi kilitli kutusunda tutan eş (önceki sürümün ekleyeni) onu listede tutmaz', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { mac: hub.join(), ipad: hub.join() };
    const mac = uygulama(testPlatform({ network: aglar.mac, cloud: bulut.join() }).platform);
    const ipad = uygulama(testPlatform({ network: aglar.ipad, cloud: bulut.join(), platform: 'ios' }).platform);
    await mac.start();
    await mac.createVault('Mac');
    await eslestir(mac, [[ipad, 'iPad']]);
    await waitFor(() => [mac, ipad].every((app) => app.getState().devices.length === 2), 15_000);
    // iPad kilitli ve evden uzakta: mektupları iCloud kutusundan gelen kutusuna alır, açılınca işler
    ipad.lock();
    hub.leave(aglar.ipad.address);
    await waitFor(() => ipad.getState().phase === 'locked' && !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(ipad)));
    // Mac önceki sürüm (4.0.x) gibi ayrılış mektubuna eklemeyi bıraktığı eşleri (introduced) yazmaz
    (mac as unknown as { handedIntroductions(): Promise<Map<string, string[]>> }).handedIntroductions = async () => new Map();
    const telefon = uygulama(testPlatform({ network: hub.join(), cloud: bulut.join(), platform: 'ios' }).platform);
    await eslestir(mac, [[telefon, 'iPhone']]);
    // Eklemeyi taşıyan mektup iPad'in kutusunda
    await waitFor(() => telefon.getState().devices.length === 3 && !kart(mac, ipad)?.pendingAdds?.length, 15_000);
    await mac.resetDevice();
    // Telefon takıldığını sanır (yerel tahmin): iPad'in eklemeyi kutusunda tuttuğunu bilemez
    await waitFor(() => strandedStatus(telefon.getState().devices, Date.now()) !== undefined, 20_000);

    const once = Date.now();
    await telefon.resetDevice();
    expect(telefon.getState().leftBehind).toBeUndefined();
    // Onu tanımayan eşlerin cevabı beklenmedi (leaveWaitMs 4 sn): yalnız bulut kutusuna bırakıldı
    expect(Date.now() - once).toBeLessThan(3_000);

    // iPad açılır: eklemeyi, Mac'in ve telefonun ayrılışını işler; telefon onun listesinde kalmaz
    await ipad.unlock();
    await waitFor(() => ipad.getState().devices.length === 1, 20_000);
  }, 90_000);
});
