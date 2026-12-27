// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { openEnvelope } from '@/core/crypto/envelope';
import { bytesToUtf8 } from '@/core/encoding';
import { arrivalOf, nextArrival, UNKNOWN_ARRIVAL } from '@/core/sync/arrival';
import { knowledgeDigest } from '@/core/sync/knowledge';
import type { StoredRecord } from '@/core/types';
import { cihazOlustur, eslestir, parolaKaydi, senkronize, yenidenAc } from './coreTestHelpers';

/**
 * Geliş sırası (sync/arrival.ts; POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor; 25 Aralık 2026): her kayıt sürümü bu cihazda
 * saklandığı yazmanın sırasını taşır. Sıra yalnız bu cihazındır: mektuba, özete ve gönderilen kayda girmez.
 */
describe('SyncEngine - geliş sırası', () => {
  it('her yazma sırayı bir artırmalı; sıra kayıtla aynı yazmada diske girmeli ve yeniden açılınca sürmeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    expect(mac.engine.arrivalCount()).toBe(0);
    await mac.engine.save(parolaKaydi('GitHub'), 'a');
    await mac.engine.saveMany([
      { id: 'b', payload: parolaKaydi('Banka') },
      { id: 'c', payload: parolaKaydi('Slack') },
    ]);
    await mac.engine.remove('a');
    const disk = new Map((await mac.records.getAll()).map((record) => [record.id, record.n]));
    // Aynı yazmada saklananlar aynı sırayı alır
    expect(Object.fromEntries(disk)).toEqual({ a: 3, b: 2, c: 2 });
    expect(mac.engine.arrivalCount()).toBe(3);
    expect(mac.engine.arrivals().sort((x, y) => x.id.localeCompare(y.id)).map(({ id, n }) => [id, n])).toEqual([
      ['a', 3],
      ['b', 2],
      ['c', 2],
    ]);

    const yeniden = await yenidenAc(mac);
    expect(yeniden.engine.arrivalCount()).toBe(3);
    await yeniden.engine.save(parolaKaydi('Notion'), 'd');
    expect((await mac.records.get('d'))?.n).toBe(4);
  });

  it('sayaç dışarıda kullanılmış değerden (arrivalFloor) geri başlamamalı; cihaz listesi işlemi de sayacı artırmalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos', { arrivalFloor: 40 });
    expect(mac.engine.arrivalCount()).toBe(40);
    const ipad = await cihazOlustur('iPad', 'ios');
    await eslestir(mac, ipad);
    expect(mac.engine.arrivalCount()).toBe(41);
    await mac.engine.save(parolaKaydi('GitHub'), 'a');
    expect((await mac.records.get('a'))?.n).toBe(42);
  });

  it('gelen kayıt alıcının kendi sırasını almalı; gönderilen kayıtta ve mektupta sıra olmamalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const ipad = await cihazOlustur('iPad', 'ios', { arrivalFloor: 100 });
    await eslestir(mac, ipad);
    await mac.engine.save(parolaKaydi('GitHub'), 'a');
    const [gonderilen] = await mac.engine.recordsByIds(['a']);
    expect(gonderilen).not.toHaveProperty('n');

    const zarf = await mac.engine.sealUpdate(ipad.engine.deviceId, [gonderilen], []);
    const { plaintext } = await openEnvelope(ipad.identity, (claimed) => ipad.engine.registry.getDevice(claimed.deviceId), zarf);
    expect(bytesToUtf8(plaintext)).not.toContain('"n"');
    await ipad.engine.receiveLetter(zarf);
    expect((await ipad.records.get('a'))?.n).toBe(102);

    // Etkileşimli tur da sırayı taşımaz: Mac'in yeni kaydı iPad'de iPad'in sırasıyla (turda Mac'in eşleşme işlemi de gelir)
    await mac.engine.save(parolaKaydi('Banka'), 'b');
    await senkronize(mac, ipad);
    expect((await ipad.records.get('b'))?.n).toBe(ipad.engine.arrivalCount());
    expect(ipad.engine.arrivalCount()).toBeGreaterThan(102);
    // Kısa özet sıradan bağımsız: iki cihazın sırası farklı, özetleri aynı
    expect(await knowledgeDigest(mac.engine.knowledge())).toBe(await knowledgeDigest(ipad.engine.knowledge()));
  });

  it('gelen sürüm onu getiren eşi (src) taşımalı: mektupta ve turda; kendi yazması taşımamalı, mektuba girmemeli, yeniden açılınca sürmeli', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    const ipad = await cihazOlustur('iPad', 'ios');
    const telefon = await cihazOlustur('iPhone', 'ios');
    await eslestir(mac, ipad);
    await eslestir(ipad, telefon);
    await mac.engine.save(parolaKaydi('GitHub'), 'a');
    await ipad.engine.save(parolaKaydi('Banka'), 'b');
    expect((await ipad.records.get('b'))?.src).toBeUndefined();
    const [a] = await mac.engine.recordsByIds(['a']);
    await ipad.engine.receiveLetter(await mac.engine.sealUpdate(ipad.engine.deviceId, [a], []));
    expect((await ipad.records.get('a'))?.src).toBe(mac.engine.deviceId);
    const kaynak = (cihaz: typeof ipad) => Object.fromEntries(cihaz.engine.arrivals().map(({ id, src }) => [id, src]));
    expect(kaynak(ipad)).toEqual({ a: mac.engine.deviceId, b: undefined });
    // Aktarılan sürüm de onu getireni taşır (yazan değil): turla gelen de
    await senkronize(telefon, ipad);
    expect(kaynak(telefon)).toEqual({ a: ipad.engine.deviceId, b: ipad.engine.deviceId });
    const [aktarilan] = await ipad.engine.recordsByIds(['a']);
    expect(aktarilan).not.toHaveProperty('src');
    const { plaintext } = await openEnvelope(
      telefon.identity,
      (claimed) => telefon.engine.registry.getDevice(claimed.deviceId),
      await ipad.engine.sealUpdate(telefon.engine.deviceId, [aktarilan], [])
    );
    expect(bytesToUtf8(plaintext)).not.toContain('"src"');
    expect(kaynak(await yenidenAc(ipad))).toEqual({ a: mac.engine.deviceId, b: undefined });
    // Kendi düzenlemesi kaynağı siler: sürüm artık bu cihazın
    await ipad.engine.save(parolaKaydi('GitHub 2'), 'a');
    expect((await ipad.records.get('a'))?.src).toBeUndefined();
  });

  it('sırasız (önceki sürümün yazdığı) kayıt 0 sayılmalı ve yalnız yazmak için yeniden yazılmamalı', async () => {
    const mac = await cihazOlustur('Mac', 'macos');
    await mac.engine.save(parolaKaydi('GitHub'), 'a');
    await mac.engine.save(parolaKaydi('Banka'), 'b');
    // Önceki sürüm a'yı yeniden yazdı: sırası düştü
    const { n: _n, ...sirasiz } = (await mac.records.get('a')) as StoredRecord;
    await mac.records.putMany([sirasiz]);
    const once = JSON.stringify(await mac.records.getAll());

    const yeniden = await yenidenAc(mac);
    expect(yeniden.engine.arrivals().find((entry) => entry.id === 'a')?.n).toBe(0);
    // Sayaç diskteki en büyük sıradan sürer
    expect(yeniden.engine.arrivalCount()).toBe(2);
    expect(JSON.stringify(await mac.records.getAll())).toBe(once);
  });

  it('bozuk ya da güvenli tamsayı olmayan sıra sayılmamalı; sayaç dolunca sürüm sırasız yazılmalı ve hiçbir sıranın içinde olmamalı', async () => {
    for (const bozuk of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 2, Number.POSITIVE_INFINITY, Number.NaN, '7', null]) {
      expect(arrivalOf(bozuk)).toBeUndefined();
    }
    expect(arrivalOf(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
    expect(nextArrival(Number.MAX_SAFE_INTEGER)).toBeUndefined();

    const mac = await cihazOlustur('Mac', 'macos');
    await mac.engine.save(parolaKaydi('GitHub'), 'a');
    // Bozuk depo: dev bir değer sayacı güvenli tamsayının ötesine taşıyamaz
    await mac.records.putMany([{ ...((await mac.records.get('a')) as StoredRecord), n: 1e300 }]);
    const bozukla = await yenidenAc(mac);
    expect(bozukla.engine.arrivalCount()).toBe(0);
    expect(bozukla.engine.arrivals()[0].n).toBe(0);

    const dolu = await yenidenAc({ ...mac, secenekler: { arrivalFloor: Number.MAX_SAFE_INTEGER } });
    expect(dolu.engine.arrivalCount()).toBe(Number.MAX_SAFE_INTEGER);
    await dolu.engine.save(parolaKaydi('Banka'), 'b');
    expect((await mac.records.get('b'))?.n).toBeUndefined();
    expect(dolu.engine.arrivals().find((entry) => entry.id === 'b')?.n).toBe(UNKNOWN_ARRIVAL);
    expect(dolu.engine.arrivalCount()).toBe(Number.MAX_SAFE_INTEGER);
  });
});
