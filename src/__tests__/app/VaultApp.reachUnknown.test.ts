// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { DeviceView } from '../../app/VaultApp';
import { peerHas, reachOf } from '../../app/reach';
import { HybridLogicalClock } from '../../core';
import { peerStatusFor } from '../../ui/components/PeerStatus';
import { guncel, hepsiGuncel, kayit, konusmuyor, MemoryCloud, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * Ulaştığı bilinmeyen değişiklik (POSTA_VE_BULUT.md 3.8; gerçek cihazlarda, 25 Aralık 2026): Redmi kaydı değiştirdi, Samsung'a
 * mektubu Samsung'un bulut kutusunda bekliyordu (Redmi doğru olarak "Drive'da bekliyor" diyordu). Fedora değişikliği
 * Redmi'den, Samsung'la son eşitlemesinden sonra aldı; Samsung almamıştı. Fedora'da Samsung yeşil onayla "eşitlendi",
 * kaydın satırı "Eşitlendi" diyordu: değişikliğin damgası Fedora'nın Samsung için ölçtüğü sınırın (through) içindeydi.
 *
 * Burada: iPhone (Redmi'nin yerine) evden uzakta, Mac (Fedora) ve iPad (Samsung) evde; üçünün de bulut kutusu var. iPhone'un
 * değişikliği iPad'e bulut kutusundan gider (mektup iPad'i "yolda" sayar: Mac ona aktarmaz).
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
  const app = new VaultApp(platform, { backupIterations: async () => 1_000 });
  acik.push(app);
  return app;
}

async function ucCihaz() {
  const hub = new NetworkHub();
  const bulut = new MemoryCloud();
  const aglar = { mac: hub.join(), telefon: hub.join(), ipad: hub.join() };
  const macPlatformu = testPlatform({ network: aglar.mac, cloud: bulut.join() });
  const mac = uygulama(macPlatformu.platform);
  const telefon = uygulama(testPlatform({ network: aglar.telefon, cloud: bulut.join(), platform: 'ios' }).platform);
  const ipad = uygulama(testPlatform({ network: aglar.ipad, cloud: bulut.join(), platform: 'ios' }).platform);
  await mac.start();
  await mac.createVault('Mac');
  await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
  for (const [app, ad] of [
    [telefon, 'iPhone'],
    [ipad, 'iPad'],
  ] as const) {
    await app.start();
    await mac.startInvite();
    const davet = mac.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const katilim = app.joinWithCode(ad, davet.qr);
    await waitFor(() => mac.getState().pairing?.stage === 'confirm');
    mac.confirmPairing(true);
    await katilim;
  }
  const hepsi = [mac, telefon, ipad];
  await waitFor(() => hepsi.every((app) => app.getState().devices.length === 3 && app.getState().records.length === 1), 15_000);
  await waitFor(() => hepsiGuncel(hepsi) && hepsi.every(konusmuyor), 15_000);
  const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
  const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
  const kayitOf = (app: VaultApp, site: string) => app.getState().records.find((record) => record.metadata.serviceName === site);
  const kart = (app: VaultApp, hedef: VaultApp) => app.getState().devices.find((device) => device.info.deviceId === kimlik(hedef)) as DeviceView;
  const ulasti = (hedef: VaultApp, site: string) => {
    const surum = kayitOf(mac, site);
    const through = kart(mac, hedef)?.through;
    return !!surum && !!through && HybridLogicalClock.compare(through, surum.hlc) >= 0;
  };

  /**
   * Olay: iPhone evden uzakta değişiklik yapar (mektupları Mac'in ve iPad'in bulut kutusunda, ikisi de henüz almaz), sonra
   * Mac iPad'le aynı ağda eşitlenir (sınır iPhone'un değişikliğinin damgasını geçer), iPad evden çıkar, Mac iPhone'un
   * mektubunu ancak şimdi alır.
   */
  const olay = async (eslendikten?: () => void) => {
    // Mac ve iPad iCloud kutularından okuyor (son yedi günde iPhone'un mektubunu aldılar; Z4): iPhone'un mektubu onları
    // yolda sayar, Mac iPad'e aktarmaz. Kanıt olmasaydı Mac aktarırdı (VaultApp.zincir.test.ts)
    const telefonBilgisi = (telefon as unknown as { syncMeta: Record<string, { boxes?: Record<string, number> }> }).syncMeta;
    for (const app of [mac, ipad]) telefonBilgisi[kimlik(app)] = { ...telefonBilgisi[kimlik(app)], boxes: { icloud: Date.now() } };
    hub.leave(aglar.telefon.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(telefon)));
    bulut.muted.add(kimlik(mac));
    bulut.muted.add(kimlik(ipad));
    await telefon.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const telefondan = (kutu: string) => [...(bulut.boxes.get(kutu)?.entries() ?? [])].filter(([, letter]) => letter.from === kimlik(telefon));
    await waitFor(() => telefondan(kimlik(mac)).length > 0 && telefondan(kimlik(ipad)).length > 0, 10_000);
    // Mac'in kutusundaki mektup bir kenarda bekler: Mac onu iPad'le eşitlendikten sonra alacak
    const bekleyen = telefondan(kimlik(mac));
    bekleyen.forEach(([id]) => bulut.boxes.get(kimlik(mac))?.delete(id));
    await new Promise((resolve) => setTimeout(resolve, 5));

    // Mac iPad'le aynı ağda eşitlenir: sınır iPhone'un değişikliğinin damgasından ileride
    await mac.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => siteler(ipad).includes('Figma'), 10_000);
    await mac.syncNow();
    await waitFor(() => ulasti(ipad, 'Figma') && guncel(mac, ipad), 10_000);
    expect(siteler(mac)).not.toContain('Slack');
    eslendikten?.();

    hub.leave(aglar.ipad.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(ipad)));
    bekleyen.forEach(([id, letter]) => bulut.boxes.get(kimlik(mac))?.set(id, letter));
    mac.onForeground();
    await waitFor(() => siteler(mac).includes('Slack') && konusmuyor(mac), 10_000);
    // iPad değişikliği almadı: mektubu bulut kutusunda bekliyor
    expect(siteler(ipad)).not.toContain('Slack');
    return kayitOf(mac, 'Slack') as NonNullable<ReturnType<typeof kayitOf>>;
  };

  return { hub, bulut, aglar, mac, macDeposu: macPlatformu.storage, telefon, ipad, kimlik, siteler, kayitOf, kart, olay };
}

