// @vitest-environment node
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import {
  ALGORITHMS,
  base64UrlToBytes,
  bytesToUtf8,
  chooseDsaBackend,
  chooseKemBackend,
  deriveSignatureSeed,
  DeviceIdentity,
  DeviceRegistry,
  isPostFrame,
  isSealedEnvelope,
  kemSpecs,
  LocalCipher,
  openEnvelope,
  openPostReply,
  openPostRequest,
  signatureSpecs,
  webCryptoDsa,
  webCryptoKem,
} from '../../core';
import type { AlgorithmTable, DevicePlatform, DsaBackend, ExportedDeviceIdentity, KemBackend, RegistryOp, SealedEnvelope, StoredBlob } from '../../core';
import type { CloudPostService } from '../../services/cloudPost/CloudPostService';
import type { PeerMessage, PeerNetworkService } from '../../services/peerNetwork/PeerNetworkService';
import { peerHas } from '../../app/reach';
import { parseInbox, parseSeen } from '../../core/sync/table';
import { kayit, konusmuyor, MemoryCloud, NetworkHub, testPlatform, waitFor } from './appTestHelpers';
import { ED25519_TEST, YENI_TABLO, yeniWebDsa, yeniWebKem } from '../core/sahteAlgoritmalar';

/**
 * Önceki sürümlerin donmuş örnekleri (TEST_STRATEJISI.md 9.5; KARMA_MUHUR.md 3.14 › Algoritma çevikliği). Bir sürümün diske
 * yazdıkları (her cihazın bütün depo öğeleri ve anahtar deposundaki sırları) ve gönderdiği mektupların baytları
 * `test-verileri/onceki-surumler/<tarih>/`'de durur; sonraki her sürüm onları okumak zorundadır. Her klasör için:
 * - her cihaz bugünkü uygulamayla açılır: kayıtlar, parolalar, eş ve cihaz listesi yerinde;
 * - iki cihaz birlikte açılır, eşitleme iki yönde sürer;
 * - dondurulmuş her mektup alıcısında, dökümden geri yüklenen anahtarlarla açılır;
 * - hepsi bir de gelecek sürümün tablosuyla (sahte algoritmalar, core/sahteAlgoritmalar.ts).
 *
 * Üreteç aynı dosyada, varsayılan koşuda atlanır: `ONCEKI_SURUM_URET=2026-12 npx vitest run src/__tests__/app/oncekiSurumler.test.ts`.
 * Bir klasör ilk mağaza sürümü yayımlanana kadar yeniden üretilebilir; sonra manifest'te `donmus: true` olur ve üreteç onu
 * yeniden yazmaz. Sonraki biçim değişikliği yeni tarihli klasör ekler. Kayıtlar, parolalar ve anahtarlar deneme verisidir.
 * Mektupların ve kayıtların içeriği günlüğe yazılmaz.
 */

const KOK = new URL('../../../test-verileri/onceki-surumler/', import.meta.url);
const URET = process.env.ONCEKI_SURUM_URET;

type CihazAdi = 'mac' | 'iphone';

/** Bir cihazın dökümü: platform deposunun ve anahtar deposunun öğeleri, değerleri olduğu gibi (metin). */
interface CihazDokumu {
  depo: Record<string, string>;
  sirlar: Record<string, string>;
}

interface ManifestKaydi {
  servis: string;
  kullaniciAdi: string;
  parola: string;
  url?: string;
  otp?: string;
}

interface ManifestMektubu {
  dosya: string;
  kimden: CihazAdi;
  kime: CihazAdi;
  /** bulut: posta kutusundan (iCloud); yerel-ag: aynı ağdaki eşitleme turu. */
  yol: 'bulut' | 'yerel-ag';
  /** Düz metnin türü (update, status, summary, delta). */
  tur: string;
}

interface Manifest {
  aciklama: string[];
  kural: string;
  uretec: string;
  /** Üretildiği çalışma ağacının commit'i; kirli: commit edilmemiş değişikliklerle üretildi (kodu sonraki commit'tedir). */
  commit: string;
  kirli?: boolean;
  uretildi: string;
  /**
   * Geçişli bilgi taşıyan mektup sayısı (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi; 2026-12-25-gorulen ve sonrası): okuyucu bu kadar
   * mektupta seen bulmalı. Önceki klasörlerde yok.
   */
  gorulen?: number;
  /**
   * Okunan kutuları (boxes; POSTA_VE_BULUT.md 3.12 › Okunan kutular, 26 Aralık 2026) taşıyan mektup sayısı: okuyucu bu kadar
   * mektupta boxes bulmalı. Önceki klasörlerde yok.
   */
  kutulu?: number;
  /**
   * Gelen kutularında bekleyenleri (inbox; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi, 26 Aralık 2026) taşıyan mektup sayısı: okuyucu bu
   * kadar mektupta inbox bulmalı (iki cihazlı kasada boş nesne: üçüncü bir eşin gelen kutusu yok). Önceki klasörlerde yok.
   */
  gelenKutulu?: number;
  /** İlk mağaza sürümü yayımlanınca true: üreteç bu klasörü bir daha yazmaz. */
  donmus: boolean;
  cihazlar: Record<CihazAdi, { dosya: string; deviceId: string; ad: string; platform: DevicePlatform }>;
  kayitlar: ManifestKaydi[];
  silinenler: string[];
  mektuplar: ManifestMektubu[];
}

const acik: VaultApp[] = [];
afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

interface SurumSecenekleri {
  algorithms?: AlgorithmTable;
  webKem?: (alg: string) => KemBackend;
  webDsa?: (alg: string) => DsaBackend;
}

function uygulama(platform: ReturnType<typeof testPlatform>['platform'], surum: SurumSecenekleri = {}): VaultApp {
  const app = new VaultApp(platform, { backupIterations: async () => 1_000, ...surum });
  acik.push(app);
  return app;
}

const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName ?? '').sort();
const es = (app: VaultApp) => app.getState().devices.find((device) => !device.isSelf);
const sessiz = (...apps: VaultApp[]) => apps.every(konusmuyor);

// --- Okuyucular: dökümden platform, kimlik ve cihaz listesi ---

function oku<T>(klasor: string, dosya: string): T {
  return JSON.parse(readFileSync(new URL(`${klasor}/${dosya}`, KOK), 'utf8')) as T;
}

/** Dökümü test platformuna yükler: depo ve sırlar aynen, cihazın adı ve platformu manifest'ten. */
function dokumdenPlatform(
  dokum: CihazDokumu,
  cihaz: { ad: string; platform: DevicePlatform },
  ag: { network?: PeerNetworkService; cloud?: CloudPostService } = {}
) {
  const test = testPlatform({ ...ag, platform: cihaz.platform, name: cihaz.ad });
  Object.entries(dokum.depo).forEach(([anahtar, deger]) => test.storage.items.set(anahtar, deger));
  Object.entries(dokum.sirlar).forEach(([anahtar, deger]) => test.secrets.items.set(anahtar, deger));
  return test;
}

const anahtarlarOf = (dokum: CihazDokumu) =>
  JSON.parse(dokum.sirlar['test.anahtarlar']) as { identity: ExportedDeviceIdentity; localKey: string };
const listeOf = (depo: Record<string, string> | Map<string, string>) =>
  JSON.parse((depo instanceof Map ? depo.get('test.cihaz-listesi') : depo['test.cihaz-listesi']) ?? '[]') as RegistryOp[];

/**
 * Dökümdeki kimlik, uygulamanın açılıştaki gibi: KEM anahtarları kasa anahtarıyla şifreli depodan (kem-anahtarlari),
 * imza anahtarları kasa anahtarından türeyerek (VaultApp › withKems, withSignatures). Tablodaki ama depoda olmayan KEM atlanır.
 */
