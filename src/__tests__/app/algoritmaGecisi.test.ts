// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import { ALGORITHMS, base64UrlToBytes, DeviceIdentity, DeviceRegistry, LocalCipher } from '../../core';
import type { AlgorithmTable, DevicePublicInfo, ExportedDeviceIdentity, RegistryOp } from '../../core';
import { entryOf } from '../../core/crypto/algorithms';
import { kayit, NetworkHub, testPlatform, waitFor } from './appTestHelpers';
import { ED25519_TEST, X25519_TEST, YENI_TABLO, surumCihazi, yeniWebDsa, yeniWebKem } from '../core/sahteAlgoritmalar';

/**
 * Yerinde yükseltme (AGENTS.md 3.14 › Algoritma çevikliği): uygulama yeni bir algoritmayla güncellenince ne olur. Her yeni
 * algoritmada bu testler yeniden koşulur; sahte algoritmalar (Ed25519-TEST imza, X25519-TEST KEM; core/sahteAlgoritmalar.ts)
 * yeni sürümün tablosunu kurar. Çekirdek düzeyindeki göç benzetimi core/algoritmaGecisi.test.ts'te.
 *
 * Senaryo: iki cihaz eski sürümle (bugünkü tablo) kasa kurar, eşleşir, eşitler. Sonra biri aynı depolarla yeni sürümle
 * (genişletilmiş tablo) açılır; ardından öbürü. İki sıra denenir: önce kasayı kuran, önce katılan yükseltir. Beklenenler:
 * - kayıtlar ve eşleşme yerinde kalır;
 * - yükselten cihaz ilk açılışta yeni algoritmaları duyurur: algKeys'te ve yeni imza algoritmasının önceki işlem listesinde
 *   (priorOps) eski sürümle imzaladığı işlemler; bir kez (sonraki açılışta yeniden duyurmaz);
 * - KEM deposuna yeni algoritmanın öğesi eklenir, eskisi aynen kalır;
 * - eski sürümdeki eş bu duyuruyu ve sonraki işlemleri kabul eder (bilmediği algoritmayı yok sayar), eşitleme iki yönde sürer;
 *   kendini eski görür (outdated: Ayarlar "Codeyzer Pass'i güncelle" der);
 * - eş de yükseltilince yeni algoritma iki tarafta sabitlenir ve şart olur: o imzası silinmiş işlem reddedilir.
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

type Platform = ReturnType<typeof testPlatform>;

/** Eski sürüm: bugünkü tablo (üretimin varsayılanı). Yeni sürüm: genişletilmiş tablo ve sahte algoritmaların arka uçları. */
function surum(test: Platform, yeni: boolean): VaultApp {
  const app = new VaultApp(test.platform, {
    backupIterations: async () => 1_000,
    ...(yeni && { algorithms: YENI_TABLO, webKem: yeniWebKem, webDsa: yeniWebDsa }),
  });
  acik.push(app);
  return app;
}

/** Aynı depolarla yeni sürüme geçiş: eski uygulama kilitlenip ağdan çekilir, yenisi açılır. */
async function yukselt(eski: VaultApp, test: Platform): Promise<VaultApp> {
  eski.lock();
  await eski.updateSettings({ autoSync: false });
  const yeni = surum(test, true);
  await yeni.start();
  await yeni.updateSettings({ autoSync: true });
  await yeni.unlock();
  return yeni;
}

const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
const es = (app: VaultApp) => app.getState().devices.find((device) => !device.isSelf);
const kendi = (app: VaultApp) => app.getState().devices.find((device) => device.isSelf);
const algoritmalar = (bilgi?: DevicePublicInfo) => bilgi?.algKeys?.map((entry) => entry.alg) ?? [];
const liste = (test: Platform) => JSON.parse(test.storage.items.get('test.cihaz-listesi') ?? '[]') as RegistryOp[];
const anahtarlar = async (test: Platform) =>
  JSON.parse((await test.platform.secrets.load('test.anahtarlar', '')) as string) as { identity: ExportedDeviceIdentity; localKey: string };
/** Cihazın kendi duyuruları, sırayla. */
const duyurular = (test: Platform, deviceId: string) =>
  liste(test).filter((op) => op.kind === 'add' && op.actor.deviceId === deviceId && op.targetId === deviceId);