describe('ulaştığı bilinmeyen değişiklik (Redmi, Fedora, Samsung; 25 Aralık 2026)', () => {
  it('başka cihazın değişikliği eşle son eşitlemeden sonra geldiyse eşte sayılmamalı; eşitlenince sayılmalı', async () => {
    const { hub, aglar, mac, macDeposu, ipad, kimlik, siteler, kart, olay } = await ucCihaz();
    const slack = await olay();
    // Damga sınırın içinde: önceki sürüm "Eşitlendi" diyordu
    expect(HybridLogicalClock.compare(kart(mac, ipad).through as string, slack.hlc)).toBeGreaterThan(0);

    // Kaydın satırı: ulaştığı bilinmiyor (Mac aktarmadı: mektup iPad'i yolda sayıyordu); üstteki sayı iPad'i saymaz
    expect(reachOf(kart(mac, ipad), slack)).toBe('elsewhere');
    expect(peerHas(kart(mac, ipad), slack)).toBe(false);
    // Kart ve kenar çubuğu: yeşil onay değil, gri saat ve "Gidecek değişiklik yok · an" ("Son eşitleme" 26 Aralık 2026'da kalktı)
    expect(kart(mac, ipad).behind).toEqual({ cloud: 0, missing: 0, elsewhere: 1 });
    const durum = peerStatusFor(mac.getState(), kart(mac, ipad), Date.now());
    expect(durum.icon).toBe('saat');
    expect(durum.text).toBe('Gidecek değişiklik yok · az önce');
    // Sayı ve açıklama yok (zincir kararı, 25 Aralık 2026)
    expect(durum.hint).toBeUndefined();
    // Uygulama yeniden açılsa da bilinir: kaydın bu cihaza geliş sırası (n) kayıtla aynı yazmada diske girer (yalnız bu
    // cihazda; mektuba, özete ve yedeğe girmez); eşin sırası (seq) eşitleme bilgisiyle (en geç bir dakikada, kilitlenince hemen)
    const diskteKayit = (JSON.parse(macDeposu.items.get('test.kayitlar') as string) as Array<{ id: string; hlc: string; n?: number }>).find(
      (record) => record.id === slack.id
    );
    const bellekte = (mac as unknown as { syncMeta: Record<string, { seq?: number }> }).syncMeta[kimlik(ipad)]?.seq;
    expect(diskteKayit?.hlc).toBe(slack.hlc);
    expect(Number.isSafeInteger(diskteKayit?.n)).toBe(true);
    expect(bellekte).toBeDefined();
    expect(diskteKayit?.n as number).toBeGreaterThan(bellekte as number);
    expect(kart(mac, ipad).seq).toBe(bellekte);

    // iPad eve döner, Mac'le eşitlenir: sınır yeniden ölçülür, uyarı kendiliğinden kalkar
    hub.arrive(aglar.ipad.address);
    await waitFor(() => siteler(ipad).includes('Slack'), 15_000);
    await waitFor(() => reachOf(kart(mac, ipad), slack) === 'reached', 15_000);
    // Ulaştığı bilinmeyen kalmadı: bağlıysa "Eşitlendi", değilse "Gidecek değişiklik yok · an" (POSTA_VE_BULUT.md 3.8 › Kart)
    await waitFor(() => {
      const durum = peerStatusFor(mac.getState(), kart(mac, ipad), Date.now());
      return kart(mac, ipad).behind.elsewhere === 0 && (durum.text === 'Eşitlendi' || durum.text.startsWith('Gidecek değişiklik yok · '));
    }, 15_000);
    expect(kart(mac, ipad).behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });

    // Kilitlenince eşitleme bilgisi diske: eşin sırası kaydınkine yetişti (yeniden açılınca da ulaştı)
    mac.lock();
    await waitFor(() => ((JSON.parse(macDeposu.items.get('test.esitleme') ?? '{}') as Record<string, { seq?: number }>)[kimlik(ipad)]?.seq ?? 0) >= (diskteKayit?.n as number));
  }, 60_000);

  it('önceki sürümün eşitleme bilgisi (eşin sırası yok): bugünkü gibi davranmalı, güncellemeden sonra yanlış uyarı çıkmamalı', async () => {
    const { mac, ipad, kimlik, kart, olay } = await ucCihaz();
    // Mac iPad'le eşitlendikten sonra bilgi önceki sürümün yazdığı gibi: sınır var, sıra yok (önceki sürüm yeni alanı bilmez)
    const slack = await olay(() => {
      const meta = (mac as unknown as { syncMeta: Record<string, { through?: string; seq?: number }> }).syncMeta;
      expect(meta[kimlik(ipad)]?.through).toBeDefined();
      delete meta[kimlik(ipad)]?.seq;
    });
    expect(reachOf(kart(mac, ipad), slack)).toBe('reached');
    expect(kart(mac, ipad).behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
    expect(peerStatusFor(mac.getState(), kart(mac, ipad), Date.now()).label).toBe('Bu cihazdan gidecek değişiklik yok');
  }, 60_000);
});

