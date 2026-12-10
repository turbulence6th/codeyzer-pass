// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { LocalCipher } from '@/core/crypto/LocalCipher';
import { HybridLogicalClock } from '@/core/hlc';
import { conflictKey } from '@/core/ports';
import { SyncEngine, type EngineChange } from '@/core/sync/SyncEngine';
import type { DevicePlatform, VaultRecord } from '@/core/types';
import { cihazOlustur, eslestir, parolaKaydi, senkronize, yenidenAc, type TestCihazi } from './coreTestHelpers';

const SANIYE = 1000;

/**
 * Önceki sürümü taklit eder: kaydın geçmişini diske yazmaz (önceki sürümün yerel şifrelemesi yazmazdı, gönderdiği kayıt
 * diskten okunur) ve çakışma aramaz.
 */
async function oncekiSurum(name: string, platform: DevicePlatform): Promise<TestCihazi & { yukselt(): Promise<TestCihazi> }> {
  const cihaz = await cihazOlustur(name, platform);
  const putMany = cihaz.records.putMany.bind(cihaz.records);
  cihaz.records.putMany = (kayitlar) => putMany(kayitlar.map(({ historyIv: _iv, history: _gecmis, ...kayit }) => kayit));
  const engine = await SyncEngine.open({
    identity: await DeviceIdentity.restore(cihaz.exported),
    cipher: await LocalCipher.fromRawKey(cihaz.rawKey),
    records: cihaz.records,
    registryStore: cihaz.registryStore,
    now: cihaz.now,
  });
  /** Aynı depoyla bu sürüme yerinde yükseltir. */
  const yukselt = async () => {
    cihaz.records.putMany = putMany;
    return yenidenAc(cihaz);
  };
  return { ...cihaz, engine, yukselt };
}

/** İki cihaz eşleşir, Mac'teki kayıt iPhone'a eşitlenir. */
async function ikiCihaz(iphoneOnceki = false) {
  const mac = await cihazOlustur('Mac', 'macos');
  const iphone = iphoneOnceki ? await oncekiSurum('iPhone', 'ios') : await cihazOlustur('iPhone', 'ios');
  await eslestir(mac, iphone);
  const kayit = await mac.engine.save(parolaKaydi('GitHub', 'ilk'));
  await senkronize(mac, iphone);
  return { mac, iphone, kayit };
}

/** Cihaz kaydı, öbür cihazı görmeden değiştirir: saati ilerletilir, yeni parolayla yazar. */
async function degistir(cihaz: TestCihazi, id: string, parola: string, sonra = SANIYE): Promise<VaultRecord> {
  cihaz.saat.ilerlet(sonra);
  return cihaz.engine.save(parolaKaydi('GitHub', parola), id);
}

const olaylar = (cihaz: TestCihazi): EngineChange[] => {
  const liste: EngineChange[] = [];
  cihaz.engine.onChange((change) => liste.push(change));
  return liste;
};