/** KEM deposunun açık hali (algoritma, açık anahtar). */
async function kemDeposu(test: Platform): Promise<Array<[string, string]>> {
  const cipher = await LocalCipher.fromRawKey(base64UrlToBytes((await anahtarlar(test)).localKey));
  const depo = await cipher.decryptBlob<{ keys: Array<{ alg: string; publicKey: string }> }>(
    'kem-anahtarlari',
    JSON.parse(test.storage.items.get('test.kem-anahtarlari') as string)
  );
  return depo.keys.map((key) => [key.alg, key.publicKey]);
}

/** Eski sürümle kurulan kasa: Mac kurar, telefon katılır, eşitlenir. */
async function eskiKasa() {
  const hub = new NetworkHub();
  const mac = testPlatform({ network: hub.join() });
  const telefon = testPlatform({ network: hub.join(), platform: 'ios', name: 'iPhone' });
  const kuran = surum(mac, false);
  await kuran.start();
  await kuran.createVault('MacBook');
  await kuran.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
  await kuran.startInvite();
  const davet = kuran.getState().pairing;
  if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
  const katilan = surum(telefon, false);
  await katilan.start();
  const katilim = katilan.joinWithCode('iPhone', davet.qr);
  await waitFor(() => kuran.getState().pairing?.stage === 'confirm');
  kuran.confirmPairing(true);
  await katilim;
  await waitFor(() => siteler(katilan).includes('GitHub') && es(katilan)?.nearby === true && es(kuran) !== undefined);
  await waitFor(() => !kuran.getState().devices.some((d) => d.syncing) && !katilan.getState().devices.some((d) => d.syncing));
  return { mac, telefon, kuran, katilan };
}

/**
 * Cihaz listesini bir cihazın gözüyle yeniden kurar (depodaki işlemlerle): tablo ve doğrulayan kimlik verilir. Anahtarı
 * sabitlenmiş algoritmanın imzası silinmiş işlem burada reddedilir mi, onu görmek için.
 */
async function listeGozuyle(test: Platform, ops: RegistryOp[], tablo: AlgorithmTable): Promise<DeviceRegistry> {
  const self = (await DeviceIdentity.restore((await anahtarlar(test)).identity, tablo)).publicInfo;
  const dogrulayan = await surumCihazi('doğrulayıcı', 'macos', { yeni: tablo === YENI_TABLO });
  return DeviceRegistry.load(self, ops, { ...DeviceRegistry.optionsFor(dogrulayan), algorithms: tablo });
}

