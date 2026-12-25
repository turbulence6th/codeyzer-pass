// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { LocalCipher } from '@/core/crypto/LocalCipher';
import { SyncEngine, type RemoteRemoval } from '@/core/sync/SyncEngine';
import { cihazOlustur, eslestir, parolaKaydi, senkronize, type TestCihazi } from './coreTestHelpers';

/**
 * Başka cihazdan gelen silme (KASA_VE_ANAHTARLAR.md 3.6 › Son silinenler): silme işaretinin üstüne yazacağı okunabilir kayıt,
 * yazılmadan önce uygulamaya verilir (onRemoteRemovals); uygulama onu bu cihazın son silinenlerine koyar. Eşitleme
 * değişmez: silme işareti yine yazılır ve aktarılır.
 */
async function dinleyenCihaz(name: string): Promise<TestCihazi & { gelenler: RemoteRemoval[]; yenilenen: string[] }> {
  const cihaz = await cihazOlustur(name, 'ios');
  const gelenler: RemoteRemoval[] = [];
  const yenilenen: string[] = [];
  const engine = await SyncEngine.open({
    identity: await DeviceIdentity.restore(cihaz.exported),
    cipher: await LocalCipher.fromRawKey(cihaz.rawKey),
    records: cihaz.records,
    registryStore: cihaz.registryStore,
    conflicts: cihaz.conflicts,
    now: cihaz.now,
    onRemoteRemovals: async (removed) => {
      // Verildiği an kayıt diskte henüz silinmemiş olmalı
      for (const { lost } of removed) expect((await cihaz.records.get(lost.id))?.deleted).toBe(false);
      gelenler.push(...removed);
    },
    onSupersededRemovals: async (ids) => {
      yenilenen.push(...ids);
    },
  });
  return { ...cihaz, engine, gelenler, yenilenen };
}

describe('SyncEngine - başka cihazdan gelen silme (son silinenler)', () => {
  it('silme işaretinin ezdiği kayıt, üstüne yazılmadan önce şifreli haliyle ve silme damgasıyla verilmeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await dinleyenCihaz('iPhone');
    await eslestir(mac, iphone);
    const kayit = await mac.engine.save(parolaKaydi('GitHub', 'gizli-parola'));
    await senkronize(mac, iphone);
    expect(iphone.gelenler).toEqual([]);

    mac.saat.ilerlet(1000);
    await mac.engine.remove(kayit.id);
    await senkronize(mac, iphone);

    expect(await iphone.engine.get(kayit.id)).toBeUndefined();
    const [gelen, ...fazla] = iphone.gelenler;
    expect(fazla).toEqual([]);
    expect(gelen.lost.id).toBe(kayit.id);
    expect(gelen.lost.deleted).toBe(false);
    expect(gelen.by).toBe((await mac.records.get(kayit.id))?.hlc);
    // Bu cihazın yerel anahtarıyla açılır: içerik silinmeden önceki hal
    const cipher = await LocalCipher.fromRawKey(iphone.rawKey);
    expect((await cipher.decryptRecord(gelen.lost)).payload).toEqual(kayit.payload);
  });

  it('yerel silmede, zaten silinmiş ya da hiç görülmemiş kayıtta verilmemeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await dinleyenCihaz('iPhone');
    await eslestir(mac, iphone);
    const ikisinde = await mac.engine.save(parolaKaydi('GitHub'));
    await senkronize(mac, iphone);

    // Yerel silme: uygulama kendisi saklar (VaultApp.deleteRecord)
    iphone.saat.ilerlet(1000);
    await iphone.engine.remove(ikisinde.id);
    // Karşıdan aynı kaydın (daha yeni) silme işareti gelir: kayıt bu cihazda zaten silinmiş
    mac.saat.ilerlet(2000);
    await mac.engine.remove(ikisinde.id);
    // Bu cihazın hiç görmediği kayıt: eklenip silindikten sonra gelir
    const gorulmemis = await mac.engine.save(parolaKaydi('Banka'));
    await mac.engine.remove(gorulmemis.id);
    await senkronize(mac, iphone);

    expect(iphone.gelenler).toEqual([]);
    // Aynı içeriğin birbirini görmeden yazılan iki silmesi: saklanan hal hâlâ son içeriktir
    expect(iphone.yenilenen).toEqual([]);
  });

  it('kayıt başka cihazda geri yüklenip değiştirildikten sonra yeniden silinirse yalnız yeni silme gelen cihaza bildirilmeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const iphone = await dinleyenCihaz('iPhone');
    await eslestir(mac, iphone);
    const kayit = await mac.engine.save(parolaKaydi('GitHub', 'eski-parola'));
    await senkronize(mac, iphone);
    mac.saat.ilerlet(1000);
    await mac.engine.remove(kayit.id);
    await senkronize(mac, iphone);
    expect(iphone.gelenler.map(({ lost }) => lost.id)).toEqual([kayit.id]);

    // iPhone uzakta: Mac geri yükler, değiştirir, yeniden siler; iPhone yalnız son silme işaretini alır
    mac.saat.ilerlet(1000);
    await mac.engine.save(parolaKaydi('GitHub', 'eski-parola'), kayit.id);
    mac.saat.ilerlet(1000);
    await mac.engine.save(parolaKaydi('GitHub', 'yeni-parola'), kayit.id);
    mac.saat.ilerlet(1000);
    await mac.engine.remove(kayit.id);
    await senkronize(mac, iphone);

    // iPhone'un sakladığı hal artık son içerik değil: uygulama onu bırakır
    expect(iphone.gelenler).toHaveLength(1);
    expect(iphone.yenilenen).toEqual([kayit.id]);
  });

  it('önceki sürüm (dinleyicisiz motor) silme işaretini aynı biçimde almalı; geri yüklenen kayıt ona da gitmeli', async () => {
    const mac = await dinleyenCihaz('Mac');
    const onceki = await cihazOlustur('Eski iPhone', 'ios');
    await eslestir(mac, onceki);
    const kayit = await onceki.engine.save(parolaKaydi('GitHub', 'p1'));
    await senkronize(onceki, mac);

    onceki.saat.ilerlet(1000);
    await onceki.engine.remove(kayit.id);
    await senkronize(onceki, mac);
    const [gelen] = mac.gelenler;
    expect(gelen.lost.id).toBe(kayit.id);

    // Geri yükleme yeni bir yerel yazmadır: aynı kimlik, silme işaretinden yeni damga ("son yazan kazanır")
    mac.saat.ilerlet(1000);
    const cipher = await LocalCipher.fromRawKey(mac.rawKey);
    await mac.engine.save((await cipher.decryptRecord(gelen.lost)).payload as ReturnType<typeof parolaKaydi>, kayit.id);
    await senkronize(mac, onceki);

    expect((await onceki.engine.get(kayit.id))?.payload?.data.parola).toBe('p1');
  });
});