describe('SyncEngine - aynı anda düzenleme (inceleme bulgusu S7)', () => {
  it('yerel yazma geçmişini taşımalı: yeni kayıtta kendi damgası, eşitlenmiş halin üstünde onun damgası da', async () => {
    const { mac, iphone, kayit } = await ikiCihaz();

    const ikinci = await degistir(iphone, kayit.id, 'ikinci');

    expect(kayit.history).toEqual([kayit.hlc]);
    expect(ikinci.history).toEqual([ikinci.hlc, kayit.hlc]);
    // Eşitlenen hal geçmişiyle gider ve diskte ayrı şifreli durur
    await senkronize(iphone, mac);
    expect((await mac.engine.get(kayit.id))?.history).toEqual([ikinci.hlc, kayit.hlc]);
    // Diskte açık duran yalnız halin kendi damgası: geçmişin önceki girdisi şifreli
    expect(JSON.stringify(await mac.records.get(kayit.id))).not.toContain(kayit.hlc);
  });

  it('iki cihaz birbirini görmeden değiştirince ezilen hal, değişikliği yapan cihazda saklanmalı ve bildirilmeli', async () => {
    const { mac, iphone, kayit } = await ikiCihaz();
    const macinki = await degistir(mac, kayit.id, 'mac-parolasi', SANIYE);
    const iphoneunki = await degistir(iphone, kayit.id, 'iphone-parolasi', 2 * SANIYE);
    const macOlaylari = olaylar(mac);

    await senkronize(mac, iphone);

    // Son yazan kazanır: iki cihazda da iPhone'unki
    expect((await mac.engine.get(kayit.id))?.payload?.data.parola).toBe('iphone-parolasi');
    expect((await iphone.engine.get(kayit.id))?.payload?.data.parola).toBe('iphone-parolasi');
    // Mac'in değişikliği kaybolmadı: Mac'te saklı, bir kez bildirildi
    const [cakisma, ...fazla] = await mac.engine.conflicts();
    expect(fazla).toEqual([]);
    expect(cakisma.lost.id).toBe(kayit.id);
    expect(cakisma.lost.hlc).toBe(macinki.hlc);
    expect(cakisma.winner).toBe(iphoneunki.hlc);
    expect((await mac.engine.openConflict(cakisma))?.payload?.data.parola).toBe('mac-parolasi');
    expect(macOlaylari.filter((change) => change.conflicts).map((change) => change.conflicts)).toEqual([[kayit.id]]);
    // Kazanan cihazda bildirilecek bir şey yok
    expect(await iphone.engine.conflicts()).toEqual([]);
  });

  it('art arda yapılan değişikliklerde çakışma olmamalı (ara halleri görmeyen cihazda da)', async () => {
    const { mac, iphone, kayit } = await ikiCihaz();
    await degistir(mac, kayit.id, 'mac');
    await senkronize(mac, iphone);

    // iPhone iki kez değiştirir; Mac aradakini hiç görmez
    await degistir(iphone, kayit.id, 'iphone-1');
    await degistir(iphone, kayit.id, 'iphone-2');
    await senkronize(iphone, mac);
    await degistir(mac, kayit.id, 'mac-2');
    await senkronize(mac, iphone);

    expect((await iphone.engine.get(kayit.id))?.payload?.data.parola).toBe('mac-2');
    expect(await mac.engine.conflicts()).toEqual([]);
    expect(await iphone.engine.conflicts()).toEqual([]);
  });

  it('üç cihazda yalnız değişikliği ezilen cihaz bildirmeli; aktaran bildirmemeli', async () => {
    const { mac, iphone, kayit } = await ikiCihaz();
    const tablet = await cihazOlustur('Tablet', 'android');
    await eslestir(mac, tablet);
    await eslestir(iphone, tablet);
    await senkronize(mac, tablet);
    tablet.saat.ilerlet(10 * SANIYE);

    await degistir(mac, kayit.id, 'mac', SANIYE);
    await degistir(iphone, kayit.id, 'iphone', 2 * SANIYE);
    // Tablet önce Mac'inkini alır, sonra onu içermeyen iPhone'unkini
    await senkronize(tablet, mac);
    await senkronize(tablet, iphone);
    await senkronize(mac, tablet);
    await senkronize(iphone, mac);

    expect(await tablet.engine.conflicts()).toEqual([]);
    expect(await iphone.engine.conflicts()).toEqual([]);
    expect(await mac.engine.conflicts()).toHaveLength(1);
  });

  it('başka cihazda silinen kayıttaki değişiklik saklanmalı; ezilen silme saklanmamalı (kayıt geri gelir)', async () => {
    const { mac, iphone, kayit } = await ikiCihaz();
    await degistir(mac, kayit.id, 'mac');
    iphone.saat.ilerlet(2 * SANIYE);
    await iphone.engine.remove(kayit.id);

    await senkronize(mac, iphone);

    expect(await mac.engine.get(kayit.id)).toBeUndefined();
    const [cakisma] = await mac.engine.conflicts();
    expect((await mac.engine.openConflict(cakisma))?.payload?.data.parola).toBe('mac');

    // Ters yönde: silme ezilir, kayıt geri gelir; saklanacak içerik yok
    const ikinci = await ikiCihaz();
    ikinci.mac.saat.ilerlet(SANIYE);
    await ikinci.mac.engine.remove(ikinci.kayit.id);
    await degistir(ikinci.iphone, ikinci.kayit.id, 'iphone', 2 * SANIYE);
    await senkronize(ikinci.mac, ikinci.iphone);
    expect((await ikinci.mac.engine.get(ikinci.kayit.id))?.payload?.data.parola).toBe('iphone');
    expect(await ikinci.mac.engine.conflicts()).toEqual([]);
  });

  it('saklanan çakışma yeniden açılışta kalmalı, silinince gitmeli; geri yüklenen hal karşıda çakışma çıkarmamalı', async () => {
    const { mac, iphone, kayit } = await ikiCihaz();
    await degistir(mac, kayit.id, 'mac');
    await degistir(iphone, kayit.id, 'iphone', 2 * SANIYE);
    await senkronize(mac, iphone);

    const yeniden = await yenidenAc(mac);
    const [cakisma] = await yeniden.engine.conflicts();
    const kaybolan = await yeniden.engine.openConflict(cakisma);
    // Kullanıcı Mac'tekini geri yükler: yeni bir değişiklik, kasadakinin üstüne
    await yeniden.engine.save(kaybolan!.payload!, kayit.id);
    await yeniden.engine.dropConflicts([conflictKey(cakisma)]);
    await senkronize(yeniden, iphone);

    expect(await yeniden.engine.conflicts()).toEqual([]);
    expect((await iphone.engine.get(kayit.id))?.payload?.data.parola).toBe('mac');
    expect(await iphone.engine.conflicts()).toEqual([]);
  });

  describe('önceki sürümle (geçmiş taşımayan)', () => {
    it('önceki sürümün değişikliği bilinmiyor sayılmalı: çakışma bildirilmemeli, eşitleme iki yönde sürmeli', async () => {
      const { mac, iphone, kayit } = await ikiCihaz(true);
      await degistir(mac, kayit.id, 'mac');
      await degistir(iphone, kayit.id, 'iphone', 2 * SANIYE);

      await senkronize(mac, iphone);

      expect((await mac.engine.get(kayit.id))?.payload?.data.parola).toBe('iphone');
      expect(await mac.engine.conflicts()).toEqual([]);
      // Önceki sürüm yeni sürümün kaydını alır ve onun değişikliği yeniye gider
      const yeni = await mac.engine.save(parolaKaydi('GitLab'));
      await degistir(iphone, kayit.id, 'iphone-2');
      await senkronize(iphone, mac);
      expect((await iphone.engine.get(yeni.id))?.payload?.metadata.serviceName).toBe('GitLab');
      expect((await mac.engine.get(kayit.id))?.payload?.data.parola).toBe('iphone-2');
    });

    it('önceki sürümden yerinde yükseltilen cihazlar geçmişsiz kayıtta da çakışmayı tanımalı', async () => {
      const eskiMac = await oncekiSurum('Mac', 'macos');
      const eskiIphone = await oncekiSurum('iPhone', 'ios');
      await eslestir(eskiMac, eskiIphone);
      const kayit = await eskiMac.engine.save(parolaKaydi('GitHub', 'ilk'));
      const slack = await eskiMac.engine.save(parolaKaydi('Slack', 'ilk'));
      await senkronize(eskiMac, eskiIphone);
      expect((await eskiIphone.records.get(kayit.id))?.history).toBeUndefined();

      const mac = await eskiMac.yukselt();
      const iphone = await eskiIphone.yukselt();
      const macinki = await degistir(mac, kayit.id, 'mac');
      const iphoneunki = await degistir(iphone, kayit.id, 'iphone', 2 * SANIYE);
      // Mac'in geçmişsiz Slack halini iPhone görmüştü: sırayla düzenleme, çakışma değil. Uygulamanın var olan kaydı tam
      // içeriğinden yeniden kurduğu yoldan
      await iphone.engine.update([slack.id], () => [{ id: slack.id, payload: parolaKaydi('Slack', 'iphone') }]);
      await senkronize(mac, iphone);

      // Önceki sürümün yazdığı geçmişsiz hal kendi damgasıyla sayıldı: iPhone'un değişikliği onun üstüne, Mac'inkini görmeden
      expect(iphoneunki.history).toEqual([iphoneunki.hlc, kayit.hlc]);
      expect((await mac.engine.conflicts()).map((cakisma) => cakisma.lost.hlc)).toEqual([macinki.hlc]);
      expect(await iphone.engine.conflicts()).toEqual([]);
      expect(await mac.engine.get(kayit.id)).toEqual(await iphone.engine.get(kayit.id));
    });

    it('geçmişi düşüren önceki sürümden geçen hal, üstüne yazılınca yazanın değişikliğini içermiş sayılmalı', async () => {
      // Mac (yeni) → iPhone (önceki: geçmişi düşürür) → tablet (yeni) değiştirir → Mac: çakışma yok
      const { mac, iphone, kayit } = await ikiCihaz(true);
      const tablet = await cihazOlustur('Tablet', 'android');
      await eslestir(mac, tablet);
      await eslestir(iphone, tablet);
      tablet.saat.ilerlet(10 * SANIYE);
      await degistir(mac, kayit.id, 'mac');
      await senkronize(mac, iphone);
      await senkronize(tablet, iphone);
      expect((await tablet.engine.get(kayit.id))?.history).toBeUndefined();

      await degistir(tablet, kayit.id, 'tablet');
      await senkronize(tablet, mac);

      expect((await mac.engine.get(kayit.id))?.payload?.data.parola).toBe('tablet');
      expect(await mac.engine.conflicts()).toEqual([]);
    });
  });

  describe('gelen geçmiş doğrulanır', () => {
    /** iPhone'un Mac'e, geçmişi elle verilmiş bir hal gönderdiği mektup; halin damgasını döner. */
    const gonder = async (iphone: TestCihazi, mac: TestCihazi, id: string, history: (hlc: string) => unknown) => {
      iphone.saat.ilerlet(5 * SANIYE);
      const hlc = HybridLogicalClock.format({ wallMs: iphone.now(), counter: 0, nodeId: iphone.engine.deviceId });
      const hal = { id, hlc, deleted: false, payload: parolaKaydi('GitHub', 'gelen'), history: history(hlc) } as VaultRecord;
      await mac.engine.receiveLetter(await iphone.engine.sealUpdate(mac.engine.deviceId, [hal], []));
      return hlc;
    };
    const ileriDamga = (mac: TestCihazi) =>
      HybridLogicalClock.format({ wallMs: mac.now() + 60 * SANIYE, counter: 0, nodeId: mac.engine.deviceId });

    it('halin kendi damgası olmayan geçmiş geçersiz sayılmalı: hal bilinmiyor, çakışma bildirilmez, geçmişsiz saklanır', async () => {
      const { mac, iphone, kayit } = await ikiCihaz();
      await degistir(mac, kayit.id, 'mac');

      await gonder(iphone, mac, kayit.id, () => [ileriDamga(mac)]);

      expect((await mac.engine.get(kayit.id))?.payload?.data.parola).toBe('gelen');
      expect((await mac.engine.get(kayit.id))?.history).toBeUndefined();
      expect(await mac.engine.conflicts()).toEqual([]);
    });

    it('halin damgasından yeni girdi kapsamaz: geleceğe damgalı girdiyle bu cihazın değişikliği gizlenemez', async () => {
      const { mac, iphone, kayit } = await ikiCihaz();
      await degistir(mac, kayit.id, 'mac');

      const hlc = await gonder(iphone, mac, kayit.id, (own) => [own, ileriDamga(mac)]);

      // İleri tarihli girdi atıldı: Mac'in değişikliği kapsanmıyor, saklandı
      const [cakisma] = await mac.engine.conflicts();
      expect(cakisma?.winner).toBe(hlc);
      expect((await mac.engine.get(kayit.id))?.history).toEqual([hlc]);
    });
  });
});