/** Mac ile iPhone aynı ağda eşleşir; telefon evden çıkar (iCloud kutuları açık). */
async function ikiCihaz() {
  const hub = new NetworkHub();
  const bulut = new MemoryCloud();
  const aglar = { mac: hub.join(), telefon: hub.join() };
  const macPlatformu = testPlatform({ network: aglar.mac, cloud: bulut.join() });
  const mac = uygulama(macPlatformu.platform);
  const telefon = uygulama(testPlatform({ network: aglar.telefon, cloud: bulut.join(), platform: 'ios' }).platform);
  await mac.start();
  await mac.createVault('Mac');
  await telefon.start();
  await mac.startInvite();
  const davet = mac.getState().pairing;
  if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
  const katilim = telefon.joinWithCode('iPhone', davet.qr);
  await waitFor(() => mac.getState().pairing?.stage === 'confirm');
  mac.confirmPairing(true);
  await katilim;
  const hepsi = [mac, telefon];
  await waitFor(() => hepsi.every((app) => app.getState().devices.length === 2) && hepsi.every(konusmuyor), 15_000);
  const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
  const kart = (app: VaultApp, hedef: VaultApp) => app.getState().devices.find((device) => device.info.deviceId === kimlik(hedef)) as DeviceView;
  const kayitOf = (app: VaultApp, site: string) => app.getState().records.find((record) => record.metadata.serviceName === site);
  const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
  return { hub, bulut, aglar, mac, macPlatformu, macDeposu: macPlatformu.storage, telefon, hepsi, kimlik, kart, kayitOf, siteler };
}

