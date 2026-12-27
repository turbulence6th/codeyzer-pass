import { base64UrlToBytes, bytesToBase64Url } from '@/core/encoding';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { LocalCipher } from '@/core/crypto/LocalCipher';
import { SyncEngine, SyncEngineOptions } from '@/core/sync/SyncEngine';
import { MemoryConflictStore, MemoryRecordStore, MemoryRegistryStore } from '@/core/memoryStores';
import type { DevicePlatform, ExportedDeviceIdentity, RecordPayload, SealedEnvelope } from '@/core/types';

export const BASLANGIC_MS = 1_700_000_000_000;
const EN_FAZLA_TUR = 100;

type MotorSecenekleri = Pick<SyncEngineOptions, 'sessionTimeoutMs' | 'maxEnvelopeLength' | 'maxRecordsPerMessage' | 'arrivalFloor' | 'appVersion'>;

/** base64url verinin ortasındaki bir baytın bir bitini çevirir (kurcalama testleri için). */
export const flipByte = (value: string): string => {
  const bytes = base64UrlToBytes(value);
  bytes[Math.floor(bytes.length / 2)] ^= 0x01;
  return bytesToBase64Url(bytes);
};

export const parolaKaydi = (serviceName: string, parola = 'Gizli-123!'): RecordPayload => ({
  data: { kullaniciAdi: 'deniz', parola },
  metadata: { serviceName, url: `https://${serviceName.toLowerCase()}.com` },
});

export interface TestCihazi {
  engine: SyncEngine;
  identity: DeviceIdentity;
  exported: ExportedDeviceIdentity;
  rawKey: Uint8Array;
  records: MemoryRecordStore;
  registryStore: MemoryRegistryStore;
  /** Bu cihazda ezilen değişikliklerin deposu (inceleme bulgusu S7). */
  conflicts: MemoryConflictStore;
  now: () => number;
  secenekler: MotorSecenekleri;
  saat: { set(ms: number): void; ilerlet(ms: number): void };
}

/** Bellek içi depolar ve kontrol edilebilir saatle bir test cihazı oluşturur. */
export async function cihazOlustur(
  name: string,
  platform: DevicePlatform,
  secenekler: MotorSecenekleri = {}
): Promise<TestCihazi> {
  let simdi = BASLANGIC_MS;
  const now = () => simdi;
  const { identity, exported } = await DeviceIdentity.create(name, platform);
  const { cipher, rawKey } = await LocalCipher.create();
  const records = new MemoryRecordStore();
  const registryStore = new MemoryRegistryStore();
  const conflicts = new MemoryConflictStore();
  const engine = await SyncEngine.open({ identity, cipher, records, registryStore, conflicts, now, ...secenekler });
  return {
    engine,
    identity,
    exported,
    rawKey,
    records,
    registryStore,
    conflicts,
    now,
    secenekler,
    saat: {
      set: (ms) => { simdi = ms; },
      ilerlet: (ms) => { simdi += ms; },
    },
  };
}

/** Uygulamanın yeniden başlatılmasını taklit eder: anahtarlar ve depolar aynı, bellekteki durum sıfır. */
export async function yenidenAc(cihaz: TestCihazi): Promise<TestCihazi> {
  const engine = await SyncEngine.open({
    identity: await DeviceIdentity.restore(cihaz.exported),
    cipher: await LocalCipher.fromRawKey(cihaz.rawKey),
    records: cihaz.records,
    registryStore: cihaz.registryStore,
    conflicts: cihaz.conflicts,
    now: cihaz.now,
    ...cihaz.secenekler,
  });
  return { ...cihaz, engine };
}

/** QR eşleştirmesini taklit eder: iki cihaz birbirinin açık bilgisini alıp imzalı ekleme yapar. */
export async function eslestir(x: TestCihazi, y: TestCihazi): Promise<void> {
  await x.engine.pairWith(y.identity.publicInfo);
  await y.engine.pairWith(x.identity.publicInfo);
}

/**
 * Eşitlemeyi, motor başka tur gerekmediğini söyleyene kadar yürütür. Mesajlar JSON'a çevrilerek taşınır
 * (taşıma katmanından bağımsızlığı doğrular). Taşınan toplam mesaj sayısını döner.
 */
export async function senkronize(baslatan: TestCihazi, karsi: TestCihazi): Promise<number> {
  let toplam = 0;
  for (let tur = 0; tur < EN_FAZLA_TUR; tur++) {
    toplam += await tekTur(baslatan, karsi);
    if (!baslatan.engine.needsAnotherRound(karsi.engine.deviceId)) {
      return toplam;
    }
  }
  throw new Error(`Eşitleme ${EN_FAZLA_TUR} turda tamamlanamadı.`);
}

/** Tek bir eşitleme turu (özet, cevap, son mesaj); taşınan mesaj sayısını döner. */
export async function tekTur(baslatan: TestCihazi, karsi: TestCihazi): Promise<number> {
  let mesaj: SealedEnvelope | null = await baslatan.engine.startSync(karsi.engine.deviceId);
  let alici = karsi;
  let diger = baslatan;
  let sayi = 0;
  while (mesaj) {
    sayi++;
    const kablodan: SealedEnvelope = JSON.parse(JSON.stringify(mesaj));
    mesaj = await alici.engine.receive(kablodan);
    [alici, diger] = [diger, alici];
  }
  return sayi;
}

/** Cihazdaki görünür kayıtların karşılaştırılabilir özeti. */
export async function ozet(cihaz: TestCihazi) {
  const kayitlar = await cihaz.engine.list();
  return kayitlar
    .map((k) => ({ id: k.id, servis: k.payload!.metadata.serviceName, parola: k.payload!.data.parola }))
    .sort((p, q) => p.id.localeCompare(q.id));
}
