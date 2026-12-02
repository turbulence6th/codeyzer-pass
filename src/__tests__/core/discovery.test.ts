// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { DISCOVERY_EPOCH_MS, DiscoveryAdvertisement, PeerDiscovery, deriveDiscoveryKey } from '@/core/discovery';
import { BASLANGIC_MS } from './coreTestHelpers';

const ETIKET_UZUNLUGU = 11;

const etiketler = (ilan: DiscoveryAdvertisement): string[] =>
  Object.entries(ilan.txt)
    .filter(([anahtar]) => anahtar.startsWith('t'))
    .flatMap(([, deger]) => deger.match(new RegExp(`.{${ETIKET_UZUNLUGU}}`, 'g')) ?? []);

const ilanTxt = (etiketListesi: string[]): Record<string, string> => ({ v: '1', t0: etiketListesi.join('') });

describe('PeerDiscovery - mDNS için gizliliği koruyan keşif', () => {
  let mac: DeviceIdentity;
  let iphone: DeviceIdentity;
  let android: DeviceIdentity;
  let digerleri: DeviceIdentity[];
  let simdi: number;

  const kesif = (kendi: DeviceIdentity, eslesmisler: DeviceIdentity[]) =>
    PeerDiscovery.forIdentity(kendi, () => eslesmisler.map((e) => e.publicInfo), { now: () => simdi });

  beforeAll(async () => {
    mac = (await DeviceIdentity.create('MacBook-Deniz', 'macos')).identity;
    iphone = (await DeviceIdentity.create('iPhone-Deniz', 'ios')).identity;
    android = (await DeviceIdentity.create('Android-Deniz', 'android')).identity;
    digerleri = await Promise.all(
      ['Tablet', 'Laptop', 'Telefon'].map(async (ad) => (await DeviceIdentity.create(ad, 'android')).identity)
    );
  });

  beforeEach(() => {
    simdi = BASLANGIC_MS;
  });

  it('eşleşmiş iki cihaz aynı keşif anahtarını türetmeli', async () => {
    expect(await deriveDiscoveryKey(mac, iphone.publicInfo)).toEqual(await deriveDiscoveryKey(iphone, mac.publicInfo));
    expect(await deriveDiscoveryKey(mac, iphone.publicInfo)).not.toEqual(
      await deriveDiscoveryKey(mac, android.publicInfo)
    );
  });

  it('eşleşmiş cihaz ilanı tanıyabilmeli', async () => {
    // Act
    const ilan = await kesif(mac, [iphone]).advertisement();

    // Assert
    expect(await kesif(iphone, [mac]).identify(ilan.txt)).toEqual(mac.publicInfo);
  });

  it('birden fazla eşi olan cihazın ilanını her eş tanıyabilmeli', async () => {
    const ilan = await kesif(mac, [iphone, android]).advertisement();

    expect(await kesif(iphone, [mac]).identify(ilan.txt)).toEqual(mac.publicInfo);
    expect(await kesif(android, [mac]).identify(ilan.txt)).toEqual(mac.publicInfo);
  });

  it('kendisiyle eşleşmemiş cihazın ilanını tanımamalı', async () => {
    // Android sadece Mac ile eşleşmiş; iPhone, Android'in ilanından bir şey çıkaramaz
    const ilan = await kesif(android, [mac]).advertisement();

    expect(await kesif(iphone, [mac]).identify(ilan.txt)).toBeUndefined();
  });

  it('ilan cihaz kimliği, adı veya açık anahtarı içermemeli', async () => {
    const json = JSON.stringify(await kesif(mac, [iphone]).advertisement());

    for (const parca of [mac.deviceId, iphone.deviceId, 'MacBook-Deniz', mac.publicInfo.ecdhPublicKey]) {
      expect(json).not.toContain(parca);
    }
  });

  it('etiketler ve örnek adı dönem değişince değişmeli (izlenemezlik)', async () => {
    const kesifServisi = kesif(mac, [iphone]);
    const ilk = await kesifServisi.advertisement();
    const ayniDonem = await kesifServisi.advertisement();

    simdi += DISCOVERY_EPOCH_MS;
    const sonraki = await kesifServisi.advertisement();

    expect(ayniDonem.instanceName).toBe(ilk.instanceName);
    expect(sonraki.instanceName).not.toBe(ilk.instanceName);
    const ilkEtiketler = new Set(etiketler(ilk));
    expect(etiketler(sonraki).some((etiket) => ilkEtiketler.has(etiket))).toBe(false);
  });

  it('aynı dönemde ve aynı eşlerle ilan hiç değişmemeli: ağ katmanları aynı ilanı yeniden yayınlamaz', async () => {
    const donemBasi = Math.floor(simdi / DISCOVERY_EPOCH_MS) * DISCOVERY_EPOCH_MS;
    const kesifServisi = kesif(mac, [iphone, android]);
    simdi = donemBasi;
    const ilk = await kesifServisi.advertisement();

    simdi = donemBasi + DISCOVERY_EPOCH_MS - 1;
    const sonraki = await kesifServisi.advertisement();

    expect(sonraki).toEqual(ilk);
    expect(JSON.stringify(sonraki)).toBe(JSON.stringify(ilk));
  });

  it('eş listesi değişince sahte etiketler de değişmeli: hangi etiketin gerçek olduğu anlaşılmamalı', async () => {
    const eslesmisler = [iphone];
    const kesifServisi = kesif(mac, eslesmisler);
    const ilk = etiketler(await kesifServisi.advertisement());

    eslesmisler.push(android);
    const sonraki = etiketler(await kesifServisi.advertisement());

    // İki ilanda ortak tek etiket iPhone'unki; sahte etiketler yeni eşin etiketine yer açarken ele vermez
    expect(sonraki.filter((etiket) => ilk.includes(etiket))).toHaveLength(1);
    expect(await kesif(iphone, [mac]).identify(ilanTxt(sonraki))).toEqual(mac.publicInfo);
    expect(await kesif(android, [mac]).identify(ilanTxt(sonraki))).toEqual(mac.publicInfo);
  });

  it('saat kayması için komşu dönemi kabul etmeli ama daha eskisini etmemeli', async () => {
    const ilan = await kesif(mac, [iphone]).advertisement();

    simdi += DISCOVERY_EPOCH_MS;
    expect(await kesif(iphone, [mac]).identify(ilan.txt)).toEqual(mac.publicInfo);

    simdi += DISCOVERY_EPOCH_MS;
    expect(await kesif(iphone, [mac]).identify(ilan.txt)).toBeUndefined();
  });

  it('eş sayısını gizlemek için sahte etiketlerle doldurmalı', async () => {
    expect(etiketler(await kesif(mac, []).advertisement())).toHaveLength(4);
    expect(etiketler(await kesif(mac, [iphone]).advertisement())).toHaveLength(4);
    expect(etiketler(await kesif(mac, [iphone, android, ...digerleri]).advertisement())).toHaveLength(8);
  });

  it('bozuk veya yabancı TXT kaydını sessizce yok saymalı', async () => {
    const kesifServisi = kesif(iphone, [mac]);
    const gecerliEtiket = etiketler(await kesif(mac, [iphone]).advertisement()).join('');

    const kayitlar: Record<string, string>[] = [
      {},
      { v: '2', t0: gecerliEtiket },
      { v: '1', t0: 'kisa' },
      { v: '1', baska: gecerliEtiket },
    ];
    for (const txt of kayitlar) {
      expect(await kesifServisi.identify(txt)).toBeUndefined();
    }
  });
});