describe('eşin bu cihazın eski bir haline eşit olduğu (özet halkası; POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor)', () => {
  it('eşin durum mektubundaki özet bu cihazın önceki haliyse o hale kadar gelenler eşte sayılmalı, o hale kadarki mektuplar atılmalı', async () => {
    const { hub, bulut, aglar, mac, macDeposu, telefon, kimlik, kart, kayitOf, siteler } = await ikiCihaz();
    // Önce aynı ağda tam eşitlenirler (telefonun kendini duyurması da Mac'e geçer): sonra ikisi aynı hali taşır
    await mac.syncNow();
    // Bildikleri de aynı olmalı: yük altında telefonun bir işlemi Mac'e henüz geçmemişken ayrılırlarsa telefonun sonraki hali
    // Mac'in hiçbir haline eşit olmaz, durum mektubunun özeti halkada bulunmaz (ürün doğru davranır: bilinmeyen özet sıra vermez)
    const bildikleri = (app: VaultApp) => {
      const { records, ops } = (app as unknown as { session: { engine: { knowledge(): { records: Array<[string, string]>; ops: string[] } } } }).session.engine.knowledge();
      return JSON.stringify([records.map((record) => record.join()).sort(), [...ops].sort()]);
    };
    await waitFor(() => kart(mac, telefon).seq !== undefined && kart(telefon, mac).seq !== undefined && bildikleri(mac) === bildikleri(telefon), 15_000);
    const ilkSira = kart(mac, telefon).seq as number;
    hub.leave(aglar.telefon.address);
    await waitFor(() => !kart(mac, telefon).nearby && !kart(telefon, mac).nearby, 15_000);
    // Ayrılırken bekleyen bir işlem buluttan geçebilir: yine aynı hali taşısınlar (yoksa telefonun GitHub'dan sonraki hali
    // Mac'in hiçbir haline eşit olmaz)
    await waitFor(() => bildikleri(mac) === bildikleri(telefon), 15_000);
    // Mac bildirim almaz: telefonun durum mektubu kutusunda bekler
    bulut.muted.add(kimlik(mac));
    // Yalnız GitHub'dan sonra bırakılan: yük altında kutuda telefonun daha önceki bir mektubu da durabilir (onun özeti ilk sırayı verir)
    const onceki = new Set(bulut.boxes.get(kimlik(mac))?.keys() ?? []);
    const durumMektubu = () => [...(bulut.boxes.get(kimlik(mac))?.entries() ?? [])].some(([id, letter]) => letter.from === kimlik(telefon) && !onceki.has(id));

    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await waitFor(() => siteler(telefon).includes('GitHub'), 15_000);
    // Ulaştı bilgisi söyleme kuyruğundan beklemeden gider; kuyruğa bakılır (zamanlayıcıyı beklemeden)
    const telefonBagi = (telefon as unknown as { link: { fireTells(): Promise<void> } }).link;
    await telefonBagi.fireTells();
    await waitFor(durumMektubu, 15_000);
    // Telefon artık Mac'in bu halini taşıyor; Mac durum mektubunu okumadan yeni bir değişiklik yapar. Telefon da bildirim almaz:
    // yük altında Banka'yı hemen alıp onu da bildirmesin
    bulut.muted.add(kimlik(telefon));
    await mac.saveRecord(kayit('Banka', 'deniz', 's2', 'banka.example'));
    const github = kayitOf(mac, 'GitHub') as NonNullable<ReturnType<typeof kayitOf>>;
    const banka = kayitOf(mac, 'Banka') as NonNullable<ReturnType<typeof kayitOf>>;
    const giden = () =>
      ((JSON.parse(macDeposu.items.get('test.giden') ?? '{"peers":{}}') as { peers: Record<string, Array<{ records: Array<[string, string]> }>> }).peers[kimlik(telefon)] ?? []).flatMap(
        (letter) => letter.records.map(([id]) => id)
      );
    expect(giden()).toContain(github.id);

    // Kutudaki ilk yeni mektup telefonun GitHub'dan önceki durumu olabilir: Mac GitHub'ınkini okuyana kadar kutuya bakar
    let bakis = 0;
    await waitFor(() => {
      if (bakis++ % 40 === 0) mac.onForeground();
      return reachOf(kart(mac, telefon), github) === 'reached';
    }, 15_000);
    expect(kart(mac, telefon).seq as number).toBeGreaterThan(ilkSira);
    // Özet bugünkü halle tutmadı ama Mac'in GitHub'dan sonraki haliydi: GitHub telefonda, mektubu atıldı; Banka henüz değil
    expect(reachOf(kart(mac, telefon), github)).toBe('reached');
    expect(reachOf(kart(mac, telefon), banka)).not.toBe('reached');
    const bilgi = (mac as unknown as { syncMeta: Record<string, { seq?: number; anchors?: Array<[string, number]> }> }).syncMeta[kimlik(telefon)];
    // Özet eşin özetlerinin başında (aynı ağdaki ilk eşitlemenin özeti de onlarda: geçişli bilgi onlardan kurulur, seen.ts)
    // (yük altında telefonun bir mektubundaki geçişli bilgi sırayı özetsiz de ilerletebilir: halka mektup işlendikten sonra
    // güncellenir, B3)
    expect(bilgi?.anchors?.[0]?.[1]).toBeLessThanOrEqual(bilgi?.seq as number);
    // Aynı ağdaki ilk eşitlemenin özeti de (yük altında arada eşleşen başka bir özet de olabilir; geçişli bilgi sırayı önce
    // ilerletmişse durum mektubunun özeti eskidir, eklenmez)
    expect(bilgi?.anchors?.length).toBeGreaterThanOrEqual(1);
    await waitFor(() => !giden().includes(github.id), 10_000);
  }, 60_000);

  it('iki cihazlı kasada "ulaştığı bilinmiyor" hiç görünmemeli: aynı ağda, buluttan, iki yönde', async () => {
    const { hub, aglar, mac, telefon, hepsi, kart, siteler } = await ikiCihaz();
    // Ulaştığı bilinmeyen yalnız bulut kutusundan alınan, eşin işlediğini henüz söylemediği kendi değişikliği olabilir
    // (InTransit.taken; reach.ts): alıcının durumu gelmeden gönderen kutuya bakarsa bir an öyle görünür, hangisinin önce olduğu
    // zamanlamaya bağlı. Başka bir sebeple (sıra ya da damga sınırı tutmadı) hiç görünmez; eşitlenince o da kalmaz (sonda)
    const bilinmeyenYok = (alinanOlabilir = true) =>
      hepsi.forEach((app) =>
        app.getState().devices.forEach((device) => {
          const bilinmeyen = app.getState().records.filter((record) => !device.isSelf && reachOf(device, record) === 'elsewhere');
          expect(bilinmeyen.filter((record) => !(alinanOlabilir && device.waiting.taken?.[record.id] === record.hlc))).toEqual([]);
          expect(device.behind.elsewhere).toBe(bilinmeyen.length);
          expect(peerStatusFor(app.getState(), device, Date.now()).hint ?? '').not.toContain('ulaştığı bilinmiyor');
        })
      );
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    bilinmeyenYok();
    await waitFor(() => siteler(telefon).includes('GitHub'), 15_000);
    bilinmeyenYok();
    await telefon.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(mac).includes('Slack'), 15_000);
    bilinmeyenYok();
    hub.leave(aglar.telefon.address);
    await waitFor(() => !kart(mac, telefon).nearby, 15_000);
    await telefon.saveRecord(kayit('Notion', 'deniz', 's3', 'notion.so'));
    bilinmeyenYok();
    await waitFor(() => siteler(mac).includes('Notion'), 15_000);
    bilinmeyenYok();
    await mac.saveRecord(kayit('Figma', 'deniz', 's4', 'figma.com'));
    await waitFor(() => siteler(telefon).includes('Figma'), 15_000);
    bilinmeyenYok();
    hub.arrive(aglar.telefon.address);
    await waitFor(() => kart(mac, telefon).nearby && kart(telefon, mac).nearby, 15_000);
    await waitFor(() => hepsiGuncel(hepsi) && hepsi.every((app) => app.getState().sync.kind === 'synced'), 15_000);
    bilinmeyenYok(false);
    // Eşitlenince iki taraf da birbirinin sırasını bilir
    expect(kart(mac, telefon).seq).toBeDefined();
    expect(kart(telefon, mac).seq).toBeDefined();
  }, 60_000);

  it('önceki sürüm arada kaydı sırasız yazdıysa eşin eski sırası o kaydı kapsamamalı, kendi değişikliği damga sınırıyla eşte kalmalı; sonraki eşitlemede sırayla kapsamalı', async () => {
    const { hub, aglar, mac, macPlatformu, macDeposu, telefon, kimlik, kart, kayitOf, siteler } = await ikiCihaz();
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await mac.saveRecord(kayit('Banka', 'deniz', 's2', 'banka.example'));
    await waitFor(() => siteler(telefon).includes('Banka'), 15_000);
    await mac.syncNow();
    const github = kayitOf(mac, 'GitHub') as NonNullable<ReturnType<typeof kayitOf>>;
    const banka = kayitOf(mac, 'Banka') as NonNullable<ReturnType<typeof kayitOf>>;
    // Damga sınırı da iki kaydı kapsamalı: sıra tek başına (durum mektubundaki eski özet, geçişli iddia) sınırı ilerletmez,
    // sırasız kalan kayıt aşağıda sınıra düşer (phase 2 incelemesi, bulgu 2: yük altında sınır henüz Banka'dan önceydi)
    await waitFor(() => {
      const kartim = kart(mac, telefon);
      const sinir = kartim.through;
      return (
        kartim.seq !== undefined &&
        kartim.behind.missing === 0 &&
        kartim.behind.elsewhere === 0 &&
        sinir !== undefined &&
        HybridLogicalClock.compare(sinir, github.hlc) >= 0 &&
        HybridLogicalClock.compare(sinir, banka.hlc) >= 0 &&
        // Telefona giden mektuplar da atılmış olmalı: yoldaki mektup damga sınırından önce denetlenir (sırasız kalan kayıt
        // "Gönderilmeyi bekliyor" görünürdü; mimari 13.5)
        ((JSON.parse(macDeposu.items.get('test.giden') ?? '{"peers":{}}') as { peers: Record<string, unknown[]> }).peers[kimlik(telefon)] ?? []).length === 0
      );
    }, 15_000);
    hub.leave(aglar.telefon.address);
    await waitFor(() => !kart(mac, telefon).nearby, 15_000);
    mac.lock();
    await mac.updateSettings({ autoSync: false });
    // Kilitte eşitleme bilgisi hemen ama eşzamansız yazılır: yük altında yeniden açılış eski sınırı okumasın
    await waitFor(() => {
      const sinir = (JSON.parse(macDeposu.items.get('test.esitleme') ?? '{}') as Record<string, { through?: string }>)[kimlik(telefon)]?.through;
      return sinir !== undefined && HybridLogicalClock.compare(sinir, banka.hlc) >= 0;
    }, 15_000);

    // Önceki sürüm GitHub'ı yeniden yazdı: sırası düştü (önceki sürümün encryptRecord'u bilmediği alanı yazmaz)
    const disk = JSON.parse(macDeposu.items.get('test.kayitlar') as string) as Array<{ id: string; n?: number }>;
    await macDeposu.setItem('test.kayitlar', JSON.stringify(disk.map(({ n, ...rest }) => (rest.id === github.id ? rest : { ...rest, n }))));
    const yeni = uygulama(macPlatformu.platform);
    await yeni.start();
    await yeni.unlock();
    await waitFor(() => kayitOf(yeni, 'GitHub') !== undefined && kart(yeni, telefon) !== undefined, 15_000);
    // Telefon gerçekten almıştı, sıra artık bunu kanıtlayamaz (kayıt geç sayılır). Bu cihazın kendi değişikliğinde damga sınırı
    // geçerli: o sürüm eşin sınırının içinde (4960d21 incelemesi, bulgu 1: önceden "Gönderilmeyi bekliyor" görünüyordu; önceki
    // sürümün yeni bir düzenlemesi sınırdan sonraki damgayı alır, reach.test.ts). Sıralı kayıtlar etkilenmez
    expect(kart(yeni, telefon).late?.[github.id]).toBeDefined();
    expect(reachOf(kart(yeni, telefon), github)).toBe('reached');
    expect(reachOf(kart(yeni, telefon), banka)).toBe('reached');
    // Kayıt yalnız bunun için yeniden yazılmaz
    expect((JSON.parse(macDeposu.items.get('test.kayitlar') as string) as Array<{ id: string; n?: number }>).find((record) => record.id === github.id)?.n).toBeUndefined();

    hub.arrive(aglar.telefon.address);
    await yeni.syncNow();
    await waitFor(() => kart(yeni, telefon).late?.[github.id] === undefined && reachOf(kart(yeni, telefon), github) === 'reached', 15_000);
    expect(kimlik(yeni)).toBe(kimlik(mac));
  }, 60_000);
});
