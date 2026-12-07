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
import { kayit, MemoryCloud, NetworkHub, testPlatform, waitFor } from './appTestHelpers';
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
  commit: string;
  uretildi: string;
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
const sessiz = (...apps: VaultApp[]) => apps.every((app) => !app.getState().devices.some((device) => device.syncing));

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
    if (!/^\d{4}-\d{2}$/.test(URET as string)) throw new Error('ONCEKI_SURUM_URET YYYY-AA biçiminde olmalı (ör. 2026-12).');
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
    for (const [sira, m] of secilen.entries()) {
      // Üretirken de açılır: türü manifest'e yazılır, açılmayan mektup dondurulmaz
      const kimlik = await kimlikOf(dokumler[m.kime], {});
      const liste = await listeGozuyle(kimlik, listeOf(dokumler[m.kime].depo));
      const { plaintext } = await openEnvelope(kimlik, (iddia) => liste.getDevice(iddia.deviceId), m.zarf);
      const tur = (JSON.parse(bytesToUtf8(plaintext)) as { type: string }).type;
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
      uretildi: new Date().toISOString().slice(0, 10),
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