describe.each([
  ['önce kasayı kuran (Mac) yükseltir', 'kuran'],
  ['önce katılan (iPhone) yükseltir', 'katilan'],
] as const)('yerinde yükseltme: %s', (_ad, ilk) => {
  it('kayıtlar ve eşleşme kalır; yeni algoritma duyurulur; eski eş kabul eder; ikisi de yükselince yeni algoritma şart olur', { timeout: 60_000 }, async () => {
    const kasa = await eskiKasa();
    const [birinciTest, ikinciTest] = ilk === 'kuran' ? [kasa.mac, kasa.telefon] : [kasa.telefon, kasa.mac];
    const [birinciEski, ikinci] = ilk === 'kuran' ? [kasa.kuran, kasa.katilan] : [kasa.katilan, kasa.kuran];
    const birinciId = birinciEski.getState().self?.deviceId as string;
    const ikinciId = ikinci.getState().self?.deviceId as string;
    const oncekiKem = await kemDeposu(birinciTest);
    const oncekiDuyuru = duyurular(birinciTest, birinciId).length;
    expect(oncekiKem.map(([alg]) => alg)).toEqual([ALGORITHMS[0].id]);

    // 1. Birinci cihaz yeni sürüme geçer
    const birinci = await yukselt(birinciEski, birinciTest);
    expect(siteler(birinci)).toEqual(['GitHub']);
    expect(es(birinci)?.info.deviceId).toBe(ikinciId);
    await waitFor(() => duyurular(birinciTest, birinciId).length === oncekiDuyuru + 1);
    const duyuru = duyurular(birinciTest, birinciId).at(-1) as RegistryOp;
    expect(algoritmalar(duyuru.target)).toEqual([ED25519_TEST.id, 'ML-DSA-87', 'ML-KEM-1024', X25519_TEST.id]);
    expect(duyuru.algSignatures?.map((imza) => imza.alg)).toEqual([ED25519_TEST.id, 'ML-DSA-87']);
    // Eski sürümle imzaladığı işlemler yeni imza algoritmasının önceki işlem listesinde; ML-DSA-87'ninkinde bir şey yok
    const eskiIslemleri = liste(birinciTest).filter((op) => op.actor.deviceId === birinciId && op.opId !== duyuru.opId);
    expect(entryOf(duyuru.target?.priorOps, ED25519_TEST.id)?.ops).toHaveLength(eskiIslemleri.length);
    expect(entryOf(duyuru.target?.priorOps, 'ML-DSA-87')).toBeUndefined();
    // KEM deposuna yeni öğe eklendi, eskisi aynen
    expect(await kemDeposu(birinciTest)).toEqual([...oncekiKem, [X25519_TEST.id, entryOf(duyuru.target?.algKeys, X25519_TEST.id)?.key]]);
    // Bir kez: kilit yeniden açılınca duyurmaz
    birinci.lock();
    await birinci.unlock();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(duyurular(birinciTest, birinciId)).toHaveLength(oncekiDuyuru + 1);

    // 2. Eski sürümdeki eş duyuruyu alır, yalnız bildiği algoritmaları görür; eşitleme iki yönde sürer
    await birinci.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(ikinci).includes('Slack') && liste(ikinciTest).some((op) => op.opId === duyuru.opId), 15_000);
    expect(liste(ikinciTest).find((op) => op.opId === duyuru.opId)).toEqual(duyuru);
    expect(algoritmalar(es(ikinci)?.info)).toEqual(['ML-DSA-87', 'ML-KEM-1024']);
    expect(es(ikinci)?.keyConflict).toBeUndefined();
    await ikinci.saveRecord(kayit('Netflix', 'deniz', 's3', 'netflix.com'));
    await waitFor(() => siteler(birinci).includes('Netflix'), 15_000);
    // Yeni sürüm eski eşi hazır saymaz (yeni algoritmaları yok); eski eş yeni sürümü hazır sayar ama kendini eski görür:
    // eşi bilmediği bir algoritmayı duyurdu, Ayarlar "Codeyzer Pass'i güncelle" der
    expect(es(birinci)?.quantum).toBe(ikinciTest.platform.device.platform() === 'android' ? 'update-device' : 'update-app');
    expect(es(ikinci)?.quantum).toBe('ready');
    expect(kendi(ikinci)?.quantum).toBe('outdated');
    expect(kendi(birinci)?.quantum).toBe('ready');

    // 3. İkinci cihaz da yükselir: iki taraf birbirinin yeni anahtarlarını sabitler
    const ikinciYeni = await yukselt(ikinci, ikinciTest);
    const hazir = (app: VaultApp) => algoritmalar(es(app)?.info).includes(ED25519_TEST.id) && es(app)?.quantum === 'ready';
    await waitFor(() => hazir(birinci) && hazir(ikinciYeni), 15_000);
    expect(siteler(ikinciYeni)).toEqual(['GitHub', 'Netflix', 'Slack']);
    expect([kendi(birinci)?.quantum, kendi(ikinciYeni)?.quantum]).toEqual(['ready', 'ready']);
    await ikinciYeni.saveRecord(kayit('Spotify', 'deniz', 's4', 'spotify.com'));
    await waitFor(() => siteler(birinci).includes('Spotify'), 15_000);
    expect([birinci, ikinciYeni].every((app) => es(app)?.keyConflict === undefined)).toBe(true);

    // 4. Şart: birincinin yeni işleminden Ed25519-TEST imzası silinirse yeni sürüm reddeder, eski sürüm kabul ederdi
    await birinci.renameDevice('Yeni ad');
    await waitFor(() => es(ikinciYeni)?.info.name === 'Yeni ad', 15_000);
    const yeniAd = duyurular(ikinciTest, birinciId).at(-1) as RegistryOp;
    const imzasi = yeniAd.algSignatures?.filter((imza) => imza.alg !== ED25519_TEST.id);
    const silinmis = { ...yeniAd, algSignatures: imzasi };
    const digerleri = liste(ikinciTest).filter((op) => op.opId !== yeniAd.opId);
    expect((await listeGozuyle(ikinciTest, [...digerleri, silinmis], YENI_TABLO)).removedOnLoad).toEqual([yeniAd.opId]);
    expect((await listeGozuyle(ikinciTest, [...digerleri, silinmis], ALGORITHMS)).removedOnLoad).toEqual([]);
    expect((await listeGozuyle(ikinciTest, liste(ikinciTest), YENI_TABLO)).removedOnLoad).toEqual([]);
  });
});
