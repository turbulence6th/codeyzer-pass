// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { ALGORITHMS, ML_DSA_87 } from '@/core/crypto/algorithms';
import { openEnvelope } from '@/core/crypto/envelope';
import { base64UrlToBytes, concatBytes } from '@/core/encoding';
import { IdentityError, PairingError } from '@/core/errors';
import { PairingSession, parseInvitation } from '@/core/pairing';
import { DeviceRegistry } from '@/core/sync/DeviceRegistry';
import type { DevicePublicInfo, ExportedDeviceIdentity, RegistryOp, SealedEnvelope } from '@/core/types';
import { BASLANGIC_MS, cihazOlustur } from './coreTestHelpers';

/**
 * 4.1.0 anahtar değişimini (rotasyon) kabul etmez: 4.0.x gibi davranır (KARMA_MUHUR.md 3.14 › Anahtar değişimi; kullanıcının
 * kararı, 26 Aralık 2026). Kabul tarafı `anahtar-degisimi-calismasi` dalında, 4.2'de açılır. Örnekler o dalın üretecinin
 * yazdığı işlemlerdir (test-verileri/onceki-surumler/2026-12-26-klasik-degisim ve 2026-12-26-anahtar-degisimi): bu sürüm onları
 * 4.0.x'in (658f68b) kurallarıyla okumalı.
 */

const DSA = ML_DSA_87;
const KLASIK = new URL('../../../test-verileri/onceki-surumler/2026-12-26-klasik-degisim/ornek.json', import.meta.url);
const ML_DSA = new URL('../../../test-verileri/onceki-surumler/2026-12-26-anahtar-degisimi/ornek.json', import.meta.url);

interface Ortak {
  islemler: RegistryOp[];
  degisim: string;
  sonraki: string;
  yeniEslesme: string;
  reddedilenler: Array<{ ad: string; islem: RegistryOp }>;
}

interface KlasikOrnek extends Ortak {
  cihazlar: {
    mac: { deviceId: string; eskiEcdh: string; eskiImza: string; yeniEcdh: string; yeniImza: string; anahtarlar: string };
    iphone: { deviceId: string; kimlik: ExportedDeviceIdentity; dsaTohumu: string; anahtarlar: string };
    ipad: { deviceId: string };
  };
  mektuplar: { yeni: SealedEnvelope; eski: SealedEnvelope; metin: string };
}

interface MlDsaOrnek extends Ortak {
  cihazlar: {
    mac: { deviceId: string; ad: string; eskiAnahtar: string; yeniAnahtar: string };
    iphone: { deviceId: string; kimlik: ExportedDeviceIdentity; dsaTohumu: string };
    ipad: { deviceId: string };
  };
  mektuplar: { yeni: SealedEnvelope; eski: SealedEnvelope; metin: string };
}

const oku = <T>(adres: URL) => JSON.parse(readFileSync(adres, 'utf8')) as T;
const klasik = (bilgi?: DevicePublicInfo) => bilgi && [bilgi.ecdhPublicKey, bilgi.signingPublicKey];
const kimlikler = (registry: DeviceRegistry) => registry.trustedDevices().map((cihaz) => cihaz.deviceId).sort();

async function iphoneOf(ornek: { cihazlar: { iphone: { kimlik: ExportedDeviceIdentity; dsaTohumu: string } } }): Promise<DeviceIdentity> {
  const kimlik = await DeviceIdentity.restore(ornek.cihazlar.iphone.kimlik, ALGORITHMS);
  return kimlik.withSignature(DSA.id, base64UrlToBytes(ornek.cihazlar.iphone.dsaTohumu));
}