async function kimlikOf(dokum: CihazDokumu, surum: SurumSecenekleri): Promise<DeviceIdentity> {
  const tablo = surum.algorithms ?? ALGORITHMS;
  const { identity, localKey } = anahtarlarOf(dokum);
  let kimlik = await DeviceIdentity.restore(identity, tablo);
  const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(localKey));
  const depo = await cipher.decryptBlob<{ keys: Array<{ alg: string; seed: string; publicKey: string }> }>(
    'kem-anahtarlari',
    JSON.parse(dokum.depo['test.kem-anahtarlari']) as StoredBlob
  );
  for (const spec of kemSpecs(tablo)) {
    const oge = depo.keys.find((key) => key.alg === spec.id);
    const arkaUc = await chooseKemBackend(spec, undefined, (surum.webKem ?? webCryptoKem)(spec.id));
    if (!oge || !arkaUc) continue;
    kimlik = await kimlik.withKem(spec.id, { seed: base64UrlToBytes(oge.seed), publicKey: base64UrlToBytes(oge.publicKey) }, arkaUc);
  }
  for (const spec of signatureSpecs(tablo)) {
    const arkaUc = await chooseDsaBackend(spec, undefined, (surum.webDsa ?? webCryptoDsa)(spec.id));
    if (!arkaUc) continue;
    kimlik = await kimlik.withSignature(spec.id, await deriveSignatureSeed(base64UrlToBytes(localKey), spec, kimlik.deviceId), arkaUc);
  }
  return kimlik;
}

/** Cihaz listesi, cihazın kendi gözüyle (SyncEngine'in açılıştaki gibi). */
async function listeGozuyle(kimlik: DeviceIdentity, ops: RegistryOp[]): Promise<DeviceRegistry> {
  return DeviceRegistry.load(kimlik.publicInfo, ops, DeviceRegistry.optionsFor(kimlik));
}

// --- Okuyucu testler: test-verileri/onceki-surumler/ altındaki her klasör ---

const klasorler = existsSync(KOK)
  ? readdirSync(KOK, { withFileTypes: true })
      .filter((girdi) => girdi.isDirectory() && existsSync(new URL(`${girdi.name}/manifest.json`, KOK)))
      .map((girdi) => girdi.name)
      .sort()
  : [];

const surumler: Array<[string, SurumSecenekleri]> = [
  ['bugünkü sürüm', {}],
  ['gelecek sürüm (genişletilmiş tablo)', { algorithms: YENI_TABLO, webKem: yeniWebKem, webDsa: yeniWebDsa }],
];

describe.skipIf(URET !== undefined)('önceki sürümlerin örnekleri', () => {
  it('en az bir klasör var', () => {
    expect(klasorler.length).toBeGreaterThan(0);
  });

  describe.each(klasorler)('%s', (klasor) => {
    const manifest = oku<Manifest>(klasor, 'manifest.json');
    const dokum = (cihaz: CihazAdi) => oku<CihazDokumu>(klasor, manifest.cihazlar[cihaz].dosya);
    const cihazlar = Object.keys(manifest.cihazlar) as CihazAdi[];
    const beklenenListe = manifest.kayitlar
      .map((k) => ({ servis: k.servis, kullaniciAdi: k.kullaniciAdi, url: k.url }))
      .sort((a, b) => a.servis.localeCompare(b.servis));

    describe.each(surumler)('%s', (_ad, surum) => {
      it.each(cihazlar)('%s açılır: kayıtlar, parolalar, eş ve cihaz listesi yerinde', async (ad) => {
        const bilgi = manifest.cihazlar[ad];
        const d = dokum(ad);
        const test = dokumdenPlatform(d, bilgi);
        const app = uygulama(test.platform, surum);
        await app.start();
        expect(app.getState().phase).toBe('locked');
        await app.unlock();
        const durum = app.getState();
        expect(durum.phase).toBe('unlocked');
        expect(durum.self?.deviceId).toBe(bilgi.deviceId);

        // Kayıtların özeti (liste bilgisi)
        const liste = durum.records
          .map((r) => ({ servis: r.metadata.serviceName ?? '', kullaniciAdi: r.kullaniciAdi, url: r.metadata.url }))
          .sort((a, b) => a.servis.localeCompare(b.servis));
        expect(liste).toEqual(beklenenListe);
        manifest.silinenler.forEach((silinen) => expect(siteler(app)).not.toContain(silinen));

        // Tam içerik: parola ve doğrulama kodu
        const acilan = await app.revealRecords(durum.records.map((r) => r.id));
        for (const beklenen of manifest.kayitlar) {
          const id = durum.records.find((r) => r.metadata.serviceName === beklenen.servis)?.id as string;
          const icerik = acilan.get(id);
          expect(icerik?.data.parola, beklenen.servis).toBe(beklenen.parola);
          expect(icerik?.data.otp, beklenen.servis).toBe(beklenen.otp);
        }

        // Eşler güvenilir (listede, adlarıyla), anahtar çelişkisi yok
        const eslerBeklenen = cihazlar.map((c) => [manifest.cihazlar[c].deviceId, manifest.cihazlar[c].ad]).sort();
        expect(durum.devices.map((device) => [device.info.deviceId, device.info.name]).sort()).toEqual(eslerBeklenen);
        durum.devices.forEach((device) => expect(device.keyConflict).toBeUndefined());

        // Cihaz listesinden açılışta işlem atılmadı: dökümdeki her işlem depoda aynen (gelecek sürüm yeni duyuru ekleyebilir)
        const onceki = listeOf(d.depo);
        expect(onceki.length).toBeGreaterThan(0);
        const sonraki = new Map(listeOf(test.storage.items).map((op) => [op.opId, op]));
        onceki.forEach((op) => expect(sonraki.get(op.opId)).toEqual(op));
        const kimlik = await kimlikOf(d, surum);
        expect((await listeGozuyle(kimlik, onceki)).removedOnLoad).toEqual([]);
        // Gelecek sürüm yeni algoritmalarını duyurur (beklenen): tablo gerçekten etkin
        if (surum.algorithms) {
          await waitFor(() =>
            listeOf(test.storage.items).some((op) => op.targetId === bilgi.deviceId && op.target?.algKeys?.some((key) => key.alg === ED25519_TEST.id))
          );
        }
      });

      it('iki cihaz birlikte açılır, eşitleme iki yönde sürer', { timeout: 60_000 }, async () => {
        const hub = new NetworkHub();
        const bulut = new MemoryCloud();
        const [birinciAd, ikinciAd] = cihazlar;
        const birinciTest = dokumdenPlatform(dokum(birinciAd), manifest.cihazlar[birinciAd], { network: hub.join(), cloud: bulut.join() });
        const ikinciTest = dokumdenPlatform(dokum(ikinciAd), manifest.cihazlar[ikinciAd], { network: hub.join(), cloud: bulut.join() });
        const birinci = uygulama(birinciTest.platform, surum);
        const ikinci = uygulama(ikinciTest.platform, surum);
        for (const app of [birinci, ikinci]) {
          await app.start();
          await app.unlock();
        }
        await waitFor(() => es(birinci)?.nearby === true && es(ikinci)?.nearby === true, 15_000);

        await birinci.saveRecord(kayit('Yeni-1', 'deniz', 'yeni-parola-1', 'yeni1.example'));
        await waitFor(() => siteler(ikinci).includes('Yeni-1'), 15_000);
        await ikinci.saveRecord(kayit('Yeni-2', 'deniz', 'yeni-parola-2', 'yeni2.example'));
        await waitFor(() => siteler(birinci).includes('Yeni-2'), 15_000);
        const beklenen = [...manifest.kayitlar.map((k) => k.servis), 'Yeni-1', 'Yeni-2'].sort();
        await waitFor(() => siteler(birinci).length === beklenen.length && siteler(ikinci).length === beklenen.length, 15_000);
        expect(siteler(birinci)).toEqual(beklenen);
        expect(siteler(ikinci)).toEqual(beklenen);
        const yeni = ikinci.getState().records.find((r) => r.metadata.serviceName === 'Yeni-1')?.id as string;
        expect((await ikinci.revealRecord(yeni)).data.parola).toBe('yeni-parola-1');
        expect([birinci, ikinci].every((app) => es(app)?.keyConflict === undefined)).toBe(true);
      });

      it.each(manifest.mektuplar.map((m) => [m.dosya, m] as const))('mektup %s alıcısında açılır', async (_dosya, mektup) => {
        const zarf = oku<SealedEnvelope>(klasor, mektup.dosya);
        const alici = dokum(mektup.kime);
        const kimlik = await kimlikOf(alici, surum);
        expect(kimlik.deviceId).toBe(manifest.cihazlar[mektup.kime].deviceId);
        const liste = await listeGozuyle(kimlik, listeOf(alici.depo));
        const { sender, plaintext } = await openEnvelope(
          kimlik,
          (iddia) => (iddia.deviceId === kimlik.deviceId ? undefined : liste.getDevice(iddia.deviceId)),
          zarf
        );
        expect(sender.deviceId).toBe(manifest.cihazlar[mektup.kimden].deviceId);
        expect((JSON.parse(bytesToUtf8(plaintext)) as { type: string }).type).toBe(mektup.tur);
      });

      it.runIf(manifest.gorulen !== undefined)('geçişli bilgi taşıyan mektuplar alıcısında okunur', async () => {
        let bulunan = 0;
        for (const mektup of manifest.mektuplar) {
          const alici = dokum(mektup.kime);
          const kimlik = await kimlikOf(alici, surum);
          const liste = await listeGozuyle(kimlik, listeOf(alici.depo));
          const { plaintext } = await openEnvelope(kimlik, (iddia) => (iddia.deviceId === kimlik.deviceId ? undefined : liste.getDevice(iddia.deviceId)), oku<SealedEnvelope>(klasor, mektup.dosya));
          const seen = (JSON.parse(bytesToUtf8(plaintext)) as { seen?: Array<{ d: string; by: string[] }> }).seen;
          if (!seen) continue;
          bulunan++;
          // Gönderen kendini yazar: alıcının bir halini taşıyor
          expect(seen.some((claim) => claim.by.includes(manifest.cihazlar[mektup.kimden].deviceId))).toBe(true);
          seen.forEach((claim) => expect(claim.d).toMatch(/^[A-Za-z0-9_-]{43}$/));
        }
        expect(bulunan).toBe(manifest.gorulen);
        expect(bulunan).toBeGreaterThan(0);
      });

      it.runIf(manifest.kutulu !== undefined)('okunan kutuları taşıyan mektuplar alıcısında okunur', async () => {
        let bulunan = 0;
        for (const mektup of manifest.mektuplar) {
          const alici = dokum(mektup.kime);
          const kimlik = await kimlikOf(alici, surum);
          const liste = await listeGozuyle(kimlik, listeOf(alici.depo));
          const { plaintext } = await openEnvelope(kimlik, (iddia) => (iddia.deviceId === kimlik.deviceId ? undefined : liste.getDevice(iddia.deviceId)), oku<SealedEnvelope>(klasor, mektup.dosya));
          const boxes = (JSON.parse(bytesToUtf8(plaintext)) as { boxes?: unknown }).boxes;
          if (boxes === undefined) continue;
          bulunan++;
          expect(Array.isArray(boxes) && boxes.every((box) => typeof box === 'string')).toBe(true);
        }
        expect(bulunan).toBe(manifest.kutulu);
        expect(bulunan).toBeGreaterThan(0);
      });

      it.runIf(manifest.gelenKutulu !== undefined)('gelen kutularında bekleyenleri taşıyan mektuplar alıcısında okunur', async () => {
        let bulunan = 0;
        for (const mektup of manifest.mektuplar) {
          const alici = dokum(mektup.kime);
          const kimlik = await kimlikOf(alici, surum);
          const liste = await listeGozuyle(kimlik, listeOf(alici.depo));
          const { plaintext } = await openEnvelope(kimlik, (iddia) => (iddia.deviceId === kimlik.deviceId ? undefined : liste.getDevice(iddia.deviceId)), oku<SealedEnvelope>(klasor, mektup.dosya));
          const inbox = (JSON.parse(bytesToUtf8(plaintext)) as { inbox?: unknown }).inbox;
          if (inbox === undefined) continue;
          bulunan++;
          expect(parseInbox(inbox)).toEqual(inbox);
        }
        expect(bulunan).toBe(manifest.gelenKutulu);
        expect(bulunan).toBeGreaterThan(0);
      });
    });
  });
});

