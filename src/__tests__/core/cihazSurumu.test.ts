// @vitest-environment node
/**
 * Cihazın duyurduğu Codeyzer Pass sürümü (KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü; 27 Aralık 2026): cihaz bilgisinin isteğe
 * bağlı appVersion alanı, yalnız cihazın kendi imzaladığı duyurudan üye görünümüne girer. Önceki sürüm alanı bilmez: işlemi
 * olduğu gibi saklar ve aktarır (imzalanan gövde hedefin bütünüdür), üye görünümüne almaz.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { DeviceRegistry } from '@/core/sync/DeviceRegistry';
import { HybridLogicalClock } from '@/core/hlc';
import type { DevicePublicInfo, RegistryOp } from '@/core/types';
import { cihazOlustur, eslestir, senkronize } from './coreTestHelpers';

describe('cihaz listesinde Codeyzer Pass sürümü', () => {
  let a: DeviceIdentity;
  let b: DeviceIdentity;

  beforeAll(async () => {
    a = (await DeviceIdentity.create('Mac', 'macos')).identity;
    b = (await DeviceIdentity.create('iPhone', 'ios')).identity;
  });

  const ts = (wallMs: number, yapan: DeviceIdentity) => HybridLogicalClock.format({ wallMs, counter: 0, nodeId: yapan.deviceId });
  const ekle = (yapan: DeviceIdentity, hedef: DevicePublicInfo, zaman: number) => DeviceRegistry.createAddOp(yapan, hedef, ts(zaman, yapan));
  const eslesme = async () => [await ekle(a, b.publicInfo, 1), await ekle(b, a.publicInfo, 2)];
  const surumu = async (islemler: RegistryOp[]) => (await DeviceRegistry.load(a.publicInfo, islemler)).getDevice(b.deviceId)?.appVersion;

  it('cihazın kendi duyurusundaki sürüm üye görünümüne girer; en son duyurusu geçerlidir', async () => {
    const ilk = await ekle(b, { ...b.listedInfo, appVersion: '4.2.0' }, 3);
    const sonraki = await ekle(b, { ...b.listedInfo, appVersion: '4.2.1' }, 4);

    expect(await surumu([...(await eslesme()), ilk])).toBe('4.2.0');
    expect(await surumu([...(await eslesme()), sonraki, ilk])).toBe('4.2.1');
  });

  it('sürümsüz duyuru (önceki sürüm) sürümü bilinmez yapar; hiç duyurmamış cihazın sürümü bilinmez', async () => {
    const surumlu = await ekle(b, { ...b.listedInfo, appVersion: '4.2.0' }, 3);
    const eskiden = await ekle(b, b.listedInfo, 4);

    expect(await surumu(await eslesme())).toBeUndefined();
    expect(await surumu([...(await eslesme()), surumlu, eskiden])).toBeUndefined();
  });

  it('başkasının eklemesindeki sürüm sayılmaz; sürüm numarası olmayan değer yok sayılır', async () => {
    const baskasi = await ekle(a, { ...b.listedInfo, appVersion: '9.9.9' } as DevicePublicInfo, 3);
    const bozuk = await ekle(b, { ...b.listedInfo, appVersion: '4.2.0 <b>' }, 4);
    const sayi = await ekle(b, { ...b.listedInfo, appVersion: 420 } as unknown as DevicePublicInfo, 5);

    expect(await surumu([...(await eslesme()), baskasi])).toBeUndefined();
    expect(await surumu([...(await eslesme()), bozuk])).toBeUndefined();
    expect(await surumu([...(await eslesme()), sayi])).toBeUndefined();
  });

  it('sürümlü duyuru doğrulanır, olduğu gibi saklanır ve aktarılır (önceki sürüm de alanı bilmeden böyle yapar)', async () => {
    const duyuru = await ekle(b, { ...b.listedInfo, appVersion: '4.2.0' }, 3);
    const registry = await DeviceRegistry.load(a.publicInfo, await eslesme());

    expect(await DeviceRegistry.verifyOp(duyuru)).toBe(true);
    expect((await registry.merge([JSON.parse(JSON.stringify(duyuru))], { remote: true })).accepted).toHaveLength(1);
    expect(registry.getOpsByIds([duyuru.opId])[0]).toEqual(duyuru);
    expect(registry.getDevice(b.deviceId)?.name).toBe('iPhone');
  });

  it('motor sürümü verilmişse duyuruya koyar; eş eşitlemeyle öğrenir, ad değişikliği sürümü korur', async () => {
    const mac = await cihazOlustur('Mac', 'macos', { appVersion: '4.2.0' });
    const iphone = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, iphone);

    await mac.engine.announce(mac.identity.withName('Mac mini'));
    await senkronize(mac, iphone);

    expect(mac.engine.registry.announcedSelf()?.appVersion).toBe('4.2.0');
    expect(iphone.engine.registry.getDevice(mac.identity.deviceId)).toMatchObject({ name: 'Mac mini', appVersion: '4.2.0' });
    // Sürümü verilmemiş motor alanı yazmaz
    await iphone.engine.announce(iphone.identity);
    expect(iphone.engine.registry.announcedSelf()).not.toHaveProperty('appVersion');
  });
});