describe('anahtar değişimi 4.1.0\'da kapalı: 4.0.x gibi (KARMA_MUHUR.md 3.14)', () => {
  describe('klasik anahtarların değişimi (örnek 2026-12-26-klasik-degisim)', () => {
    const o = oku<KlasikOrnek>(KLASIK);
    const sira = o.islemler.findIndex((islem) => islem.opId === o.degisim);
    const gozuyle = async (islemler: RegistryOp[]) => {
      const kimlik = await iphoneOf(o);
      return DeviceRegistry.load(kimlik.publicInfo, islemler, DeviceRegistry.optionsFor(kimlik));
    };

    it('değişim geçersiz (kimlik yeni anahtarların özeti değil): o ve yeni anahtarla yapılan işlemler alınmaz, Mac eski anahtarlarıyla kalır', async () => {
      const degisim = o.islemler[sira];
      expect(await DeviceRegistry.verifyOp(degisim)).toBe(false);

      const registry = await gozuyle(o.islemler);
      expect(registry.removedOnLoad).toEqual([]);
      expect(registry.getOps().map((islem) => islem.opId).sort()).toEqual(o.islemler.slice(0, sira).map((islem) => islem.opId).sort());
      expect(klasik(registry.getDevice(o.cihazlar.mac.deviceId))).toEqual([o.cihazlar.mac.eskiEcdh, o.cihazlar.mac.eskiImza]);
      expect(kimlikler(registry)).toEqual([o.cihazlar.mac.deviceId, o.cihazlar.iphone.deviceId].sort());
      expect(registry.keyConflicts()).toEqual([]);

      // Aynı ağdaki turda gelse de alınmaz
      const once = await gozuyle(o.islemler.slice(0, sira));
      expect((await once.merge(o.islemler.slice(sira), { remote: true })).accepted).toEqual([]);
      expect(once.hasOp(o.degisim)).toBe(false);
    });

    it('reddedilenler Mac\'in anahtarlarını değiştirmez, iPad\'i eklemez, kimseyi çıkarmaz (eski anahtarla imzalılar 4.0.x gibi geçerli)', async () => {
      for (const { ad, islem } of o.reddedilenler) {
        const registry = await gozuyle(o.islemler);
        expect((await registry.merge([islem], { remote: true })).removed, ad).toEqual([]);
        expect(klasik(registry.getDevice(o.cihazlar.mac.deviceId)), ad).toEqual([o.cihazlar.mac.eskiEcdh, o.cihazlar.mac.eskiImza]);
        expect(registry.isTrusted(o.cihazlar.ipad.deviceId), ad).toBe(false);
      }
    });

    it('yeni anahtarla mühürlü mektup açılmaz', async () => {
      const kimlik = await iphoneOf(o);
      const registry = await gozuyle(o.islemler);
      await expect(openEnvelope(kimlik, (iddia) => registry.getDevice(iddia.deviceId), o.mektuplar.yeni)).rejects.toThrow();
    });

    it('anahtarları değişmiş cihazın kimliği (saklanan deviceId anahtarlarından türemiyor) geri yüklenmez: başka kimlikle açılmaz', async () => {
      const mac = (JSON.parse(o.cihazlar.mac.anahtarlar) as { identity: ExportedDeviceIdentity }).identity;
      expect(mac.deviceId).toBe(o.cihazlar.mac.deviceId);
      await expect(DeviceIdentity.restore(mac, ALGORITHMS)).rejects.toThrow(IdentityError);
      // Karşı deneme: aynı depo saklanan kimlik olmadan açılır (kimlik yeni anahtarlardan türer); red yalnız saklanan kimlikten.
      const { deviceId: _saklanan, ...kimliksiz } = mac;
      const yeni = await DeviceIdentity.restore(kimliksiz, ALGORITHMS);
      expect(yeni.deviceId).not.toBe(o.cihazlar.mac.deviceId);
    });

    it('saklanan kimlik anahtarlardan türeyenle aynıysa ya da null ise kimlik bugünkü gibi; bozuksa geri yüklenmez', async () => {
      const { identity } = JSON.parse(o.cihazlar.iphone.anahtarlar) as { identity: ExportedDeviceIdentity };
      for (const deviceId of [o.cihazlar.iphone.deviceId, null, undefined]) {
        const kimlik = await DeviceIdentity.restore({ ...identity, deviceId: deviceId as string | undefined }, ALGORITHMS);
        expect(kimlik.deviceId).toBe(o.cihazlar.iphone.deviceId);
      }
      for (const bozuk of ['', 'kisa', 7, o.cihazlar.mac.deviceId]) {
        await expect(DeviceIdentity.restore({ ...identity, deviceId: bozuk as string }, ALGORITHMS)).rejects.toThrow(IdentityError);
      }
    });
  });

  describe('ML-DSA anahtarının değişimi (örnek 2026-12-26-anahtar-degisimi)', () => {
    const o = oku<MlDsaOrnek>(ML_DSA);

    it('değişim saklanır (bozulmadan), sayılmaz, çelişki görünür; yeni anahtarla eklenen cihaz atılır', async () => {
      const kimlik = await iphoneOf(o);
      const registry = await DeviceRegistry.load(kimlik.publicInfo, o.islemler, DeviceRegistry.optionsFor(kimlik));
      const degisim = o.islemler.find((islem) => islem.opId === o.degisim) as RegistryOp;

      expect(await DeviceRegistry.verifyOp(degisim)).toBe(true);
      expect(registry.getOpsByIds([o.degisim])).toEqual([degisim]);
      expect(registry.pinnedKey(o.cihazlar.mac.deviceId, DSA.id)).toBe(o.cihazlar.mac.eskiAnahtar);
      expect(registry.keyConflicts()).toEqual([{ deviceId: o.cihazlar.mac.deviceId, reportedBy: [o.cihazlar.mac.deviceId] }]);
      expect(registry.removedOnLoad).toEqual([o.yeniEslesme]);
      expect(registry.hasOp(o.sonraki)).toBe(true);
      expect(registry.getDevice(o.cihazlar.mac.deviceId)?.name).toBe('MacBook');
      expect(registry.isTrusted(o.cihazlar.ipad.deviceId)).toBe(false);
      await expect(openEnvelope(kimlik, (iddia) => registry.getDevice(iddia.deviceId), o.mektuplar.yeni)).rejects.toThrow();
    });
  });

  it('cihaz kurallarını (yetenek duyurusu, rules) duyurmaz: 4.2 bu kasada anahtar değiştirmez', async () => {
    const cihaz = await cihazOlustur('Mac', 'macos');
    const duyuru = await cihaz.engine.announce(cihaz.identity);
    expect(duyuru.target).toBeDefined();
    expect(duyuru.target).not.toHaveProperty('rules');
    expect(cihaz.engine.registry.announcedSelf()).not.toHaveProperty('rules');
  });

  it('eşleştirme kodunda kimlik biti (0x40, ardından 16 bayt) 4.0.x gibi reddedilir: kod okunamaz', async () => {
    const saat = { now: () => BASLANGIC_MS };
    const mac = (await DeviceIdentity.create('MacBook', 'macos')).identity;
    const baska = (await DeviceIdentity.create('MacBook', 'macos')).identity;
    const bayt = rakamdanBayta(PairingSession.create(mac, saat).qrPayload);
    // Biçim (1), anahtarlar (66), sır (32), son geçerlilik (4), platform; anahtar özeti yok (kuantuma dayanıklı anahtarsız cihaz)
    const platform = 1 + 66 + 32 + 4;
    expect(bayt[platform] & 0xc0).toBe(0);
    for (const kimlik of [baska.deviceId, mac.deviceId]) {
      const isaretli = concatBytes(bayt.subarray(0, platform), Uint8Array.of(bayt[platform] | 0x40), base64UrlToBytes(kimlik), bayt.subarray(platform + 1));
      await expect(parseInvitation(bayttanRakama(isaretli), saat)).rejects.toThrow(PairingError);
    }
  });
});

function rakamdanBayta(rakamlar: string): Uint8Array {
  let hex = BigInt(rakamlar).toString(16);
  if (hex.length % 2) hex = '0' + hex;
  return Uint8Array.from(hex.match(/../g)!, (cift) => parseInt(cift, 16));
}

function bayttanRakama(bytes: Uint8Array): string {
  return BigInt('0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')).toString(10);
}