// --- Geliş sırası (POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor; 25 Aralık 2026): önceki sürümle bir arada ---

describe.skipIf(URET !== undefined)('geliş sırası önceki sürümlerle bir arada', () => {
  const ilkKayit = (klasor: string) => oku<Manifest>(klasor, 'manifest.json');
  /** Eş ağda yok: kasa açılır, eşin kartı dökümdeki eşitleme bilgisinden okunur. */
  async function ac(depo: Record<string, string>, sirlar: Record<string, string>, cihaz: { ad: string; platform: DevicePlatform }) {
    const test = dokumdenPlatform({ depo, sirlar }, cihaz);
    const app = uygulama(test.platform);
    await app.start();
    await app.unlock();
    return { app, test };
  }

  it.each(klasorler.filter((klasor) => !('test.gelis-sirasi' in oku<CihazDokumu>(klasor, ilkKayit(klasor).cihazlar.mac.dosya).depo)))(
    '%s (sırasız): yeni sürüme geçince hiçbir kayıt "ulaştığı bilinmiyor" olmamalı, eşitlenen kayıtlar eşitlenmiş kalmalı',
    async (klasor) => {
      const manifest = ilkKayit(klasor);
      const d = oku<CihazDokumu>(klasor, manifest.cihazlar.mac.dosya);
      const { app, test } = await ac(d.depo, d.sirlar, manifest.cihazlar.mac);
      const kart = es(app);
      expect(kart?.seq).toBeUndefined();
      expect(kart?.behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
      // Kayıtlar yalnız sıra eklemek için yeniden yazılmaz (özetin yenilenmesi ayrı kural; 3.6)
      const disk = JSON.parse(test.storage.items.get('test.kayitlar') as string) as Array<{ id: string; hlc: string; n?: number }>;
      expect(disk.map(({ id, hlc, n }) => [id, hlc, n])).toEqual((JSON.parse(d.depo['test.kayitlar']) as Array<{ id: string; hlc: string }>).map(({ id, hlc }) => [id, hlc, undefined]));
      await waitFor(() => test.storage.items.has('test.gelis-sirasi'));
      expect(JSON.parse(test.storage.items.get('test.gelis-sirasi') as string)).not.toHaveProperty('legacyN');
    }
  );

  const sirali = klasorler.filter((klasor) => 'test.gelis-sirasi' in oku<CihazDokumu>(klasor, ilkKayit(klasor).cihazlar.mac.dosya).depo);
  it('en az bir sıralı klasör var', () => {
    expect(sirali.length).toBeGreaterThan(0);
  });

  describe.each(sirali)('%s (sıralı)', (klasor) => {
    const manifest = ilkKayit(klasor);
    const d = oku<CihazDokumu>(klasor, manifest.cihazlar.mac.dosya);
    const telefonId = manifest.cihazlar.iphone.deviceId;

    it('sıra yerinde açılmalı: eşin sırası bütün kayıtları kapsamalı, sıra kayıtla birlikte saklı kalmalı', async () => {
      const kayitlar = JSON.parse(d.depo['test.kayitlar']) as Array<{ n?: number }>;
      kayitlar.forEach((record) => expect(Number.isSafeInteger(record.n)).toBe(true));
      const { app } = await ac(d.depo, d.sirlar, manifest.cihazlar.mac);
      expect(es(app)?.seq).toBeGreaterThanOrEqual(Math.max(...kayitlar.map((record) => record.n as number)));
      expect(es(app)?.behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
    });

    it('önceki sürüm kaydı sırasız yazar, eşitleme bilgisine yalnız damga sınırını ekler: kayıt geç sayılmalı, damga sınırının içindeki kendi sürümü eşte kalmalı', async () => {
      // Önceki sürüm: bir kaydı yeniden yazdı (encryptRecord bilmediği alanı yazmaz: sıra düşer), sonra eşle eşitlenmeden
      // eşitleme bilgisini önceki birleştirmesiyle yazdı ({...önceki, ...yeni, through}: bilmediği alanları korur)
      // Mac'in kendi yazdığı, silinmemiş bir kayıt (eşin yazdığı kayıt eşte zaten var: "wrote")
      const macId = manifest.cihazlar.mac.deviceId;
      const kayitlar = JSON.parse(d.depo['test.kayitlar']) as Array<{ id: string; hlc: string; deleted: boolean; n?: number }>;
      const yazilan = kayitlar.find((record) => !record.deleted && record.hlc.endsWith(`:${macId}`)) as { id: string };
      const depo: Record<string, string> = { ...d.depo, 'test.kayitlar': JSON.stringify(kayitlar.map(({ n, ...rest }) => (rest.id === yazilan.id ? rest : { ...rest, n }))) };
      const esitleme = JSON.parse(d.depo['test.esitleme']) as Record<string, { at: number; through?: string; seq?: number }>;
      const onceki = esitleme[telefonId];
      depo['test.esitleme'] = JSON.stringify({ ...esitleme, [telefonId]: { ...onceki, ...{ at: onceki.at + 1_000, via: 'icloud' }, through: onceki.through } });
      const { app, test } = await ac(depo, d.sirlar, manifest.cihazlar.mac);
      const kart = es(app) as NonNullable<ReturnType<typeof es>>;
      const kayit = app.getState().records.find((record) => record.id === yazilan.id) as { id: string; hlc: string };
      expect(kart.seq).toBe(onceki.seq);
      expect(kart.late?.[yazilan.id]).toBeDefined();
      // Sürüm aynı (önceki sürüm yalnız sırayı düşürdü): eş onu damga sınırına kadar almıştı. Bu cihazın kendi değişikliğinde
      // damga sınırı sıra geç dese de geçerli (4960d21 incelemesi, bulgu 1: "sadece bu cihazda" görünmesin); önceki sürümün
      // yeni bir düzenlemesi sınırdan sonraki damgayı alır, eşte sayılmaz (reach.test.ts)
      expect(peerHas(kart, kayit)).toBe(true);
      expect(app.getState().sync.pendingCount).toBe(0);
      // Diğer kayıtlar sıralarıyla eşte
      expect(Object.keys(kart.late ?? {})).toEqual([yazilan.id]);
      // Önceki sürümün eşitleme bilgisi bilmediği alanları korur; yeni sürüm onlara dokunmadan okur
      expect(JSON.parse(test.storage.items.get('test.esitleme') as string)[telefonId].seq).toBe(onceki.seq);
    });
  });
});

describe.skipIf(URET !== undefined)('zincirin yerel alanları önceki sürümlerle bir arada (25 Aralık 2026)', () => {
  const ilkKayit = (klasor: string) => oku<Manifest>(klasor, 'manifest.json');
  async function ac(depo: Record<string, string>, sirlar: Record<string, string>, cihaz: { ad: string; platform: DevicePlatform }) {
    const test = dokumdenPlatform({ depo, sirlar }, cihaz);
    const app = uygulama(test.platform);
    await app.start();
    await app.unlock();
    return { app, test };
  }
  /** Kaynak (StoredRecord.src), işlem sırası (gelis-sirasi.ops) ve kutu kanıtı (esitleme.boxes) taşıyan klasörler. */
  const zincirli = klasorler.filter((klasor) => {
    const depo = oku<CihazDokumu>(klasor, ilkKayit(klasor).cihazlar.mac.dosya).depo;
    return (JSON.parse(depo['test.kayitlar']) as Array<{ src?: string }>).some((record) => record.src !== undefined);
  });
  it('en az bir zincirli klasör var', () => {
    expect(zincirli.length).toBeGreaterThan(0);
  });

  describe.each(zincirli)('%s', (klasor) => {
    const manifest = ilkKayit(klasor);
    const d = oku<CihazDokumu>(klasor, manifest.cihazlar.mac.dosya);
    const telefonId = manifest.cihazlar.iphone.deviceId;

    it('alanlar yerinde okunmalı: eşin getirdiği kayıt eşte, kutu kanıtı kartta; değişiklikten sonra da saklı kalmalı', async () => {
      const kayitlar = JSON.parse(d.depo['test.kayitlar']) as Array<{ id: string; src?: string }>;
      expect(kayitlar.filter((record) => record.src === telefonId).length).toBeGreaterThan(0);
      expect((JSON.parse(d.depo['test.gelis-sirasi']) as { ops?: unknown[] }).ops?.length).toBeGreaterThan(0);
      expect(JSON.parse(d.depo['test.esitleme'])[telefonId]).toMatchObject({ boxes: { icloud: expect.any(Number) }, claimsAt: expect.any(Number) });
      const { app, test } = await ac(d.depo, d.sirlar, manifest.cihazlar.mac);
      expect(es(app)?.behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
      expect(es(app)?.readsBoxes).toEqual(['icloud']);
      // Başka bir kayıt değişince kayıtlar yeniden yazılır: dokunulmayanların kaynağı, sıra deposunun işlemleri kalır
      await app.saveRecord(kayit('Yeni', 'deniz', 'yeni-parola', 'yeni.example'));
      await waitFor(() => (JSON.parse(test.storage.items.get('test.kayitlar') as string) as unknown[]).length === kayitlar.length + 1);
      const disk = JSON.parse(test.storage.items.get('test.kayitlar') as string) as Array<{ id: string; src?: string }>;
      for (const record of kayitlar) expect(disk.find((kayit) => kayit.id === record.id)?.src).toBe(record.src);
      await waitFor(() => ((JSON.parse(test.storage.items.get('test.gelis-sirasi') as string) as { ops?: unknown[] }).ops?.length ?? 0) > 0);
    });

    it('önceki sürüme dönülürse (alanları düşürür) yeni sürüm yine açılmalı, güvenli yönde saymalı: kayıp yok, yanlış "eşitlendi" yok', async () => {
      // Önceki sürüm (4.0.6): kayıtları yeniden yazınca kaynağı, sıra deposunu yeniden yazınca işlem sırasını düşürür; eşitleme
      // bilgisini {...önceki, ...yeni} diye birleştirir (kutu kanıtı kalır). En kötüsü: üçü de yok
      const depo: Record<string, string> = {
        ...d.depo,
        'test.kayitlar': JSON.stringify((JSON.parse(d.depo['test.kayitlar']) as Array<Record<string, unknown>>).map(({ src: _src, ...rest }) => rest)),
        'test.gelis-sirasi': JSON.stringify((({ ops: _ops, ...rest }) => rest)(JSON.parse(d.depo['test.gelis-sirasi']) as Record<string, unknown>)),
        'test.esitleme': JSON.stringify(
          Object.fromEntries(Object.entries(JSON.parse(d.depo['test.esitleme']) as Record<string, Record<string, unknown>>).map(([id, { boxes: _b, claimsAt: _c, ...rest }]) => [id, rest]))
        ),
      };
      const { app } = await ac(depo, d.sirlar, manifest.cihazlar.mac);
      expect(siteler(app)).toEqual(siteler((await ac(d.depo, d.sirlar, manifest.cihazlar.mac)).app));
      // Kutu kanıtı yok: kutu "yolda" sayılmaz ama kayıtlar eşin sırasının içinde: yine eşte
      expect(es(app)?.readsBoxes).toEqual([]);
      expect(es(app)?.behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
      expect(app.getState().sync.pendingCount).toBe(0);
    });
  });
});

// --- Okunan kutuların anı (POSTA_VE_BULUT.md 3.12 › Okunan kutular; inceleme, 26 Aralık 2026): önceki sürümle bir arada ---

describe.skipIf(URET !== undefined)('okunan kutuların söylendiği an (readsSaidAt) önceki sürümlerle bir arada', () => {
  const ilkKayit = (klasor: string) => oku<Manifest>(klasor, 'manifest.json');
  const kutulu = klasorler.filter((klasor) => ilkKayit(klasor).kutulu !== undefined);
  it('en az bir kutulu klasör var', () => {
    expect(kutulu.length).toBeGreaterThan(0);
  });

  describe.each(kutulu)('%s', (klasor) => {
    const manifest = ilkKayit(klasor);
    const d = oku<CihazDokumu>(klasor, manifest.cihazlar.mac.dosya);
    const macId = manifest.cihazlar.mac.deviceId;
    const telefonId = manifest.cihazlar.iphone.deviceId;
    /** iPhone'un Mac'e bulut mektupları ve okunan kutuları taşıyanların mühürlendiği anlar. */
    async function mektuplar() {
      const kimlik = await kimlikOf(d, {});
      const liste = await listeGozuyle(kimlik, listeOf(d.depo));
      const sonuc: Array<{ zarf: SealedEnvelope; sentAt?: number }> = [];
      for (const mektup of manifest.mektuplar.filter((m) => m.kimden === 'iphone' && m.kime === 'mac' && m.yol === 'bulut')) {
        const zarf = oku<SealedEnvelope>(klasor, mektup.dosya);
        const { plaintext } = await openEnvelope(kimlik, (iddia) => (iddia.deviceId === kimlik.deviceId ? undefined : liste.getDevice(iddia.deviceId)), zarf);
        const duz = JSON.parse(bytesToUtf8(plaintext)) as { boxes?: unknown; sentAt: number };
        sonuc.push({ zarf, ...(duz.boxes !== undefined && { sentAt: duz.sentAt }) });
      }
      return sonuc;
    }
    /**
     * Mac dökümden açılır, iPhone'un dondurulmuş mektupları buluttan gelir; hepsi alınınca kart döner. gelenKutusunda: mektuplar
     * kasa kilitliyken o an gelen kutusuna alınmıştı (receivedAt), kasa açılınca okunur.
     */
    async function teslimEt(esitleme: Record<string, Record<string, unknown>>, gelenKutusunda?: number) {
      const bulut = new MemoryCloud();
      const gelen: Record<string, string> = gelenKutusunda === undefined ? {} : { 'test.gelen': JSON.stringify({ v: 1, letters: (await mektuplar()).map(({ zarf }) => ({ envelope: zarf, from: telefonId, receivedAt: gelenKutusunda, via: 'icloud' })) }) };
      const test = dokumdenPlatform({ depo: { ...d.depo, ...gelen, 'test.esitleme': JSON.stringify(esitleme) }, sirlar: d.sirlar }, manifest.cihazlar.mac, { network: new NetworkHub().join(), cloud: bulut.join() });
      const app = uygulama(test.platform);
      await app.start();
      await app.unlock();
      const kutu = new Map(gelenKutusunda === undefined ? (await mektuplar()).map(({ zarf }) => [zarf.epk, { id: zarf.epk, envelope: zarf, from: telefonId }]) : []);
      bulut.boxes.set(macId, kutu);
      await waitFor(() => {
        app.onForeground();
        return kutu.size === 0 && (JSON.parse((test.storage.items.get('test.gelen') as string | undefined) ?? '{"letters":[]}') as { letters: unknown[] }).letters.length === 0;
      }, 15_000);
      // Mektupların okunan kutuları arkadan, sırayla işlenir
      await (app as unknown as { link: { boxesWork: Promise<void> } }).link.boxesWork;
      return { bilgi: () => (app as unknown as { syncMeta: Record<string, { reads?: string[]; readsSaidAt?: number }> }).syncMeta[telefonId] };
    }
    const esitleme = () => JSON.parse(d.depo['test.esitleme']) as Record<string, Record<string, unknown>>;

    it('önceki sürümün eşitleme bilgisi (an yok) okunmalı: dondurulmuş mektupların söyleyişi işlenmeli, an yazılmalı', { timeout: 60_000 }, async () => {
      // Anı yazan sürümün klasöründe (2026-12-26-gelenkutusu ve sonrası) an vardır: önceki sürümün bilgisi gibi atılır
      const { readsSaidAt: _said, readsHeardAt: _heard, ...telefonun } = esitleme()[telefonId] ?? {};
      const onceki = { ...esitleme(), [telefonId]: telefonun };
      const enYeni = Math.max(...(await mektuplar()).flatMap(({ sentAt }) => (sentAt === undefined ? [] : [sentAt])));
      // Önceki sürüm iPhone'un okumadığını söylemiş olsun: dondurulmuş mektuplar ("iCloud okuyorum") onu düzeltmeli
      const { bilgi } = await teslimEt({ ...onceki, [telefonId]: { ...onceki[telefonId], reads: [] } });
      expect(bilgi()?.reads).toEqual(['icloud']);
      expect(bilgi()?.readsSaidAt).toBe(enYeni);
    });

    it('diskteki an dondurulmuş mektuplardan yeniyse ve yakın zamanda vardıysa onlar söyleyişi ezmemeli', { timeout: 60_000 }, async () => {
      const onceki = esitleme();
      const enYeni = Math.max(...(await mektuplar()).flatMap(({ sentAt }) => (sentAt === undefined ? [] : [sentAt])));
      const { bilgi } = await teslimEt({ ...onceki, [telefonId]: { ...onceki[telefonId], reads: [], readsSaidAt: enYeni + 1, readsHeardAt: Date.now() } });
      expect(bilgi()?.reads).toEqual([]);
      expect(bilgi()?.readsSaidAt).toBe(enYeni + 1);
    });

    it('diskteki an yarım saatten önce vardıysa sıralamaz (yeni saat dönemi): dondurulmuş mektupların söyleyişi işlenmeli', { timeout: 60_000 }, async () => {
      const onceki = esitleme();
      const enYeni = Math.max(...(await mektuplar()).flatMap(({ sentAt }) => (sentAt === undefined ? [] : [sentAt])));
      const { bilgi } = await teslimEt({ ...onceki, [telefonId]: { ...onceki[telefonId], reads: [], readsSaidAt: enYeni + 1, readsHeardAt: Date.now() - 31 * 60_000 } });
      expect(bilgi()?.reads).toEqual(['icloud']);
      expect(bilgi()?.readsSaidAt).toBe(enYeni);
    });

    it('kasa kilitliyken gelen kutusuna alınan mektuplar diskteki andan önce vardıysa pencere dolduktan sonra açılınca da onu ezmemeli (pencere varış anıyla)', { timeout: 60_000 }, async () => {
      const onceki = esitleme();
      const enYeni = Math.max(...(await mektuplar()).flatMap(({ sentAt }) => (sentAt === undefined ? [] : [sentAt])));
      // Mektuplar 45 dakika önce gelen kutusuna alındı, daha yeni söyleyiş 40 dakika önce aynı ağdan duyuldu; kasa şimdi açılıyor
      const { bilgi } = await teslimEt({ ...onceki, [telefonId]: { ...onceki[telefonId], reads: [], readsSaidAt: enYeni + 1, readsHeardAt: Date.now() - 40 * 60_000 } }, Date.now() - 45 * 60_000);
      expect(bilgi()?.reads).toEqual([]);
      expect(bilgi()?.readsSaidAt).toBe(enYeni + 1);
    });

    it('gelen kutusundaki mektuplar diskteki andan yarım saatten sonra vardıysa sıralanmaz (yeni saat dönemi): söyleyiş işlenmeli', { timeout: 60_000 }, async () => {
      const onceki = esitleme();
      const enYeni = Math.max(...(await mektuplar()).flatMap(({ sentAt }) => (sentAt === undefined ? [] : [sentAt])));
      const { bilgi } = await teslimEt({ ...onceki, [telefonId]: { ...onceki[telefonId], reads: [], readsSaidAt: enYeni + 1, readsHeardAt: Date.now() - 80 * 60_000 } }, Date.now() - 45 * 60_000);
      expect(bilgi()?.reads).toEqual(['icloud']);
      expect(bilgi()?.readsSaidAt).toBe(enYeni);
    });
  });
});

// --- Gelen kutularında bekleyenler (inbox; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi, 26 Aralık 2026): önceki sürümle bir arada ---

describe.skipIf(URET !== undefined)('gelen kutularında bekleyenler (inbox) önceki sürümlerle bir arada', () => {
  const ilkKayit = (klasor: string) => oku<Manifest>(klasor, 'manifest.json');
  const gorulen = klasorler.filter((klasor) => ilkKayit(klasor).gorulen !== undefined);
  it('en az bir geçişli bilgili klasör var', () => {
    expect(gorulen.length).toBeGreaterThan(0);
  });

  describe.each(gorulen)('%s', (klasor) => {
    const manifest = ilkKayit(klasor);
    const d = oku<CihazDokumu>(klasor, manifest.cihazlar.mac.dosya);
    const telefon = oku<CihazDokumu>(klasor, manifest.cihazlar.iphone.dosya);
    const macId = manifest.cihazlar.mac.deviceId;
    const telefonId = manifest.cihazlar.iphone.deviceId;
    type Ic = { syncMeta: Record<string, { inboxHas?: unknown; inboxBy?: unknown; inboxT?: unknown }>; session: { engine: { sealStatus(peerId: string, table?: unknown): Promise<SealedEnvelope> } } };

    it('önceki sürümün mektuplarında alan yok: alıcı bugünkü gibi, gelen kutusu bildirimi yazılmaz, kart değişmez', { timeout: 60_000 }, async () => {
      const bulut = new MemoryCloud();
      const test = dokumdenPlatform(d, manifest.cihazlar.mac, { network: new NetworkHub().join(), cloud: bulut.join() });
      const app = uygulama(test.platform);
      await app.start();
      await app.unlock();
      const zarflar = manifest.mektuplar.filter((m) => m.kimden === 'iphone' && m.kime === 'mac' && m.yol === 'bulut').map((m) => oku<SealedEnvelope>(klasor, m.dosya));
      expect(zarflar.length).toBeGreaterThan(0);
      const kutu = new Map(zarflar.map((zarf) => [zarf.epk, { id: zarf.epk, envelope: zarf, from: telefonId }]));
      bulut.boxes.set(macId, kutu);
      await waitFor(() => {
        app.onForeground();
        return kutu.size === 0;
      }, 15_000);
      await new Promise((resolve) => setTimeout(resolve, 300));
      Object.values((app as unknown as Ic).syncMeta).forEach((info) => expect(info).not.toHaveProperty('inboxHas'));
      expect(es(app)?.relayedInbox).toBeUndefined();
      expect(es(app)?.behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
    });

    it('yeni sürümün mektubu önceki sürümün okuyucusuyla açılır: alan ayrı ve üst düzeyde, kayıtlar, işlemler, seen ve boxes aynen okunur; zincir alanı yazılmaz', { timeout: 60_000 }, async () => {
      const test = dokumdenPlatform(d, manifest.cihazlar.mac);
      const app = uygulama(test.platform);
      await app.start();
      await app.unlock();
      const H = '000001700000000:000000:abc';
      const seen = [{ d: 'A'.repeat(43), by: [macId] }];
      const zarf = await (app as unknown as Ic).session.engine.sealStatus(telefonId, { seen, inbox: { ['C'.repeat(22)]: [['k1', H]] } });
      const kimlik = await kimlikOf(telefon, {});
      const liste = await listeGozuyle(kimlik, listeOf(telefon.depo));
      const { plaintext } = await openEnvelope(kimlik, (iddia) => (iddia.deviceId === kimlik.deviceId ? undefined : liste.getDevice(iddia.deviceId)), zarf);
      const duz = JSON.parse(bytesToUtf8(plaintext)) as Record<string, unknown>;
      // 4.0.6'nın okuyucusu (parseLetter): tür, sentAt, kayıt ve işlem dizileri, kısa özet; bilmediği alanları atar
      expect(duz.type).toBe('status');
      expect(typeof duz.sentAt).toBe('number');
      expect(Array.isArray(duz.records) && Array.isArray(duz.ops)).toBe(true);
      expect(duz.digest).toMatch(/^[A-Za-z0-9_-]{43}$/);
      // 26 Aralık 2026'nın okuyucusu: tabloyu seen ve boxes'tan kurar; alan onları değiştirmez
      expect(parseSeen(duz.seen)).toEqual(seen);
      expect(duz.inbox).toEqual({ ['C'.repeat(22)]: [['k1', H]] });
      expect(JSON.stringify(duz.seen)).not.toContain('k1');
      // 26 Aralık'ın okuyucusu (parseInbox) olguları tek adımlı rapor gibi okur; zincir alanı (inboxRelay) artık yazılmaz
      expect(parseInbox(duz.inbox)).toEqual({ ['C'.repeat(22)]: [['k1', H]] });
      expect(duz).not.toHaveProperty('inboxRelay');
    });

    it('26 Aralık\'ın eşitleme bilgisindeki zincir alanları (bildiren başına rapor, damga, aktaran) yok sayılmalı', async () => {
      const esitleme = JSON.parse(d.depo['test.esitleme']) as Record<string, Record<string, unknown>>;
      const H = '000001700000000:000000:abc';
      // Kaldırılan alanlar (seen.ts RETIRED_INBOX_FIELDS) okunmaz: gösterge değişmez
      const depo = {
        ...d.depo,
        'test.esitleme': JSON.stringify({ ...esitleme, [telefonId]: { ...esitleme[telefonId], inboxBy: { ['Z'.repeat(22)]: [['k1', H]] }, inboxT: 5, inboxFrom: 'Z'.repeat(22) } }),
      };
      const app = uygulama(dokumdenPlatform({ depo, sirlar: d.sirlar }, manifest.cihazlar.mac).platform);
      await app.start();
      await app.unlock();
      expect(es(app)?.relayedInbox).toBeUndefined();
      expect(es(app)?.behind).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
      expect(app.getState().sync.pendingCount).toBe(0);
    });
  });
});

// --- Üreteç: yalnız ONCEKI_SURUM_URET verilince ---

interface Yakalanan {
  kimden: CihazAdi;
  kime: CihazAdi;
  yol: ManifestMektubu['yol'];
  zarf: SealedEnvelope;
}

describe.runIf(URET !== undefined)('önceki sürümün örneklerini üret', () => {
  it('Mac kurar, iPhone katılır; aynı ağda ve bulut kutusundan eşitlenir; dökümler ve mektuplar yazılır', { timeout: 120_000 }, async () => {
    // Aynı ayda ikinci biçim değişikliği günüyle (2026-12-25: geliş sırası), aynı günde ikincisi kısa bir adla (2026-12-25-gorulen:
    // geçişli bilgi)
    if (!/^\d{4}-\d{2}(-\d{2}(-[a-z]+)?)?$/.test(URET as string)) {
      throw new Error('ONCEKI_SURUM_URET YYYY-AA, YYYY-AA-GG ya da YYYY-AA-GG-ad biçiminde olmalı (ör. 2026-12-25-gorulen).');
    }
    const klasor = new URL(`${URET}/`, KOK);
    const eskiManifest = new URL('manifest.json', klasor);
    if (existsSync(eskiManifest) && (JSON.parse(readFileSync(eskiManifest, 'utf8')) as Manifest).donmus) {
      throw new Error(`${URET} donmuş: yeniden üretilmez. Biçim değiştiyse yeni tarihli klasör ekle.`);
    }

    const yakalanan: Yakalanan[] = [];
    const adres = new Map<string, CihazAdi>();
    const kimlikler = new Map<string, CihazAdi>();
    let agYakala = false;
    /** Aynı ağdaki iletiler: posta çerçeveleri (mektuplar eşler arası posta anahtarıyla şifreli içinde) ve eşitleme turunun zarfları. */
    const cerceveler: Array<{ kimden: CihazAdi; kime: CihazAdi; istek: PeerMessage; cevap: PeerMessage | null }> = [];
    const yakalayanAg = (hub: NetworkHub, ad: CihazAdi): PeerNetworkService & { address: string } => {
      const ag = hub.join();
      adres.set(ag.address, ad);
      return {
        ...ag,
        async exchange(endpoint, mesaj) {
          const cevap = await ag.exchange(endpoint, mesaj);
          if (agYakala) cerceveler.push({ kimden: ad, kime: adres.get(endpoint.address) as CihazAdi, istek: structuredClone(mesaj), cevap: structuredClone(cevap) });
          return cevap;
        },
      };
    };
    /** Bulut kutusuna bırakılan mektuplar. */
    const yakalayanBulut = (bulut: MemoryCloud, ad: CihazAdi): CloudPostService => {
      const servis = bulut.join();
      return {
        ...servis,
        async send(alici, mektuplar) {
          await servis.send(alici, mektuplar);
          mektuplar.forEach((m) => yakalanan.push({ kimden: ad, kime: kimlikler.get(alici) as CihazAdi, yol: 'bulut', zarf: structuredClone(m.envelope) }));
        },
      };
    };

    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const telefonAgi = yakalayanAg(hub, 'iphone');
    const mac = testPlatform({ network: yakalayanAg(hub, 'mac'), cloud: yakalayanBulut(bulut, 'mac'), name: 'MacBook' });
    const telefon = testPlatform({ network: telefonAgi, cloud: yakalayanBulut(bulut, 'iphone'), platform: 'ios', name: 'iPhone' });

    // 1. Mac kasayı kurar, iki kayıt ekler; iPhone QR'la katılır
    const kuran = uygulama(mac.platform);
    await kuran.start();
    await kuran.createVault('MacBook');
    const github = await kuran.saveRecord(kayit('GitHub', 'deniz', 'deneme-github-1', 'github.com'));
    const dropbox = await kuran.saveRecord(kayit('Dropbox', 'deniz@example.com', 'deneme-dropbox', 'dropbox.com'));
    await kuran.startInvite();
    const davet = kuran.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const katilan = uygulama(telefon.platform);
    await katilan.start();
    const katilim = katilan.joinWithCode('iPhone', davet.qr);
    await waitFor(() => kuran.getState().pairing?.stage === 'confirm');
    kuran.confirmPairing(true);
    await katilim;
    await waitFor(() => siteler(katilan).length === 2 && es(katilan)?.nearby === true && es(kuran)?.nearby === true, 15_000);
    await waitFor(() => sessiz(kuran, katilan));
    const macId = kuran.getState().self?.deviceId as string;
    const telefonId = katilan.getState().self?.deviceId as string;
    kimlikler.set(macId, 'mac');
    kimlikler.set(telefonId, 'iphone');

    // 2. Aynı ağda: Mac bir kayıt ekler, iPhone bir kayıt ekler; aradaki iletiler yakalanır
    agYakala = true;
    await kuran.saveRecord(kayit('Slack', 'deniz-is', 'deneme-slack', 'slack.com'));
    await waitFor(() => siteler(katilan).includes('Slack'), 15_000);
    await katilan.saveRecord(kayit('Notion', 'deniz@example.com', 'deneme-notion', 'notion.so'));
    await waitFor(() => siteler(kuran).includes('Notion'), 15_000);
    await waitFor(() => sessiz(kuran, katilan));
    agYakala = false;

    // 3. iPhone evden çıkar: değişiklikler iki yönde iCloud kutusundan geçer
    hub.leave(telefonAgi.address);
    await waitFor(() => es(kuran)?.nearby === false && es(katilan)?.nearby === false, 15_000);
    await kuran.saveRecord({ data: { parola: 'deneme-github-2' } }, github);
    await kuran.saveRecord({
      data: { kullaniciAdi: 'deniz', parola: 'deneme-banka', otp: 'otpauth://totp/Banka:deniz?secret=JBSWY3DPEHPK3PXP&issuer=Banka' },
      metadata: { serviceName: 'Banka', url: 'banka.example' },
    });
    await kuran.deleteRecord(dropbox);
    await waitFor(() => siteler(katilan).includes('Banka') && !siteler(katilan).includes('Dropbox'), 15_000);
    await katilan.saveRecord(kayit('Netflix', 'deniz', 'deneme-netflix', 'netflix.com'));
    await waitFor(() => siteler(kuran).includes('Netflix'), 15_000);
    expect(yakalanan.some((m) => m.yol === 'bulut' && m.kimden === 'mac')).toBe(true);
    expect(yakalanan.some((m) => m.yol === 'bulut' && m.kimden === 'iphone')).toBe(true);

    // 4. Eve döner, eşitlenir; ikisi aynı kayıtlarda durunca kilitlenir ve dökülür
    hub.arrive(telefonAgi.address);
    await waitFor(() => es(kuran)?.nearby === true && es(katilan)?.nearby === true, 15_000);
    const beklenen = ['Banka', 'GitHub', 'Netflix', 'Notion', 'Slack'];
    await waitFor(() => siteler(kuran).join() === beklenen.join() && siteler(katilan).join() === beklenen.join(), 15_000);
    const githubTelefonda = katilan.getState().records.find((r) => r.metadata.serviceName === 'GitHub')?.id as string;
    expect((await katilan.revealRecord(githubTelefonda)).data.parola).toBe('deneme-github-2');
    await waitFor(() => sessiz(kuran, katilan));
    await waitFor(
      () => [kuran, katilan].every((app) => app.getState().devices.every((d) => d.isSelf || (d.behind.cloud === 0 && d.behind.missing === 0))),
      15_000
    );
    kuran.lock();
    katilan.lock();
    await new Promise((resolve) => setTimeout(resolve, 200));
    const dokum = (test: ReturnType<typeof testPlatform>): CihazDokumu => ({
      depo: Object.fromEntries([...test.storage.items.entries()].sort(([a], [b]) => a.localeCompare(b))),
      sirlar: Object.fromEntries([...test.secrets.items.entries()].sort(([a], [b]) => a.localeCompare(b))),
    });
    const dokumler = { mac: dokum(mac), iphone: dokum(telefon) };

    // Aynı ağdaki mektuplar: posta çerçeveleri gönderenin ağ sırlarındaki posta anahtarıyla açılır (bırakılan ve getirilen
    // mektuplar); eşitleme turunun zarfları olduğu gibi
    const ids = { mac: macId, iphone: telefonId };
    const agdan: Yakalanan[] = [];
    for (const { kimden, kime, istek, cevap } of cerceveler) {
      if (isSealedEnvelope(istek)) {
        agdan.push({ kimden, kime, yol: 'yerel-ag', zarf: istek });
        if (cevap && isSealedEnvelope(cevap)) agdan.push({ kimden: kime, kime: kimden, yol: 'yerel-ag', zarf: cevap });
        continue;
      }
      if (!isPostFrame(istek)) continue;
      const sirlar = JSON.parse(dokumler[kimden].sirlar['test.ag-sirlari']) as { peers: Array<{ info: { deviceId: string }; post: string }> };
      const anahtar = base64UrlToBytes(sirlar.peers.find((p) => p.info.deviceId === ids[kime])?.post as string);
      const { id, request } = await openPostRequest([{ peerId: ids[kimden], key: anahtar }], ids[kime], istek);
      if (request.type === 'birak') {
        request.letters.forEach((zarf) => agdan.push({ kimden, kime, yol: 'yerel-ag', zarf }));
      } else {
        const reply = await openPostReply(anahtar, id, 'getir', cevap);
        reply.letters.forEach((zarf) => agdan.push({ kimden: kime, kime: kimden, yol: 'yerel-ag', zarf }));
      }
    }

    // Mektuplar: aynı ağdan her yönde ilki, bulut kutusundakilerin hepsi; aynı zarf bir kez
    const gorulen = new Set<string>();
    const secilen = [...agdan.filter((m) => agdan.find((n) => n.kimden === m.kimden) === m), ...yakalanan].filter((m) => {
      if (gorulen.has(m.zarf.epk)) return false;
      gorulen.add(m.zarf.epk);
      return true;
    });
    expect(secilen.filter((m) => m.yol === 'yerel-ag').map((m) => m.kimden).sort()).toEqual(['iphone', 'mac']);
    const mektuplar: Array<ManifestMektubu & { zarf: SealedEnvelope }> = [];
    let gecisli = 0;
    let kutulu = 0;
    let gelenKutulu = 0;
    for (const [sira, m] of secilen.entries()) {
      // Üretirken de açılır: türü manifest'e yazılır, açılmayan mektup dondurulmaz
      const kimlik = await kimlikOf(dokumler[m.kime], {});
      const liste = await listeGozuyle(kimlik, listeOf(dokumler[m.kime].depo));
      const { plaintext } = await openEnvelope(kimlik, (iddia) => liste.getDevice(iddia.deviceId), m.zarf);
      const duz = JSON.parse(bytesToUtf8(plaintext)) as { type: string; seen?: unknown; boxes?: unknown; inbox?: unknown };
      const tur = duz.type;
      if (Array.isArray(duz.seen)) gecisli++;
      if (Array.isArray(duz.boxes)) kutulu++;
      if (typeof duz.inbox === 'object' && duz.inbox !== null) gelenKutulu++;
      const dosya = `mektuplar/${String(sira + 1).padStart(2, '0')}-${m.kimden}-${m.kime}-${m.yol}-${tur}.json`;
      mektuplar.push({ dosya, kimden: m.kimden, kime: m.kime, yol: m.yol, tur, zarf: m.zarf });
    }

    const manifest: Manifest = {
      aciklama: [
        'Önceki sürümün donmuş örnekleri (TEST_STRATEJISI.md 9.5; KARMA_MUHUR.md 3.14 › Algoritma çevikliği): bu sürümün diske',
        'yazdıkları ve gönderdiği mektuplar. Sonraki her sürüm bunları okumak zorundadır (src/__tests__/app/oncekiSurumler.test.ts,',
        'apple/Tests/CodeyzerKasaTests/OncekiSurumlerTests.swift, android/…/OncekiSurumlerTest.kt).',
        'cihazlar/<ad>.json: cihazın platform deposundaki (depo) ve anahtar deposundaki (sirlar) bütün öğeler, değerleri olduğu',
        'gibi (metin); önek test platformunun ad alanı (test.), uygulamada codeyzer.',
        'mektuplar/: yakalanan zarflar (JSON); kimden kime, hangi yoldan ve düz metnin türü aşağıda.',
        'Kayıtlar, parolalar ve anahtarlar yalnızca bu test içindir: gerçek bir kasaya ait değildir.',
      ],
      kural:
        'Bu klasör ilk mağaza sürümü yayımlanana kadar yeniden üretilebilir; yayımlanınca donmus: true yapılır, bir daha üretilmez ve değiştirilmez. Sonraki biçim değişikliği (anahtar, mühür, depo, mektup) yeni tarihli bir klasör ekler.',
      uretec: `ONCEKI_SURUM_URET=${URET} npx vitest run src/__tests__/app/oncekiSurumler.test.ts`,
      commit: execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim(),
      ...(execSync('git status --porcelain --untracked-files=no', { encoding: 'utf8' }).trim() !== '' && { kirli: true }),
      uretildi: new Date().toISOString().slice(0, 10),
      ...(gecisli > 0 && { gorulen: gecisli }),
      ...(kutulu > 0 && { kutulu }),
      ...(gelenKutulu > 0 && { gelenKutulu }),
      donmus: false,
      cihazlar: {
        mac: { dosya: 'cihazlar/mac.json', deviceId: macId, ad: 'MacBook', platform: 'macos' },
        iphone: { dosya: 'cihazlar/iphone.json', deviceId: telefonId, ad: 'iPhone', platform: 'ios' },
      },
      kayitlar: [
        { servis: 'Banka', kullaniciAdi: 'deniz', parola: 'deneme-banka', url: 'banka.example', otp: 'otpauth://totp/Banka:deniz?secret=JBSWY3DPEHPK3PXP&issuer=Banka' },
        { servis: 'GitHub', kullaniciAdi: 'deniz', parola: 'deneme-github-2', url: 'github.com' },
        { servis: 'Netflix', kullaniciAdi: 'deniz', parola: 'deneme-netflix', url: 'netflix.com' },
        { servis: 'Notion', kullaniciAdi: 'deniz@example.com', parola: 'deneme-notion', url: 'notion.so' },
        { servis: 'Slack', kullaniciAdi: 'deniz-is', parola: 'deneme-slack', url: 'slack.com' },
      ],
      silinenler: ['Dropbox'],
      mektuplar: mektuplar.map(({ zarf: _zarf, ...m }) => m),
    };

    rmSync(klasor, { recursive: true, force: true });
    mkdirSync(new URL('cihazlar/', klasor), { recursive: true });
    mkdirSync(new URL('mektuplar/', klasor), { recursive: true });
    const yaz = (dosya: string, deger: unknown) => writeFileSync(new URL(dosya, klasor), `${JSON.stringify(deger, null, 2)}\n`);
    yaz('manifest.json', manifest);
    yaz('cihazlar/mac.json', dokumler.mac);
    yaz('cihazlar/iphone.json', dokumler.iphone);
    mektuplar.forEach((m) => yaz(m.dosya, m.zarf));
  });
});
