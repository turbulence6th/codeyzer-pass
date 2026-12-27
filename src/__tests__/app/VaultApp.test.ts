// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNDO_WINDOW_MS, VaultApp } from '../../app/VaultApp';
import { LEAVE_GRACE_MS, LeaveGuard } from '../../app/leaveLock';
import type { DeviceView } from '../../app/VaultApp';
import type { SyncCoordinator } from '../../app/SyncCoordinator';
import { RETRY_TAKEN_MS } from '../../app/postOffice';
import { peerHas, reachOf, waitsInCloud } from '../../app/reach';
import { peerIntroduction, strandedStatus, unannouncedDevices } from '../../app/introductions';
import { peerStatusFor } from '../../ui/components/PeerStatus';
import {
  BackupFormatError,
  base64UrlToBytes,
  BackupPasswordError,
  DeviceIdentity,
  HybridLogicalClock,
  isPostFrame,
  LocalCipher,
  openBackup,
  parseBackupFile,
  BACKUP_ITERATIONS,
  MAX_BACKUP_ITERATIONS,
  PairingError,
  SyncEngine,
  UserError,
} from '../../core';
import type { AlgorithmTable, DevicePublicInfo, ExportedDeviceIdentity, RecordPayload, RegistryOp, SealedEnvelope, StoredRecord } from '../../core';
import { CLOUD_SEND_LIMITS } from '../../services/cloudPost/CloudPostService';
import { entryOf } from '../../core/crypto/algorithms';
import { SecretAccessDeniedError, SecretLostError } from '../../services/secretStore/SecretStore';
import type { PeerNetworkService } from '../../services/peerNetwork/PeerNetworkService';
import type { StorageService } from '../../services/storage/StorageService';
import { messageOf } from '../../app/errorMessages';
import { kayit, konusmuyor, MemoryCloud, MemoryDrive, NetworkHub, testPlatform, waitFor } from './appTestHelpers';
import { flipByte } from '../core/coreTestHelpers';
import { desteksizKem, yerelKem } from '../core/kemTestHelpers';
import { desteksizDsa, yerelDsa } from '../core/dsaTestHelpers';
import { type EskiCihaz, eskiCihaz, eskiIslem, eskiOzet } from '../core/eskiKuantumTestHelpers';
import type { KemBackend } from '../../core/crypto/kem';
import type { DsaBackend } from '../../core/crypto/dsa';
import type { MsgId } from '../../i18n';

const acik: VaultApp[] = [];
const KEM = 'ML-KEM-1024';
const DSA = 'ML-DSA-87';
/** Duyurudaki (ya da üye görünümündeki) bir algoritmanın anahtarı. */
const kemOf = (bilgi?: DevicePublicInfo) => entryOf(bilgi?.algKeys, KEM)?.key;
const dsaOf = (bilgi?: DevicePublicInfo) => entryOf(bilgi?.algKeys, DSA)?.key;
/** Hep aynı arka uç (deneme sonucu arka uç başına saklanır). */
const sabit = <T,>(arka: T) => () => arka;

/**
 * Hepsi birbirini aynı ağda görsün: ilanı onu tanımadan duyan cihaz yok sayar (eşleşmeden sonra ağ sırları biraz geç yayılır),
 * gerçek mDNS ilanları aralıkla yeniden yayınlar; burada yayın koşul sağlanana dek yinelenir. Önceden değişiklik 1,5 sn
 * beklediği için kurulumun son ilanları testten önce duyuluyordu; beklemeden gidince (26 Aralık 2026) test başlarken
 * duyulabiliyordu, "evden çıkan" cihaz bir an sonra yeniden bulunuyordu.
 */
async function hepsiYakinda(hub: NetworkHub, apps: VaultApp[], timeoutMs = 15_000): Promise<void> {
  let bakis = 0;
  await waitFor(() => {
    const ids = apps.map((app) => app.getState().self?.deviceId);
    const sees = (app: VaultApp) => ids.every((id) => id === app.getState().self?.deviceId || app.getState().devices.some((device) => device.info.deviceId === id && device.nearby));
    if (apps.every(sees)) return true;
    if (bakis++ % 20 === 0) hub.reannounce();
    return false;
  }, timeoutMs);
}

function uygulama(
  platform: ReturnType<typeof testPlatform>['platform'],
  now?: () => number,
  secenekler: {
    algorithms?: AlgorithmTable;
    unsupported?: readonly string[];
    tickMs?: number;
    webKem?: (alg: string) => KemBackend;
    webDsa?: (alg: string) => DsaBackend;
    backupIterations?: () => Promise<number>;
    leaveWaitMs?: number;
  } = {}
): VaultApp {
  // Yedeğin turu testte kısa (gerçeği cihazda ölçülür: ayrı test)
  const app = new VaultApp(platform, { now, backupIterations: async () => 1_000, ...secenekler });
  acik.push(app);
  return app;
}

/**
 * Eşlerin bulut kutularından son yedi günde okuduğu (Z4; POSTA_VE_BULUT.md 3.8 › Bulut yolunun kanıtı) app'in eşitleme bilgisine
 * yazılır: kutuda bekleyen değişiklik "sadece bu cihazda" sayılmaz, aktarılmaz. Gerçek akış (kutudan alınca, kutuya bırakınca)
 * VaultApp.zincir.test.ts'de; burada yalnız aynı ağda eşleşmiş cihazların daha önce buluttan konuştuğunu varsaymak için.
 */
async function kutudanOkudu(app: VaultApp, kind: 'icloud' | 'drive' = 'icloud', at = Date.now()): Promise<void> {
  const holder = app as unknown as { recordSync(peerId: string, info: { boxes: Partial<Record<'icloud' | 'drive', number>> }): Promise<void>; requestRefresh(): void };
  for (const device of app.getState().devices.filter((entry) => !entry.isSelf)) await holder.recordSync(device.info.deviceId, { boxes: { [kind]: at } });
  holder.requestRefresh();
}

afterEach(async () => {
  vi.useRealTimers();
  // Kilitlenince ağ kilitli kipte sürer; testten sonra kapanması için otomatik eşitleme kapatılır
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

describe('VaultApp - kurulum ve kilit', () => {
  it('kasa yokken kurulum ekranıyla açılmalı', async () => {
    const app = uygulama(testPlatform().platform);
    await app.start();

    expect(app.getState().phase).toBe('setup');
  });

  it('yeni kasa açık olarak oluşturulmalı; kilitlenince açık veri bellekten bırakılmalı', async () => {
    const { platform } = testPlatform();
    const app = uygulama(platform);
    await app.start();
    await app.createVault('  MacBook   Pro ');
    await app.saveRecord(kayit('GitHub', 'deniz', 'Tz9#vQ2!pL@4'));

    expect(app.getState().phase).toBe('unlocked');
    expect(app.getState().self?.name).toBe('MacBook Pro');
    expect(app.getState().records).toHaveLength(1);

    app.lock();
    expect(app.getState().phase).toBe('locked');
    expect(app.getState().records).toEqual([]);
    expect(app.getState().recordCount).toBe(1);
  });

  /** Cihazın kendine imzaladığı ekleme işlemleri (ad, ML-KEM anahtarı duyuruları). */
  const duyurular = (storage: ReturnType<typeof testPlatform>['storage']) =>
    (JSON.parse(storage.items.get('test.cihaz-listesi') ?? '[]') as RegistryOp[]).filter(
      (op) => op.kind === 'add' && op.actor.deviceId === op.targetId
    );

  it('ML-KEM anahtarı kasa kurulunca üretilmeli, kasa anahtarıyla şifreli saklanmalı ve bir kez duyurulmalı', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    await waitFor(() => duyurular(test.storage).length === 1);
    const saklanan = test.storage.items.get('test.kem-anahtarlari') as string;
    const anahtar = kemOf(duyurular(test.storage)[0].target);

    app.lock();
    await app.unlock();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(Object.keys(JSON.parse(saklanan)).sort()).toEqual(['ciphertext', 'iv', 'v']);
    expect(anahtar && base64UrlToBytes(anahtar)).toHaveLength(1568);
    // Kilit açılışında aynı anahtar okunur, yeniden duyurulmaz
    expect(test.storage.items.get('test.kem-anahtarlari')).toBe(saklanan);
    expect(duyurular(test.storage)).toHaveLength(1);
    // Cihaz kimliği ML-KEM anahtarına bağlı değildir
    expect(duyurular(test.storage)[0].targetId).toBe(app.getState().self?.deviceId);
  });

  it('WebCrypto desteklemezken anahtar platformun ML-KEM\'iyle (iPhone\'da CryptoKit) üretilmeli; destek gelince aynı anahtarla WebCrypto\'ya geçilmeli', async () => {
    const yerel = yerelKem();
    const test = testPlatform({ platform: 'ios', name: 'iPhone', kem: yerel });
    // Bugünkü iPhone: WebKit'in WebCrypto'sunda ML-KEM yok, CryptoKit'te var
    const app = uygulama(test.platform, undefined, { webKem: sabit(desteksizKem()) });
    await app.start();
    await app.createVault('iPhone');
    await waitFor(() => duyurular(test.storage).length === 1);
    const anahtar = kemOf(duyurular(test.storage)[0].target);
    const saklanan = test.storage.items.get('test.kem-anahtarlari');
    expect(anahtar && base64UrlToBytes(anahtar)).toHaveLength(1568);
    expect(yerel.sayac.uret).toBe(2); // deneme ve kasanın anahtarı

    // WebKit desteği geldi: aynı cihaz WebCrypto'yla açılır; saklanan anahtar kullanılır, yeniden duyurulmaz
    app.lock();
    const sonra = uygulama(test.platform);
    await sonra.start();
    await sonra.unlock();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(yerel.sayac.uret).toBe(2);
    expect(test.storage.items.get('test.kem-anahtarlari')).toBe(saklanan);
    expect(duyurular(test.storage)).toHaveLength(1);
  });

  it('açılamayan ML-KEM anahtarı yenisiyle değişmeli; çalışma ortamı desteklemiyorsa anahtar duyurulmamalı ya da geri çekilmeli', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    await waitFor(() => duyurular(test.storage).length === 1);
    const ilk = kemOf(duyurular(test.storage)[0].target);

    // Depodaki şifreli anahtar bozuldu: yenisi üretilir ve duyurulur
    app.lock();
    const saklanan = JSON.parse(test.storage.items.get('test.kem-anahtarlari') as string);
    test.storage.items.set('test.kem-anahtarlari', JSON.stringify({ ...saklanan, ciphertext: saklanan.ciphertext.slice(4) }));
    await app.unlock();
    await waitFor(() => duyurular(test.storage).length === 2);
    const yeni = duyurular(test.storage).map((op) => kemOf(op.target));
    expect(yeni[1]).toBeDefined();
    expect(yeni[1]).not.toBe(ilk);

    // Aynı cihaz ML-KEM'i desteklemeyen bir çalışma ortamında açılırsa anahtar geri çekilir (eşler bugünkü mühüre döner)
    app.lock();
    const desteksiz = uygulama(test.platform, undefined, { unsupported: [KEM] });
    await desteksiz.start();
    await desteksiz.unlock();
    await waitFor(() => duyurular(test.storage).length === 3);
    expect(kemOf(duyurular(test.storage)[2].target)).toBeUndefined();

    // Hiç ML-KEM ve ML-DSA anahtarı olmamış cihaz (desteklemeyen çalışma ortamı) bir şey duyurmaz
    const eski = testPlatform();
    const eskiApp = uygulama(eski.platform, undefined, { unsupported: [KEM, DSA] });
    await eskiApp.start();
    await eskiApp.createVault('Windows');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(duyurular(eski.storage)).toHaveLength(0);
    expect(eski.storage.items.has('test.kem-anahtarlari')).toBe(false);
  });

  it('KEM deposu yeniden yazılırken bu sürümün okuyamadığı öğeler ve bilinmeyen alanlar korunmalı (yeni sürümün yazdığı depo)', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    await waitFor(() => duyurular(test.storage).length === 1);
    app.lock();
    const { localKey } = JSON.parse((await test.platform.secrets.load('test.anahtarlar', '')) as string) as { localKey: string };
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(localKey));
    type Depo = { v: 1; keys: Array<Record<string, unknown>>; gelecek?: unknown };
    const oku = async () => cipher.decryptBlob<Depo>('kem-anahtarlari', JSON.parse(test.storage.items.get('test.kem-anahtarlari') as string));
    // Yeni sürüm başka biçimli bir öğe ve deponun üstüne bir alan eklemiş; ML-KEM-1024 öğesi kaybolmuş (yenisi yazılacak)
    const yabanci = { alg: 'ZZ-TEST-KEM', ozel: 'AAAA', gelecek: 1 };
    const yazilan: Depo = { v: 1, keys: [yabanci], gelecek: { bir: true } };
    test.storage.items.set('test.kem-anahtarlari', JSON.stringify(await cipher.encryptBlob('kem-anahtarlari', yazilan)));

    await app.unlock();
    await waitFor(() => duyurular(test.storage).length === 2);
    const depo = await oku();
    expect(depo.gelecek).toEqual({ bir: true });
    expect(depo.keys.map((key) => key.alg)).toEqual([KEM, 'ZZ-TEST-KEM']);
    expect(depo.keys[1]).toEqual(yabanci);
    expect(depo.keys[0].publicKey).toBe(kemOf(duyurular(test.storage)[1].target));
  });

  it('ML-DSA anahtarı kasa anahtarından türemeli, ayrı saklanmamalı; ML-KEM ile aynı duyuruda bir kez, kanıtıyla duyurulmalı', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    await waitFor(() => duyurular(test.storage).length === 1);
    const [duyuru] = duyurular(test.storage);
    const anahtar = dsaOf(duyuru.target);
    const kimlik = app.getState().self?.deviceId;

    app.lock();
    await app.unlock();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(anahtar && base64UrlToBytes(anahtar)).toHaveLength(2592);
    expect(kemOf(duyuru.target)).toBeDefined();
    expect(duyuru.algSignatures?.map((imza) => imza.alg)).toEqual([DSA]);
    // Tohum saklanmaz: anahtar deposu ve kasa deposu yalnız eskisi gibi
    expect(Array.from(test.storage.items.keys()).filter((key) => key.includes('dsa'))).toEqual([]);
    expect(Object.keys(JSON.parse((await test.platform.secrets.load('test.anahtarlar', '')) as string)).sort()).toEqual(['identity', 'localKey', 'v']);
    // Kilit açılışında aynı anahtar türer, yeniden duyurulmaz; cihaz kimliği değişmez
    expect(duyurular(test.storage)).toHaveLength(1);
    expect(app.getState().self?.deviceId).toBe(kimlik);
    expect(duyuru.targetId).toBe(kimlik);
    await app.renameDevice('MacBook');
    await waitFor(() => duyurular(test.storage).length === 2);
    expect(dsaOf(duyurular(test.storage)[1].target)).toBe(anahtar);
  });

  it("WebCrypto desteklemezken platformun ML-DSA'sı (iPhone'da CryptoKit) kullanılmalı; destek gelince aynı anahtarla WebCrypto'ya geçilmeli", async () => {
    const yerel = yerelDsa();
    const test = testPlatform({ platform: 'ios', name: 'iPhone', dsa: yerel });
    const app = uygulama(test.platform, undefined, { webDsa: sabit(desteksizDsa()) });
    await app.start();
    await app.createVault('iPhone');
    await waitFor(() => duyurular(test.storage).length === 1);
    const anahtar = dsaOf(duyurular(test.storage)[0].target);
    expect(yerel.sayac.imza).toBeGreaterThan(0);

    app.lock();
    const sonra = uygulama(test.platform);
    await sonra.start();
    await sonra.unlock();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(duyurular(test.storage)).toHaveLength(1);
    const imza = yerel.sayac.imza;
    await sonra.renameDevice('Deniz’in iPhone’u');
    await waitFor(() => duyurular(test.storage).length === 2);
    expect(dsaOf(duyurular(test.storage)[1].target)).toBe(anahtar);
    expect(yerel.sayac.imza).toBe(imza);
  });

  it('ML-DSA desteğini kaybeden cihaz anahtarını geri çekmemeli: eşlerin reddedeceği klasik duyuru yapılmamalı', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Tablet');
    await waitFor(() => duyurular(test.storage).length === 1);
    const anahtar = dsaOf(duyurular(test.storage)[0].target);

    // Aynı cihaz desteklemeyen bir çalışma ortamında (WebView geri alındı) açılıyor; ML-KEM de yok
    app.lock();
    const desteksiz = uygulama(test.platform, undefined, { unsupported: [KEM, DSA] });
    await desteksiz.start();
    await desteksiz.unlock();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(duyurular(test.storage)).toHaveLength(1);
    // Destek dönünce aynı anahtar türer: yeniden duyurmak gerekmez
    desteksiz.lock();
    const geri = uygulama(test.platform);
    await geri.start();
    await geri.unlock();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(duyurular(test.storage)).toHaveLength(1);
    await geri.renameDevice('Salon tableti');
    await waitFor(() => duyurular(test.storage).length === 2);
    expect(dsaOf(duyurular(test.storage)[1].target)).toBe(anahtar);
  });

  it('depoya parola veya kullanıcı adı açık metin olarak yazılmamalı', async () => {
    const { platform, storage } = testPlatform();
    const app = uygulama(platform);
    await app.start();
    await app.createVault('Mac');
    await app.saveRecord(kayit('GitHub', 'deniz@ornek.com', 'Tz9#vQ2!pL@4'));

    const yazilan = Array.from(storage.items.values()).join('\n');
    expect(yazilan).not.toContain('deniz@ornek.com');
    expect(yazilan).not.toContain('Tz9#vQ2!pL@4');
    expect(yazilan).not.toContain('GitHub');
  });

  it('parolası eski alanda (sifre) duran kayıt bugünkü biçimde (parola) okunmalı; diğer gizli alanlar korunmalı', async () => {
    const { platform } = testPlatform();
    const app = uygulama(platform);
    await app.start();
    await app.createVault('Mac');
    // v4'ün ilk sürümlerinin ve başka cihazdan gelen eski mektupların yazdığı biçim
    const eski = { kullaniciAdi: 'deniz', sifre: 'eski-parola', otp: 'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP' };
    const id = await app.saveRecord({ data: eski as never, metadata: { serviceName: 'GitHub' } });
    await app.importRecords([{ id, data: { kullaniciAdi: 'deniz', parola: 'dosyadaki' }, metadata: { serviceName: 'GitHub' } }]);

    expect(await Promise.all(app.getState().records.map(async (record) => (await app.revealRecord(record.id)).data))).toEqual([
      { kullaniciAdi: 'deniz', parola: 'dosyadaki', otp: 'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP' },
    ]);
  });

  it('yeniden açılışta kilitli başlamalı ve doğrulamadan sonra kayıtlar geri gelmeli', async () => {
    const test = testPlatform();
    const ilk = uygulama(test.platform);
    await ilk.start();
    await ilk.createVault('Mac');
    await ilk.saveRecord(kayit('GitHub', 'deniz', 's1'));
    ilk.lock();

    const ikinci = uygulama(test.platform);
    await ikinci.start();
    expect(ikinci.getState().phase).toBe('locked');
    expect(ikinci.getState().recordCount).toBe(1);

    await ikinci.unlock();
    expect(ikinci.getState().records.map((record) => record.kullaniciAdi)).toEqual(['deniz']);
  });

  it('doğrulama reddedilirse kasa kilitli kalmalı', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    app.lock();
    test.secrets.deny = true;

    await expect(app.unlock()).rejects.toBeInstanceOf(SecretAccessDeniedError);
    expect(app.getState().phase).toBe('locked');
    expect(app.getState().busy).toBe(0);
  });

  it('okunamayan depo kurulum ekranına düşmemeli (yeni kasa eskisinin üstüne yazılmasın)', async () => {
    const test = testPlatform();
    test.storage.items.set('test.cihaz', '{bozuk');
    const app = uygulama(test.platform);
    const gunluk = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await app.start();
    const gunlukte = gunluk.mock.calls.flat();
    gunluk.mockRestore();

    expect(app.getState().phase).toBe('failed');
    // "Kasa açılamadı" ekranında JSON'un İngilizce iletisi değil sebep (inceleme bulgusu A7); ayrıntı günlükte
    expect(app.getState().error).toBe('Bu cihazdaki kasa okunamadı.');
    expect(gunlukte).toEqual([expect.any(SyntaxError)]);
    await expect(app.createVault('Mac')).rejects.toThrow();
  });

  it('diskte bozulan kayıt durumda gösterilmeli, silinebilmeli; silme işareti yazılmalı (inceleme bulgusu S17)', async () => {
    const test = testPlatform();
    const ilk = uygulama(test.platform);
    await ilk.start();
    await ilk.createVault('Mac');
    const github = await ilk.saveRecord(kayit('GitHub', 'oya', 'Parola1!'));
    await ilk.saveRecord(kayit('Gmail', 'oya', 'Parola2!'));
    expect(ilk.getState().unreadable).toEqual([]);
    ilk.lock();
    const kayitlar = JSON.parse(test.storage.items.get('test.kayitlar') as string) as StoredRecord[];
    await test.storage.setItem(
      'test.kayitlar',
      JSON.stringify(kayitlar.map((record) => (record.id === github ? { ...record, ciphertext: flipByte(record.ciphertext) } : record)))
    );

    const app = uygulama(test.platform);
    await app.start();
    await app.unlock();
    expect(app.getState().records.map((record) => record.metadata.serviceName)).toEqual(['Gmail']);
    expect(app.getState().unreadable).toEqual([github]);
    app.lock();
    expect(app.getState().unreadable).toEqual([]);
    await app.unlock();
    expect(app.getState().unreadable).toEqual([github]);

    await app.deleteUnreadable();

    expect(app.getState().unreadable).toEqual([]);
    expect(app.getState().records.map((record) => record.metadata.serviceName)).toEqual(['Gmail']);
    const sonra = JSON.parse(test.storage.items.get('test.kayitlar') as string) as StoredRecord[];
    const isaret = sonra.find((record) => record.id === github);
    expect(isaret?.deleted).toBe(true);
    // Silme işaretinin damgası bozuk kaydınkini geçer: eşlerdeki kopya da silinir
    expect(HybridLogicalClock.compare(isaret!.hlc, kayitlar.find((record) => record.id === github)!.hlc)).toBeGreaterThan(0);
  });

  it('hareketsizlik süresi dolunca kilitlenmeli', async () => {
    let now = Date.UTC(2026, 9, 28, 12);
    const app = uygulama(testPlatform().platform, () => now);
    await app.start();
    await app.createVault('Mac');

    now += 4 * 60_000;
    app.checkIdle();
    expect(app.getState().phase).toBe('unlocked');

    app.touch();
    now += 5 * 60_000 - 1;
    app.checkIdle();
    expect(app.getState().phase).toBe('unlocked');

    now += 1;
    app.checkIdle();
    expect(app.getState().phase).toBe('locked');
  });

  it('otomatik kilit kapalıysa kilitlememeli', async () => {
    let now = Date.UTC(2026, 9, 28, 12);
    const app = uygulama(testPlatform().platform, () => now);
    await app.start();
    await app.createVault('Mac');
    await app.updateSettings({ autoLockMinutes: 0 });

    now += 24 * 60 * 60_000;
    app.checkIdle();
    expect(app.getState().phase).toBe('unlocked');
  });

  it('"Uygulamadan çıkınca" seçiliyse arka plana geçince kilitlenmeli; seçili değilse kilitlenmemeli', async () => {
    const app = uygulama(testPlatform().platform);
    await app.start();
    await app.createVault('Telefon');

    app.onBackground();
    expect(app.getState().phase).toBe('unlocked');

    await app.updateSettings({ lockOnLeave: true });
    app.onBackground();
    expect(app.getState().phase).toBe('locked');
  });

  it('"Uygulamadan çıkınca" seçiliyken uygulamadan çıkaran iş sürerken (dosya seçici) kilitlenmemeli', async () => {
    const guard = new LeaveGuard();
    const app = new VaultApp(testPlatform().platform, { backupIterations: async () => 1_000, leaveGuard: guard });
    acik.push(app);
    await app.start();
    await app.createVault('Telefon');
    await app.updateSettings({ lockOnLeave: true });

    let bitir!: () => void;
    const secici = guard.during(() => new Promise<void>((resolve) => (bitir = resolve)));
    app.onBackground();
    app.onForeground();
    expect(app.getState().phase).toBe('unlocked');
    bitir();
    await secici;
    app.onBackground();
    expect(app.getState().phase).toBe('locked');
  });

  it('"Uygulamadan çıkınca" seçiliyken de 5 dakika hareketsizlik kilitlemeli (saklanan dakika 60 olsa da); QR gösterilirken çıkış kilitlememeli', async () => {
    let now = Date.UTC(2026, 9, 28, 12);
    const app = uygulama(testPlatform({ network: new NetworkHub().join() }).platform, () => now);
    await app.start();
    await app.createVault('Mac');
    await app.updateSettings({ autoLockMinutes: 60 });
    await app.updateSettings({ lockOnLeave: true });

    app.touch();
    await app.startInvite();
    expect(app.getState().pairing).toBeDefined();
    app.onBackground();
    expect(app.getState().phase).toBe('unlocked');
    app.closePairing();

    now += 5 * 60_000 - 1;
    app.checkIdle();
    expect(app.getState().phase).toBe('unlocked');
    now += 1;
    app.checkIdle();
    expect(app.getState().phase).toBe('locked');
  });

  it('QR\'ın süresi dolunca (eşleşme ekranı açık kalsa da) çıkış ve hareketsizlik yine kilitlemeli: yalnız QR ve onay muaf', async () => {
    for (const lockOnLeave of [true, false]) {
      let now = Date.UTC(2026, 9, 28, 12);
      const app = uygulama(testPlatform({ network: new NetworkHub().join() }).platform, () => now);
      await app.start();
      await app.createVault('Mac');
      await app.updateSettings({ lockOnLeave });

      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        await app.startInvite();
        now += 5 * 60_000 + 1_000;
        await vi.advanceTimersByTimeAsync(5 * 60_000 + 1_000);
      } finally {
        vi.useRealTimers();
      }
      expect(app.getState().pairing).toMatchObject({ stage: 'failed', message: 'Kodun süresi doldu.' });
      if (lockOnLeave) app.onBackground();
      else app.checkIdle();
      expect(app.getState().phase).toBe('locked');
    }
  });

  it('"Uygulamadan çıkınca": beklenen çıkıştan sonra dışarıda uzun kalınırsa dönüşü beklemeden kilitlenmeli', async () => {
    let now = Date.UTC(2026, 9, 28, 12);
    const guard = new LeaveGuard(() => now);
    const app = new VaultApp(testPlatform().platform, { now: () => now, backupIterations: async () => 1_000, leaveGuard: guard });
    acik.push(app);
    await app.start();
    await app.createVault('Telefon');
    await app.updateSettings({ lockOnLeave: true });

    guard.expect();
    app.onBackground();
    now += 4 * 60_000;
    // Hareketsizlik sayacından ayırmak için: süre çıkıştan sayılır
    app.touch();
    now += LEAVE_GRACE_MS - 4 * 60_000;
    app.checkIdle();
    expect(app.getState().phase).toBe('unlocked');
    now += 1;
    app.checkIdle();
    expect(app.getState().phase).toBe('locked');
  });

  it('uzun süren dosya seçici (6 dk) bitince dönüş kilitlememeli: hareketsizlik iş sürerken sayılmaz', async () => {
    for (const lockOnLeave of [true, false]) {
      let now = Date.UTC(2026, 9, 28, 12);
      const guard = new LeaveGuard(() => now);
      const app = new VaultApp(testPlatform().platform, { now: () => now, backupIterations: async () => 1_000, leaveGuard: guard });
      acik.push(app);
      await app.start();
      await app.createVault('Telefon');
      await app.updateSettings({ lockOnLeave });

      let bitir!: () => void;
      const secici = guard.during(() => new Promise<void>((resolve) => (bitir = resolve)));
      app.onBackground();
      now += 6 * 60_000;
      app.checkIdle();
      expect(app.getState().phase).toBe('unlocked');
      bitir();
      await secici;
      app.onForeground();
      expect(app.getState().phase).toBe('unlocked');
      // İşin bitişinden 5 dakika sonra hareketsizlik yine kilitler
      now += 5 * 60_000;
      app.checkIdle();
      expect(app.getState().phase).toBe('locked');
    }
  });

  it('dosya seçici açık bırakılıp gidilirse saatler sonra seçici kapanınca kasa açık kalmamalı (iş sınırsız muaf tutmaz)', async () => {
    for (const lockOnLeave of [true, false]) {
      let now = Date.UTC(2026, 9, 28, 12);
      const guard = new LeaveGuard(() => now);
      const app = new VaultApp(testPlatform().platform, { now: () => now, backupIterations: async () => 1_000, leaveGuard: guard });
      acik.push(app);
      await app.start();
      await app.createVault('Telefon');
      await app.updateSettings({ lockOnLeave });

      let bitir!: () => void;
      const secici = guard.during(() => new Promise<void>((resolve) => (bitir = resolve)));
      app.onBackground();
      // Telefonun arka planında zamanlayıcı durur: checkIdle çalışmaz
      now += 3 * 60 * 60_000;
      // Biri dönüp seçiciyi kapatıyor: sonuç uygulama öne gelmeden döner
      bitir();
      await secici;
      app.onForeground();
      expect(app.getState().phase).toBe('locked');
    }
  });

  it('beklenen çıkıştan (sistem ayarı) uzun süre sonra dönünce kilitlenmeli', async () => {
    let now = Date.UTC(2026, 9, 28, 12);
    const guard = new LeaveGuard(() => now);
    const app = new VaultApp(testPlatform().platform, { now: () => now, backupIterations: async () => 1_000, leaveGuard: guard });
    acik.push(app);
    await app.start();
    await app.createVault('Telefon');
    await app.updateSettings({ lockOnLeave: true });

    guard.expect();
    app.onBackground();
    now += 60_000;
    app.onForeground();
    expect(app.getState().phase).toBe('unlocked');

    guard.expect();
    app.onBackground();
    now += LEAVE_GRACE_MS + 1;
    app.onForeground();
    expect(app.getState().phase).toBe('locked');
  });

  it('yedek dosyası kaydedilince son yedeğin zamanı cihazın ayarına yazılmalı; yedeği hazırlamak yazmamalı', async () => {
    const now = Date.UTC(2026, 11, 23, 12);
    const test = testPlatform();
    const app = uygulama(test.platform, () => now);
    await app.start();
    await app.createVault('Mac');
    await app.createBackup('usb-bellek-2026');
    expect(app.getState().settings.lastBackupAt).toBeUndefined();

    await app.noteBackupSaved();
    expect(app.getState().settings.lastBackupAt).toBe(now);
    expect(JSON.parse(test.storage.items.get('test.ayarlar') as string).lastBackupAt).toBe(now);
  });

  it('bu cihazdaki kasa silinince son yedeğin zamanı da silinmeli: yeni kasa eski kasanın yedeğiyle başlamaz', async () => {
    const now = Date.UTC(2026, 11, 23, 12);
    const test = testPlatform();
    const app = uygulama(test.platform, () => now);
    await app.start();
    await app.createVault('Mac');
    await app.noteBackupSaved();
    expect(app.getState().settings.lastBackupAt).toBe(now);

    await app.resetDevice();
    expect(app.getState().settings.lastBackupAt).toBeUndefined();
    expect(JSON.parse(test.storage.items.get('test.ayarlar') as string).lastBackupAt).toBeUndefined();
    await app.createVault('Mac');
    expect(app.getState().settings.lastBackupAt).toBeUndefined();
  });

  it('"Önce eşitle": ulaşılabilen cihaz yoksa (aynı ağda yok, bulut yolu yok) bunu söylemeli', async () => {
    const app = uygulama(testPlatform().platform);
    await app.start();
    await app.createVault('Mac');
    expect(await app.syncNow()).toBe(false);
  });

  it('kopyalanan parola ayarlanan süre sonunda panodan silinmeli, kullanıcı adı silinmemeli', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    vi.useFakeTimers();

    await app.copy('deniz', 'username');
    expect(test.clipboard.options).toEqual({ localOnly: false, clearAfterSeconds: undefined });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(test.clipboard.value).toBe('deniz');

    // Doğrulama kodu da parola gibi sadece bu cihazda kalır ve silinir
    await app.copy('123456', 'otp');
    expect(test.clipboard.options).toEqual({ localOnly: true, clearAfterSeconds: 30 });

    // Süre platforma da verilir: iPhone'da uygulama arka plandayken sayaç durur, panoyu iOS siler
    await app.copy('Tz9#vQ2!pL@4', 'password');
    expect(test.clipboard.options).toEqual({ localOnly: true, clearAfterSeconds: 30 });
    await vi.advanceTimersByTimeAsync(29_000);
    expect(test.clipboard.value).toBe('Tz9#vQ2!pL@4');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(test.clipboard.value).toBe('');
  });

  it('kilitlenince panoda bekleyen parola silinmeli; kullanıcı arada başka bir şey kopyaladıysa dokunulmamalı (inceleme bulgusu H6)', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');

    await app.copy('Tz9#vQ2!pL@4', 'password');
    app.lock();
    expect(test.clipboard.value).toBe('');

    await app.unlock();
    await app.copy('Tz9#vQ2!pL@4', 'password');
    // Kullanıcı başka bir uygulamada bir şey kopyaladı
    test.clipboard.value = 'alışveriş listesi';
    app.lock();
    expect(test.clipboard.value).toBe('alışveriş listesi');

    // Kullanıcı adı panoda kalır (gizli değil, süresi yok)
    await app.unlock();
    await app.copy('deniz', 'username');
    app.lock();
    expect(test.clipboard.value).toBe('deniz');
  });

  it('pano yazılamazsa Türkçe ileti gösterilmeli, tarayıcının iletisi günlükte kalmalı (inceleme bulgusu A7)', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    // Başsız tarayıcıda görüldü: odak sayfada değilken navigator.clipboard yazmaz
    const cause = new DOMException("Failed to execute 'writeText' on 'Clipboard': Document is not focused.", 'NotAllowedError');
    test.clipboard.failure = cause;

    const error = await app.copy('Tz9#vQ2!pL@4', 'password').catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(UserError);
    expect(error).toMatchObject({ message: 'Panoya kopyalanamadı.', cause });
    const logged: unknown[] = [];
    expect(messageOf(error, undefined, (detail) => logged.push(detail))).toBe('Panoya kopyalanamadı.');
    expect(logged).toEqual([cause]);
  });

  it('içe aktarma kayıtları kimlikleriyle yazmalı ve son değişiklik zamanını korumalı; aynı kimlik güncellenmeli', async () => {
    const simdi = Date.parse('2026-10-28T12:00:00.000Z');
    const app = uygulama(testPlatform().platform, () => simdi);
    await app.start();
    await app.createVault('Mac');

    await app.importRecords([
      {
        id: 'v3-github',
        data: { kullaniciAdi: 'deniz', parola: 'eski' },
        metadata: { serviceName: 'GitHub', lastUpdated: '2024-03-01T10:00:00.000Z' },
      },
      { id: 'v3-gmail', ...kayit('Gmail', 'deniz@gmail.com', 'gm') },
    ]);
    const kayitBul = (id: string) => app.revealRecord(id);
    expect((await kayitBul('v3-github')).metadata.lastUpdated).toBe('2024-03-01T10:00:00.000Z');
    expect((await kayitBul('v3-gmail')).metadata.lastUpdated).toBe('2026-10-28T12:00:00.000Z');

    // Kasada sonradan eklenen doğrulama kodu v3 dosyasında yoktur: yeniden içe aktarmak onu silmemeli
    await app.saveRecord({ data: { otp: 'otpauth://totp/Slack:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Slack' } }, 'v3-github');
    await app.importRecords([{ id: 'v3-github', ...kayit('GitHub', 'deniz', 'yeni') }]);

    expect(app.getState().records).toHaveLength(2);
    expect((await kayitBul('v3-github')).data.parola).toBe('yeni');
    expect((await kayitBul('v3-github')).data.otp).toBe('otpauth://totp/Slack:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Slack');

    app.lock();
    await expect(app.importRecords([{ id: 'v3-x', ...kayit('X', 'x', 'x') }])).rejects.toThrow();
  });

  it('Android otomatik doldurmasında uygulamaya bağlanan hesap kilit açılınca kayda yazılmalı', async () => {
    const test = testPlatform({ platform: 'android' });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Pixel');
    const id = await app.saveRecord(kayit('Slack', 'deniz', 's1'));
    const once = app.getState().records[0].metadata.lastUpdated;

    // Otomatik doldurma servisi bağlantıyı kasa anahtarıyla şifreli bırakır (android/…/autofill/AppLinks.kt)
    const anahtarlar = JSON.parse(test.secrets.items.get('test.anahtarlar') as string);
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(anahtarlar.localKey));
    const blok = await cipher.encryptBlob('android-baglantilari', { [id]: 'com.Slack', 'olmayan-kayit': 'com.ornek', [`${id}x`]: '../kotu' });
    await test.storage.setItem('test.android-baglantilari', JSON.stringify(blok));
    app.lock();
    await app.unlock();

    await waitFor(() => !test.storage.items.has('test.android-baglantilari'));
    const kayitli = await app.revealRecord(id);
    expect(kayitli?.metadata.android).toBe('com.Slack');
    expect(kayitli?.data.parola).toBe('s1');
    // Parola değişmedi: son değişiklik zamanı korunur
    expect(kayitli?.metadata.lastUpdated).toBe(once);
  });

  it('Android: hesap ikinci bir uygulamaya bağlanınca ilki kalmalı (Instagram ve Threads; inceleme bulgusu O4)', async () => {
    const test = testPlatform({ platform: 'android' });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Pixel');
    const id = await app.saveRecord({
      data: { kullaniciAdi: 'deniz', parola: 'i1' },
      metadata: { serviceName: 'Instagram', url: 'https://www.instagram.com', android: 'com.instagram.android' },
    });
    const anahtarlar = JSON.parse(test.secrets.items.get('test.anahtarlar') as string);
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(anahtarlar.localKey));
    const birak = async (links: Record<string, unknown>) => {
      await test.storage.setItem('test.android-baglantilari', JSON.stringify(await cipher.encryptBlob('android-baglantilari', links)));
      app.lock();
      await app.unlock();
      await waitFor(() => !test.storage.items.has('test.android-baglantilari'));
    };

    // Otomatik doldurma servisi kaydın bütün bağlantılarını liste olarak bırakır (AppLinks.kt); geçersiz paket adı atılır
    await birak({ [id]: ['com.instagram.barcelona', 'com.instagram.android', '../kotu'] });
    const kayitli = app.getState().records.find((record) => record.id === id);
    expect(kayitli?.metadata).toMatchObject({ android: 'com.instagram.android', androidApps: ['com.instagram.barcelona'] });
    expect((await app.revealRecord(id)).data.parola).toBe('i1');

    // Önceki sürümün bıraktığı tek paket adı da okunur; kayıtta zaten olan bağlantı kaydı yeniden yazdırmaz
    await birak({ [id]: 'com.instagram.barcelona' });
    expect(app.getState().records.find((record) => record.id === id)?.hlc).toBe(kayitli?.hlc);
  });

  it('Android: bağlantı imza özetleriyle gelince özetler de kayda yazılmalı (inceleme bulgusu O11)', async () => {
    const test = testPlatform({ platform: 'android' });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Pixel');
    const id = await app.saveRecord({
      data: { kullaniciAdi: 'deniz', parola: 'i1' },
      metadata: { serviceName: 'Instagram', url: 'https://www.instagram.com', android: 'com.instagram.android' },
    });
    const anahtarlar = JSON.parse(test.secrets.items.get('test.anahtarlar') as string);
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(anahtarlar.localKey));
    const birak = async (links: Record<string, unknown>) => {
      await test.storage.setItem('test.android-baglantilari', JSON.stringify(await cipher.encryptBlob('android-baglantilari', links)));
      app.lock();
      await app.unlock();
      await waitFor(() => !test.storage.items.has('test.android-baglantilari'));
    };
    const imza = (bayt: string) => Array(32).fill(bayt).join(':');
    const kayit = () => app.getState().records.find((record) => record.id === id);

    // Servis bağlantıyı uygulamanın imza özetleriyle bırakır (AppLinks.kt); bozuk özet atılır
    await birak({ [id]: [{ package: 'com.instagram.barcelona', certs: [imza('CD')] }, { package: 'com.instagram.android', certs: [imza('AB'), 'bozuk'] }] });
    expect(kayit()?.metadata).toMatchObject({
      android: 'com.instagram.android',
      androidApps: ['com.instagram.barcelona'],
      androidCerts: { 'com.instagram.android': [imza('AB')], 'com.instagram.barcelona': [imza('CD')] },
    });
    const ilk = kayit()?.hlc;

    // Kayıttaki bağlantı ve özet yeniden gelince kayıt yeniden yazılmaz
    await birak({ [id]: [{ package: 'com.instagram.android', certs: [imza('AB')] }, 'com.instagram.barcelona'] });
    expect(kayit()?.hlc).toBe(ilk);

    // Kayıtlı uygulamaya yeni özet (başka mağazanın imzası) eklenir, öncekiler kalır
    await birak({ [id]: [{ package: 'com.instagram.android', certs: [imza('EF')] }] });
    expect(kayit()?.metadata.androidCerts).toEqual({ 'com.instagram.android': [imza('AB'), imza('EF')], 'com.instagram.barcelona': [imza('CD')] });
    expect((await app.revealRecord(id)).data.parola).toBe('i1');
  });

  it('açılamayan uygulama bağlantısı bloğu kayıtlara dokunmadan atılmalı', async () => {
    const test = testPlatform({ platform: 'android' });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Pixel');
    await app.saveRecord(kayit('Slack', 'deniz', 's1'));
    const baska = await LocalCipher.create();
    await test.storage.setItem('test.android-baglantilari', JSON.stringify(await baska.cipher.encryptBlob('android-baglantilari', {})));
    app.lock();
    await app.unlock();

    await waitFor(() => !test.storage.items.has('test.android-baglantilari'));
    expect(app.getState().records[0].metadata.android).toBeUndefined();
  });

  it('kilidi açacak doğrulama kurulu değilse kasa kurulmamalı, kasaya katılınmamalı; kurulunca kurulmalı', async () => {
    // Windows Hello'nun PIN'i kurulmamış bilgisayar gibi: kurulan kasa ilk kilitten sonra açılamazdı
    const hub = new NetworkHub();
    const pc = testPlatform({ network: hub.join() });
    const kurulmamis = { ready: false, message: 'PIN oluşturunca kasa açılır.', setupAction: 'PIN oluştur' };
    pc.secrets.readiness = kurulmamis;
    const app = uygulama(pc.platform);
    await app.start();
    expect(app.getState()).toMatchObject({ phase: 'setup', unlockReadiness: kurulmamis });

    await expect(app.createVault('Masaüstü')).rejects.toThrow('PIN oluşturunca kasa açılır.');
    await expect(app.joinShowingCode('Masaüstü')).rejects.toThrow('PIN oluşturunca kasa açılır.');
    const mac = uygulama(testPlatform({ network: hub.join() }).platform);
    await mac.start();
    await mac.createVault('MacBook');
    await mac.startInvite();
    const davet = mac.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    await expect(app.joinWithCode('Masaüstü', davet.qr)).rejects.toThrow('PIN oluşturunca kasa açılır.');
    // Cihaza hiçbir şey yazılmadı, eşleşme de başlamadı
    expect(pc.secrets.items.size).toBe(0);
    expect(app.getState().phase).toBe('setup');
    expect(app.getState().pairing).toBeUndefined();

    await app.openUnlockSetup();
    expect(pc.secrets.setupOpened).toBe(1);

    // Kullanıcı PIN'i ekleyip döner
    pc.secrets.readiness = { ready: true };
    expect(await app.recheckUnlock()).toEqual({ ready: true });
    expect(app.getState().unlockReadiness).toEqual({ ready: true });
    await app.createVault('Masaüstü');
    expect(app.getState().phase).toBe('unlocked');
  });

  it('doğrulamanın durumu sorulamazsa kurulum engellenmemeli', async () => {
    const test = testPlatform();
    test.secrets.unlockReadiness = async () => {
      throw new Error('yardımcı çalışmadı');
    };
    const app = uygulama(test.platform);
    await app.start();
    expect(app.getState().unlockReadiness.ready).toBe(true);
    await app.createVault('Masaüstü');
    expect(app.getState().phase).toBe('unlocked');
  });

  it('cihazı sıfırlamak anahtarları ve kasayı silip kurulum ekranına dönmeli', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    await app.saveRecord(kayit('GitHub', 'deniz', 's1'));
    await app.resetDevice();

    expect(app.getState().phase).toBe('setup');
    expect(test.secrets.items.size).toBe(0);
    expect(Array.from(test.storage.items.keys()).filter((key) => key !== 'test.ayarlar')).toEqual([]);
  });

  it('kasayı silmeden önce kimlik yeniden doğrulanmalı; reddedilirse hiçbir şey silinmemeli', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    await app.saveRecord(kayit('GitHub', 'deniz', 's1'));
    const load = vi.spyOn(test.secrets, 'load');
    const sirlar = test.secrets.items.size;

    // Geri dönüşü yok: kasa yalnız bu cihazdaysa bütün kayıtlar gider (yedek almadaki gibi sorulur)
    test.secrets.deny = true;
    await expect(app.resetDevice()).rejects.toBeInstanceOf(SecretAccessDeniedError);
    expect((load.mock.calls[0] as unknown[])[1]).toMatch(/sil/);
    expect(app.getState().phase).toBe('unlocked');
    expect(app.getState().records).toHaveLength(1);
    expect(test.secrets.items.size).toBe(sirlar);

    test.secrets.deny = false;
    await app.resetDevice();
    expect(app.getState().phase).toBe('setup');
  });

  it('kayıp kartının iletisi arayüzün dilinde: ana süreç kataloğun anahtarını gönderir, kart o anki dile çevirir', async () => {
    // Ubuntu'da (30 Kasım 2026) arayüz İngilizceyken kart Türkçe kalıyordu: iletinin ham metni duruma yazılıyordu
    const { setLocale } = await import('../../i18n/locale');
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Masaüstü');
    app.lock();
    const anahtar: MsgId =
      'Kasanın anahtarı bu bilgisayardaki sistemin anahtarına bağlıydı ve o anahtar değişmiş (işletim sistemi yeniden kurulmuş ya da kasanın dosyaları başka bir bilgisayardan gelmiş olabilir): kasa bu bilgisayarda artık açılamaz. Bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.';
    test.secrets.failure = new SecretLostError(anahtar);
    setLocale('en');
    try {
      await expect(app.unlock()).rejects.toBeInstanceOf(SecretLostError);
      expect(app.getState().keysLost).toMatch(/^The vault key was bound to this computer's system key/);
    } finally {
      setLocale('tr');
    }
  });

  it('anahtarı sistemde silinen kasa: kilit açılamaz, durum bunu söyler; kasa kimlik sorulmadan silinip kurulum ekranına dönülür', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Masaüstü');
    await app.saveRecord(kayit('GitHub', 'deniz', 's1'));
    app.lock();

    // Kasanın anahtarının bağlı olduğu sistem anahtarı silindi (ör. PIN kaldırıldı): kasa bu cihazda artık açılamaz
    // Platformun metni (kataloğun dışında): olduğu gibi gösterilir
    const ileti = 'Anahtar silinmiş: kasa bu cihazda artık açılamaz.';
    test.secrets.failure = new SecretLostError(ileti as MsgId);
    await expect(app.unlock()).rejects.toBeInstanceOf(SecretLostError);
    expect(app.getState()).toMatchObject({ phase: 'locked', keysLost: ileti });

    // Kilit ekranından çıkış yolu: kasa zaten açılamıyor, silmek için doğrulanacak bir şey yok
    await app.resetDevice();
    expect(app.getState().phase).toBe('setup');
    expect(app.getState().keysLost).toBeUndefined();
    expect(test.secrets.items.size).toBe(0);
    expect(Array.from(test.storage.items.keys()).filter((key) => key !== 'test.ayarlar')).toEqual([]);
  });

  it('anahtarları bulunamayan kasa da kayıp sayılmalı (sistem öğeyi silmiş)', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('iPhone');
    app.lock();
    test.secrets.items.delete('test.anahtarlar');

    await expect(app.unlock()).rejects.toBeInstanceOf(SecretLostError);
    expect(app.getState().keysLost).toMatch(/anahtarları bulunamadı/);
    await app.resetDevice();
    expect(app.getState().phase).toBe('setup');
  });

  it('reddedilen doğrulama anahtar kaybı sayılmamalı, silmek yine kimlik istemeli; kasa açılınca kayıp bilgisi kalkmalı', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Masaüstü');
    app.lock();

    test.secrets.deny = true;
    await expect(app.unlock()).rejects.toBeInstanceOf(SecretAccessDeniedError);
    expect(app.getState().keysLost).toBeUndefined();
    await expect(app.resetDevice()).rejects.toBeInstanceOf(SecretAccessDeniedError);
    expect(app.getState().phase).toBe('locked');
    test.secrets.deny = false;

    // Sistem anahtarı bir an bulamadı, sonra açtı: kasa açılır, kayıp bilgisi kalkar
    test.secrets.failure = new SecretLostError('Anahtar silinmiş.' as MsgId);
    await expect(app.unlock()).rejects.toBeInstanceOf(SecretLostError);
    test.secrets.failure = undefined;
    await app.unlock();
    expect(app.getState().phase).toBe('unlocked');
    expect(app.getState().keysLost).toBeUndefined();
  });

  it('anahtarları kaybolan, hiç eşleşmemiş kasa yalnız bu cihazdadır', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Masaüstü');
    await app.saveRecord(kayit('GitHub', 'deniz', 's1'));
    app.lock();
    test.secrets.failure = new SecretLostError('Anahtar silinmiş.' as MsgId);
    await expect(app.unlock()).rejects.toBeInstanceOf(SecretLostError);

    expect(await app.lostVaultInfo()).toEqual({ devices: [], unsent: 0 });
  });
});

/** Yeni cihazın ağdan aldığı cevaplar (zarflar), sırasıyla: eşleşmenin ilk turu karma mühürle mi geliyor (3.14). */
function cevaplariKaydet(network: PeerNetworkService) {
  const exchange = network.exchange.bind(network);
  const cevaplar: Array<Record<string, unknown>> = [];
  vi.spyOn(network, 'exchange').mockImplementation(async (endpoint, message) => {
    const cevap = await exchange(endpoint, message);
    if (cevap) cevaplar.push(cevap as unknown as Record<string, unknown>);
    return cevap;
  });
  return cevaplar;
}

describe('VaultApp - eşleştirme ve eşitleme', () => {
  async function eslesmisIkili(now?: () => number, tickMs?: number, telefonNow = now) {
    const hub = new NetworkHub();
    const telefonAgi = hub.join();
    const mac = testPlatform({ network: hub.join() });
    const telefon = testPlatform({ network: telefonAgi });
    const a = uygulama(mac.platform, now, { tickMs });
    await a.start();
    await a.createVault('MacBook');
    await a.saveRecord(kayit('GitHub', 'deniz', 's1'));
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');

    const b = uygulama(telefon.platform, telefonNow, { tickMs });
    await b.start();
    const katilim = b.joinWithCode('Pixel 8', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    return { hub, telefonAgi, a, b, mac, telefon, katilim };
  }

  const yakinda = (app: VaultApp) => app.getState().devices.some((device) => !device.isSelf && device.nearby);
  /** Yerel ağda süren konuşma var (eşin ilk cevabından önce de; "Eşitleniyor…" ancak cevapla görünür, peerTalks.ts). */
  const esitleniyor = (...apps: VaultApp[]) => !apps.every(konusmuyor);

  it('kuantuma dayanıklı anahtarlar eşleşmede öğrenilmeli: ilk tur (kasanın tamamı) karma mühürle ve imzalı gelmeli (3.14)', async () => {
    const hub = new NetworkHub();
    const telefonAgi = hub.join();
    const mac = testPlatform({ network: hub.join() });
    const telefon = testPlatform({ network: telefonAgi });
    const a = uygulama(mac.platform);
    await a.start();
    await a.createVault('MacBook');
    await a.saveRecord(kayit('GitHub', 'deniz', 's1'));
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const cevaplar = cevaplariKaydet(telefonAgi);

    const b = uygulama(telefon.platform);
    await b.start();
    const katilim = b.joinWithCode('Pixel 8', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    const onay = a.getState().pairing;
    const bekleyen = b.getState().pairing;
    if (onay?.role !== 'inviter' || onay.stage !== 'confirm' || bekleyen?.role !== 'joiner' || bekleyen.stage !== 'waiting') {
      throw new Error('Beklenmeyen aşama');
    }
    expect(onay.code).toBe(bekleyen.code);
    // Yeni cihaz kasası açık cihazın anahtarlarını selamın cevabından (QR'daki özetle) öğrendi; istek onunkileri taşıdı
    expect(kemOf(onay.joiner)).toBeDefined();
    expect(dsaOf(onay.joiner)).toBeDefined();
    a.confirmPairing(true);
    await katilim;

    // İlk cevap selamın cevabı; sonrakiler eşitleme turu: hepsi karma mühürlü ve QR sahibinin ML-DSA imzalı
    const tur = cevaplar.slice(1);
    expect(tur.length).toBeGreaterThanOrEqual(2);
    for (const zarf of tur) {
      expect((zarf.kem as Array<{ alg: string }> | undefined)?.map((kem) => kem.alg)).toEqual([KEM]);
      expect(zarf.sg).toBeDefined();
    }
    expect(b.getState().records.map((record) => record.kullaniciAdi)).toEqual(['deniz']);
    // Eşleşmede verilen ML-KEM anahtarı yeni cihazda saklandı: kilit açılınca aynısı duyurulur, Mac'in bildiğiyle aynı
    expect(telefon.storage.items.has('test.kem-anahtarlari')).toBe(true);
    await waitFor(() => a.getState().devices.length === 2);
    const telefonMacta = () => a.getState().devices.find((device) => !device.isSelf)?.info;
    expect(kemOf(telefonMacta())).toBe(kemOf(onay.joiner));
    expect(dsaOf(telefonMacta())).toBe(dsaOf(onay.joiner));
    b.lock();
    await b.unlock();
    await b.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => a.getState().records.some((record) => record.metadata.serviceName === 'Slack'));
    expect(kemOf(telefonMacta())).toBe(kemOf(onay.joiner));
  });

  it("Aralık 2026'dan önceki kasa (ML-KEM-768, ML-DSA-65): kilit açılınca yeni anahtarlar yazılıp bir kez duyurulmalı; eşler listede kalmalı, eşitleme sürmeli", { timeout: 30_000 }, async () => {
    const eski = await eslesmisIkili();
    const { hub, mac, telefon } = eski;
    eski.a.confirmPairing(true);
    await eski.katilim;
    await waitFor(() => eski.a.getState().devices.length === 2 && eski.b.getState().devices.length === 2);
    // Eski sürüm kapanır (ağdan çıkar); yeni sürüm aynı depolarla açılır
    eski.a.lock();
    eski.b.lock();
    hub.leave((mac.platform.network as unknown as { address: string }).address);
    hub.leave(eski.telefonAgi.address);

    // Önceki sürümün deposu: ML-KEM-768 anahtarı ve o sürümün imzaladığı cihaz listesi (kuantum eşleşmesi, duyurular)
    type Anahtarlar = { identity: ExportedDeviceIdentity; localKey: string };
    const anahtarlar = async (test: typeof mac) => JSON.parse((await test.platform.secrets.load('test.anahtarlar', '')) as string) as Anahtarlar;
    const [macAnahtar, telAnahtar] = await Promise.all([anahtarlar(mac), anahtarlar(telefon)]);
    const macEski = await eskiCihaz(await DeviceIdentity.restore(macAnahtar.identity));
    const telEski = await eskiCihaz(await DeviceIdentity.restore(telAnahtar.identity));
    const macId = macEski.kimlik.deviceId;
    const telId = telEski.kimlik.deviceId;
    const ekle = (yapan: EskiCihaz, hedef: DevicePublicInfo, ms: number) =>
      eskiIslem(yapan, {
        kind: 'add',
        target: hedef,
        targetId: hedef.deviceId,
        hlc: HybridLogicalClock.format({ wallMs: Date.now() - 60_000 + ms, counter: 0, nodeId: yapan.kimlik.deviceId }),
      });
    const eskiListe = [
      await ekle(telEski, macEski.listedInfo, 1),
      await ekle(macEski, telEski.listedInfo, 2),
      await ekle(macEski, macEski.listedInfo, 3),
      await ekle(telEski, telEski.listedInfo, 3),
    ];
    for (const [test, eski, anahtar] of [[mac, macEski, macAnahtar], [telefon, telEski, telAnahtar]] as const) {
      const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(anahtar.localKey));
      // O sürümde KEM deposu tek anahtarlıydı ve başka adla dururdu; yeni depo yoktu
      test.storage.items.delete('test.kem-anahtarlari');
      test.storage.items.set('test.mlkem-anahtari', JSON.stringify(await cipher.encryptBlob('mlkem-anahtari', { v: 1, ...eski.kem })));
      test.storage.items.set('test.cihaz-listesi', JSON.stringify(eskiListe));
    }
    const liste = (test: typeof mac) => JSON.parse(test.storage.items.get('test.cihaz-listesi') ?? '[]') as RegistryOp[];
    const boyut = (deger?: string) => (deger === undefined ? 0 : base64UrlToBytes(deger).length);
    const yeniDuyurular = (test: typeof mac, id: string) =>
      liste(test).filter((op) => op.kind === 'add' && op.actor.deviceId === id && op.targetId === id && boyut(dsaOf(op.target)) === 2592);
    const eskilerYerinde = (test: typeof mac) => eskiListe.every((eski) => liste(test).some((op) => op.opId === eski.opId));

    // Mac yeni sürümle açılır: açılamayan ML-KEM-768 anahtarının yerine ML-KEM-1024 yazılır, ML-DSA-87 anahtarıyla
    // birlikte duyurulur
    const a = uygulama({ ...mac.platform, network: hub.join() });
    const b = uygulama({ ...telefon.platform, network: hub.join() });
    await a.start();
    await b.start();
    await a.unlock();
    await waitFor(() => yeniDuyurular(mac, macId).length === 1);
    const [duyuru] = yeniDuyurular(mac, macId);
    expect(boyut(kemOf(duyuru.target))).toBe(1568);
    // ML-DSA-87 imzası iv ve etiketle değil, düz: 4627 bayt
    expect(boyut(entryOf(duyuru.algSignatures, DSA)?.sig)).toBe(4627);
    // Eski işlemleri önceki işlem listesinde: telefon yeni anahtarı sabitleyince onlar geçerli kalır
    expect(entryOf(duyuru.target?.priorOps, DSA)?.ops).toEqual(expect.arrayContaining(await Promise.all(eskiListe.slice(1, 3).map(eskiOzet))));
    // Yeni depo yazıldı, eski tek anahtarlı depo okunmadı ve silindi
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(macAnahtar.localKey));
    const saklanan = await cipher.decryptBlob<{ v: number; keys: Array<{ alg: string; publicKey: string }> }>(
      'kem-anahtarlari',
      JSON.parse(mac.storage.items.get('test.kem-anahtarlari') as string)
    );
    expect(saklanan.v).toBe(1);
    expect(saklanan.keys.map((key) => [key.alg, key.publicKey])).toEqual([[KEM, kemOf(duyuru.target)]]);
    expect(mac.storage.items.has('test.mlkem-anahtari')).toBe(false);
    expect(eskilerYerinde(mac)).toBe(true);
    // Telefon listede kalır; eski anahtarları yokmuş gibi (anahtarını duyurana kadar klasik), çelişki yok
    const telefonMacta = () => a.getState().devices.find((device) => device.info.deviceId === telId);
    expect(kemOf(telefonMacta()?.info)).toBeUndefined();
    expect(telefonMacta()?.keyConflict).toBeUndefined();
    expect(a.getState().devices.find((device) => device.isSelf)?.quantum).toBe('ready');
    // Bir kez: sonraki açılışta yeniden duyurulmaz (eski işlemler listede)
    a.lock();
    await a.unlock();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(yeniDuyurular(mac, macId)).toHaveLength(1);

    // Telefon da açılır ve duyurur: iki taraf birbirinin yeni anahtarlarını sabitler, hiçbir işlem silinmez
    await b.unlock();
    const hazir = (app: VaultApp) => app.getState().devices.length === 2 && app.getState().devices.every((device) => device.quantum === 'ready');
    await waitFor(() => hazir(a) && hazir(b) && yeniDuyurular(mac, telId).length === 1 && yeniDuyurular(telefon, macId).length === 1);
    expect(eskilerYerinde(mac) && eskilerYerinde(telefon)).toBe(true);
    expect([...a.getState().devices, ...b.getState().devices].every((device) => device.keyConflict === undefined)).toBe(true);
    expect(dsaOf(telefonMacta()?.info)).toBe(dsaOf(yeniDuyurular(telefon, telId)[0].target));
    // Eşitleme sürer (mektuplar karma mühürlü ve ML-DSA-87 imzalı)
    await b.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => a.getState().records.some((record) => record.metadata.serviceName === 'Slack'));
  });

  it('kuantuma dayanıklı eşitlemeyi desteklemeyen yeni cihaz klasik yoldan katılmalı', async () => {
    const hub = new NetworkHub();
    const telefonAgi = hub.join();
    const mac = testPlatform({ network: hub.join() });
    const telefon = testPlatform({ network: telefonAgi });
    const a = uygulama(mac.platform);
    await a.start();
    await a.createVault('MacBook');
    await a.saveRecord(kayit('GitHub', 'deniz', 's1'));
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const cevaplar = cevaplariKaydet(telefonAgi);

    const b = uygulama(telefon.platform, undefined, { unsupported: [KEM, DSA] });
    await b.start();
    const katilim = b.joinWithCode('Pixel 8', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    const onay = a.getState().pairing;
    const bekleyen = b.getState().pairing;
    if (onay?.role !== 'inviter' || onay.stage !== 'confirm' || bekleyen?.role !== 'joiner' || bekleyen.stage !== 'waiting') {
      throw new Error('Beklenmeyen aşama');
    }
    expect(onay.code).toBe(bekleyen.code);
    expect(kemOf(onay.joiner)).toBeUndefined();
    a.confirmPairing(true);
    await katilim;

    expect(cevaplar.slice(1).every((zarf) => zarf.kem === undefined)).toBe(true);
    expect(b.getState().records.map((record) => record.kullaniciAdi)).toEqual(['deniz']);
  });

  it('iki ekrandaki güvenlik kodu aynı olmalı; onaylanınca yeni cihaz kasayı almalı', async () => {
    const { a, b, katilim } = await eslesmisIkili();
    const onay = a.getState().pairing;
    const bekleyen = b.getState().pairing;
    if (onay?.role !== 'inviter' || onay.stage !== 'confirm' || bekleyen?.role !== 'joiner' || bekleyen.stage !== 'waiting') {
      throw new Error('Beklenmeyen aşama');
    }
    expect(onay.code).toMatch(/^\d{6}$/);
    expect(onay.code).toBe(bekleyen.code);
    expect(onay.joiner.name).toBe('Pixel 8');

    a.confirmPairing(true);
    await katilim;

    expect(b.getState().phase).toBe('unlocked');
    expect(b.getState().pairing?.stage).toBe('done');
    expect(b.getState().records.map((record) => record.kullaniciAdi)).toEqual(['deniz']);
    await waitFor(() => a.getState().devices.length === 2);
    expect(b.getState().devices.map((device) => device.info.name).sort()).toEqual(['MacBook', 'Pixel 8']);
  });

  it('davet eden cihaza ulaşılamazsa eşleşme ağ katmanının iletisini değil sebebi göstermeli (inceleme bulgusu A7)', async () => {
    const hub = new NetworkHub();
    const macAgi = hub.join();
    const a = uygulama(testPlatform({ network: macAgi }).platform);
    await a.start();
    await a.createVault('MacBook');
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    // İlan duyulur ama bağlantı kurulamaz (güvenlik duvarı, Wi-Fi'ın istemci yalıtımı)
    hub.unanswered.add(macAgi.address);

    const b = uygulama(testPlatform({ network: hub.join() }).platform);
    await b.start();
    const error = await b.joinWithCode('Pixel 8', davet.qr).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(PairingError);
    expect(error).toMatchObject({ message: 'Diğer cihaza ulaşılamadı.', cause: expect.objectContaining({ message: 'Uç noktaya ulaşılamadı.' }) });
    expect(b.getState().pairing).toMatchObject({ role: 'joiner', stage: 'failed', message: 'Diğer cihaza ulaşılamadı.' });
  });

  it('reddedilen eşleşmede yeni cihaza hiçbir şey yazılmamalı', async () => {
    const { a, b, telefon, katilim } = await eslesmisIkili();
    a.confirmPairing(false);

    await expect(katilim).rejects.toThrow('onaylamadı');
    expect(b.getState().phase).toBe('setup');
    expect(b.getState().pairing?.stage).toBe('failed');
    expect(telefon.storage.items.size).toBe(0);
    expect(telefon.secrets.items.size).toBe(0);
    expect(a.getState().devices).toHaveLength(1);
  });

  it('eşleşmeden sonra yapılan değişiklik bekleyen sayılmalı ve eşitlenince karşıya geçmeli', async () => {
    const { a, b, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => b.getState().devices.some((device) => !device.isSelf && device.nearby));

    await b.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    await waitFor(() => konusmuyor(b));
    expect(b.getState().sync.kind === 'pending' || b.getState().sync.kind === 'synced').toBe(true);

    await b.syncNow();
    await waitFor(() => b.getState().sync.kind === 'synced');
    expect(a.getState().records).toHaveLength(2);
    expect(b.getState().sync).toMatchObject({ pendingCount: 0, lastSync: { deviceName: 'MacBook' } });
  });

  it('eşitleme turları ve kayıt değişikliği ilanı değiştirmemeli: ağda yeniden yayın olmamalı', async () => {
    const { hub, a, b, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    const yayinlar = hub.republished;

    for (let tur = 0; tur < 3; tur++) {
      await a.syncNow();
      await b.syncNow();
    }
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    await waitFor(() => b.getState().records.length === 2 && !esitleniyor(a, b));

    expect(hub.republished).toBe(yayinlar);
    expect(yakinda(a) && yakinda(b)).toBe(true);
  });

  it('kilitlenen kasanın motoru yazarken kasa hemen açılırsa yeni motor onun yazdığını görmeli (inceleme bulgusu S11)', async () => {
    const { a, b, mac, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    // Mac'in kayıt deposu yavaş: telefonun değişikliği diske yazılırken kasa kilitlenip yeniden açılır
    let birak!: () => void;
    const kapi = new Promise<void>((resolve) => (birak = resolve));
    let yaziliyor = false;
    const yaz = mac.storage.setItem.bind(mac.storage);
    mac.storage.setItem = async (key, value) => {
      if (key === 'test.kayitlar') {
        yaziliyor = true;
        await kapi;
      }
      return yaz(key, value);
    };
    await b.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => yaziliyor, 10_000);

    a.lock();
    const acilis = a.unlock();
    // Açılış eski motoru bekliyorsa yazma iki saniye sonra biter; beklemeseydi açılış önce biterdi
    await Promise.race([acilis, new Promise((resolve) => setTimeout(resolve, 2_000))]);
    birak();
    await acilis;

    // Önceden yeni motor, eskisinin kilitten sonra yazdığı kaydı ne listesinde ne saatinde görüyordu
    expect(a.getState().records.map((record) => record.metadata.serviceName)).toContain('Slack');
  });

  it('saat farkı yerel ağdaki posta alışverişinden ölçülmeli: etkileşimli tur olmadan da (inceleme bulgusu S15)', async () => {
    let saat = Date.now();
    let fark = 0;
    const { a, b, katilim } = await eslesmisIkili(() => saat, undefined, () => saat + fark);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    const telefon = () => a.getState().devices.find((device) => !device.isSelf);

    // Telefonun saati 10 dakika ileri gitti; iki kasa aynı şeyleri biliyor, tur gerekmez: kısa yoklama yeter
    fark = 10 * 60_000;
    saat += 1_000;
    await a.syncNow();

    await waitFor(() => Math.abs((telefon()?.clockOffsetMs ?? 0) - fark) < 5_000);
    expect(telefon()?.clockRejected).toBe(0);
  });

  it('saati bir günden çok ileri eşin değişikliği alınmamalı, cihaz kartı nedenini bilmeli; saati düzelince yenisi hemen gelmeli (inceleme bulgusu S4)', async () => {
    let saat = Date.now();
    let fark = 0;
    const { a, b, katilim } = await eslesmisIkili(() => saat, undefined, () => saat + fark);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    const telefon = () => a.getState().devices.find((device) => !device.isSelf);

    // Telefonun tarihi oyun için iki gün ileri alındı: o arada kaydedilen parola Mac'e geçmez
    fark = 2 * 24 * 60 * 60_000;
    await b.saveRecord(kayit('Oyun', 'deniz', 's2'));
    await b.syncNow();
    await waitFor(() => (telefon()?.clockRejected ?? 0) > 0 || (telefon()?.clockOffsetMs ?? 0) > 24 * 60 * 60_000);
    expect(a.getState().records).toHaveLength(1);

    // Saat düzeltildi: yeni değişiklik bugünün damgasıyla hemen gelir
    fark = 0;
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await b.syncNow();
    await waitFor(() => a.getState().records.some((record) => record.metadata.serviceName === 'Figma'));
    expect(a.getState().records.some((record) => record.metadata.serviceName === 'Oyun')).toBe(false);
  });

  it('uykudan uyanınca eşler yeniden bulunmalı: kilitli Mac bekleyen mektubunu vermeli (inceleme bulgusu S3)', async () => {
    let saat = Date.now();
    const { hub, a, b, katilim } = await eslesmisIkili(() => saat, 50);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await a.updateSettings({ autoLockMinutes: 0 });
    await b.updateSettings({ autoLockMinutes: 0 });

    // Mac değişikliği bırakamadan kilitlenip uykuya geçiyor: uykuda ağ yok, yenilenen ilanlar karşıya ulaşmıyor
    hub.connected = false;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    await a.syncNow();
    a.lock();
    // Bir saat uyku: iki taraf da birbirini yakından düşürür
    saat += 60 * 60_000;
    await new Promise((resolve) => setTimeout(resolve, 300));
    // Ağ geri geldi ama kimse yeniden duyulmuyor: keşif dönemi değişene kadar (10 dakika) eşler birbirini bulmazdı
    hub.connected = true;
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(yakinda(a) || yakinda(b)).toBe(false);
    expect(b.getState().records).toHaveLength(1);

    // Uyandı: tarama yeniden kurulur, eş bulunur, bekleyen mektup gider
    a.onWake();
    await waitFor(() => b.getState().records.length === 2);
  });

  it('bir an ulaşılamayan eş ondan istek gelince hemen yeniden yakında sayılmalı: ilanı değişmediği için yeniden duyulmaz, yeniden denemesi beklenmez', async () => {
    const { hub, telefonAgi, a, b, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));

    // Telefon bir an cevap vermez (Wi-Fi güç tasarrufu): Mac onu yakından düşürür
    hub.unanswered.add(telefonAgi.address);
    await a.syncNow();
    await waitFor(() => !yakinda(a));
    hub.unanswered.delete(telefonAgi.address);

    // Telefon Mac'e ulaşır (kendi zamanlayıcısıyla eşitler): Mac onu yeniden yakında sayar, kendisi de eşitleyebilir
    await b.syncNow();
    await waitFor(() => yakinda(a));
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    await a.syncNow();
    await waitFor(() => b.getState().records.length === 2);
  });

  /** Bu keşif döneminin başından bir saniye sonrası: dönem (10 dk) test boyunca değişmesin, ilan aynı kalsın. */
  const donemBasi = () => Math.floor(Date.now() / 600_000) * 600_000 + 1_000;
  const adresi = (platform: ReturnType<typeof testPlatform>['platform']) => (platform.network as unknown as { address: string }).address;

  it('birbirini düşüren iki cihaz yeni "bulundu" olayı beklemeden yeniden denemeli: mektup gitmeli, eş yine aynı ağda görünmeli (25 Aralık 2026)', async () => {
    let saat = donemBasi();
    const { hub, telefonAgi, a, b, mac, katilim } = await eslesmisIkili(() => saat, 50);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await a.updateSettings({ autoLockMinutes: 0 });
    await b.updateSettings({ autoLockMinutes: 0 });

    // İki tablet aynı anda birbirine ulaşamıyor (yeni kurulum, ağ yeni açıldı): ikisi de öbürünü düşürür
    hub.unanswered.add(telefonAgi.address);
    hub.unanswered.add(adresi(mac.platform));
    await a.syncNow();
    await b.syncNow();
    await waitFor(() => !yakinda(a) && !yakinda(b));
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    hub.unanswered.clear();

    // İlan değişmedi, kimse yeniden duyulmuyor; bekleme süresi dolmadan denenmez
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(yakinda(a) || yakinda(b)).toBe(false);

    // Yarım dakika sonra ikisi de yeniden dener: mektup gider, eş yine aynı ağda
    saat += 31_000;
    await waitFor(() => yakinda(a) && yakinda(b));
    await waitFor(() => b.getState().records.length === 2);
  });

  it('"Önce eşitle" düşen eşe yeniden ulaşınca "hiçbirine ulaşılamıyor" dememeli: ulaşılabilirlik eşitlemeden sonra ölçülür', async () => {
    const saat = donemBasi();
    const { hub, telefonAgi, a, b, mac, katilim } = await eslesmisIkili(() => saat);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await a.updateSettings({ autoSync: false });
    await b.updateSettings({ autoSync: false });

    // İkisi de öbürünü düşürdü, bulut yok
    hub.unanswered.add(telefonAgi.address);
    hub.unanswered.add(adresi(mac.platform));
    await a.syncNow();
    await b.syncNow();
    await waitFor(() => !yakinda(a) && !yakinda(b));
    hub.unanswered.clear();

    // "Önce eşitle": düşen eş beklemeden yeniden denenir ve ulaşılır
    expect(await a.syncNow()).toBe(true);
    expect(yakinda(a)).toBe(true);
  });

  it('önceki dönemde düşen eş yüzünden yakında kimse yokken giden kutusuna bakılmamalı (pil: öndeki kilitli telefon)', async () => {
    let saat = donemBasi();
    const { hub, telefonAgi, a, b, katilim } = await eslesmisIkili(() => saat, 50);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await b.updateSettings({ autoSync: false });

    // Telefonun Wi-Fi'ı haber vermeden kapandı: Mac onu düşürür, ilanı geri çekilmedi
    hub.goodbye = false;
    await telefonAgi.stop();
    await a.syncNow();
    await waitFor(() => !yakinda(a));
    const post = (a as unknown as { post: { waitingPeers(): Promise<string[]> } }).post;
    const bakis = vi.spyOn(post, 'waitingPeers');

    // Keşif dönemi değişti: eski adres artık geçersiz, denenecek eş yok
    saat += 600_000;
    for (let adim = 0; adim < 5; adim++) {
      saat += 30_000;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(bakis).not.toHaveBeenCalled();
  });

  /** Mac'in ağ koordinatörü ve telefonun kimliği: yarışları kurmak için iç durum. */
  const koordinator = (app: VaultApp) =>
    (app as unknown as { session: { coordinator: SyncCoordinator } }).session.coordinator as unknown as {
      nearby: Map<string, { endpoint: { address: string; txt: Record<string, string> } }>;
      dropped: Map<string, unknown>;
      secrets: { peers: unknown[] };
      onFound(endpoint: { address: string; txt: Record<string, string> }): Promise<void>;
      updateSecrets(secrets: unknown): Promise<void>;
    };
  const esKimligi = (app: VaultApp) => app.getState().devices.find((device) => !device.isSelf)!.info.deviceId;

  it('alışveriş sürerken eş yeniden duyulursa (yeni ilan) eski adresin hatası yeni kaydı silmemeli, eşi düşürmemeli', async () => {
    const saat = donemBasi();
    const { telefonAgi, a, b, mac, katilim } = await eslesmisIkili(() => saat);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await b.updateSettings({ autoSync: false });
    const coordinator = koordinator(a);
    const telefon = esKimligi(a);
    const network = mac.platform.network;
    const exchange = network.exchange.bind(network);
    const eski = coordinator.nearby.get(telefon)!.endpoint;
    let duyuldu = false;
    vi.spyOn(network, 'exchange').mockImplementation(async (endpoint, message) => {
      if (endpoint === eski) {
        // Eşin ilanı alışveriş sürerken yeniden duyuldu (ör. adı değişti); eski uçla bağlantı kurulamaz
        if (!duyuldu) await coordinator.onFound({ ...eski });
        duyuldu = true;
        throw new Error('Uç noktaya ulaşılamadı.');
      }
      return exchange(endpoint, message);
    });

    await a.syncNow();

    expect(coordinator.nearby.has(telefon)).toBe(true);
    expect(coordinator.dropped.has(telefon)).toBe(false);
    expect(yakinda(a)).toBe(true);
  });

  it('listeden çıkarılan eş, sürmekte olan denemesi sonra başarısız olsa da düşenlere (yeniden denenecekler) girmemeli', async () => {
    const saat = donemBasi();
    const { telefonAgi, a, b, mac, katilim } = await eslesmisIkili(() => saat);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await b.updateSettings({ autoSync: false });
    const coordinator = koordinator(a);
    const telefon = esKimligi(a);
    const network = mac.platform.network;
    vi.spyOn(network, 'exchange').mockImplementation(async (endpoint) => {
      if (endpoint.address === telefonAgi.address) {
        // Deneme sürerken cihaz listesi değişti: eş artık güvenilmiyor
        await coordinator.updateSecrets({ ...coordinator.secrets, peers: [] });
      }
      throw new Error('Uç noktaya ulaşılamadı.');
    });

    await a.syncNow();

    expect(coordinator.dropped.has(telefon)).toBe(false);
    expect(coordinator.nearby.has(telefon)).toBe(false);
  });

  it('kendini çıkarırken bu dönemde düşen eş de son adresiyle denenmeli: ayrılış ona ulaşmalı, söylenecek bir şey kalmamalı', async () => {
    const saat = donemBasi();
    const { hub, telefonAgi, a, b, mac, katilim } = await eslesmisIkili(() => saat);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await a.updateSettings({ autoSync: false });
    await b.updateSettings({ autoSync: false });
    hub.unanswered.add(telefonAgi.address);
    hub.unanswered.add(adresi(mac.platform));
    await a.syncNow();
    await b.syncNow();
    await waitFor(() => !yakinda(a) && !yakinda(b));
    hub.unanswered.clear();

    await b.resetDevice();

    expect(b.getState().leftBehind).toBeUndefined();
    await waitFor(() => a.getState().devices.length === 1);
  }, 30_000);

  it('ulaşılamayan eş sınırlı ve seyrekleşen aralıklarla denenmeli: bekleyen mektup varken en çok dakikada bir, beş kez', async () => {
    let saat = donemBasi();
    const { hub, telefonAgi, a, b, mac, katilim } = await eslesmisIkili(() => saat, 50);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await a.updateSettings({ autoLockMinutes: 0 });
    await b.updateSettings({ autoSync: false, autoLockMinutes: 0 });

    // Tablet haber vermeden ağdan çıktı (Wi-Fi kapandı): ilanı geri çekilmedi ama ulaşılamaz
    hub.unanswered.add(telefonAgi.address);
    await a.syncNow();
    await waitFor(() => !yakinda(a));
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    const dusus = saat;
    const denemeler = new Set<number>();
    const network = mac.platform.network;
    const exchange = network.exchange.bind(network);
    vi.spyOn(network, 'exchange').mockImplementation(async (endpoint, message) => {
      if (endpoint.address === telefonAgi.address) denemeler.add((saat - dusus) / 1_000);
      return exchange(endpoint, message);
    });

    // Dokuz dakika, yarım dakikalık adımlarla (keşif dönemi değişmez)
    for (let adim = 0; adim < 18; adim++) {
      saat += 30_000;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    expect([...denemeler]).toEqual([30, 90, 150, 210, 270]);
    expect(yakinda(a)).toBe(false);
  });

  it('kilit açılınca düşen eş beklemeden denenmeli', async () => {
    const saat = donemBasi();
    const { hub, telefonAgi, a, b, katilim } = await eslesmisIkili(() => saat);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    // Telefon kendisi eşitlemez (Mac'e ulaşıp onu uyandırmasın), isteklere cevap verir
    await b.updateSettings({ autoSync: false });
    hub.unanswered.add(telefonAgi.address);
    await a.syncNow();
    await waitFor(() => !yakinda(a));
    hub.unanswered.delete(telefonAgi.address);

    a.lock();
    await a.unlock();

    await waitFor(() => yakinda(a));
  });

  it('aynı ağda eşitlemesi kapalı cihaz, eşi ona ulaştıkça eşini 5 dakika sonra uzakta saymamalı', async () => {
    // Keşif dönemi (10 dk) bu süre içinde değişmesin: dönem değişince ilan da değişir, eş yeniden duyulur
    let simdi = Math.floor(Date.now() / 600_000) * 600_000 + 1_000;
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { a, b, katilim } = await eslesmisIkili(() => simdi);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    await a.updateSettings({ autoSync: false, autoLockMinutes: 0 });
    await b.updateSettings({ autoLockMinutes: 0 });

    // Telefon dakikada bir eşitler; Mac kendisi başlatmaz ama telefonun isteklerini cevaplar
    for (let dakika = 0; dakika < 7; dakika++) {
      simdi += 60_000;
      await b.syncNow();
      await vi.advanceTimersByTimeAsync(60_000);
      await waitFor(() => !esitleniyor(a, b));
    }

    expect(yakinda(a)).toBe(true);
  });

  it('eşinden bekleyen mektubu kendisi çeken cihaz birleştirince gönderen bunu hemen öğrenmeli', async () => {
    const { hub, telefonAgi, a, b, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    // Telefonun ilk açılıştaki duyurusu (ML-KEM anahtarı) da 1,5 sn sonra eşitlenmiş olsun
    await new Promise((resolve) => setTimeout(resolve, 1_700));
    await waitFor(() => !esitleniyor(a, b));

    // Telefon bir an cevap vermiyor (ör. Wi-Fi güç tasarrufu): Mac değişikliği ona bırakamaz
    hub.unanswered.add(telefonAgi.address);
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    await a.syncNow();
    await waitFor(() => !yakinda(a));
    // Değişiklikten sonraki eşitleme (1,5 sn bekletmeli) de telefon cevapsızken geçer
    await new Promise((resolve) => setTimeout(resolve, 1_700));
    hub.unanswered.delete(telefonAgi.address);

    // Telefon Mac'e kendisi ulaşır, bekleyen mektubu çeker ve birleştirir; Mac'te kayıt telefonda "eşitlendi" görünür,
    // "kasası açılınca işlenecek" değil
    await b.syncNow();
    await waitFor(() => b.getState().records.length === 2);
    const slack = a.getState().records.find((record) => record.metadata.serviceName === 'Slack');
    const telefonDurumu = () => {
      const telefon = a.getState().devices.find((device) => !device.isSelf);
      return telefon && slack && reachOf(telefon, slack);
    };
    await waitFor(() => telefonDurumu() === 'reached', 1_000);
  });

  it('eşitleme bilgisi seyrek yazılmalı ama ulaşılan değişiklik en geç bir dakikada diske inmeli', async () => {
    let simdi = Date.now();
    const { a, b, mac, katilim } = await eslesmisIkili(() => simdi);
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => yakinda(a) && yakinda(b) && !esitleniyor(a, b));
    const telefon = b.getState().self?.deviceId as string;
    const diskte = () => (JSON.parse(mac.storage.items.get('test.esitleme') ?? '{}')[telefon]?.through as string | undefined);
    const bellekte = () => a.getState().devices.find((device) => device.info.deviceId === telefon)?.through;
    const sonHali = (ad: string) => a.getState().records.find((record) => record.metadata.serviceName === ad)?.hlc;

    // Son yazmadan bir dakika sonra telefona ulaşan değişiklik hemen yazılır
    simdi += 61_000;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    await a.syncNow();
    await waitFor(() => bellekte() !== undefined && bellekte() === sonHali('Slack'));
    expect(diskte()).toBe(sonHali('Slack'));

    // Bir dakika dolmadan ulaşan ikincisi bellekte hemen, diskte dakika dolunca
    simdi += 59_000;
    await a.saveRecord(kayit('Netflix', 'deniz', 's3'));
    await a.syncNow();
    await waitFor(() => bellekte() === sonHali('Netflix'));
    expect(diskte()).toBe(sonHali('Slack'));
    await waitFor(() => diskte() === sonHali('Netflix'), 3_000);
  });

  it('cihazın adı değiştirilebilmeli: eşe eşitlemeyle gitmeli, kilit açılınca da kalmalı', async () => {
    const { a, b, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => b.getState().devices.some((device) => !device.isSelf && device.nearby));
    const kimlik = a.getState().self?.deviceId;

    await a.renameDevice('  Deniz’in   MacBook’u ');
    await a.syncNow();
    await waitFor(() => b.getState().devices.some((device) => device.info.name === 'Deniz’in MacBook’u'));
    a.lock();
    await a.unlock();

    expect(a.getState().self).toMatchObject({ deviceId: kimlik, name: 'Deniz’in MacBook’u' });
    expect(a.getState().devices.find((device) => device.isSelf)?.info.name).toBe('Deniz’in MacBook’u');
    expect(b.getState().devices.find((device) => !device.isSelf)?.info.deviceId).toBe(kimlik);
    await expect(a.renameDevice('   ')).rejects.toThrow('Cihaza bir ad ver.');
  });

  it('ad değiştirildikten sonra eklenen, düzenlenen ve silinen kayıt listede hemen görünmeli', async () => {
    // Satıştaki sürümde ad değişince liste kilitlenip açılana kadar donuyordu (8 Aralık 2026'da bulundu): oturum kopyalanıyor,
    // motorun değişiklik dinleyicisi eski oturumun listesini siliyordu
    const { platform } = testPlatform();
    const app = uygulama(platform);
    await app.start();
    await app.createVault('Mac');
    await app.saveRecord(kayit('GitHub', 'deniz', 'Tz9#vQ2!pL@4'));
    await app.renameDevice('MacBook');

    await app.saveRecord(kayit('Slack', 'deniz', 'Qw3$eR5^tY7&'));
    expect(app.getState().records.map((record) => record.metadata.serviceName).sort()).toEqual(['GitHub', 'Slack']);
    const slack = app.getState().records.find((record) => record.metadata.serviceName === 'Slack')!;
    await app.deleteRecord(slack.id);
    expect(app.getState().records.map((record) => record.metadata.serviceName)).toEqual(['GitHub']);
  });

  it('karşı cihaza ulaşılamazken yapılan değişiklik bekleyen sayılmalı', async () => {
    const { a, b, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    a.lock();

    await b.saveRecord(kayit('Slack', 'deniz-is', 's2'));
    await waitFor(() => b.getState().sync.kind === 'pending');
    expect(b.getState().sync.pendingCount).toBe(1);
  });

  it('cihazlardan biri güncel değilken "Eşitlendi" denmemeli; cihaz başına geride kalan sayılmalı', async () => {
    const hub = new NetworkHub();
    const a = uygulama(testPlatform({ network: hub.join() }).platform);
    await a.start();
    await a.createVault('MacBook');
    const katil = async (ad: string) => {
      const yeni = uygulama(testPlatform({ network: hub.join(), platform: 'android' }).platform);
      await yeni.start();
      await a.startInvite();
      const davet = a.getState().pairing;
      if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
      const katilim = yeni.joinWithCode(ad, davet.qr);
      await waitFor(() => a.getState().pairing?.stage === 'confirm');
      a.confirmPairing(true);
      await katilim;
      return yeni;
    };
    await katil('Pixel');
    const tablet = await katil('Tablet');
    await waitFor(() => a.getState().devices.length === 3 && a.getState().sync.kind === 'synced');

    // Tablet ağdan çıkar: otomatik eşitleme kapalıyken kilitli cihazın ağı durur
    await tablet.updateSettings({ autoSync: false });
    tablet.lock();
    await waitFor(() => !a.getState().devices.find((device) => device.info.name === 'Tablet')?.nearby);
    await a.saveRecord(kayit('GitHub', 'deniz', 's1'));

    // Değişiklik telefona ulaştı (sadece bu cihazda değil) ama tablet güncel değil
    await waitFor(() => a.getState().sync.kind === 'partial');
    expect(a.getState().sync).toMatchObject({ kind: 'partial', pendingCount: 0, behind: ['Tablet'] });
    const geride = (ad: string) => a.getState().devices.find((device) => device.info.name === ad)?.behind;
    expect(geride('Pixel')).toEqual({ cloud: 0, missing: 0, elsewhere: 0 });
    // Telefon onu doğrudan tutuyor olabilir (carried; kart "Değişiklikler yolda" der): yine geride
    expect(geride('Tablet')).toMatchObject({ cloud: 0, missing: 1, elsewhere: 0 });
  });

  it('listeden çıkarılan cihazın eşitleme kaydı da silinmeli (1 Aralık 2026: Mac\'te 9 Kasım\'dan kalan kayıt)', async () => {
    const { a, b, mac, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    const bId = b.getState().self?.deviceId as string;
    const kayitli = () => Object.keys(JSON.parse((mac.storage.items.get('test.esitleme') as string | undefined) ?? '{}'));
    await waitFor(() => kayitli().includes(bId));

    await a.removeDevice(bId);
    await waitFor(() => !kayitli().includes(bId));
  });

  it('başka cihazı listeden çıkarmadan önce kimlik yeniden doğrulanmalı; reddedilirse cihaz listede kalmalı (inceleme bulgusu S8)', async () => {
    const { a, b, mac, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    const bId = b.getState().self?.deviceId as string;
    const listede = () => a.getState().devices.some((device) => device.info.deviceId === bId);
    const load = vi.spyOn(mac.secrets, 'load');

    mac.secrets.deny = true;
    await expect(a.removeDevice(bId)).rejects.toBeInstanceOf(SecretAccessDeniedError);
    expect(listede()).toBe(true);
    expect(a.getState().busy).toBe(0);

    mac.secrets.deny = false;
    await a.removeDevice(bId);
    expect((load.mock.calls.at(-1) as unknown[])[1]).toMatch(/listeden çıkarmak/);
    expect(listede()).toBe(false);
  });

  it('listeden çıkarılan cihaza yeni kayıtlar gitmemeli', async () => {
    const { a, b, katilim } = await eslesmisIkili();
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => b.getState().devices.some((device) => !device.isSelf && device.nearby));

    await a.removeDevice(b.getState().self?.deviceId as string);
    expect(a.getState().devices).toHaveLength(1);
    await a.saveRecord(kayit('Netflix', 'deniz', 's3'));

    await b.syncNow();
    await waitFor(() => konusmuyor(b));
    expect(b.getState().records.map((record) => record.metadata.serviceName)).toEqual(['GitHub']);
  });

  it('cihaz çıkarılırken yalnız onun üzerinden gelen cihazlar gösterilmeli ve seçilenler birlikte çıkarılmalı (inceleme bulgusu G3)', async () => {
    const hub = new NetworkHub();
    const mac = uygulama(testPlatform({ network: hub.join() }).platform);
    await mac.start();
    await mac.createVault('MacBook');
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1'));
    const katil = async (davetEden: VaultApp, ad: string) => {
      const yeni = uygulama(testPlatform({ network: hub.join(), platform: 'android' }).platform);
      await yeni.start();
      await davetEden.startInvite();
      const davet = davetEden.getState().pairing;
      if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
      const katilim = yeni.joinWithCode(ad, davet.qr);
      await waitFor(() => davetEden.getState().pairing?.stage === 'confirm');
      davetEden.confirmPairing(true);
      await katilim;
      return yeni;
    };
    const telefon = await katil(mac, 'Pixel');
    const tablet = await katil(mac, 'Tablet');
    // Telefon ele geçirildi: saldırgan onunla kendi cihazını ekledi, Mac bunu eşitlemeyle öğrendi
    const yabanci = await katil(telefon, 'Pixel 9');
    await waitFor(() => mac.getState().devices.length === 4, 15_000);
    const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
    const kart = (app: VaultApp) => mac.getState().devices.find((device) => device.info.deviceId === kimlik(app));

    expect(kart(telefon)?.dependents).toEqual([kimlik(yabanci)]);
    expect(kart(tablet)?.dependents).toEqual([]);
    expect(kart(mac)?.dependents).toEqual([]);

    // Bu cihaz seçilse de çıkarılmaz
    await mac.removeDevice(kimlik(telefon), [kimlik(yabanci), kimlik(mac)]);

    expect(mac.getState().selfRemoved).toBe(false);
    expect(mac.getState().devices.map((device) => device.info.name).sort()).toEqual(['MacBook', 'Tablet']);
    await mac.saveRecord(kayit('Netflix', 'deniz', 's3'));
    const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
    await waitFor(() => siteler(tablet).includes('Netflix'), 15_000);
    await yabanci.syncNow();
    await waitFor(() => konusmuyor(yabanci), 15_000);
    expect(siteler(yabanci)).toEqual(['GitHub']);
  }, 30_000);
});

describe('VaultApp - bu cihazdaki kasayı silmek: kendini çıkarma (3.16)', () => {
  /** Bekleme testte kısa: gerçeği LEAVE_WAIT_MS. */
  const BEKLEME_MS = 400;

  /** Mac kasayı kurar, Pixel ve Tablet ona katılır; hepsi aynı ağda. Ağ uçlarının adresleri verilir (evden çıkarmak için). */
  async function kasa(secenekler: { tabletAgi?: (ag: PeerNetworkService) => PeerNetworkService; beklemeMs?: number } = {}) {
    const hub = new NetworkHub();
    const cihaz = (ad: string, ag: PeerNetworkService, platform: 'macos' | 'android') => {
      const test = testPlatform({ network: ag, platform });
      return { test, app: uygulama(test.platform, undefined, { leaveWaitMs: secenekler.beklemeMs ?? BEKLEME_MS }), ad };
    };
    const macAgi = hub.join();
    const pixelAgi = hub.join();
    const tabletAgi = hub.join();
    const mac = cihaz('MacBook', macAgi, 'macos');
    await mac.app.start();
    await mac.app.createVault('MacBook');
    await mac.app.saveRecord(kayit('GitHub', 'deniz', 's1'));
    const katil = async (yeni: ReturnType<typeof cihaz>) => {
      await yeni.app.start();
      await mac.app.startInvite();
      const davet = mac.app.getState().pairing;
      if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
      const katilim = yeni.app.joinWithCode(yeni.ad, davet.qr);
      await waitFor(() => mac.app.getState().pairing?.stage === 'confirm');
      mac.app.confirmPairing(true);
      await katilim;
    };
    const pixel = cihaz('Pixel', pixelAgi, 'android');
    await katil(pixel);
    const tablet = cihaz('Tablet', secenekler.tabletAgi ? secenekler.tabletAgi(tabletAgi) : tabletAgi, 'android');
    await katil(tablet);
    const hepsi = [mac, pixel, tablet];
    await hepsiYakinda(hub, hepsi.map(({ app }) => app));
    await waitFor(
      () => hepsi.every(({ app }) => app.getState().devices.length === 3 && konusmuyor(app)),
      15_000
    );
    return { hub, mac, pixel, tablet, adres: { mac: macAgi.address, pixel: pixelAgi.address, tablet: tabletAgi.address } };
  }

  const adlar = (app: VaultApp) => app.getState().devices.map((device) => device.info.name).sort();
  /** Silmeden sonra cihazda kalan: yalnız cihaz ayarları kalmalı. */
  const kalanlar = (test: ReturnType<typeof testPlatform>) => ({
    depo: Array.from(test.storage.items.keys()).filter((key) => key !== 'test.ayarlar'),
    sirlar: Array.from(test.secrets.items.keys()),
  });
  /** Silme sürerken görülen bekleme durumu (arayüz "Diğer cihazlara bildiriliyor…" der). */
  const beklemeyiIzle = (app: VaultApp) => {
    const gorulen: boolean[] = [app.getState().leaving];
    app.subscribe(() => {
      const leaving = app.getState().leaving;
      if (gorulen[gorulen.length - 1] !== leaving) gorulen.push(leaving);
    });
    return gorulen;
  };

  it('hepsine ulaşılırsa: tablet diğer cihazların listesinden düşmeli, cihazda hiçbir şey kalmamalı, söylenecek bir şey olmamalı', async () => {
    const { mac, pixel, tablet } = await kasa();
    const bekleme = beklemeyiIzle(tablet.app);

    await tablet.app.resetDevice();

    expect(tablet.app.getState()).toMatchObject({ phase: 'setup', leaving: false });
    expect(tablet.app.getState().leftBehind).toBeUndefined();
    expect(bekleme).toEqual([false, true, false]);
    expect(kalanlar(tablet.test)).toEqual({ depo: [], sirlar: [] });
    await waitFor(() => adlar(mac.app).length === 2 && adlar(pixel.app).length === 2);
    expect(adlar(mac.app)).toEqual(['MacBook', 'Pixel']);
    expect(adlar(pixel.app)).toEqual(['MacBook', 'Pixel']);
    // Diğer cihazlarda olağan çıkarma gibi: kasa ve eşitleme sürer
    expect(mac.app.getState().selfRemoved).toBe(false);
    await mac.app.saveRecord(kayit('Netflix', 'deniz', 's2'));
    await waitFor(() => pixel.app.getState().records.length === 2);
  }, 30_000);

  it('bir kısmına ulaşılırsa: ulaşılamayanlar silmeden sonra adlarıyla söylenmeli; onlar da ulaşılanla eşitlenince öğrenmeli', async () => {
    const { hub, mac, pixel, tablet, adres } = await kasa();
    // Pixel evden çıktı: tablet ona ne yerel ağdan ne buluttan ulaşabilir
    hub.leave(adres.pixel);
    await waitFor(() => !tablet.app.getState().devices.some((device) => device.info.name === 'Pixel' && device.nearby));

    await tablet.app.resetDevice();

    expect(tablet.app.getState().phase).toBe('setup');
    expect(tablet.app.getState().leftBehind).toEqual({ self: 'Tablet', devices: ['Pixel'], someReached: true });
    expect(kalanlar(tablet.test)).toEqual({ depo: [], sirlar: [] });
    await waitFor(() => adlar(mac.app).length === 2);
    expect(adlar(pixel.app)).toContain('Tablet');

    // Pixel eve döner: Mac ayrılışı ona aktarır
    hub.arrive(adres.pixel);
    await waitFor(() => adlar(pixel.app).length === 2, 15_000);
    expect(adlar(pixel.app)).toEqual(['MacBook', 'Pixel']);

    // Bildirim kapatılınca kalkar
    tablet.app.dismissLeftBehind();
    expect(tablet.app.getState().leftBehind).toBeUndefined();
  }, 30_000);

  it('bir eşe ulaşıldıysa ve kalanlara şu an hiçbir yol yoksa süre dolmadan bitmeli: ulaşılan eş aktarır (1 Aralık 2026, Windows\'ta ~20 sn)', async () => {
    const { hub, tablet, adres } = await kasa({ beklemeMs: 20_000 });
    hub.leave(adres.pixel);
    await waitFor(() => !tablet.app.getState().devices.some((device) => device.info.name === 'Pixel' && device.nearby));
    const basla = Date.now();

    await tablet.app.resetDevice();

    expect(Date.now() - basla).toBeLessThan(10_000);
    expect(tablet.app.getState().leftBehind).toEqual({ self: 'Tablet', devices: ['Pixel'], someReached: true });
  }, 30_000);

  it('hiçbirine ulaşılamazsa: süre dolunca yine silinmeli, hepsi adlarıyla söylenmeli', async () => {
    const { hub, mac, tablet, adres } = await kasa();
    hub.leave(adres.tablet);
    await waitFor(() => !tablet.app.getState().devices.some((device) => !device.isSelf && device.nearby));
    const basla = Date.now();

    await tablet.app.resetDevice();

    expect(Date.now() - basla).toBeGreaterThanOrEqual(BEKLEME_MS);
    expect(tablet.app.getState().leftBehind).toEqual({ self: 'Tablet', devices: ['MacBook', 'Pixel'], someReached: false });
    expect(kalanlar(tablet.test)).toEqual({ depo: [], sirlar: [] });
    expect(adlar(mac.app)).toContain('Tablet');
  }, 30_000);

  it('kasa silinince Drive izni geri alınmalı ve onaylı tarayıcılar unutulmalı: cihaz başkasına verilebilir (1 Aralık 2026, Windows\'ta kalanlar)', async () => {
    const drive = new MemoryDrive();
    const test = testPlatform({ network: new NetworkHub().join(), drive: drive.join(), platform: 'windows' });
    let tarayicilarUnutuldu = false;
    test.platform.extensionLink = {
      resetClients: async () => {
        tarayicilarUnutuldu = true;
      },
      onApproval: () => undefined,
    };
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Windows');
    await app.connectDrive();
    expect(app.getState().settings.driveSync).toBe(true);
    await expect(test.platform.drive.token()).resolves.toBe('belirtec');

    await app.resetDevice();

    expect(app.getState().phase).toBe('setup');
    await expect(test.platform.drive.token()).rejects.toThrow();
    expect(app.getState().settings.driveSync).toBe(false);
    expect(tarayicilarUnutuldu).toBe(true);
  });

  it('doğrulama reddedilirse hiçbir şey gönderilmemeli ve silinmemeli', async () => {
    const { mac, tablet } = await kasa();
    const giden = tablet.test.storage.items.get('test.giden');
    const liste = tablet.test.storage.items.get('test.cihaz-listesi');
    const bekleme = beklemeyiIzle(tablet.app);

    tablet.test.secrets.deny = true;
    await expect(tablet.app.resetDevice()).rejects.toBeInstanceOf(SecretAccessDeniedError);

    expect(tablet.app.getState()).toMatchObject({ phase: 'unlocked', leaving: false });
    expect(tablet.app.getState().leftBehind).toBeUndefined();
    expect(bekleme).not.toContain(true);
    expect(tablet.test.storage.items.get('test.giden')).toBe(giden);
    expect(tablet.test.storage.items.get('test.cihaz-listesi')).toBe(liste);
    await mac.app.syncNow();
    await waitFor(() => konusmuyor(mac.app));
    expect(adlar(mac.app)).toEqual(['MacBook', 'Pixel', 'Tablet']);
  }, 30_000);

  it('anahtarları kaybolan kasa kendini çıkaramaz: bugünkü gibi kimlik sorulmadan silinmeli, diğer cihazlarda kalmalı', async () => {
    const { mac, tablet } = await kasa();
    tablet.app.lock();
    tablet.test.secrets.failure = new SecretLostError('Anahtar silinmiş.' as MsgId);
    await expect(tablet.app.unlock()).rejects.toBeInstanceOf(SecretLostError);
    const bekleme = beklemeyiIzle(tablet.app);

    await tablet.app.resetDevice();

    expect(tablet.app.getState().phase).toBe('setup');
    expect(tablet.app.getState().leftBehind).toBeUndefined();
    expect(bekleme).not.toContain(true);
    await mac.app.syncNow();
    await waitFor(() => konusmuyor(mac.app));
    expect(adlar(mac.app)).toEqual(['MacBook', 'Pixel', 'Tablet']);
  }, 30_000);

  it('yavaş cevap veren eşler: süre dolunca silinmeli; geç biten alışveriş silinen cihaza hiçbir şey yazmamalı', async () => {
    // Tabletin ağı: her alışveriş bekleme süresinden uzun sürer (cevap yine gelir)
    const yavas = (ag: PeerNetworkService): PeerNetworkService => ({
      ...ag,
      exchange: async (endpoint, envelope) => {
        await new Promise((resolve) => setTimeout(resolve, BEKLEME_MS * 2));
        return ag.exchange(endpoint, envelope);
      },
    });
    const { hub, mac, tablet, adres } = await kasa({ tabletAgi: yavas });
    // Mac'in tablete bırakamadığı bir mektubu var ve kasası kilitli (ayrılışı gelen kutusuna alır, mektubunu verir):
    // tablet alışverişte onu getirip gelen kutusuna koymak ister
    hub.unanswered.add(adres.tablet);
    await mac.app.saveRecord(kayit('Netflix', 'deniz', 's2'));
    await waitFor(() => !mac.app.getState().devices.some((device) => device.info.name === 'Tablet' && device.nearby), 15_000);
    mac.app.lock();

    await tablet.app.resetDevice();
    expect(kalanlar(tablet.test)).toEqual({ depo: [], sirlar: [] });
    expect(tablet.app.getState().leftBehind?.devices).toEqual(['MacBook', 'Pixel']);

    // Yoldaki alışverişler biter (her biri iki bekleme süresi): tabletin silinmiş deposuna bir şey yazılmaz
    await new Promise((resolve) => setTimeout(resolve, BEKLEME_MS * 10));
    expect(kalanlar(tablet.test)).toEqual({ depo: [], sirlar: [] });
    // Ayrılış Mac'in gelen kutusundaydı: kasa açılınca işlenir
    await mac.app.unlock();
    await waitFor(() => adlar(mac.app).length === 2, 15_000);
  }, 30_000);

  it('evden uzakta: ayrılış iCloud kutusuna bırakılınca ulaşılmış sayılmalı; telefon kutusundan öğrenmeli', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const macAgi = hub.join();
    const mac = testPlatform({ network: macAgi, cloud: bulut.join() });
    const telefon = testPlatform({ network: hub.join(), cloud: bulut.join(), platform: 'ios' });
    const a = uygulama(mac.platform, undefined, { leaveWaitMs: BEKLEME_MS * 10 });
    await a.start();
    await a.createVault('MacBook');
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const b = uygulama(telefon.platform);
    await b.start();
    const katilim = b.joinWithCode('iPhone', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => konusmuyor(a) && konusmuyor(b));
    const telefonId = b.getState().self?.deviceId as string;
    await waitFor(() => bulut.count(telefonId) === 0);
    // Mac evden uzakta: telefona yalnız iCloud'dan ulaşır
    hub.leave(macAgi.address);
    await waitFor(() => !a.getState().devices.some((device) => !device.isSelf && device.nearby));
    const basla = Date.now();

    await a.resetDevice();

    expect(Date.now() - basla).toBeLessThan(BEKLEME_MS * 10);
    expect(a.getState().leftBehind).toBeUndefined();
    expect(kalanlar(mac)).toEqual({ depo: [], sirlar: [] });
    // Telefon kutusuna bakar (iCloud bildirimi) ve Mac'i listeden çıkarır
    await waitFor(() => b.getState().devices.length === 1, 15_000);
    expect(b.getState().selfRemoved).toBe(false);
  }, 30_000);
});

describe('VaultApp - ters yön eşleştirme (bilgisayar QR gösterir, telefon okur)', () => {
  async function kodGosterenBilgisayar() {
    const hub = new NetworkHub();
    const telefon = testPlatform({ network: hub.join(), platform: 'ios' });
    const bilgisayar = testPlatform({ network: hub.join(), platform: 'windows' });
    const a = uygulama(telefon.platform);
    await a.start();
    await a.createVault('iPhone');
    await a.saveRecord(kayit('GitHub', 'deniz', 's1'));

    const b = uygulama(bilgisayar.platform);
    await b.start();
    const katilim = b.joinShowingCode('Masaüstü');
    katilim.catch(() => undefined);
    await waitFor(() => b.getState().pairing?.stage === 'showing');
    const gosterilen = b.getState().pairing;
    if (gosterilen?.role !== 'joiner' || gosterilen.stage !== 'showing') throw new Error('QR gösterilmedi');
    return { hub, a, b, telefon, bilgisayar, katilim, qr: gosterilen.qr };
  }

  /** Bilgisayarın ilk gönderdiği ileti (selam) bırakılana kadar tutulur. */
  function selamiTut(network: PeerNetworkService) {
    const exchange = network.exchange.bind(network);
    let birak!: () => void;
    const tutulan = new Promise<void>((resolve) => (birak = resolve));
    const durum = { gonderildi: false, birak };
    vi.spyOn(network, 'exchange').mockImplementation(async (endpoint, message) => {
      if (!durum.gonderildi) {
        durum.gonderildi = true;
        await tutulan;
      }
      return exchange(endpoint, message);
    });
    return durum;
  }

  const telefonKodu = (app: VaultApp) => {
    const pairing = app.getState().pairing;
    return pairing?.role === 'inviter' && pairing.stage === 'scanned' ? pairing.code : undefined;
  };

  it('telefon kodu bilgisayarın selamı gelince göstermeli; kod önce bilgisayarda, sonra telefonda onaylanmalı; onaylanınca kasa bilgisayara gelmeli', async () => {
    const { a, b, bilgisayar, katilim, qr } = await kodGosterenBilgisayar();
    const selam = selamiTut(bilgisayar.platform.network);
    await a.addDeviceFromCode(qr);
    const okutan = a.getState().pairing;
    if (okutan?.role !== 'inviter' || okutan.stage !== 'scanned') throw new Error('Kod okunmadı');
    expect(okutan.joiner.name).toBe('Masaüstü');

    // Bilgisayar telefonu buldu, selamı yolda: iki ekranda da henüz kod yok (inceleme bulgusu H19)
    await waitFor(() => selam.gonderildi);
    expect(a.getState().pairing).toMatchObject({ role: 'inviter', stage: 'scanned' });
    expect(telefonKodu(a)).toBeUndefined();
    expect(b.getState().pairing?.stage).toBe('showing');

    selam.birak();
    await waitFor(() => b.getState().pairing?.stage === 'confirm' && telefonKodu(a) !== undefined);
    const onay = b.getState().pairing;
    if (onay?.role !== 'joiner' || onay.stage !== 'confirm') throw new Error('Onay istenmedi');
    expect(onay.code).toMatch(/^\d{6}$/);
    expect(onay.code).toBe(telefonKodu(a));
    expect(onay.inviter.name).toBe('iPhone');
    // Telefonun onayı bilgisayardan istek gelince istenir
    expect(a.getState().pairing?.stage).toBe('scanned');

    b.confirmPairing(true);
    // Telefon da bilgisayarın adını ve aynı kodu gösterip onay ister (inceleme bulgusu H1)
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    const telefonOnayi = a.getState().pairing;
    if (telefonOnayi?.role !== 'inviter' || telefonOnayi.stage !== 'confirm') throw new Error('Telefon onay istemedi');
    expect(telefonOnayi.joiner.name).toBe('Masaüstü');
    expect(telefonOnayi.code).toBe(onay.code);
    a.confirmPairing(true);
    await katilim;

    expect(b.getState().phase).toBe('unlocked');
    expect(b.getState().pairing?.stage).toBe('done');
    expect(b.getState().records.map((record) => record.kullaniciAdi)).toEqual(['deniz']);
    expect(a.getState().pairing).toMatchObject({ role: 'inviter', stage: 'done', joiner: { name: 'Masaüstü' } });
    await waitFor(() => a.getState().devices.length === 2);
  });

  it('ters yönde de anahtarlar eşleşmede öğrenilmeli: ilk tur karma mühürle ve imzalı gelmeli (3.14)', async () => {
    const { a, b, bilgisayar, katilim, qr } = await kodGosterenBilgisayar();
    const cevaplar = cevaplariKaydet(bilgisayar.platform.network);
    await a.addDeviceFromCode(qr);
    await waitFor(() => b.getState().pairing?.stage === 'confirm' && telefonKodu(a) !== undefined);
    const onay = b.getState().pairing;
    if (onay?.role !== 'joiner' || onay.stage !== 'confirm') throw new Error('Onay istenmedi');
    expect(onay.code).toBe(telefonKodu(a));
    expect(dsaOf(onay.inviter)).toBeDefined();
    b.confirmPairing(true);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    const telefonOnayi = a.getState().pairing;
    if (telefonOnayi?.role !== 'inviter' || telefonOnayi.stage !== 'confirm') throw new Error('Telefon onay istemedi');
    expect(telefonOnayi.code).toBe(onay.code);
    expect(kemOf(telefonOnayi.joiner)).toBeDefined();
    a.confirmPairing(true);
    await katilim;

    // Selamın cevabı ve açmanın alındısı eşleşmenin iletileri; sonrası ilk tur
    const tur = cevaplar.slice(2);
    expect(tur.length).toBeGreaterThanOrEqual(2);
    for (const zarf of tur) {
      expect((zarf.kem as Array<{ alg: string }> | undefined)?.map((kem) => kem.alg)).toEqual([KEM]);
      expect(zarf.sg).toBeDefined();
    }
    expect(b.getState().records.map((record) => record.kullaniciAdi)).toEqual(['deniz']);
  });

  it('kod okunduktan sonra anahtarlar duyurulurken ekrandan çıkılırsa davet açılmamalı', async () => {
    const { a, qr } = await kodGosterenBilgisayar();
    await a.startInvite();
    let birak!: () => void;
    const tutulan = new Promise<void>((resolve) => (birak = resolve));
    let tutuldu = false;
    const hasUnlistedPriorOps = SyncEngine.prototype.hasUnlistedPriorOps;
    vi.spyOn(SyncEngine.prototype, 'hasUnlistedPriorOps').mockImplementation(async function (this: SyncEngine<never, never>, ...args) {
      tutuldu = true;
      await tutulan;
      return hasUnlistedPriorOps.apply(this, args);
    } as typeof hasUnlistedPriorOps);

    const okutma = a.addDeviceFromCode(qr);
    await waitFor(() => tutuldu);
    a.closePairing();
    birak();
    await okutma;

    expect(a.getState().pairing).toBeUndefined();
  });

  it('bilgisayarda reddedilirse kasa gelmemeli, telefon cihazı eklememeli', async () => {
    const { a, b, bilgisayar, katilim, qr } = await kodGosterenBilgisayar();
    await a.addDeviceFromCode(qr);
    await waitFor(() => b.getState().pairing?.stage === 'confirm');

    b.confirmPairing(false);

    await expect(katilim).rejects.toThrow('reddedildi');
    expect(b.getState().phase).toBe('setup');
    expect(b.getState().pairing?.stage).toBe('failed');
    expect(bilgisayar.storage.items.size).toBe(0);
    expect(bilgisayar.secrets.items.size).toBe(0);
    expect(a.getState().devices).toHaveLength(1);
  });

  it('telefonda reddedilirse bilgisayar kasayı almamalı, cihaz eklenmemeli (inceleme bulgusu H1)', async () => {
    const { a, b, bilgisayar, katilim, qr } = await kodGosterenBilgisayar();
    await a.addDeviceFromCode(qr);
    await waitFor(() => b.getState().pairing?.stage === 'confirm');
    b.confirmPairing(true);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');

    a.confirmPairing(false);

    await expect(katilim).rejects.toThrow('onaylamadı');
    expect(b.getState().phase).toBe('setup');
    expect(bilgisayar.storage.items.size).toBe(0);
    expect(bilgisayar.secrets.items.size).toBe(0);
    expect(a.getState().pairing).toMatchObject({ role: 'inviter', stage: 'failed' });
    expect(a.getState().devices).toHaveLength(1);
  });

  it('cihaz ekleme ekranında okutulan kod için kimlik yeniden sorulmamalı; açık davet yokken okutulursa sorulmalı (inceleme bulgusu H1)', async () => {
    const { a, b, telefon, qr } = await kodGosterenBilgisayar();
    const load = vi.spyOn(telefon.secrets, 'load');

    // Açık davet yok: kimlik sorulur, reddedilirse kod okunmamış sayılır
    telefon.secrets.deny = true;
    await expect(a.addDeviceFromCode(qr)).rejects.toBeInstanceOf(SecretAccessDeniedError);
    expect((load.mock.calls[0] as unknown[])[1]).toMatch(/cihaz eklemek/);
    expect(a.getState().pairing).toBeUndefined();

    // Cihaz ekleme ekranı: kimlik davet açılırken bir kez sorulur, ekrandaki okutma için yeniden sorulmaz
    telefon.secrets.deny = false;
    await a.startInvite();
    load.mockClear();
    await a.addDeviceFromCode(qr);
    expect(load).not.toHaveBeenCalled();
    expect(a.getState().pairing).toMatchObject({ role: 'inviter', stage: 'scanned' });
    b.closePairing();
  });

  it('ekrandan çıkılınca QR geçersiz olmalı ve bilgisayara bir şey yazılmamalı', async () => {
    const { b, bilgisayar, katilim } = await kodGosterenBilgisayar();

    b.closePairing();

    await expect(katilim).rejects.toThrow();
    expect(b.getState().pairing).toBeUndefined();
    expect(bilgisayar.storage.items.size).toBe(0);
  });

  it('iki yönün kodu yanlış ekranda okutulursa ne yapılacağı söylenmeli', async () => {
    const { a, b, qr } = await kodGosterenBilgisayar();
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');

    await expect(a.addDeviceFromCode(davet.qr)).rejects.toThrow(/kasası açık bir cihazın kodu/);
    // Yanlış kod okutulunca açık davet bozulmaz
    expect(a.getState().pairing).toMatchObject({ role: 'inviter', stage: 'waiting' });
    const ikinci = uygulama(testPlatform({ network: new NetworkHub().join(), platform: 'android' }).platform);
    await ikinci.start();
    await expect(ikinci.joinWithCode('Pixel', qr)).rejects.toThrow(/yeni bir cihazın kodu/);
    b.closePairing();
  });

  it('QR\'ı gören biri kendi teklifiyle araya girerse telefonda kod çıkmamalı (inceleme bulgusu H19)', async () => {
    const { hub, a, b, katilim, qr } = await kodGosterenBilgisayar();
    // Saldırganın da kasası var, adı telefonunkiyle aynı; QR'ı görüp okutur, teklifi bilgisayara önce ulaşır
    const saldirgan = uygulama(testPlatform({ network: hub.join(), platform: 'ios' }).platform);
    await saldirgan.start();
    await saldirgan.createVault('iPhone');
    await saldirgan.addDeviceFromCode(qr);
    await waitFor(() => b.getState().pairing?.stage === 'confirm');
    const onay = b.getState().pairing;
    if (onay?.role !== 'joiner' || onay.stage !== 'confirm') throw new Error('Onay istenmedi');
    expect(onay.inviter.deviceId).toBe(saldirgan.getState().self?.deviceId);
    expect(onay.inviter.name).toBe('iPhone');

    // Gerçek telefon da okutur ama bilgisayar artık aramıyor: selam ona gelmez, ekranında kod yok
    await a.addDeviceFromCode(qr);
    expect(a.getState().pairing).toMatchObject({ role: 'inviter', stage: 'scanned', joiner: { name: 'Masaüstü' } });
    expect(telefonKodu(a)).toBeUndefined();

    // Kullanıcı telefonda kod göremez, bilgisayarda reddeder: bilgisayar saldırganın kasasına katılmaz
    b.confirmPairing(false);
    await expect(katilim).rejects.toThrow('reddedildi');
    expect(b.getState().phase).toBe('setup');
    expect(telefonKodu(a)).toBeUndefined();
    expect(saldirgan.getState().devices).toHaveLength(1);
  });

  it('telefon selama cevap vermezse bilgisayar kod göstermemeli, hatayı söylemeli', async () => {
    const { a, b, bilgisayar, katilim, qr } = await kodGosterenBilgisayar();
    const asamalar: string[] = [];
    b.subscribe(() => asamalar.push(b.getState().pairing?.stage ?? ''));
    const selam = selamiTut(bilgisayar.platform.network);
    await a.addDeviceFromCode(qr);
    await waitFor(() => selam.gonderildi);

    // Selam yoldayken telefonda ekrandan çıkıldı: davet kapandı, selam cevapsız kalır
    a.closePairing();
    selam.birak();

    await expect(katilim).rejects.toThrow('Diğer cihaza ulaşılamadı.');
    expect(asamalar).not.toContain('confirm');
    expect(b.getState().pairing).toMatchObject({ role: 'joiner', stage: 'failed', message: 'Diğer cihaza ulaşılamadı.' });
    expect(bilgisayar.storage.items.size).toBe(0);
  });

  it('selamın cevabı doğrulanmazsa bilgisayar kod göstermemeli, hatayı söylemeli', async () => {
    const { a, b, bilgisayar, katilim, qr } = await kodGosterenBilgisayar();
    const asamalar: string[] = [];
    b.subscribe(() => asamalar.push(b.getState().pairing?.stage ?? ''));
    // Selam telefona ulaşır ama cevabı yolda bozulur
    const ag = bilgisayar.platform.network;
    const exchange = ag.exchange.bind(ag);
    vi.spyOn(ag, 'exchange').mockImplementationOnce(async (endpoint, message) => {
      const cevap = await exchange(endpoint, message);
      if (!cevap || isPostFrame(cevap)) return cevap;
      const harf = cevap.ct[10] === 'A' ? 'B' : 'A';
      return { ...cevap, ct: cevap.ct.slice(0, 10) + harf + cevap.ct.slice(11) };
    });
    await a.addDeviceFromCode(qr);

    await expect(katilim).rejects.toThrow('Kodu okutan cihaz doğrulanamadı.');
    expect(asamalar).not.toContain('confirm');
    expect(b.getState().pairing).toMatchObject({ role: 'joiner', stage: 'failed' });
    expect(bilgisayar.storage.items.size).toBe(0);
  });
});

describe('VaultApp - cihaz eklerken kimlik ve yeni cihaz bildirimi (inceleme bulgusu H1)', () => {
  async function kasaliMac() {
    const hub = new NetworkHub();
    const mac = testPlatform({ network: hub.join() });
    const a = uygulama(mac.platform);
    await a.start();
    await a.createVault('MacBook');
    return { hub, mac, a };
  }

  /** a (MacBook) davet eder, b (Pixel 8) katılır; a'da onay verilir. */
  async function eslesme() {
    const { hub, mac, a } = await kasaliMac();
    await a.saveRecord(kayit('GitHub', 'deniz', 's1'));
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const b = uygulama(testPlatform({ network: hub.join() }).platform);
    await b.start();
    const katilim = b.joinWithCode('Pixel 8', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => a.getState().devices.length === 2);
    const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
    return { mac, a, b, macId: kimlik(a), pixelId: kimlik(b) };
  }

  it('davet açılmadan kimlik yeniden sorulmalı; reddedilirse kod gösterilmemeli', async () => {
    const { mac, a } = await kasaliMac();
    const load = vi.spyOn(mac.secrets, 'load');

    mac.secrets.deny = true;
    await expect(a.startInvite()).rejects.toBeInstanceOf(SecretAccessDeniedError);
    expect((load.mock.calls[0] as unknown[])[1]).toMatch(/cihaz eklemek/);
    expect(a.getState().pairing).toBeUndefined();

    mac.secrets.deny = false;
    await a.startInvite();
    expect(a.getState().pairing).toMatchObject({ role: 'inviter', stage: 'waiting' });
  });

  it('aynı anda gelen davet çağrıları tek doğrulama penceresi açmalı; doğrulama sürerken ekrandan çıkılırsa davet açılmamalı', async () => {
    const { mac, a } = await kasaliMac();
    const asil = mac.secrets.load.bind(mac.secrets);
    let birak = () => {};
    const load = vi.spyOn(mac.secrets, 'load').mockImplementation(async (key: string, reason: string) => {
      await new Promise<void>((resolve) => (birak = resolve));
      return asil(key, reason);
    });

    // React'in geliştirme kipi efekti iki kez çalıştırır: ilk ekran kapanır, ikincisi açılır
    const ilk = a.startInvite();
    a.closePairing();
    const ikinci = a.startInvite();
    await waitFor(() => load.mock.calls.length === 1);
    birak();
    await Promise.all([ilk, ikinci]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a.getState().pairing).toMatchObject({ role: 'inviter', stage: 'waiting' });

    // Doğrulama sürerken ekrandan çıkıldı: doğrulama sonra geçse de davet açılmaz
    const ucuncu = a.startInvite();
    await waitFor(() => load.mock.calls.length === 2);
    a.closePairing();
    birak();
    await ucuncu;
    expect(a.getState().pairing).toBeUndefined();
  });

  it('davet açılırken ekrandan çıkılırsa ("Değiştir") davet açık kalmamalı, kod beklenmemeli', async () => {
    const { a } = await kasaliMac();
    const coordinator = (a as unknown as { session: { coordinator: SyncCoordinator } }).session.coordinator;
    const davetAcik = () => (coordinator as unknown as { invite?: unknown }).invite !== undefined;
    const asil = coordinator.openInvite.bind(coordinator);
    let birak = () => {};
    let cagrildi = false;
    vi.spyOn(coordinator, 'openInvite').mockImplementation(async (...args) => {
      cagrildi = true;
      await new Promise<void>((resolve) => (birak = resolve));
      return asil(...args);
    });

    const davet = a.startInvite();
    await waitFor(() => cagrildi);
    a.closePairing();
    birak();
    await davet;
    expect(a.getState().pairing).toBeUndefined();
    expect(davetAcik()).toBe(false);
  });

  it('yeni cihaz ekleyen dahil her cihazda "Tamam" denene kadar bildirilmeli; ekleyen ve tarih görünmeli', async () => {
    const once = Date.now();
    const { a, b, macId, pixelId } = await eslesme();

    // Kasası açık cihaza kısa süre erişen biri eklediyse sahibi o cihazda da görsün
    await waitFor(() => a.getState().newDevices.length === 1);
    expect(a.getState().newDevices).toEqual([pixelId]);
    // Yeni cihaz katıldığı andaki listeyi tanır: onda bildirim yok
    expect(b.getState().newDevices).toEqual([]);

    const yeni = a.getState().devices.find((device) => device.info.deviceId === pixelId);
    expect(yeni?.addedBy).toEqual({ deviceId: macId, name: 'MacBook' });
    expect(yeni?.addedAt).toBeGreaterThanOrEqual(once - 1000);
    expect(yeni?.addedAt).toBeLessThanOrEqual(Date.now() + 1000);
    // Kasayı kuranın ekleyeni yok; yeni cihazda kendi ekleyeni görünür
    await waitFor(() => b.getState().devices.length === 2);
    expect(b.getState().devices.find((device) => device.info.deviceId === macId)?.addedBy).toBeUndefined();
    expect(b.getState().devices.find((device) => device.isSelf)?.addedBy?.name).toBe('MacBook');

    await a.acknowledgeNewDevices([pixelId]);
    expect(a.getState().newDevices).toEqual([]);
    // Kilit açılınca da kapalı kalır
    a.lock();
    expect(a.getState().newDevices).toEqual([]);
    await a.unlock();
    expect(a.getState().newDevices).toEqual([]);
  });

  it('tanınan cihazların dosyası yoksa (önceki sürümden güncelleme) bugünkü liste tanınmış sayılmalı', async () => {
    const { mac, a } = await eslesme();
    await waitFor(() => a.getState().newDevices.length === 1);
    a.lock();
    mac.storage.items.delete('test.bilinen-cihazlar');

    await a.unlock();

    expect(a.getState().newDevices).toEqual([]);
    expect(mac.storage.items.has('test.bilinen-cihazlar')).toBe(true);
  });
});

describe('VaultApp - kasa kilitliyken eşitleme (posta)', () => {
  /** Eşleşmiş, ikisi de açık Mac ve telefon. */
  async function eslesmis(telefonSecenekleri: { unsupported?: readonly string[] } = {}) {
    const hub = new NetworkHub();
    const mac = testPlatform({ network: hub.join() });
    const telefon = testPlatform({ network: hub.join() });
    const a = uygulama(mac.platform);
    await a.start();
    await a.createVault('MacBook');
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const b = uygulama(telefon.platform, undefined, telefonSecenekleri);
    await b.start();
    const katilim = b.joinWithCode('iPhone', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => b.getState().devices.some((device) => !device.isSelf && device.nearby));
    await waitFor(() => konusmuyor(a) && konusmuyor(b));
    return { hub, mac, telefon, a, b };
  }

  const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();

  it('Mac kilitlendikten sonra da telefon, Mac\'te kaydedilen parolayı almalı (önce gelen kutusuna, kilit açılınca kasaya)', async () => {
    const { a, b, telefon } = await eslesmis();
    // Telefon kilitli ve ağda değil (ör. evde değil)
    b.lock();
    await b.updateSettings({ autoSync: false });

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    a.lock();
    expect(a.getState().phase).toBe('locked');

    // Telefon ağa döner, kasası hâlâ kilitli: mektup açılmadan gelen kutusuna
    await b.updateSettings({ autoSync: true });
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk'));
    expect(a.getState().phase).toBe('locked');

    await b.unlock();
    expect(siteler(b)).toEqual(['GitHub', 'Slack']);
    expect(telefon.storage.items.has('test.gelen')).toBe(false);
  });

  it('aynı ağda kaydedilen posta istekleri yeniden gönderilince reddedilmeli: kilitli kutu eski mektuplarla dolmamalı (inceleme bulgusu S22)', async () => {
    const { hub, a, b, mac, telefon } = await eslesmis();
    // Mac'in gönderdiği posta istekleri: aynı ağdaki biri kaydeder (içini açamaz)
    const ag = mac.platform.network as PeerNetworkService & { address: string };
    const gonder = ag.exchange.bind(ag);
    const yakalanan: Array<Parameters<typeof gonder>> = [];
    vi.spyOn(ag, 'exchange').mockImplementation(async (endpoint, message) => {
      if (isPostFrame(message)) yakalanan.push([endpoint, structuredClone(message)]);
      return gonder(endpoint, message);
    });
    b.lock();
    // Telefon Mac'e bağlanamaz, Mac telefona bağlanır: mektup Mac'in bırakmasıyla (birak) gelen kutusuna girer
    hub.unanswered.add(ag.address);
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk'));
    hub.unanswered.delete(ag.address);
    await b.unlock();
    expect(siteler(b)).toEqual(['GitHub', 'Slack']);
    expect(telefon.storage.items.has('test.gelen')).toBe(false);
    b.lock();
    expect(yakalanan.length).toBeGreaterThan(0);

    const sonuclar = await Promise.allSettled(yakalanan.map((istek) => gonder(...istek)));

    expect(sonuclar.map((sonuc) => sonuc.status)).toEqual(yakalanan.map(() => 'rejected'));
    expect(telefon.storage.items.has('test.gelen')).toBe(false);
    // Gerçek istekler cevaplanmaya devam eder
    await a.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk'));
  });

  it('gelen kutusu yazılamasa da (yerel kod durmadan yazıyor) kilit açılmalı; birleşen mektuplar sonra kutudan çıkmalı', async () => {
    const { a, b, telefon } = await eslesmis();
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await b.updateSettings({ autoSync: true });
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk'));

    // iPhone'un yerel kodu kutuya durmadan yazıyor: JS'in karşılaştırarak yazması hep geri çevrilir
    const depo: StorageService = telefon.storage;
    depo.replaceItem = async () => false;
    await b.unlock();
    expect(b.getState().phase).toBe('unlocked');
    expect(siteler(b)).toEqual(['GitHub', 'Slack']);
    // Mektup kutuda kaldı: bir sonraki bakışta yeniden açılır (değişiklik zaten kasada, ikinci kez yazılmaz)
    expect(telefon.storage.items.get('test.gelen') ?? '').toContain('epk');

    depo.replaceItem = undefined;
    b.onForeground();
    await waitFor(() => !telefon.storage.items.has('test.gelen'));
    expect(siteler(b)).toEqual(['GitHub', 'Slack']);
  });

  it('imza doğrulayıcısı geçici hata verirse mektup gelen kutusunda kalmalı, sonra açılmalı (inceleme, Kasım 2026)', async () => {
    const { a, b, telefon } = await eslesmis();
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await b.updateSettings({ autoSync: true });
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk'));

    // iPhone'da köprü bir kez hata verir gibi: zarfın imzası doğrulanamıyor (cihaz listesininki doğrulanıyor)
    const asil = crypto.subtle.verify.bind(crypto.subtle);
    const zarfImzasi = (veri: BufferSource) => new TextDecoder().decode(veri as Uint8Array).startsWith('["codeyzer-envelope-v1","sg"');
    const dogrulama = vi.spyOn(crypto.subtle, 'verify').mockImplementation(async (algoritma, anahtar, imza, veri) => {
      if ((algoritma as Algorithm).name === 'ML-DSA-87' && zarfImzasi(veri)) throw new Error('Köprü cevap vermedi.');
      return asil(algoritma, anahtar, imza, veri);
    });
    try {
      await b.unlock();
      expect(b.getState().phase).toBe('unlocked');
      expect(siteler(b)).toEqual(['GitHub']);
      // Geçersiz imza sayılmadı: mektup atılmadı
      expect(telefon.storage.items.get('test.gelen') ?? '').toContain('epk');
    } finally {
      dogrulama.mockRestore();
    }

    b.onForeground();
    await waitFor(() => !telefon.storage.items.has('test.gelen'));
    expect(siteler(b)).toEqual(['GitHub', 'Slack']);
  });

  it('kilitli Mac\'e telefonda yapılan değişiklik bırakılmalı; Mac açılınca kasasına girmeli ve telefon bunu öğrenmeli', async () => {
    const { a, b, mac, telefon } = await eslesmis();
    a.lock();

    await b.saveRecord(kayit('Netflix', 'deniz', 's3', 'netflix.com'));
    expect(b.getState().sync.pendingCount).toBe(1);
    await b.syncNow();
    await waitFor(() => (mac.storage.items.get('test.gelen') ?? '').includes('epk'));
    // Mac henüz açmadı ama değişiklik onun gelen kutusunda: artık sadece telefonda değil
    await waitFor(() => b.getState().sync.pendingCount === 0);
    const netflix = b.getState().records.find((record) => record.metadata.serviceName === 'Netflix');
    const macGorunumu = b.getState().devices.find((device) => !device.isSelf);
    expect(netflix && macGorunumu && peerHas(macGorunumu, netflix)).toBe(true);

    await a.unlock();
    expect(siteler(a)).toEqual(['GitHub', 'Netflix']);
    // Mac'in bir sonraki "getir" isteğinden telefon, değişikliğin ulaştığını öğrenir; mektup giden kutusundan çıkar
    await waitFor(() => !(telefon.storage.items.get('test.giden') ?? '').includes('epk'));
    expect(b.getState().sync.pendingCount).toBe(0);
  });

  it('anahtarları kaybolan Mac: kasanın durduğu cihazlar ve hiçbir yere gitmemiş değişiklik anahtarsız bilinmeli; kilitli ağ onu yine götürmeli', async () => {
    const { a, b, mac, telefon } = await eslesmis();
    // Telefon kilitli ve ağda değil
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    a.lock();

    // Mac'in anahtarı sistemde silindi: kayıtlar artık açılamaz, ama giden kutusundaki mektup telefona mühürlü
    mac.secrets.failure = new SecretLostError('Anahtar silinmiş.' as MsgId);
    await expect(a.unlock()).rejects.toBeInstanceOf(SecretLostError);
    expect(await a.lostVaultInfo()).toEqual({ devices: ['iPhone'], unsent: 1 });

    // Telefon ağa döner: kilitli Mac mektubu yine bırakır, değişiklik artık sadece Mac'te değil
    await b.updateSettings({ autoSync: true });
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk'));
    const bekleyen = () => {
      const giden = JSON.parse(mac.storage.items.get('test.giden') ?? '{"peers":{}}') as { peers: Record<string, Array<{ delivered?: boolean }>> };
      return Object.values(giden.peers).flat().filter((mektup) => !mektup.delivered).length;
    };
    await waitFor(() => bekleyen() === 0);
    expect(await a.lostVaultInfo()).toEqual({ devices: ['iPhone'], unsent: 0 });
  });

  it('ağ sırları da açılamıyorsa (masaüstünde aynı anahtarla şifreli) kasanın başka cihazda olup olmadığı bilinmiyor sayılmalı', async () => {
    const { a, mac } = await eslesmis();
    a.lock();

    // Mac'in anahtar zinciri sıfırlandı: kasa anahtarları da ağ sırları da açılmıyor
    mac.secrets.failure = new SecretLostError('Kasanın anahtarı anahtar zincirinde yok.' as MsgId);
    mac.secrets.backgroundFailure = new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.');
    await expect(a.unlock()).rejects.toBeInstanceOf(SecretLostError);

    const bilgi = await a.lostVaultInfo();
    // "Kasa yalnız bu cihazdaydı" denmemeli: telefonda duruyor olabilir
    expect(bilgi.devices).toBeUndefined();
    expect(bilgi.unsent).toBe(0);

    // Bozuk ya da hiç olmayan ağ sırları da bilinmiyor sayılır (kasa kurulunca yazılırlar)
    mac.secrets.backgroundFailure = undefined;
    mac.secrets.items.set('test.ag-sirlari', 'bozuk');
    expect((await a.lostVaultInfo()).devices).toBeUndefined();
    mac.secrets.items.delete('test.ag-sirlari');
    expect((await a.lostVaultInfo()).devices).toBeUndefined();
  });

  it('hiçbir cihaza ulaşmayan ve hiçbir yere bırakılamayan değişiklik bekliyor sayılmalı', async () => {
    const { a, b } = await eslesmis();
    // Telefon ağda değil; bu platformda iCloud da yok
    b.lock();
    await b.updateSettings({ autoSync: false });

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await a.syncNow();
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(a.getState().sync.pendingCount).toBe(1);
  });

  it('ML-KEM\'i desteklemeyen telefona bugünkü mühürle yazılmalı; telefon desteği alınca mektuplar karma mühürle gitmeli', async () => {
    const { a, b, telefon } = await eslesmis({ unsupported: [KEM] });
    expect(telefon.storage.items.has('test.kem-anahtarlari')).toBe(false);
    // Telefon kilitli ama ağda: Mac'in mektubu telefonun gelen kutusuna bırakılır
    b.lock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await a.syncNow();
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk'));
    // Alanın adı tırnaklarıyla ve listesiyle: üç harf base64 verisinde rastgele de geçer (tam takımda kararsız düşüyordu)
    expect(telefon.storage.items.get('test.gelen')).not.toContain('"kem":[');

    // Telefonun çalışma ortamı ML-KEM'i desteklemeye başladı (ör. sistem güncellemesi): kilit açılınca anahtarını duyurur
    await b.updateSettings({ autoSync: false });
    const yeniTelefon = uygulama(telefon.platform);
    await yeniTelefon.start();
    await yeniTelefon.updateSettings({ autoSync: true });
    await yeniTelefon.unlock();
    expect(siteler(yeniTelefon)).toEqual(['GitHub', 'Slack']);
    await waitFor(() => a.getState().devices.some((device) => !device.isSelf && kemOf(device.info) !== undefined));

    yeniTelefon.lock();
    await a.saveRecord(kayit('Netflix', 'deniz', 's3', 'netflix.com'));
    await a.syncNow();
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('"kem":['));
    await yeniTelefon.unlock();
    expect(siteler(yeniTelefon)).toEqual(['GitHub', 'Netflix', 'Slack']);
  });

  it('ML-DSA: eşleşen cihazlar birbirinin anahtarını bilmeli, mektuplar imzalı gitmeli; desteklemeyen telefonla klasik sürmeli', async () => {
    const { a, b, telefon } = await eslesmis({ unsupported: [DSA] });
    await waitFor(() => b.getState().devices.some((device) => !device.isSelf && dsaOf(device.info) !== undefined));
    expect(dsaOf(a.getState().devices.find((device) => !device.isSelf)?.info)).toBeUndefined();
    // Mac imzalar (telefon doğrulayamaz, yok sayar); telefon imzalamaz, Mac onu klasik doğrular
    b.lock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await a.syncNow();
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('"sg"'));
    await b.unlock();
    await b.saveRecord(kayit('Netflix', 'deniz', 's3', 'netflix.com'));
    await waitFor(() => siteler(a).includes('Netflix'));
    expect(siteler(b)).toEqual(['GitHub', 'Netflix', 'Slack']);

    // Telefonun çalışma ortamı destek kazandı: kilit açılınca anahtarını duyurur, Mac öğrenir
    b.lock();
    await b.updateSettings({ autoSync: false });
    const yeniTelefon = uygulama(telefon.platform);
    await yeniTelefon.start();
    await yeniTelefon.updateSettings({ autoSync: true });
    await yeniTelefon.unlock();
    await waitFor(() => a.getState().devices.some((device) => !device.isSelf && dsaOf(device.info) !== undefined));
    await yeniTelefon.saveRecord(kayit('Spotify', 'deniz', 's4', 'spotify.com'));
    await waitFor(() => siteler(a).includes('Spotify'));
  });

  it('kuantuma dayanıklı eşitleme göstergesi: cihaz başına duyurulardan, bu cihazda çalışma ortamından', async () => {
    const { a, b } = await eslesmis({ unsupported: [KEM, DSA] });
    const durum = (app: VaultApp) => app.getState().devices.map((device) => [device.isSelf, device.quantum]);
    await waitFor(() => b.getState().devices.some((device) => !device.isSelf && device.quantum === 'ready'));

    // Hepsi hazır olan cihazda gösterilecek bir şey yok; desteklemeyen telefon kendi durumunu çalışma ortamından bilir
    expect(durum(a)).toEqual([
      [true, 'ready'],
      [false, 'update-device'],
    ]);
    expect(durum(b)).toEqual([
      [true, 'update-system'],
      [false, 'ready'],
    ]);
  });

  it('yeniden başlatılan uygulama kasa kilitliyken de ağ sırlarıyla mektup vermeli', async () => {
    const { a, b, mac } = await eslesmis();
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    a.lock();
    await a.updateSettings({ autoSync: false });

    // Mac yeniden açıldı (ör. bilgisayar yeniden başladı): kasa kilitli, anahtarlar Touch ID arkasında
    mac.secrets.deny = true;
    const yeniMac = uygulama(mac.platform);
    await yeniMac.updateSettings({ autoSync: true });
    await yeniMac.start();
    expect(yeniMac.getState().phase).toBe('locked');

    await b.updateSettings({ autoSync: true });
    await b.unlock();
    await waitFor(() => siteler(b).includes('Slack'));
    expect(yeniMac.getState().phase).toBe('locked');
  });

  it('ağ sırları doğrulamasız depoda durmalı ama kasa anahtarlarını içermemeli', async () => {
    const { a, mac } = await eslesmis();
    const sirlar = mac.secrets.items.get('test.ag-sirlari') as string;
    const anahtarlar = JSON.parse(mac.secrets.items.get('test.anahtarlar') as string);
    expect(JSON.parse(sirlar).peers).toHaveLength(1);
    expect(sirlar).not.toContain(anahtarlar.localKey);
    expect(sirlar).not.toContain(anahtarlar.identity.ecdhPrivateKey.d);
    expect(sirlar).not.toContain(anahtarlar.identity.signingPrivateKey.d);

    // Kasa kilitliyken (doğrulama reddedilse de) okunabilir
    a.lock();
    mac.secrets.deny = true;
    expect(await mac.platform.secrets.loadBackground('test.ag-sirlari')).toBe(sirlar);
  });

  it('listeden çıkarılan cihaz posta yoluyla da mektup alamamalı', async () => {
    const { a, b, telefon } = await eslesmis();
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await a.removeDevice(b.getState().self?.deviceId as string);
    a.lock();

    await b.updateSettings({ autoSync: true });
    await b.unlock();
    await b.syncNow();
    await waitFor(() => konusmuyor(b));
    expect(siteler(b)).toEqual(['GitHub']);
    expect(telefon.storage.items.has('test.gelen')).toBe(false);
  });

  it('otomatik eşitleme kapalıysa kasa kilitliyken ağ açılmamalı', async () => {
    const { a, b } = await eslesmis();
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    a.lock();
    await a.updateSettings({ autoSync: false });

    await b.updateSettings({ autoSync: true });
    await b.unlock();
    await b.syncNow();
    await waitFor(() => konusmuyor(b));
    expect(siteler(b)).toEqual(['GitHub']);
  });
});

describe('VaultApp - iCloud posta kutusu (evden uzakta)', () => {
  /** Aynı iCloud hesabındaki eşleşmiş Mac ve telefon; eşleşme için aynı ağdalar. Saat ve tur aralığı testten verilebilir. */
  async function eslesmis(zaman: { now?: () => number; tickMs?: number } = {}) {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const mac = testPlatform({ network: hub.join(), cloud: bulut.join() });
    const telefon = testPlatform({ network: hub.join(), cloud: bulut.join() });
    const a = uygulama(mac.platform, zaman.now, { tickMs: zaman.tickMs });
    await a.start();
    await a.createVault('MacBook');
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const b = uygulama(telefon.platform, zaman.now, { tickMs: zaman.tickMs });
    await b.start();
    const katilim = b.joinWithCode('iPhone', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => konusmuyor(a) && konusmuyor(b));
    // Eşleşmenin kendi mektupları kutudan alınsın
    await waitFor(() => bulut.count(b.getState().self?.deviceId as string) === 0 && bulut.count(a.getState().self?.deviceId as string) === 0);
    return { hub, bulut, mac, telefon, a, b, telefonId: b.getState().self?.deviceId as string };
  }

  const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();

  /**
   * Evden uzakta: iki cihazda otomatik eşitleme kapanır, yerel ağdan mektup gitmez. Eşleşmeden sonra cihazlar birbirini ağda
   * ancak şimdi bulmuş olabilir; otomatik eşitleme açıkken başlayan tur kapatınca da biter. Beklenmezse o tur testin birazdan
   * yazacağı mektubu yerel ağdan taşır (iCloud'dan gitmez, durum mektubu yazılmaz). Tur bitince yenisi başlamaz.
   */
  async function evdenUzakta(a: VaultApp, b: VaultApp) {
    await a.updateSettings({ autoSync: false });
    await b.updateSettings({ autoSync: false });
    await waitFor(() => konusmuyor(a) && konusmuyor(b));
  }

  it('iCloud kutusuna boşta seyrek bakılmalı: etkinlikten sonraki bir saatte 2, sonra 10 dakikada bir; kullanıcının dokunuşu yeniden sıklaştırmalı (inceleme bulgusu S31)', async () => {
    let now = Date.now();
    const { bulut, a, b } = await eslesmis({ now: () => now, tickMs: 50 });
    // Otomatik kilit kapalı: saat saatlerce ilerlerken kasa açık kalsın; kullanıcı dokunmuyor, yerel ağ kapalı
    await a.updateSettings({ autoLockMinutes: 0, autoSync: false });
    await b.updateSettings({ autoLockMinutes: 0, autoSync: false });
    // Yalnız aralıkla bakış sayılır: bildirimle gelen bakış (telefonun durum mektubu) sayımı bozardı
    bulut.notify = false;
    const macId = a.getState().self?.deviceId as string;
    const ilerle = async (ms: number) => {
      now += ms;
      await new Promise((resolve) => setTimeout(resolve, 250));
    };
    const bakis = () => bulut.fetches.get(macId) ?? 0;
    const bakarMi = async (ms: number) => {
      const once = bakis();
      await ilerle(ms);
      return bakis() > once;
    };

    // Eşleşmenin son mektupları (telefonun anahtar duyurusu, Mac'in durum mektubu) bildirimsiz aralıkla gidip gelir; mektubu
    // alınan gönderen iki dakika yarım dakikada bir bakar (E12). Bunların bitmesi beklenir
    for (let adim = 0; adim < 5; adim++) await ilerle(3 * 60_000);

    // Etkinlikten (eşleşme) sonraki bir saat: 2 dakikada bir
    expect(await bakarMi(60_000)).toBe(false);
    expect(await bakarMi(60_000)).toBe(true);
    // Bir saattir boşta: 10 dakikada bir (önceden 7/24 2 dakikada bir)
    await ilerle(60 * 60_000);
    expect(await bakarMi(5 * 60_000)).toBe(false);
    expect(await bakarMi(5 * 60_000)).toBe(true);
    // Kullanıcı dokundu: yeniden 2 dakikada bir
    a.touch();
    expect(await bakarMi(60_000)).toBe(false);
    expect(await bakarMi(60_000)).toBe(true);
  }, 20_000);

  it('telefon başka ağdayken ve Mac kilitliyken Mac\'te kaydedilen parola iCloud üzerinden gelmeli', async () => {
    const { bulut, a, b, telefonId } = await eslesmis();
    b.lock();
    await b.updateSettings({ autoSync: false });

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0);
    // Mac kilitlendi ve ağdan çıktı: telefon artık sadece iCloud'a ulaşabilir
    a.lock();
    await a.updateSettings({ autoSync: false });

    await b.unlock();
    // Telefon mektubu önce işler, sonra kutusundan siler: kayıt silinmeden önce görünür
    await waitFor(() => siteler(b).includes('Slack') && bulut.count(telefonId) === 0);
    expect(siteler(b)).toEqual(['GitHub', 'Slack']);
  });

  it('kilitli telefon iCloud mektubunu açmadan gelen kutusuna almalı; kasa açılınca işlemeli', async () => {
    const { hub, bulut, telefon, a, b, telefonId } = await eslesmis();
    // Evden uzakta: mektup yalnız iCloud'dan gidebilir. Önceden ağ açıktı, telefonun otomatik eşitlemesi açılınca yerel ağda
    // Mac'ten almadan önce iCloud'a bakması 1,5 sn'lik beklemeye dayanıyordu (beklemeden gidince sıra karışıyordu)
    hub.connected = false;
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0);
    a.lock();
    await a.updateSettings({ autoSync: false });

    await b.updateSettings({ autoSync: true });
    // Mektup önce gelen kutusuna yazılır, sonra buluttan silinir
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk') && bulut.count(telefonId) === 0);
    expect(b.getState().phase).toBe('locked');

    await b.unlock();
    expect(siteler(b)).toEqual(['GitHub', 'Slack']);
  });

  it('eş aynı ağdayken mektup iCloud\'a bırakılmamalı (yerel ağdan gider)', async () => {
    const { bulut, a, b, telefonId } = await eslesmis();
    await waitFor(() => a.getState().devices.some((device) => !device.isSelf && device.nearby));
    const onceki = bulut.sent.get(telefonId) ?? 0;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(b).includes('Slack'));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(bulut.sent.get(telefonId) ?? 0).toBe(onceki);
  });

  it('iCloud bildirimiyle hemen gelmeli; işleyen cihaz ulaştığını göndericiye bildirmeli (bekleyen kalmamalı)', async () => {
    const { mac, a, b } = await eslesmis();
    // Yerel ağda kimse eşitleme başlatmasın: yalnızca iCloud yolu
    await evdenUzakta(a, b);

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    expect(a.getState().sync.pendingCount).toBeGreaterThan(0);
    // Kutuya 2 dakikada bir bakılır; bildirim olmasa bu süre içinde gelmezdi
    await waitFor(() => siteler(b).includes('Slack'));
    // Telefonun durum mektubundan Mac değişikliğin ulaştığını öğrenir; mektup giden kutusundan çıkar
    const slack = a.getState().records.find((record) => record.metadata.serviceName === 'Slack');
    await waitFor(() => {
      const through = a.getState().devices.find((device) => !device.isSelf)?.through;
      return !!slack && !!through && HybridLogicalClock.compare(through, slack.hlc) >= 0;
    });
    await waitFor(() => !(mac.storage.items.get('test.giden') ?? '').includes('epk'));
    expect(a.getState().sync.pendingCount).toBe(0);
  });

  it('iCloud\'a bırakılan değişiklik, alıcı kapalıyken de bekleyen sayılmamalı', async () => {
    const { bulut, mac, a, b, telefonId } = await eslesmis();
    // Telefon iCloud kutusundan okuyor (Z4): kanıtsız kutudaki değişiklik bekleyen sayılırdı
    await kutudanOkudu(a);
    // Eşleşmede cevap veren taraftı: telefonun kasayı aldığını kendi turundan öğrenir
    await waitFor(() => a.getState().devices.some((device) => !device.isSelf && device.nearby));
    await a.syncNow();
    await waitFor(() => a.getState().sync.pendingCount === 0);
    await a.updateSettings({ autoSync: false });
    b.lock();
    await b.updateSettings({ autoSync: false });

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    expect(a.getState().sync.pendingCount).toBe(1);
    await waitFor(() => bulut.count(telefonId) > 0);
    await waitFor(() => a.getState().sync.pendingCount === 0);
    // Telefon almadı: mektup giden kutusunda durur (ulaştığı bilinmiyor), kayıt iCloud'da bekliyor
    expect(mac.storage.items.get('test.giden') ?? '').toContain('epk');
    const slack = a.getState().records.find((record) => record.metadata.serviceName === 'Slack');
    const telefonGorunumu = a.getState().devices.find((device) => !device.isSelf);
    if (!slack || !telefonGorunumu) throw new Error('Kayıt ya da cihaz yok');
    expect(peerHas(telefonGorunumu, slack)).toBe(false);
    expect(waitsInCloud(telefonGorunumu, slack)).toBe('icloud');
  });

  it('iCloud\'dan gelen kayıt yazan cihazda sayılmalı; iki tarafta da son eşitlemenin yolu iCloud görünmeli', async () => {
    const { a, b } = await eslesmis();
    await evdenUzakta(a, b);

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(b).includes('Slack'));
    const macGorunumu = b.getState().devices.find((device) => !device.isSelf);
    const slack = b.getState().records.find((record) => record.metadata.serviceName === 'Slack');
    if (!slack || !macGorunumu) throw new Error('Kayıt ya da cihaz yok');
    expect(macGorunumu.via).toBe('icloud');
    // Telefon Mac'in neye kadar aldığını bilmese de kayıt Mac'ten geldi: "henüz sadece bu cihazda" değil
    expect(peerHas(macGorunumu, slack)).toBe(true);
    // Mac de telefonun durum mektubundan iCloud yoluyla haber alır
    await waitFor(() => a.getState().devices.find((device) => !device.isSelf)?.via === 'icloud');
  });

  it('ağdan haber vermeden çıkan Mac\'e ulaştı bilgisi iCloud\'dan gitmeli (telefonun kısa yoklaması düşünce)', async () => {
    const { hub, telefon, a, b } = await eslesmis();
    // Telefonun eşleşmeden kalan değişikliği aynı ağdan gitsin (bekleyen zamanlayıcı da dolsun): telefon Mac'i yakında
    // saymaya devam eder. Sonra ağ kesilir: ilan geri çekilmedi, kimse haber almadı (Wi-Fi kapandı).
    await new Promise((resolve) => setTimeout(resolve, 1_600));
    await b.syncNow();
    await waitFor(() => !(telefon.storage.items.get('test.giden') ?? '').includes('epk'));
    await waitFor(() => b.getState().devices.some((device) => !device.isSelf && device.nearby) && konusmuyor(b));
    hub.connected = false;

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(b).includes('Slack'));
    // Telefon önce aynı ağdan haber vermeyi dener; ulaşamayınca durum mektubu iCloud'dan gider ve Mac değişikliğin
    // ulaştığını öğrenir (neye kadar ulaştığını yalnız durum mektubu ya da yerel ağdaki tur söyler)
    const slack = a.getState().records.find((record) => record.metadata.serviceName === 'Slack');
    if (!slack) throw new Error('Kayıt yok');
    await waitFor(() => {
      const through = a.getState().devices.find((device) => !device.isSelf)?.through;
      return !!through && HybridLogicalClock.compare(through, slack.hlc) >= 0;
    });
  }, 15_000);

  it('kilitli telefon iCloud mektubunu kutusundan alınca Mac bunu öğrenmeli (telefon durum mektubu gönderemese de)', async () => {
    const { hub, bulut, telefon, a, b, telefonId } = await eslesmis();
    // Telefon evden çıktı: yerel ağ yok, sadece iCloud. Kasası kilitli ama uygulama iCloud'a bakıyor.
    hub.connected = false;
    b.lock();
    // Mac'e bildirim gelmez: eşleşmenin yoldaki son mektubu (telefonun duyurusu) Mac'i kutulara erken baktırırsa Mac mektubun
    // alındığını adım 'icloud' görünmeden öğreniyordu (test arada bir takılıyordu); Mac yalnız aralıkla ya da öne gelince bakar
    bulut.muted.add(a.getState().self?.deviceId as string);

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => (telefon.storage.items.get('test.gelen') ?? '').includes('epk'));
    await waitFor(() => bulut.count(telefonId) === 0);
    const slack = a.getState().records.find((record) => record.metadata.serviceName === 'Slack');
    const telefonGorunumu = () => a.getState().devices.find((device) => !device.isSelf);
    if (!slack || !telefonGorunumu()) throw new Error('Kayıt ya da cihaz yok');
    // Mac henüz bakmadı (30 sn'de bir bakar). Mac bıraktığını mektup alındıktan sonra da yazabilir (yük altında telefon
    // daha hızlı): görünüm yenilenene kadar beklenir
    await waitFor(() => waitsInCloud(telefonGorunumu() as DeviceView, slack) === 'icloud');

    a.onForeground();
    // Alınan mektup doğrudan bilgide gelen kutusunda sayılır ("sadece bu cihazda" kalkar); kart ve kaydın satırı onu ulaştığı
    // bilinmeyen sayar: telefonun kilitli olduğu bilinmez (POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli › Bulut kutusundan alınan)
    await waitFor(() => peerHas(telefonGorunumu() as DeviceView, slack, true));
    expect(waitsInCloud(telefonGorunumu() as DeviceView, slack)).toBeUndefined();
    expect(reachOf(telefonGorunumu() as DeviceView, slack)).toBe('elsewhere');
  });

  it('ilanını geri çeken telefon (uygulama arka planda) yakında sayılmamalı; Mac ona bağlanmayı beklemeden iCloud\'a bırakmalı', async () => {
    const { hub, bulut, a, b, telefonId } = await eslesmis();
    // Mac telefonu bulmuş ve ilk eşitlemesini bitirmiş olsun
    await waitFor(() => a.getState().devices.some((device) => !device.isSelf && device.nearby) && konusmuyor(a));
    // Bağlanmaya çalışsaydı bu deneme testin süresini aşardı
    hub.unreachableDelayMs = 10_000;
    b.lock();
    await b.updateSettings({ autoSync: false });
    await waitFor(() => a.getState().devices.some((device) => !device.isSelf && !device.nearby));

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0);
    expect(konusmuyor(a)).toBe(true);
  });

  it('yakında sanılan telefona yerel ağdan ulaşılamazsa mektup bir dakika beklemeden iCloud\'a bırakılmalı', async () => {
    const { hub, bulut, a, b, telefonId } = await eslesmis();
    await waitFor(() => a.getState().devices.some((device) => !device.isSelf && device.nearby));
    // Telefonun Wi-Fi'ı kapandı: ilanını geri çekemedi, Mac'te hâlâ duruyor; bağlanma denemesi zaman aşımıyla düşer
    hub.goodbye = false;
    hub.unreachableDelayMs = 1000;
    b.lock();
    await b.updateSettings({ autoSync: false });

    // Yerel ağ denemesi düşünce hemen (bir sonraki 30 sn'lik turu beklemeden) iCloud'a bırakılır
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0, 8000);
  }, 15_000);

  it('iCloud bildirimi gelmese de uygulama öne gelince kutuya hemen bakılmalı', async () => {
    const { bulut, a, b, telefonId } = await eslesmis();
    await evdenUzakta(a, b);
    // iOS sessiz bildirimleri kısabilir
    bulut.notify = false;

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0);
    await new Promise((resolve) => setTimeout(resolve, 300));
    // Kutuya 2 dakikada bir bakılır: kendiliğinden gelmedi
    expect(siteler(b)).not.toContain('Slack');

    b.onForeground();
    await waitFor(() => siteler(b).includes('Slack'));
    // Mektuplar işlendikten sonra kutudan silinir (kayıt ekranda ondan önce görünebilir): iki dakikalık bakışı beklemeden
    await waitFor(() => bulut.count(telefonId) === 0, 2_000);
  });

  it('arka planda gelen kutusuna giren mektup, uygulama öne gelince hemen işlenmeli', async () => {
    const { bulut, telefon, a, b, telefonId } = await eslesmis();
    await evdenUzakta(a, b);
    bulut.notify = false;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0);
    // Bildirimi iPhone'un yerel kodu aldı (IcloudInbox): mektuplar gelen kutusunda, iCloud'dan silindi
    const letters = Array.from(bulut.boxes.get(telefonId)?.values() ?? []);
    telefon.storage.items.set(
      'test.gelen',
      JSON.stringify({ v: 1, letters: letters.map((letter) => ({ envelope: letter.envelope, from: letter.from, receivedAt: Date.now() })) })
    );
    bulut.boxes.get(telefonId)?.clear();

    b.onForeground();
    await waitFor(() => siteler(b).includes('Slack'));
    expect(telefon.storage.items.has('test.gelen')).toBe(false);
  });

  it('kutudan silinen mektup yalnız ipucu: alıcı bildiğini söylemezse yeniden bırakılmalı (inceleme bulgusu H7)', async () => {
    let now = Date.now();
    const { bulut, a, b, telefonId } = await eslesmis({ now: () => now, tickMs: 50 });
    await evdenUzakta(a, b);
    // Telefon kutusuna bakmıyor (bildirim gelmiyor, kasası kilitli): mektup kutuda bekler
    bulut.muted.add(telefonId);
    b.lock();
    const ilerle = async (ms: number) => {
      now += ms;
      a.touch();
      await new Promise((resolve) => setTimeout(resolve, 300));
    };
    const telefonda = (site: string) => {
      const telefon = a.getState().devices.find((device) => !device.isSelf);
      const kayit = a.getState().records.find((record) => record.metadata.serviceName === site);
      // Bulut kutusundan kaybolan mektup alındı sayılır, işlendiği bilinmez (InTransit.taken; gelen kutusu değil)
      return Boolean(telefon && kayit && telefon.waiting.taken?.[kayit.id]);
    };

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0);
    // Bulut hesabına giren biri mektubu siler: gönderen onu alıcıda sayar (ipucu), yeniden yüklemez
    bulut.boxes.get(telefonId)?.clear();
    await ilerle(60_000);
    await waitFor(() => telefonda('Slack'));
    await ilerle(60_000);
    expect(bulut.count(telefonId)).toBe(0);

    // Alıcı on iki saattir bildiğini söylemedi: mektup yeniden bırakılır
    await ilerle(RETRY_TAKEN_MS);
    await waitFor(() => bulut.count(telefonId) > 0);
  });

  it('kilitli alıcının gelen kutusu doluysa bulut mektubu kutuda kalmalı, kasa açılınca gelmeli (inceleme bulgusu H7)', async () => {
    const { bulut, a, b, telefon, telefonId } = await eslesmis();
    // Evden uzakta: yalnız iCloud (aynı ağda Mac önce oradan bırakmayı dener, dolu kutu almaz, mektup Mac'te kalır)
    await evdenUzakta(a, b);
    b.lock();
    // Kutu sahte zarflarla dolu (bulut hesabına giren biri doldurdu)
    const sahte = Array.from({ length: 500 }, (_, i) => ({ envelope: { v: 1, epk: `sahte-${i}`, sid: 'x', ct: 'y' }, from: 'sahte', receivedAt: 1 }));
    telefon.storage.items.set('test.gelen', JSON.stringify({ v: 1, letters: sahte }));

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0);
    // Kilitli telefon bildirimle kutusuna bakar (otomatik eşitleme açık)
    await waitFor(() => (bulut.fetches.get(telefonId) ?? 0) > 0);
    await new Promise((resolve) => setTimeout(resolve, 500));
    // Gerçek mektup gelen kutusuna sığmadı: atılmadı, bulutta bekliyor
    expect(bulut.count(telefonId)).toBeGreaterThan(0);

    // Kasa açılınca sahte zarflar açılamaz, düşer; mektup buluttan gelir
    await b.unlock();
    await waitFor(() => b.getState().records.some((record) => record.metadata.serviceName === 'Slack'), 10_000);
  }, 30_000);

  it("iCloud bildirimi gelmeyen gönderen, kasası açık alıcının işlediğini yarım dakikada 'eşitlendi' görmeli; kilitli alıcıda 'ulaştığı bilinmiyor' kalmalı (inceleme bulgusu E12)", async () => {
    let now = Date.now();
    const { bulut, a, b, telefonId } = await eslesmis({ now: () => now, tickMs: 50 });
    const macId = a.getState().self?.deviceId as string;
    // Evden uzakta: yerel ağdan eşitleme yok; iPhone'a iCloud bildirimi gelmiyor (iOS sessiz bildirimleri kısıyor), Mac'e geliyor
    await evdenUzakta(a, b);
    bulut.muted.add(telefonId);
    const ilerle = async (ms: number) => {
      now += ms;
      // Kullanıcı etkin: otomatik kilit süresi dolmasın
      a.touch();
      b.touch();
      await new Promise((resolve) => setTimeout(resolve, 300));
    };
    const durum = (site: string) => {
      const mac = b.getState().devices.find((device) => !device.isSelf);
      const kayit = b.getState().records.find((record) => record.metadata.serviceName === site);
      return mac && kayit && reachOf(mac, kayit);
    };
    const bakis = () => bulut.fetches.get(telefonId) ?? 0;

    // Kasası açık Mac mektubu bildirimle hemen alır, işler ve iPhone'un kutusuna durum mektubu bırakır
    await b.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(a).includes('Slack'));
    await waitFor(() => bulut.count(telefonId) > 0);
    // Yarım dakika sonra iPhone mektubunun alındığını görür ve aynı turda kendi kutusuna bakar: "eşitlendi". Önceden
    // kutuya iki dakikada bir bakılıyordu, arada "kasası açılınca işlenecek" yazıyordu
    await ilerle(30_000);
    await waitFor(() => durum('Slack') === 'reached');
    expect(bulut.count(telefonId)).toBe(0);

    // Kilitli Mac: mektup kutusundan alınır (kilitliyken gelen kutusuna) ama durum mektubu gelmez. Gönderen yalnız kutudan
    // kalktığını bilir: "kasası açılınca güncellenecek" değil, ulaştığı bilinmiyor (26 Aralık 2026; POSTA_VE_BULUT.md 3.8)
    a.lock();
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => bulut.count(macId) > 0);
    bulut.boxes.get(macId)?.clear();
    await ilerle(30_000);
    await waitFor(() => durum('Figma') === 'elsewhere');
    // İki dakika boyunca kendi kutusuna yarım dakikada bir bakılır; durum mektubu gelmediği için gösterge doğru kalır
    for (let i = 0; i < 3; i++) {
      const once = bakis();
      await ilerle(30_000);
      await waitFor(() => bakis() > once);
      expect(durum('Figma')).toBe('elsewhere');
    }
    // İki dakika doldu: yedek aralığa (iki dakika) dönülür
    const sonra = bakis();
    await ilerle(30_000);
    expect(bakis()).toBe(sonra);
    await ilerle(90_000);
    await waitFor(() => bakis() > sonra);
    expect(durum('Figma')).toBe('elsewhere');
  }, 30_000);

  it('kutusuna bakmayan cihaza bırakılan mektubun alınıp alınmadığına zamanla seyrek bakılmalı: bir günden sonra saatte bir (inceleme bulgusu E7)', async () => {
    let now = Date.now();
    const { bulut, a, b, telefonId } = await eslesmis({ now: () => now, tickMs: 50 });
    await a.updateSettings({ autoLockMinutes: 0, autoSync: false });
    // Telefon ağdan çıktı ve kilitli: kutusuna hiç bakmıyor
    await b.updateSettings({ autoSync: false });
    b.lock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => bulut.count(telefonId) > 0);
    const ilerle = async (ms: number) => {
      now += ms;
      await new Promise((resolve) => setTimeout(resolve, 250));
    };
    const soru = () => bulut.remainingCalls.get(telefonId) ?? 0;
    const sorarMi = async (ms: number) => {
      const once = soru();
      await ilerle(ms);
      return soru() > once;
    };

    // Yeni mektup: yarım dakikada bir
    expect(await sorarMi(30_000)).toBe(true);
    // Bir saati geçince 15 dakikada bir
    await ilerle(2 * 60 * 60_000);
    expect(await sorarMi(10 * 60_000)).toBe(false);
    expect(await sorarMi(5 * 60_000)).toBe(true);
    // Bir günü geçince saatte bir (önceden süresiz 5 dakikada bir)
    await ilerle(24 * 60 * 60_000);
    expect(await sorarMi(30 * 60_000)).toBe(false);
    expect(await sorarMi(31 * 60_000)).toBe(true);
    expect(bulut.count(telefonId)).toBeGreaterThan(0);
  }, 30_000);

  it('iCloud ayarı kapalıysa iCloud\'a mektup bırakılmamalı; iCloud kullanılamazken bekleyip sonra bırakılmalı', async () => {
    const { bulut, a, b, telefonId } = await eslesmis();
    // Telefon ağda değil: mektuplar yerel ağdan gitmez, giden kutusunda bekler
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.updateSettings({ icloudSync: false });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(bulut.count(telefonId)).toBe(0);
    // Cihaz kartı yolu açacak ayarı söyler: iki Apple cihazı arasında bu cihazda iCloud
    const telefonKarti = () => a.getState().devices.find((device) => !device.isSelf);
    expect(telefonKarti()).toMatchObject({ cloudRoute: undefined, cloudFix: 'icloud' });
    expect(telefonKarti()?.behind.missing).toBeGreaterThan(0);

    bulut.available = false;
    await a.updateSettings({ icloudSync: true });
    await a.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(bulut.count(telefonId)).toBe(0);
    expect(telefonKarti()).toMatchObject({ cloudRoute: 'icloud', cloudFix: undefined });

    // Kapalıyken ve iCloud yokken yazılan mektuplar da bekliyordu: hepsi bırakılır
    bulut.available = true;
    await a.saveRecord(kayit('Notion', 'deniz', 's4', 'notion.so'));
    // (eşleşmenin cihaz listesi mektubu da bekliyorsa o da gider)
    await waitFor(() => bulut.count(telefonId) >= 3);
  }, 15_000);

  it('giden mektuplar okunabilmeli: hangi kaydın hangi hali, nerede bekliyor; zarf açılmaz, gizli alan yok (POSTA_VE_BULUT.md 3.8)', async () => {
    const { bulut, a, b, telefonId } = await eslesmis();
    // Telefon ağda değil, Mac'te iCloud kapalı: mektuplar giden kutusunda bekler
    b.lock();
    await b.updateSettings({ autoSync: false });
    await a.updateSettings({ icloudSync: false });
    const macId = a.getState().self?.deviceId as string;
    const telefon = () => a.getState().devices.find((device) => !device.isSelf);
    const damga = (id: string) => a.getState().records.find((record) => record.id === id)?.hlc;
    const github = a.getState().records.find((record) => record.metadata.serviceName === 'GitHub')?.id as string;
    const surumler = async (id: string) =>
      (await a.lettersTo(telefonId)).flatMap((mektup) => mektup.records.filter((record) => record.id === id).map((record) => record.version));

    const slack = await a.saveRecord(kayit('Slack', 'deniz-is', 'gizli-1', 'slack.com'));
    await waitFor(() => telefon()?.waiting.outbox[slack] === damga(slack));
    let mektuplar = await a.lettersTo(telefonId);
    expect(mektuplar[0]).toMatchObject({ where: 'here', records: [{ id: slack, version: 'current', writer: macId }] });
    expect(mektuplar[0].records[0].at).toBeGreaterThan(0);
    expect(telefon()?.waiting.letters).toBe(mektuplar.length);

    // Kayıt yine değişti: önceki mektup onun eski halini taşır (o hal bu cihazda yok), yenisi bugünkünü; silme işaretinin adı yok
    await a.saveRecord({ data: { parola: 'gizli-2' } }, slack);
    await waitFor(() => telefon()?.waiting.outbox[slack] === damga(slack));
    await a.deleteRecord(github);
    await waitFor(() => telefon()?.waiting.outbox[github] !== undefined);
    expect(await surumler(slack)).toEqual(['current', 'older']);
    expect(await surumler(github)).toEqual(['deleted']);

    // Mektubun adı da cihaz listesi işlemi de okunur: cihaz yeni adını duyurur
    await a.renameDevice('MacBook Pro');
    await waitFor(() => (telefon()?.waiting.letters ?? 0) > mektuplar.length + 2);
    mektuplar = await a.lettersTo(telefonId);
    expect(mektuplar[0].devices).toEqual([{ kind: 'add', deviceId: macId, name: 'MacBook Pro', own: true }]);

    // Zarf verilmez, gizli alan yok
    const metin = JSON.stringify(mektuplar);
    expect(metin).not.toMatch(/gizli-|deniz-is|"envelope"|"ct"/);

    // iCloud açılınca mektuplar telefonun bulut kutusuna bırakılır; telefon kutusuna bakmıyor, orada bekler
    bulut.muted.add(telefonId);
    await a.updateSettings({ icloudSync: true });
    await waitFor(() => bulut.count(telefonId) >= mektuplar.length);
    let yerler: string[] = [];
    for (let deneme = 0; deneme < 100; deneme++) {
      yerler = (await a.lettersTo(telefonId)).map((mektup) => mektup.where);
      if (yerler.length > 0 && yerler.every((yer) => yer === 'icloud')) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(yerler).toEqual(mektuplar.map(() => 'icloud'));

    // Kilitli eşin mektupları yok; başka bir cihaz kimliği boş liste
    expect(await a.lettersTo('yok')).toEqual([]);
  }, 15_000);

  it('iCloud depolama alanı doluyken bırakılamayan mektup bildirilmeli (Ayarlar › İzinler); yer açılınca bırakılıp uyarı kalkmalı', async () => {
    const { bulut, a, b, telefonId } = await eslesmis();
    await kutudanOkudu(a);
    // Eşleşmede cevap veren taraftı: telefonun kasayı aldığını kendi turundan öğrenir
    await waitFor(() => a.getState().devices.some((device) => !device.isSelf && device.nearby));
    await a.syncNow();
    await waitFor(() => a.getState().sync.pendingCount === 0);
    await a.updateSettings({ autoSync: false });
    b.lock();
    await b.updateSettings({ autoSync: false });
    bulut.full = true;

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => a.getState().cloudIssues.icloud === 'full' && a.getState().sync.pendingCount === 1);
    expect(bulut.count(telefonId)).toBe(0);

    bulut.full = false;
    await a.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    // Bekleyen sayısı mektup bırakıldıktan sonra yeniden hesaplanır
    await waitFor(() => a.getState().cloudIssues.icloud === undefined && bulut.count(telefonId) >= 2 && a.getState().sync.pendingCount === 0);
  }, 15_000);

  it('iCloud doluyken de kendi kutusundaki mektuplar alınmalı: bırakamamak okumayı durdurmamalı (inceleme bulgusu S2)', async () => {
    const { bulut, a, b } = await eslesmis();
    await evdenUzakta(a, b);
    // Evden uzaktaki iPhone'un değişikliği Mac'in kutusunda (Mac'e bildirim gelmedi)
    const macId = a.getState().self?.deviceId as string;
    bulut.muted.add(macId);
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => bulut.count(macId) > 0);

    // Sonra iCloud doldu: Mac'in iPhone'a mektubu bırakılamıyor
    bulut.full = true;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => a.getState().cloudIssues.icloud === 'full');
    bulut.muted.delete(macId);
    await a.updateSettings({ icloudSync: true });

    // Mektup önce işlenir, sonra kutudan silinir
    await waitFor(() => siteler(a).includes('Figma') && bulut.count(macId) === 0);
    // Slack hâlâ bırakılamadı: uyarı durur
    expect(a.getState().cloudIssues.icloud).toBe('full');
  }, 15_000);

  it('kasa kilitliyken öne gelince de bulut kutusuna bakılmalı: mektup gelen kutusuna alınır (inceleme bulgusu S3)', async () => {
    const { hub, bulut, a, b } = await eslesmis();
    const macId = a.getState().self?.deviceId as string;
    // Mac'e bildirim gelmiyor, aynı ağda da değiller
    bulut.muted.add(macId);
    hub.connected = false;
    a.lock();
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => bulut.count(macId) > 0);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(bulut.count(macId)).toBeGreaterThan(0);

    a.onForeground();
    await waitFor(() => bulut.count(macId) === 0);
  });

  it('takılan bulut isteği o bulutu durdurmamalı: bulut turu en geç 5 dakikada bırakılır (inceleme bulgusu S14)', async () => {
    const { bulut, a, b } = await eslesmis();
    await evdenUzakta(a, b);
    const macId = a.getState().self?.deviceId as string;
    bulut.muted.add(macId);
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => bulut.count(macId) > 0);

    // Mac kutusuna bakarken ağ değişti: istek hiç bitmiyor
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      bulut.hanging.add(macId);
      await a.updateSettings({ icloudSync: true });
      await vi.advanceTimersByTimeAsync(1_000);
      expect(siteler(a)).not.toContain('Figma');
      bulut.hanging.delete(macId);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
    } finally {
      vi.useRealTimers();
    }

    // Takılan tur bırakıldı: sonraki bakış mektubu alır
    await a.updateSettings({ icloudSync: true });
    await waitFor(() => siteler(a).includes('Figma'));
  }, 15_000);

  it('bildirim aboneliği aralıkla yeniden kurulmalı: silinen kutunun bildirimi uygulama yeniden başlamadan geri gelir (inceleme bulgusu S20)', async () => {
    let saat = Date.now();
    const { bulut, a } = await eslesmis({ now: () => saat });
    const macId = a.getState().self?.deviceId as string;
    const bak = async () => {
      const once = bulut.fetches.get(macId) ?? 0;
      await a.updateSettings({ icloudSync: true });
      await waitFor(() => (bulut.fetches.get(macId) ?? 0) > once);
    };
    const abone = bulut.subscribes.get(macId) ?? 0;
    expect(abone).toBeGreaterThan(0);

    await bak();
    expect(bulut.subscribes.get(macId)).toBe(abone);

    // Kullanıcı Ayarlar'dan uygulamanın iCloud verisini sildi: 6 saat içinde abonelik yeniden kurulur
    saat += 6 * 60 * 60_000;
    await bak();
    expect(bulut.subscribes.get(macId)).toBe(abone + 1);
  });

  it('büyük değişiklik mektuplara bölünmeli: her mektup iCloud\'un kaydına sığmalı, hepsi gelmeli (inceleme bulgusu S5)', async () => {
    const { bulut, a, b, telefonId } = await eslesmis();
    await evdenUzakta(a, b);
    const once = bulut.sent.get(telefonId) ?? 0;
    const mektup = vi.spyOn(SyncEngine.prototype, 'sealUpdate');

    // Yedekten geri yükleme ya da toplu aktarma gibi tek değişiklik: ~1,5 MB
    await a.importRecords(
      Array.from({ length: 1500 }, (_, i) => ({ id: `toplu-${i}`, ...kayit(`Site ${i}`, `kisi${i}`, 'p'.repeat(600), `site${i}.example`) }))
    );
    // Ağır iş (~1,5 MB mühürlenip açılır): tek başına ~40 sn sürer, bütün testlerle yük altında daha uzun
    await waitFor(() => b.getState().records.length === 1501, 100_000);

    const zarflar = await Promise.all(mektup.mock.results.map((result) => result.value as Promise<SealedEnvelope>));
    expect(zarflar.length).toBeGreaterThan(3);
    for (const zarf of zarflar) expect(JSON.stringify(zarf).length).toBeLessThan(CLOUD_SEND_LIMITS.icloud.letterChars);
    // Hepsi iCloud'dan gitti (durum mektupları da aynı kutuya düşer)
    expect((bulut.sent.get(telefonId) ?? 0) - once).toBeGreaterThanOrEqual(zarflar.length);
    mektup.mockRestore();
  }, 150_000);
});

describe('VaultApp - aktarma (değişikliği alan cihaz kime gönderir)', () => {
  /**
   * Aynı evde eşleşen Mac (iCloud), iPhone (iCloud) ve Android tablet (bulutu yok). Mac kasayı kurar, ikisi QR'la katılır.
   * Mühürlenen mektuplar cihaz cihaz sayılır (motor mektubu kendi cihazı adına mühürler).
   */
  async function ucCihaz() {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { mac: hub.join(), telefon: hub.join(), tablet: hub.join() };
    const macPlatformu = testPlatform({ network: aglar.mac, cloud: bulut.join() });
    const mac = uygulama(macPlatformu.platform);
    const telefon = uygulama(testPlatform({ network: aglar.telefon, cloud: bulut.join(), platform: 'ios' }).platform);
    const tablet = uygulama(testPlatform({ network: aglar.tablet, platform: 'android' }).platform);
    await mac.start();
    await mac.createVault('Mac');
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    for (const [app, ad] of [
      [telefon, 'iPhone'],
      [tablet, 'Tablet'],
    ] as const) {
      await app.start();
      await mac.startInvite();
      const davet = mac.getState().pairing;
      if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
      const katilim = app.joinWithCode(ad, davet.qr);
      await waitFor(() => mac.getState().pairing?.stage === 'confirm');
      mac.confirmPairing(true);
      await katilim;
    }
    const hepsi = [mac, telefon, tablet];
    await waitFor(() => hepsi.every((app) => app.getState().devices.length === 3 && app.getState().records.length === 1), 15_000);
    await hepsiYakinda(hub, hepsi);
    // Kurulumun mektupları (cihaz listesi, ML-KEM duyurusu) gitsin
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await waitFor(() => hepsi.every((app) => konusmuyor(app)), 10_000);
    const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
    const mektup = vi.spyOn(SyncEngine.prototype, 'sealUpdate');
    /** Cihazın mühürlediği mektupların alıcıları. */
    const alicilar = (app: VaultApp) =>
      mektup.mock.calls.filter((_, i) => (mektup.mock.contexts[i] as SyncEngine).deviceId === kimlik(app)).map(([alici]) => alici).sort();
    /** iPhone evden çıkar: yerel ağda kimseyi görmez, mektuplar iCloud'la gider. */
    const telefonCikar = async () => {
      hub.leave(aglar.telefon.address);
      await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(telefon)));
    };
    /** Evde yeni bir Apple cihazı (iCloud'lu) Mac'in davetiyle katılır. */
    const yeniKatil = async () => {
      const yeni = uygulama(testPlatform({ network: hub.join(), cloud: bulut.join(), platform: 'ios' }).platform);
      await yeni.start();
      await mac.startInvite();
      const davet = mac.getState().pairing;
      if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
      const katilim = yeni.joinWithCode('iPad', davet.qr);
      await waitFor(() => mac.getState().pairing?.stage === 'confirm');
      mac.confirmPairing(true);
      await katilim;
      return yeni;
    };
    return { hub, bulut, aglar, mac, macDeposu: macPlatformu.storage, telefon, tablet, kimlik, mektup, alicilar, telefonCikar, yeniKatil };
  }

  const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
  const kayitOf = (app: VaultApp, site: string) => app.getState().records.find((record) => record.metadata.serviceName === site);
  const kart = (app: VaultApp, hedef: VaultApp) => app.getState().devices.find((device) => device.info.deviceId === hedef.getState().self?.deviceId);

  it('buluttan gelen mektup geçici hatada kutuda kalmalı, sonraki bakışta birleşmeli (inceleme bulgusu S15)', async () => {
    const { bulut, mac, macDeposu, telefon, kimlik, telefonCikar } = await ucCihaz();
    await telefonCikar();
    // Mac'in kayıt deposu bir kez yazılamaz (disk dolu gibi): mektup birleşemez
    const yaz = macDeposu.setItem.bind(macDeposu);
    let hata = 0;
    macDeposu.setItem = async (key, value) => {
      if (key === 'test.kayitlar' && hata === 0) {
        hata++;
        throw new Error('Disk dolu.');
      }
      return yaz(key, value);
    };

    await telefon.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => hata === 1, 10_000);
    await new Promise((resolve) => setTimeout(resolve, 200));
    // Önceden alınmış sayılıp kutudan siliniyordu: iPhone onu bir daha göndermiyordu
    expect(bulut.count(kimlik(mac))).toBeGreaterThan(0);
    expect(siteler(mac)).not.toContain('Slack');

    mac.onForeground();
    await waitFor(() => siteler(mac).includes('Slack'), 10_000);
    await waitFor(() => bulut.count(kimlik(mac)) === 0, 10_000);
  }, 30_000);

  it('kilitliyken gelen mektup açılışta geçici hatada gelen kutusunda kalmalı, sonraki bakışta birleşmeli (inceleme bulgusu S15)', async () => {
    const { bulut, mac, macDeposu, telefon, kimlik, telefonCikar } = await ucCihaz();
    await telefonCikar();
    mac.lock();
    const slack = await telefon.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const gelen = () => (JSON.parse(macDeposu.items.get('test.gelen') ?? '{"letters":[]}') as { letters: unknown[] }).letters.length;
    // Slack'in mektubu iCloud'a bırakıldı ve kilitli Mac onu gelen kutusuna aldı. Gelen kutusundaki herhangi bir mektup yetmez:
    // telefonun durum mektubu önce gelebilir, Slack'inki kasa açılırken gelirse bulut kutusundan alınıp (accept) yazılamayınca
    // orada kalıyordu, gelen kutusu boş görünüyordu (yük altında ara sıra)
    let birakildi = false;
    await waitFor(() => {
      void telefon.lettersTo(kimlik(mac)).then((mektuplar) => (birakildi = mektuplar.some((mektup) => mektup.where !== 'here' && mektup.records.some((record) => record.id === slack))));
      return birakildi && gelen() > 0 && bulut.count(kimlik(mac)) === 0;
    }, 10_000);
    // Açılışta kayıt deposu bir kez yazılamaz (disk dolu gibi)
    const yaz = macDeposu.setItem.bind(macDeposu);
    let hata = 0;
    macDeposu.setItem = async (key, value) => {
      if (key === 'test.kayitlar' && hata === 0) {
        hata++;
        throw new Error('Disk dolu.');
      }
      return yaz(key, value);
    };

    await mac.unlock();
    expect(hata).toBe(1);
    // Önceden atılıyordu: iPhone bıraktığını bildiği için bir daha göndermiyordu
    expect(gelen()).toBeGreaterThan(0);
    expect(siteler(mac)).not.toContain('Slack');
    mac.onForeground();
    await waitFor(() => siteler(mac).includes('Slack'), 10_000);
    await waitFor(() => gelen() === 0, 10_000);
  }, 30_000);

  it('diske yazılıp mektubu kurulmadan kalan değişiklik kasa açılınca mektupla gitmeli; olağan açılış yeniden kurmamalı (inceleme bulgusu S18)', async () => {
    const { mac, macDeposu, telefon, mektup, alicilar, telefonCikar } = await ucCihaz();
    await telefonCikar();
    // Olağan açılış: her değişikliğin mektubu kurulmuştu, yeniden mühürlenmez
    mektup.mockClear();
    mac.lock();
    await mac.unlock();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(alicilar(mac)).toEqual([]);

    // Kayıt diske yazılır ama mektupları giden kutusuna giremez (uygulama mühürlerken kapandı gibi)
    const yaz = macDeposu.setItem.bind(macDeposu);
    let kapandi = true;
    let yazilamadi = 0;
    macDeposu.setItem = async (key, value) => {
      if (key === 'test.giden' && kapandi) {
        yazilamadi++;
        throw new Error('Uygulama kapandı.');
      }
      return yaz(key, value);
    };
    await mac.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => yazilamadi > 0, 10_000);
    kapandi = false;
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(siteler(telefon)).not.toContain('Slack');

    // Önceden yalnız iki kasa aynı ağda açıkken karşılaşınca gidiyordu
    mac.lock();
    await mac.unlock();
    await waitFor(() => siteler(telefon).includes('Slack'), 15_000);
  }, 40_000);

  it('önceki sürümün giden kutusunda damga yok: kasa açılınca bugünkü yazılmalı, eski değişiklikler yeniden mühürlenmemeli (inceleme bulgusu S18)', async () => {
    const { mac, macDeposu, mektup, alicilar } = await ucCihaz();
    mac.lock();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const giden = JSON.parse(macDeposu.items.get('test.giden') ?? '{"v":1,"peers":{}}') as { sealedThrough?: string };
    expect(giden.sealedThrough).toBeDefined();
    delete giden.sealedThrough;
    macDeposu.items.set('test.giden', JSON.stringify(giden));
    mektup.mockClear();

    await mac.unlock();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(alicilar(mac)).toEqual([]);
    expect((JSON.parse(macDeposu.items.get('test.giden') as string) as { sealedThrough?: string }).sealedThrough).toBeDefined();
  }, 30_000);

  /** Yeni cihazın iPhone'a mektupları, onu listeye ekleyen Mac'in mektubundan önce (Mac'inki gecikti). */
  const yeniOnde = (bulut: MemoryCloud, kutu: string, yeni: string) => {
    const mektuplar = bulut.boxes.get(kutu);
    if (!mektuplar) throw new Error('Kutu yok');
    const sirali = [...mektuplar].sort(([, a], [, b]) => Number(a.from !== yeni) - Number(b.from !== yeni));
    mektuplar.clear();
    sirali.forEach(([id, letter]) => mektuplar.set(id, letter));
    return mektuplar;
  };

  it('yeni cihazın mektubu, onu listeye ekleyen mektuptan önce kutuda olsa da alınmalı (inceleme bulgusu S16)', async () => {
    const { bulut, mac, telefon, kimlik, telefonCikar, yeniKatil } = await ucCihaz();
    await telefonCikar();
    bulut.muted.add(kimlik(telefon));
    const yeni = await yeniKatil();
    await yeni.saveRecord(kayit('Notion', 'deniz', 's3', 'notion.so'));
    const gonderenler = () => [...(bulut.boxes.get(kimlik(telefon))?.values() ?? [])].map((letter) => letter.from);
    await waitFor(() => gonderenler().includes(kimlik(yeni)) && gonderenler().includes(kimlik(mac)), 10_000);
    yeniOnde(bulut, kimlik(telefon), kimlik(yeni));

    telefon.onForeground();
    await waitFor(() => siteler(telefon).includes('Notion'), 10_000);
    expect(telefon.getState().devices).toHaveLength(4);
  }, 30_000);

  it('kilitliyken ayrı bakışlarda gelen mektuplar: yeni cihazınki onu ekleyenden önce gelse de kasa açılınca alınmalı (inceleme bulgusu S16)', async () => {
    const { bulut, mac, telefon, kimlik, telefonCikar, yeniKatil } = await ucCihaz();
    await telefonCikar();
    bulut.muted.add(kimlik(telefon));
    telefon.lock();
    const yeni = await yeniKatil();
    await yeni.saveRecord(kayit('Notion', 'deniz', 's3', 'notion.so'));
    const gonderenler = () => [...(bulut.boxes.get(kimlik(telefon))?.values() ?? [])].map((letter) => letter.from);
    await waitFor(() => gonderenler().includes(kimlik(yeni)) && gonderenler().includes(kimlik(mac)), 10_000);
    // Önce yalnız yeni cihazın mektupları gelir (gelen kutusuna), Mac'inki sonraki bakışta
    const kutu = yeniOnde(bulut, kimlik(telefon), kimlik(yeni));
    const macinkiler = [...kutu].filter(([, letter]) => letter.from === kimlik(mac));
    macinkiler.forEach(([id]) => kutu.delete(id));
    telefon.onForeground();
    await waitFor(() => kutu.size === 0, 10_000);
    macinkiler.forEach(([id, letter]) => kutu.set(id, letter));
    telefon.onForeground();
    await waitFor(() => kutu.size === 0, 10_000);

    await telefon.unlock();
    await waitFor(() => siteler(telefon).includes('Notion'), 10_000);
    expect(telefon.getState().devices).toHaveLength(4);
  }, 30_000);

  it('evden uzaktaki iPhone\'un değişikliği tablete Mac üzerinden gitmeli; tablet onu iPhone\'a geri aktarmamalı', async () => {
    const { hub, aglar, mac, telefon, tablet, kimlik, mektup, alicilar } = await ucCihaz();
    hub.leave(aglar.telefon.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(telefon)));
    mektup.mockClear();

    await telefon.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    // iPhone'dan iCloud'la Mac'e; tabletin bulutu yok, iPhone ona ulaşamaz: Mac aktarır
    await waitFor(() => siteler(mac).includes('Slack'), 10_000);
    await mac.syncNow();
    await waitFor(() => siteler(tablet).includes('Slack'), 10_000);
    await waitFor(() => konusmuyor(mac));

    // iPhone herkese bir kez mühürler (tabletinki onun giden kutusunda bekler), Mac sadece ulaşılamayan tablete
    expect(alicilar(telefon)).toEqual([kimlik(mac), kimlik(tablet)].sort());
    expect(alicilar(mac)).toEqual([kimlik(tablet)]);
    // Tablete gelen mektup iPhone'a da Mac'e de yolda diyor: tablet kimseye aktarmaz
    expect(alicilar(tablet)).toEqual([]);
    // Mac tablete ulaştırdığını biliyor
    expect(reachOf(kart(mac, tablet) as DeviceView, kayitOf(mac, 'Slack')!)).toBe('reached');
  }, 30_000);

  it('herkes evdeyken değişiklik bir kez gitmeli: alanlar aktarmamalı, kartlarda "bu cihazda bekliyor" görünmemeli', async () => {
    const { mac, telefon, tablet, kimlik, mektup, alicilar } = await ucCihaz();
    mektup.mockClear();

    await mac.saveRecord(kayit('Netflix', 'deniz', 's3', 'netflix.com'));
    await waitFor(() => siteler(telefon).includes('Netflix') && siteler(tablet).includes('Netflix'), 10_000);
    await waitFor(() => [mac, telefon, tablet].every((app) => konusmuyor(app)));

    expect(alicilar(mac)).toEqual([kimlik(telefon), kimlik(tablet)].sort());
    expect(alicilar(telefon)).toEqual([]);
    expect(alicilar(tablet)).toEqual([]);
    // Değişikliği Mac götürdü: iPhone'da tabletin kartı onu bu cihazda bekliyor saymaz (iPhone'un sorumluluğu değil)
    const netflix = kayitOf(telefon, 'Netflix')!;
    expect(['elsewhere', 'reached']).toContain(reachOf(kart(telefon, tablet) as DeviceView, netflix));
    // Bekleyen değil; ulaştığı bilinmiyorsa kart onay yerine "Son eşitleme" der, iPhone ile tablet özetlerini karşılaştırınca ya da
    // Mac'in tablosu söyleyince kalkar (POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor; kalkması VaultApp.reachUnknown.test.ts'te).
    // Tablo beklemeden gittiği için (26 Aralık 2026) bu an kalkmış da olabilir. Kasa ekranı yine "Eşitlendi"
    for (const [kimde, kimin] of [
      [telefon, tablet],
      [tablet, telefon],
    ] as const) {
      expect(kart(kimde, kimin)?.behind).toMatchObject({ cloud: 0, missing: 0 });
      expect(kart(kimde, kimin)?.behind?.elsewhere).toBeLessThanOrEqual(1);
    }
    expect(telefon.getState().sync.kind).toBe('synced');
  }, 30_000);

  it('çıkarma mektubu bulut kutusundan silinse de sonraki mektup çıkarmayı taşımalı; iPhone çıkarılan tablete aktarmamalı (inceleme bulgusu S10)', async () => {
    const { hub, bulut, aglar, mac, telefon, tablet, kimlik, mektup, alicilar } = await ucCihaz();
    hub.leave(aglar.telefon.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(telefon)));
    // Evden uzaktaki iPhone kutusuna bakmıyor; tableti ele geçiren (bulut hesabına da giren) biri çıkarma mektubunu siler
    bulut.muted.add(kimlik(telefon));
    await mac.removeDevice(kimlik(tablet));
    await waitFor(() => bulut.count(kimlik(telefon)) > 0, 10_000);
    bulut.boxes.get(kimlik(telefon))?.clear();
    bulut.muted.delete(kimlik(telefon));
    mektup.mockClear();

    await mac.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(telefon).includes('Slack'), 10_000);
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Mektup çıkarmayı da taşıdı: iPhone tableti listeden düşürdü, değişikliği ona aktarmadı
    expect(telefon.getState().devices.some((device) => device.info.deviceId === kimlik(tablet))).toBe(false);
    expect(alicilar(telefon)).toEqual([]);
  }, 30_000);

  it('yeni cihazın eklenmesi diğer cihazlara ulaşana kadar ekleyende görünmeli, yeni cihaz da onları ekleyenden öğreneceğini bilmeli (25 Aralık 2026 olayı)', async () => {
    const { hub, bulut, aglar, mac, telefon, tablet, kimlik, telefonCikar, yeniKatil } = await ucCihaz();
    // iPhone evden uzakta ve iCloud'a ulaşılamıyor, tablet de evde değil: Mac'in eklediği iPad'i ikisi de henüz öğrenemez
    await telefonCikar();
    bulut.available = false;
    hub.leave(aglar.tablet.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(tablet)));
    const ipad = await yeniKatil();
    await waitFor(() => (kart(mac, tablet)?.pendingAdds ?? []).includes(kimlik(ipad)) && (kart(mac, telefon)?.pendingAdds ?? []).includes(kimlik(ipad)), 10_000);
    expect(unannouncedDevices(mac.getState().devices)).toEqual([{ deviceId: kimlik(ipad), name: 'iPad' }]);
    // Yeni cihazın kendi kartında yok: eklemeyi eşleşmede aldı
    expect(kart(mac, ipad)?.pendingAdds).toBeUndefined();
    await waitFor(() => ipad.getState().devices.length === 4, 10_000);
    expect(peerIntroduction(kart(ipad, tablet) as DeviceView, ipad.getState().devices, Date.now(), false).learnsFrom).toBe('Mac');
    expect(strandedStatus(ipad.getState().devices, Date.now())).toBeUndefined();

    // iCloud geri geldi: ekleme iPhone'un bulut kutusuna bırakılır, Mac silinse de ulaşır: uyarı kalkar (kendini çıkarmadaki gibi)
    bulut.muted.add(kimlik(telefon));
    bulut.available = true;
    mac.onForeground();
    await waitFor(() => unannouncedDevices(mac.getState().devices).length === 0, 10_000);
    expect(kart(mac, tablet)?.pendingAdds).toEqual([kimlik(ipad)]);

    // Tablet eve döndü: Mac'le eşitlenir, iPad'i öğrenir; ekleyendeki uyarı kalkar, tablet iPad'le de buluşur
    hub.arrive(aglar.tablet.address);
    await waitFor(() => kart(mac, tablet)?.pendingAdds === undefined && unannouncedDevices(mac.getState().devices).length === 0, 15_000);
    await waitFor(() => peerIntroduction(kart(ipad, tablet) as DeviceView, ipad.getState().devices, Date.now(), false).learnsFrom === undefined, 15_000);
  }, 45_000);

  /** Olayın başı: iPhone evden uzakta, iCloud'a ulaşılamıyor, tablet evde değil; Mac iPad'i ekler, kimse öğrenemez. */
  async function tanitilmamisIpad() {
    const kurulum = await ucCihaz();
    const { hub, bulut, aglar, mac, tablet, kimlik, telefonCikar, yeniKatil } = kurulum;
    await telefonCikar();
    bulut.available = false;
    hub.leave(aglar.tablet.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby && device.info.deviceId === kimlik(tablet)));
    const ipad = await yeniKatil();
    await waitFor(() => ipad.getState().devices.length === 4 && unannouncedDevices(mac.getState().devices).length === 1, 10_000);
    await hepsiYakinda(hub, [mac, ipad]);
    expect(peerIntroduction(kart(ipad, tablet) as DeviceView, ipad.getState().devices, Date.now(), false).learnsFrom).toBe('Mac');
    expect(strandedStatus(ipad.getState().devices, Date.now())).toBeUndefined();
    return { ...kurulum, ipad };
  }

  it('25 Aralık 2026 olayı: ekleyen eklemeyi iletmeden kaybolursa yeni cihaz diğerleriyle eşitlenmemeli, "Seni henüz tanımıyor" görmeli', async () => {
    const { hub, aglar, mac, tablet, kimlik, ipad } = await tanitilmamisIpad();
    // Mac kendini çıkarmadan kayboldu (uygulama kaldırıldı gibi): ağdan düşer, bir daha bir şey göndermez
    hub.leave(aglar.mac.address);
    mac.lock();
    await mac.updateSettings({ autoSync: false });
    // Tablet eve döndü: iPad'le aynı ağda, ikisinin de kasası açık
    hub.arrive(aglar.tablet.address);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await ipad.syncNow();
    // iPad'de tabletin kartı: hiç eşitlenmedi; iPad'in kendini duyuran mektubu ona bekliyor (tablet onu tanımadıkça açamaz).
    // Bekleyen gönderim olsa da "Seni henüz tanımıyor" (kullanıcı, 25 Aralık 2026: Redmi'de "Gidecek değişiklik var" yanıltıyordu)
    expect(kart(ipad, tablet)).toMatchObject({ lastSyncAt: undefined, through: undefined, nearby: false, waiting: { lettersHere: 1 } });
    expect(peerStatusFor(ipad.getState(), kart(ipad, tablet) as DeviceView, Date.now())).toMatchObject({ text: 'Seni henüz tanımıyor', hint: 'Mac cihazı diğer cihazlarınla eşitlenince seni tanır.' });
    await ipad.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Gizlilik: tablet tanımadığı cihazı kabul etmez, keşif de eşleşmez; iPad'in kaydı ona ulaşmaz
    expect(tablet.getState().devices.map((device) => device.info.deviceId)).not.toContain(kimlik(ipad));
    expect(siteler(tablet)).not.toContain('Slack');
    expect(kart(ipad, tablet)?.lastSyncAt).toBeUndefined();
    expect(kart(ipad, tablet)?.through).toBeUndefined();
    // iPad'de: katılma yeni, ekleyenden başka kimse eşitlenmedi; Mac hâlâ listesinde: takıldığını bilemez (belgeli sınır)
    expect(peerIntroduction(kart(ipad, tablet) as DeviceView, ipad.getState().devices, Date.now(), false).learnsFrom).toBe('Mac');
    expect(strandedStatus(ipad.getState().devices, Date.now())).toBeUndefined();
  }, 60_000);

  it('ekleyen yeni cihazı kimseye tanıtamadan kendini çıkarırsa yeni cihaz takılmalı; buluta bırakılan kendi değişiklikleri de kaybolacak sayılmalı', async () => {
    const { bulut, mac, ipad } = await tanitilmamisIpad();
    // Henüz iPad'den ulaşılabilen cihaz var (Mac aynı ağda)
    expect(await ipad.syncNow()).toBe(true);

    // Mac kasasını siler: kendini çıkaran imzalı işlem yalnız aynı ağdaki iPad'e ulaşır
    await mac.resetDevice();
    expect(mac.getState().leftBehind?.devices).toEqual(['iPhone', 'Tablet']);
    await waitFor(() => strandedStatus(ipad.getState().devices, Date.now()) !== undefined, 10_000);
    expect(strandedStatus(ipad.getState().devices, Date.now())).toEqual({ adder: 'Mac', devices: ['iPhone', 'Tablet'] });

    // iCloud geri geldi: iPad'in yeni kaydı iPhone'un bulut kutusuna bırakılır ("henüz sadece bu cihazda" sayılmaz), ama iPhone
    // iPad'i tanımıyor, mektubu hiç açamaz: yeniden bağlanırken kaybolacak sayılır
    bulut.available = true;
    // iPhone iCloud kutusundan okuyor (Z4)
    await kutudanOkudu(ipad);
    await ipad.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => ipad.getState().records.length === 2 && ipad.getState().sync.pendingCount === 0, 15_000);
    expect(ipad.getState().sync.unacknowledged).toBe(1);
  }, 60_000);
});

describe('VaultApp - Google Drive posta kutusu (isteğe bağlı)', () => {
  /** Aynı ağda eşleşmiş Mac (iCloud ve Drive) ve ikinci cihaz; Drive'a bağlanırlarsa aynı Google hesabındadırlar. */
  async function eslesmis(platform: 'android' | 'ios' = 'android', zaman: { now?: () => number; tickMs?: number } = {}) {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const drive = new MemoryDrive();
    const mac = testPlatform({ network: hub.join(), cloud: bulut.join(), drive: drive.join() });
    const ikinci = testPlatform({
      network: hub.join(),
      cloud: platform === 'ios' ? bulut.join() : undefined,
      drive: drive.join(),
      platform,
    });
    const a = uygulama(mac.platform, zaman.now, { tickMs: zaman.tickMs });
    await a.start();
    await a.createVault('MacBook');
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const b = uygulama(ikinci.platform, zaman.now, { tickMs: zaman.tickMs });
    await b.start();
    const katilim = b.joinWithCode(platform === 'ios' ? 'iPhone' : 'Tablet', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    a.confirmPairing(true);
    await katilim;
    await waitFor(() => konusmuyor(a) && konusmuyor(b));
    await waitFor(() => bulut.count(b.getState().self?.deviceId as string) === 0 && bulut.count(a.getState().self?.deviceId as string) === 0);
    // Mac kayıtlarının karşıya ulaştığını öğrensin: sonraki değişiklikler tek başına bekleyen sayılır
    await waitFor(() => a.getState().sync.pendingCount === 0);
    return { hub, bulut, drive, a, b, macId: a.getState().self?.deviceId as string, ikinciId: b.getState().self?.deviceId as string };
  }

  const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
  const es = (app: VaultApp) => app.getState().devices.find((device) => !device.isSelf);

  it("Drive'ın istediği sistem hizmeti olmayan cihazda (Google Play hizmetleri yok) ayar görünmemeli; olanda görünmeli", async () => {
    const hub = new NetworkHub();
    const hizmetsiz = new MemoryDrive();
    hizmetsiz.usable = false;
    const a = uygulama(testPlatform({ network: hub.join(), drive: hizmetsiz.join(), platform: 'android' }).platform);
    await a.start();
    await a.createVault('Tablet');
    expect(a.getState().driveSupported).toBe(false);
    const telefon = testPlatform({ network: hub.join(), drive: new MemoryDrive().join(), platform: 'android' });
    const b = uygulama(telefon.platform);
    await b.start();
    // Karşılama ekranında, gizlilik onayından önce sorulmaz: kasa kurulunca
    expect(b.getState().driveSupported).toBe(false);
    await b.createVault('Telefon');
    expect(b.getState().driveSupported).toBe(true);
    b.lock();

    const yeniden = uygulama(telefon.platform);
    await yeniden.start();
    expect(yeniden.getState().phase).toBe('locked');
    expect(yeniden.getState().driveSupported).toBe(true);
  });

  it('Drive\'a bağlanan Android tablet, evden uzaktayken Mac\'te kaydedilen parolayı Drive\'dan almalı (iCloud\'dan değil)', async () => {
    const { hub, bulut, drive, a, b, macId, ikinciId } = await eslesmis();
    await b.connectDrive();
    await a.connectDrive();
    expect(drive.readers().sort()).toEqual([macId, ikinciId].sort());
    expect(a.getState().driveAccount).toBe('deniz@gmail.com');

    hub.connected = false;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => drive.letters(ikinciId) > 0);
    const bekleyenler = drive.letterIds(ikinciId);
    expect(bulut.sent.get(ikinciId) ?? 0).toBe(0);
    expect(es(a)?.cloudRoute).toBe('drive');
    // Kullanıcı uygulamayı açtı: Drive'ın bildirimi yok, kutuya öne gelince bakılır. Tablet mektubu işleyip sonra siler (kayıt
    // silinmeden önce görünür); Mac'in sonraki bir mektubu kutuya tablet baktıktan sonra da düşebilir
    b.onForeground();
    await waitFor(() => siteler(b).includes('Slack') && !drive.letterIds(ikinciId).some((id) => bekleyenler.includes(id)));
    // Tablet aldığını Drive'dan durum mektubuyla bildirir (Mac'i hâlâ yakında sayıyorsa önce aynı ağdan dener, ulaşamayınca).
    // Mektup kaydın tablette görünmesinden sonra da yüklenebilir: Mac kutusuna ondan önce bakarsa bir sonraki bakışta
    // (yarım dakika) bulur, test o yüzden yüklenmesini bekler.
    await waitFor(() => drive.letters(macId) > 0 || es(a)?.via === 'drive');
    a.onForeground();
    await waitFor(() => es(a)?.via === 'drive');
  }, 20_000);

  it('Drive\'a bağlanmamış cihaza Drive\'dan mektup bırakılmamalı; bağlanınca bekleyen mektup bırakılmalı', async () => {
    const { hub, drive, a, b, ikinciId } = await eslesmis();
    await a.connectDrive();
    hub.connected = false;

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => a.getState().sync.pendingCount === 1);
    expect(drive.letters(ikinciId)).toBe(0);
    expect(es(a)?.cloudRoute).toBeUndefined();
    // Kartlar yolu açacak ayarı söyler: Drive'a bağlı Mac için tablette, tablet için kendisinde açılmalı
    expect(es(a)?.cloudFix).toBe('drive-there');
    expect(es(b)?.cloudFix).toBe('drive-here');

    await b.connectDrive();
    // Mac kutudan okuyanları öne gelince yeniden öğrenir
    a.onForeground();
    await waitFor(() => drive.letters(ikinciId) > 0);
    const bekleyenler = drive.letterIds(ikinciId);
    expect(es(a)).toMatchObject({ cloudRoute: 'drive', cloudFix: undefined });
    // Tablet kutusundan okuduğu görülmedikçe (Z4) değişiklik sadece Mac'te sayılır; tablet alınca sayılmaz. Tablet kutu listesini
    // (Drive'ı okuyor) bu arada söylemiş de olabilir: bağlanınca tablo aynı ağdaki Mac'e beklemeden gider, ağ kopuk olduğu için
    // durum mektubuyla Drive'dan gider (önceden 1,5 sn sonra, bu satırdan sonra gidiyordu)
    expect(a.getState().sync.pendingCount).toBeLessThanOrEqual(1);
    b.onForeground();
    // Tablet bekleyen mektupları alır. Mac'in sonraki bir durum mektubu tablet baktıktan sonra da gelebilir: kutunun
    // boşalması beklenmez, tabletin sonraki bakışında gider
    await waitFor(() => siteler(b).includes('Slack') && !drive.letterIds(ikinciId).some((id) => bekleyenler.includes(id)));
    a.onForeground();
    await waitFor(() => a.getState().sync.pendingCount === 0);
  }, 20_000);

  it('Google depolama alanı doluysa bildirilmeli (Ayarlar › İzinler); yer açılınca bırakılıp uyarı kalkmalı', async () => {
    const { hub, drive, a, b, ikinciId } = await eslesmis();
    await b.connectDrive();
    await a.connectDrive();
    hub.connected = false;
    drive.full = true;

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => a.getState().cloudIssues.drive === 'full' && a.getState().sync.pendingCount === 1);

    drive.full = false;
    a.onForeground();
    await waitFor(() => a.getState().cloudIssues.drive === undefined && drive.letters(ikinciId) > 0);
  }, 20_000);

  it('izin Google hesabından kaldırılınca bildirilmeli; yeniden bağlanınca uyarı kalkmalı', async () => {
    const { drive, b } = await eslesmis();
    await b.connectDrive();

    drive.revoked = true;
    b.onForeground();
    await waitFor(() => b.getState().cloudIssues.drive === 'account');

    await b.connectDrive();
    expect(b.getState().cloudIssues.drive).toBeUndefined();
  }, 20_000);

  it('bağlanırken Drive kutusuna yazılamazsa sebep Türkçe söylenmeli, Google\'ın iletisi günlükte kalmalı (inceleme bulgusu A7)', async () => {
    const { drive, b } = await eslesmis();
    const hatasi = (work: Promise<unknown>) => work.then(() => undefined, (error: unknown) => error);

    drive.full = true;
    const dolu = await hatasi(b.connectDrive());
    expect(dolu).toBeInstanceOf(UserError);
    expect(dolu).toMatchObject({
      message: "Google depolama alanın dolu: Drive'a yazılamadı. Yeri genelde Gmail ya da Google Fotoğraflar doldurur; one.google.com/storage'dan bakıp sil.",
      cause: { code: 'drive-dolu' },
    });
    expect(b.getState().settings.driveSync).toBe(false);

    drive.full = false;
    drive.available = false;
    const agYok = await hatasi(b.connectDrive());
    expect(agYok).toBeInstanceOf(UserError);
    expect(agYok).toMatchObject({
      message: "Google Drive'a bağlanılamadı. İnternet bağlantını kontrol edip yeniden dene.",
      cause: { message: 'Google Drive kullanılamıyor.' },
    });
    expect(b.getState().settings.driveSync).toBe(false);

    drive.available = true;
    await b.connectDrive();
    expect(b.getState().settings.driveSync).toBe(true);
  }, 20_000);

  it('bağlantısı kesilen cihaz Drive kutusundan okumayı bırakmalı; ona artık Drive\'dan mektup gitmemeli', async () => {
    const { hub, drive, a, b, macId, ikinciId } = await eslesmis();
    await b.connectDrive();
    await a.connectDrive();

    await b.disconnectDrive();
    expect(drive.readers()).toEqual([macId]);
    expect(b.getState().settings.driveSync).toBe(false);

    hub.connected = false;
    a.onForeground();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => a.getState().sync.pendingCount === 1);
    expect(drive.letters(ikinciId)).toBe(0);
  }, 20_000);

  it('hiç bakmayan cihazın Drive kutusu giden kutusunun sınırını (200 mektup) aşmamalı', async () => {
    const { hub, drive, a, b, ikinciId } = await eslesmis();
    await b.connectDrive();
    await a.connectDrive();
    hub.connected = false;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's0', 'slack.com'));
    await waitFor(() => drive.letters(ikinciId) === 1);
    const ilk = Array.from(drive.files.values()).find((file) => file.appProperties.alici === ikinciId)?.appProperties.kimlik;

    // Tablet kayboldu: Mac'teki her değişiklik kutusuna bir mektup daha bırakır
    for (let i = 1; i <= 200; i++) await a.saveRecord(kayit(`Site ${i}`, 'deniz', `s${i}`, `site${i}.com`));
    a.onForeground();
    // Giden kutusundan düşen ilk mektup kutudan da silinir; kutuda giden kutusunun sınırı kadar mektup kalır
    await waitFor(
      () => !Array.from(drive.files.values()).some((file) => file.appProperties.kimlik === ilk) && drive.letters(ikinciId) === 200,
      15_000
    );
    // Tablet kutusundan hiç okumadı (Z4): kutudakiler de güvende sayılmaz, hepsi yalnız bu cihazda; aynı ağdaki ilk turda gider
    await waitFor(() => a.getState().sync.pendingCount === 201, 15_000);
    // Okuduğu bilinseydi yalnız ilk kayıt (artık hiçbir kutuda değil) sayılırdı
    await kutudanOkudu(a, 'drive');
    a.onForeground();
    await waitFor(() => a.getState().sync.pendingCount === 1, 15_000);
  }, 60_000);

  it('silinen okur işareti yeniden konmalı; bağlantıyı kesen cihazınki geri gelmemeli (inceleme bulgusu H7)', async () => {
    const { drive, b, macId, ikinciId } = await eslesmis();
    await b.connectDrive();
    expect(drive.readers()).toEqual([ikinciId]);
    // Google hesabına giren biri tabletin işaretini siler: gönderenler ona Drive'dan mektup bırakmayı bırakırdı
    for (const [id, file] of drive.files) if (file.appProperties.tur === 'okur') drive.files.delete(id);
    b.onForeground();
    await waitFor(() => drive.readers().includes(ikinciId));

    await b.disconnectDrive();
    b.onForeground();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(drive.readers()).toEqual([]);
    expect(macId).toBeTruthy();
  });

  it('listeden çıkarılan cihazın Drive kutusu ve okur işareti silinmeli', async () => {
    const { hub, drive, a, b, macId, ikinciId } = await eslesmis();
    await b.connectDrive();
    await a.connectDrive();
    hub.connected = false;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => drive.letters(ikinciId) > 0);

    await a.removeDevice(ikinciId);

    expect(drive.readers()).toEqual([macId]);
    expect(drive.letters(ikinciId)).toBe(0);
  }, 20_000);

  it('Drive kutusuna boşta seyrek bakılmalı: etkinlikten sonra yarım dakikada, 10 dakikadan sonra 2, bir saatten sonra 5 dakikada bir; değişiklik yeniden sıklaştırmalı (inceleme bulgusu E7)', async () => {
    let now = Date.now();
    const { drive, a, b, macId } = await eslesmis('android', { now: () => now, tickMs: 50 });
    // Otomatik kilit kapalı: saat saatlerce ilerlerken kasa açık kalsın; kullanıcı dokunmuyor
    await a.updateSettings({ autoLockMinutes: 0, autoSync: false });
    await b.updateSettings({ autoLockMinutes: 0, autoSync: false });
    await b.connectDrive();
    await a.connectDrive();
    const ilerle = async (ms: number) => {
      now += ms;
      await new Promise((resolve) => setTimeout(resolve, 250));
    };
    const bakis = () => drive.listed.get(macId) ?? 0;
    const bakarMi = async (ms: number) => {
      const once = bakis();
      await ilerle(ms);
      return bakis() > once;
    };

    // Etkinlikten (Drive'a bağlanma) sonraki dakikalar: yarım dakikada bir
    expect(await bakarMi(30_000)).toBe(true);
    expect(await bakarMi(30_000)).toBe(true);
    // 10 dakikadır boşta: 2 dakikada bir
    await ilerle(10 * 60_000);
    expect(await bakarMi(30_000)).toBe(false);
    expect(await bakarMi(90_000)).toBe(true);
    // Bir saattir boşta: 5 dakikada bir (önceden 7/24 yarım dakikada bir)
    await ilerle(60 * 60_000);
    expect(await bakarMi(2 * 60_000)).toBe(false);
    expect(await bakarMi(3 * 60_000)).toBe(true);
    // Bu cihazda değişiklik: yeniden yarım dakikada bir
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    // Değişiklikten sonraki tur (1,5 sn bekletmeli) mektubu bırakır; tablet de kutusuna bakıp hemen alabilir
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(await bakarMi(30_000)).toBe(true);
    expect(await bakarMi(30_000)).toBe(true);
  }, 30_000);

  it('iki Apple cihazı arasında Drive açık olsa da iCloud kullanılmalı', async () => {
    const { hub, bulut, drive, a, b, ikinciId } = await eslesmis('ios');
    await b.connectDrive();
    await a.connectDrive();
    hub.connected = false;

    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => (bulut.sent.get(ikinciId) ?? 0) > 0);
    expect(drive.letters(ikinciId)).toBe(0);
    expect(es(a)?.cloudRoute).toBe('icloud');
  }, 20_000);
});

describe('VaultApp - iPhone geçiş anahtarları (otomatik doldurma uzantısı)', () => {
  const DEPO = 'test.ios-gecis-anahtarlari';
  const anahtar = (rpId: string, credentialId: string, userName = 'deniz', userHandle = 'ZGVuaXo') => ({
    credentialId,
    rpId,
    userHandle,
    userName,
    privateKey: 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg',
    createdAt: 1_790_000_000_000,
  });

  /** Uzantının yazdığı gibi: kasa anahtarıyla şifreli bekleme deposu (apple/…/Passkey.swift › PendingPasskeys). */
  async function bekleyen(test: ReturnType<typeof testPlatform>, passkeys: unknown[], localKey?: string, targets?: Record<string, string>) {
    const anahtarlar = JSON.parse(test.secrets.items.get('test.anahtarlar') as string);
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(localKey ?? anahtarlar.localKey));
    const blob = JSON.stringify(await cipher.encryptBlob('ios-gecis-anahtarlari', { v: 1, passkeys, ...(targets ? { targets } : {}) }));
    test.storage.items.set(DEPO, blob);
    return blob;
  }

  async function okunan(test: ReturnType<typeof testPlatform>) {
    const anahtarlar = JSON.parse(test.secrets.items.get('test.anahtarlar') as string);
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(anahtarlar.localKey));
    return cipher.decryptBlob<{ passkeys: Array<{ credentialId: string }>; targets?: Record<string, string> }>(
      'ios-gecis-anahtarlari',
      JSON.parse(test.storage.items.get(DEPO) as string),
    );
  }

  const kaydi = (app: VaultApp, rpId: string) => app.getState().records.find((record) => record.passkey?.rpId === rpId);

  it('kilit açılınca kayda yazılmalı: yeni site yeni kayıt, aynı site ve kullanıcı adlı kayda eklenir; bekleme deposu silinmeli', async () => {
    const test = testPlatform({ platform: 'ios' });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('iPhone');
    const github = await app.saveRecord(kayit('GitHub', 'Deniz', 'gh-gizli', 'https://github.com/login'));
    app.lock();
    await bekleyen(test, [anahtar('whatsapp.com', 'QUFB', '905551112233'), anahtar('github.com', 'QkJC')]);

    await app.unlock();
    await waitFor(() => !test.storage.items.has(DEPO));

    expect(app.getState().records).toHaveLength(2);
    expect(await app.revealRecord(kaydi(app, 'whatsapp.com')?.id as string)).toEqual({
      data: { kullaniciAdi: '905551112233', parola: '', passkey: anahtar('whatsapp.com', 'QUFB', '905551112233') },
      metadata: { url: 'https://whatsapp.com', lastUpdated: new Date(1_790_000_000_000).toISOString() },
    });
    // Var olan hesaba eklenir: parolası ve diğer alanları kalır
    expect(kaydi(app, 'github.com')).toMatchObject({ id: github });
    expect(await app.revealRecord(github)).toMatchObject({ data: { kullaniciAdi: 'Deniz', parola: 'gh-gizli' } });
  });

  it('aynı kullanıcının anahtarı yenisiyle değişmeli, kasadaki anahtar ikinci kez yazılmamalı; açılamayan depoya dokunulmamalı', async () => {
    const test = testPlatform({ platform: 'ios' });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('iPhone');
    await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: '', passkey: anahtar('whatsapp.com', 'QUFB') }, metadata: { url: 'https://whatsapp.com' } });

    await bekleyen(test, [anahtar('whatsapp.com', 'QUFB'), anahtar('whatsapp.com', 'Q0ND')]);
    app.onForeground();
    await waitFor(() => !test.storage.items.has(DEPO));
    expect(app.getState().records).toHaveLength(1);
    expect(kaydi(app, 'whatsapp.com')?.passkey?.credentialId).toBe('Q0ND');

    // Başka bir kasanın anahtarıyla şifreli (okunamayan) depo olduğu gibi kalır
    const yabanci = await bekleyen(test, [anahtar('ornek.com', 'RERE')], 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    app.onForeground();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(test.storage.items.get(DEPO)).toBe(yabanci);
    expect(app.getState().records).toHaveLength(1);
  });

  it('uygulama açıkken oluşturulan anahtar öne gelince yazılmalı; uzantının bu arada eklediği anahtar depoda kalmalı', async () => {
    const test = testPlatform({ platform: 'ios' });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('iPhone');
    await bekleyen(test, [anahtar('whatsapp.com', 'QUFB')]);
    // Uygulama depoyu okuduktan sonra uzantı yeni bir anahtar ekler
    const getItem = test.storage.getItem.bind(test.storage);
    let okuma = 0;
    test.storage.getItem = async (key: string) => {
      if (key === DEPO && ++okuma === 2) await bekleyen(test, [anahtar('whatsapp.com', 'QUFB'), anahtar('github.com', 'QkJC')]);
      return getItem(key);
    };

    app.onForeground();
    await waitFor(() => Boolean(kaydi(app, 'whatsapp.com')));
    await waitFor(() => okuma >= 2);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await okunan(test)).passkeys.map((passkey) => passkey.credentialId)).toEqual(['QkJC']);

    test.storage.getItem = getItem;
    app.onForeground();
    await waitFor(() => !test.storage.items.has(DEPO));
    expect(Boolean(kaydi(app, 'github.com'))).toBe(true);
    expect(app.getState().records).toHaveLength(2);
  });

  it('uzantıda seçilen kayda yazılmalı ("Yeni kayıt" seçildiyse yeni kayıt); depoda kalan anahtarın seçimi korunmalı', async () => {
    const test = testPlatform({ platform: 'ios' });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('iPhone');
    const eski = await app.saveRecord(kayit('Google', 'deniz', 'eski-gizli', 'https://accounts.google.com'));
    const ayniAd = await app.saveRecord(kayit('Google', 'deniz@gmail.com', 'x', 'https://google.com'));
    app.lock();
    // Kullanıcı adı anahtarda e-posta, eski kayıtta değil: kullanıcı eski kaydı seçti; GitHub'da aynı adlı kayıt varken yeni kayıt
    await bekleyen(test, [anahtar('google.com', 'QUFB', 'deniz@gmail.com'), anahtar('github.com', 'QkJC')], undefined, { QUFB: eski, QkJC: 'yeni' });

    await app.unlock();
    await waitFor(() => !test.storage.items.has(DEPO));
    expect(kaydi(app, 'google.com')?.id).toBe(eski);
    expect(app.getState().records.find((record) => record.id === ayniAd)?.passkey).toBeUndefined();
    expect((await app.revealRecord(kaydi(app, 'github.com')?.id as string)).data).toMatchObject({ kullaniciAdi: 'deniz', parola: '' });

    // Uygulama depoyu okuduktan sonra uzantı seçimiyle yeni bir anahtar ekler: seçim depoda kalır
    await bekleyen(test, [anahtar('slack.com', 'Q0ND')]);
    const getItem = test.storage.getItem.bind(test.storage);
    let okuma = 0;
    test.storage.getItem = async (key: string) => {
      if (key === DEPO && ++okuma === 2) await bekleyen(test, [anahtar('slack.com', 'Q0ND'), anahtar('google.com', 'RERE', 'is')], undefined, { RERE: ayniAd });
      return getItem(key);
    };
    app.onForeground();
    await waitFor(() => okuma >= 2 && Boolean(kaydi(app, 'slack.com')));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await okunan(test)).toEqual({ v: 1, passkeys: [anahtar('google.com', 'RERE', 'is')], targets: { RERE: ayniAd } });
  });
});

describe('VaultApp - şifreli yedek', () => {
  const PAROLA = 'usb-bellek-2026';

  async function dolu(now?: () => number) {
    const test = testPlatform();
    const app = uygulama(test.platform, now);
    await app.start();
    await app.createVault('MacBook');
    const github = await app.saveRecord(kayit('GitHub', 'deniz', 'Tz9#vQ2!pL@4', 'https://github.com'));
    const kodlu = await app.saveRecord({
      data: { kullaniciAdi: 'deniz', parola: '', otp: 'otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP' },
      metadata: { serviceName: 'Örnek' },
    });
    const silinen = await app.saveRecord(kayit('Eski', 'deniz', 'eski-parola'));
    await app.deleteRecord(silinen);
    return { test, app, github, kodlu, silinen };
  }

  it('silinmemiş kayıtlar parolayla şifreli dosyaya yazılmalı ve aynı parolayla açılmalı', async () => {
    const { app, github, kodlu, silinen } = await dolu(() => new Date(2026, 9, 31, 23, 30).getTime());

    const yedek = await app.createBackup(PAROLA);
    const icerik = await openBackup(yedek.text, PAROLA);

    expect(yedek.fileName).toBe('codeyzer-pass-yedek-2026-10-31.json');
    expect(yedek.count).toBe(2);
    expect(yedek.text).not.toContain('Tz9#vQ2!pL@4');
    expect(icerik.device).toEqual({ name: 'MacBook', platform: app.getState().self?.platform });
    expect(icerik.records.map((record) => record.id).sort()).toEqual([github, kodlu].sort());
    expect(icerik.records.some((record) => record.id === silinen)).toBe(false);
    const kasadaki = app.getState().records.find((record) => record.id === kodlu);
    expect(icerik.records.find((record) => record.id === kodlu)).toEqual({ id: kodlu, hlc: kasadaki?.hlc, payload: await app.revealRecord(kodlu) });
    await expect(openBackup(yedek.text, 'baska-parola')).rejects.toBeInstanceOf(BackupPasswordError);
  });

  it('kasa açıkken de kimlik yeniden doğrulanmalı; reddedilirse yedek alınmamalı', async () => {
    const { test, app } = await dolu();
    const load = vi.spyOn(test.secrets, 'load');

    await app.createBackup(PAROLA);
    expect(load).toHaveBeenCalledTimes(1);
    expect((load.mock.calls[0] as unknown[])[1]).toMatch(/yedek/);

    test.secrets.deny = true;
    await expect(app.createBackup(PAROLA)).rejects.toBeInstanceOf(SecretAccessDeniedError);
    expect(app.getState().phase).toBe('unlocked');
    expect(app.getState().busy).toBe(0);
  });

  it('yedeğin tur sayısı bu cihazda ölçülmeli: 600 000 ile 5 milyon arası (inceleme bulgusu H9)', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform, undefined, { backupIterations: undefined });
    await app.start();
    await app.createVault('MacBook');
    await app.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));

    const { text } = await app.createBackup(PAROLA);

    const { iterations } = parseBackupFile(text).kdf;
    expect(iterations).toBeGreaterThanOrEqual(BACKUP_ITERATIONS);
    expect(iterations).toBeLessThanOrEqual(MAX_BACKUP_ITERATIONS);
    expect(await app.readBackup(text, PAROLA)).toMatchObject({ records: [expect.objectContaining({ payload: expect.anything() })] });
  }, 30_000);

  it('kısa parolayla ve kasa kilitliyken yedek alınmamalı (doğrulama sorulmadan)', async () => {
    const { test, app } = await dolu();
    const load = vi.spyOn(test.secrets, 'load');

    await expect(app.createBackup('kisa parola')).rejects.toThrow(/en az 14 karakter/);
    await expect(app.createBackup('aaaaaaaaaaaaaaaa')).rejects.toThrow(/kolay tahmin edilir/);
    // Karakter sayılır, bayt değil: 14 karakter (17 bayt) yeter
    await expect(app.createBackup('Çiğ köfte 2026')).resolves.toMatchObject({ count: 2 });
    load.mockClear();
    app.lock();
    await expect(app.createBackup(PAROLA)).rejects.toThrow('Kasa kilitli.');
    expect(load).not.toHaveBeenCalled();
  });
});

describe('VaultApp - yedekten geri yükleme', () => {
  const PAROLA = 'usb-bellek-2026';

  async function kasa(ad: string) {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault(ad);
    return { test, app };
  }

  const kaydi = (app: VaultApp, id: string) => app.getState().records.find((record) => record.id === id);

  it('bütün cihazlar kaybolunca yeni kasa yedekten kurulmalı', async () => {
    const { app: eski } = await kasa('MacBook');
    const github = await eski.saveRecord(kayit('GitHub', 'deniz', 'Tz9#vQ2!pL@4', 'https://github.com'));
    // Toplu yazma son değişiklik zamanını korur: geçen yıl değişmiş bir kayıt
    const kodlu = 'kodlu-kayit';
    await eski.importRecords([
      {
        id: kodlu,
        data: { kullaniciAdi: 'deniz', parola: '', otp: 'otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP' },
        metadata: { serviceName: 'Örnek', lastUpdated: '2025-01-02T03:04:05.000Z' },
      },
    ]);
    const { text } = await eski.createBackup(PAROLA);

    const yeni = uygulama(testPlatform().platform);
    await yeni.start();
    const icerik = await yeni.readBackup(text, PAROLA);
    expect(await yeni.restorePlan(icerik)).toMatchObject({ update: [], same: 0, newerInVault: 0 });
    expect((await yeni.restorePlan(icerik)).add).toHaveLength(2);
    await yeni.createVault('Yeni Mac', icerik);

    expect(yeni.getState().phase).toBe('unlocked');
    expect(yeni.getState().self?.name).toBe('Yeni Mac');
    expect(await yeni.revealRecord(github)).toEqual(await eski.revealRecord(github));
    // Son değişiklik zamanı yedekteki gibi kalır: geri yüklemek parolayı değiştirmiş sayılmaz
    expect(await yeni.revealRecord(kodlu)).toEqual(await eski.revealRecord(kodlu));
    expect(kaydi(yeni, kodlu)?.metadata.lastUpdated).toBe('2025-01-02T03:04:05.000Z');
  });

  it('açık kasaya katılırken silinen kayıt geri gelmeli, kasada sonradan değişen ezilmemeli, aynısı yazılmamalı', async () => {
    const { app } = await kasa('MacBook');
    const silinecek = await app.saveRecord(kayit('Eski', 'deniz', 'eski-parola'));
    const degisecek = await app.saveRecord(kayit('GitHub', 'deniz', 'ilk-parola'));
    const ayni = await app.saveRecord(kayit('Örnek', 'deniz', 'ayni-parola'));
    const icerik = await app.readBackup((await app.createBackup(PAROLA)).text, PAROLA);
    await app.deleteRecord(silinecek);
    await app.saveRecord(kayit('GitHub', 'deniz', 'yeni-parola'), degisecek);
    const ayniHlc = kaydi(app, ayni)?.hlc;

    const plan = await app.restorePlan(icerik);
    expect(plan.add.map((entry) => entry.id)).toEqual([silinecek]);
    expect(plan).toMatchObject({ update: [], same: 1, newerInVault: 1 });
    expect(await app.restoreBackup(icerik)).toEqual({ added: 1, updated: 0 });

    expect((await app.revealRecord(silinecek)).data.parola).toBe('eski-parola');
    expect((await app.revealRecord(degisecek)).data.parola).toBe('yeni-parola');
    expect(kaydi(app, ayni)?.hlc).toBe(ayniHlc);
    // Aynı yedeği yeniden yüklemek bir şey yazmaz
    expect(await app.restoreBackup(icerik)).toEqual({ added: 0, updated: 0 });
  });

  it('yedekteki hali kasadakinden yeniyse (eşitlenmemiş cihazda alınmış) yedekteki yazılmalı', async () => {
    const { app } = await kasa('MacBook');
    const id = await app.saveRecord(kayit('GitHub', 'deniz', 'kasadaki'));
    const icerik = await app.readBackup((await app.createBackup(PAROLA)).text, PAROLA);
    const ileride = HybridLogicalClock.format({ wallMs: Date.now() + 60_000, counter: 0, nodeId: 'baska-cihaz' });
    const yedekte = { ...icerik, records: [{ id, hlc: ileride, payload: kayit('GitHub', 'deniz', 'yedekteki') }] };

    expect(await app.restorePlan(yedekte)).toMatchObject({ same: 0, newerInVault: 0 });
    expect(await app.restoreBackup(yedekte)).toEqual({ added: 0, updated: 1 });
    expect((await app.revealRecord(id)).data.parola).toBe('yedekteki');
  });

  it('yanlış parolayla yedek açılmamalı ve kasaya bir şey yazılmamalı', async () => {
    const { app } = await kasa('MacBook');
    await app.saveRecord(kayit('GitHub', 'deniz', 'parola-1'));
    const { text } = await app.createBackup(PAROLA);

    await expect(app.readBackup(text, 'yanlis-parola')).rejects.toBeInstanceOf(BackupPasswordError);
    expect(app.getState().busy).toBe(0);
    await expect(app.readBackup('{"bozuk": true}', PAROLA)).rejects.toBeInstanceOf(BackupFormatError);
    expect(app.getState().records).toHaveLength(1);
  });

  it('geri yüklenen kayıt eşleşmiş cihaza da gitmeli', async () => {
    const hub = new NetworkHub();
    const mac = uygulama(testPlatform({ network: hub.join() }).platform);
    const telefon = uygulama(testPlatform({ network: hub.join(), platform: 'ios' }).platform);
    await mac.start();
    await telefon.start();
    await mac.createVault('Mac');
    const id = await mac.saveRecord(kayit('Eski', 'deniz', 'eski-parola'));
    const icerik = await mac.readBackup((await mac.createBackup(PAROLA)).text, PAROLA);
    await mac.deleteRecord(id);
    await mac.startInvite();
    const davet = mac.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const katilim = telefon.joinWithCode('iPhone', davet.qr);
    await waitFor(() => mac.getState().pairing?.stage === 'confirm');
    mac.confirmPairing(true);
    await katilim;
    expect(kaydi(telefon, id)).toBeUndefined();

    await mac.restoreBackup(icerik);

    await waitFor(() => Boolean(kaydi(telefon, id)));
    expect((await telefon.revealRecord(id)).data.parola).toBe('eski-parola');
  });
});

describe('VaultApp - silmeyi geri almak (incelemenin önerisi)', () => {
  const kaydi = (app: VaultApp, id: string) => app.getState().records.find((record) => record.id === id);

  it('geri alınan kayıt aynı kimlikle ve aynı içerikle dönmeli; silmenin ulaştığı cihazda da geri gelmeli', async () => {
    const hub = new NetworkHub();
    const mac = uygulama(testPlatform({ network: hub.join() }).platform);
    const telefon = uygulama(testPlatform({ network: hub.join(), platform: 'ios' }).platform);
    await mac.start();
    await telefon.start();
    await mac.createVault('Mac');
    const id = await mac.saveRecord(kayit('GitHub', 'deniz', 'parola-1'));
    await mac.startInvite();
    const davet = mac.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const katilim = telefon.joinWithCode('iPhone', davet.qr);
    await waitFor(() => mac.getState().pairing?.stage === 'confirm');
    mac.confirmPairing(true);
    await katilim;
    await waitFor(() => Boolean(kaydi(telefon, id)));
    const silinmeden = await mac.revealRecord(id);

    await mac.deleteRecord(id);
    await waitFor(() => !kaydi(telefon, id));
    // Önceki hali VaultApp'te şifreli durur: arayüz içerik vermez
    await mac.restoreRecord(id);

    // Son değişiklik zamanı da korunur: parola değişmedi
    expect(await mac.revealRecord(id)).toEqual(silinmeden);
    await waitFor(() => Boolean(kaydi(telefon, id)));
    expect(await telefon.revealRecord(id)).toEqual(silinmeden);
    // Bir kez geri gelir; kilitte unutulur
    await expect(mac.restoreRecord(id)).rejects.toThrow('Kayıt bulunamadı.');
  });
});

describe('VaultApp - geçiş anahtarını başka kayda taşıma', () => {
  const anahtar = {
    credentialId: 'QUFB',
    rpId: 'google.com',
    userHandle: 'ZGVuaXo',
    userName: 'deniz@gmail.com',
    privateKey: 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg',
    createdAt: 1_790_000_000_000,
  };

  it('anahtar seçilen kayda geçer ve eşitlenir; anahtardan başka şeyi olmayan kayıt silinir', async () => {
    let now = 1_790_000_000_000;
    const app = uygulama(testPlatform({ platform: 'ios' }).platform, () => now);
    await app.start();
    await app.createVault('iPhone');
    const eski = await app.saveRecord(kayit('Google', 'deniz', 'eski-gizli', 'https://accounts.google.com'));
    const ayri = await app.saveRecord({ data: { kullaniciAdi: 'deniz@gmail.com', parola: '', passkey: anahtar }, metadata: { url: 'https://google.com' } });
    now += 60_000;

    await app.movePasskey(ayri, eski);

    const { records } = app.getState();
    expect(records.map((record) => record.id)).toEqual([eski]);
    expect(await app.revealRecord(records[0].id)).toMatchObject({
      data: { kullaniciAdi: 'deniz', parola: 'eski-gizli', passkey: anahtar },
      metadata: { url: 'https://accounts.google.com', lastUpdated: new Date(now).toISOString() },
    });
    await expect(app.movePasskey(eski, eski)).rejects.toThrow();
  });

  it('parolası olan kayıt anahtarsız kalır', async () => {
    const app = uygulama(testPlatform({ platform: 'ios' }).platform);
    await app.start();
    await app.createVault('iPhone');
    const hedef = await app.saveRecord(kayit('Google', 'deniz', 'eski-gizli', 'https://accounts.google.com'));
    const kaynak = await app.saveRecord({ data: { kullaniciAdi: 'deniz@gmail.com', parola: 'yeni-gizli', passkey: anahtar }, metadata: { url: 'https://google.com' } });

    await app.movePasskey(kaynak, hedef);

    expect((await app.revealRecord(kaynak)).data).toEqual({ kullaniciAdi: 'deniz@gmail.com', parola: 'yeni-gizli' });
    expect((await app.revealRecord(hedef)).data.passkey).toEqual(anahtar);
    expect(app.getState().records.find((record) => record.id === kaynak)?.passkey).toBeUndefined();
  });
});

/**
 * Dışarıdan gelen güncellemeyi geri almak (inceleme bulguları H11, H16): Chrome eklentisinin "Güncelle"si ve Android'de
 * otomatik doldurmanın kaydetmesi. Kullanıcının kararı: eski parola kasada saklanmaz, birkaç dakika bellekte durur.
 */
describe('Güncellemeyi geri almak', () => {
  async function kasaVeKayit() {
    let now = Date.parse('2026-11-28T12:00:00Z');
    const { platform } = testPlatform();
    const app = uygulama(platform, () => now);
    await app.start();
    await app.createVault('Mac');
    const id = await app.saveRecord(kayit('GitHub', 'deniz', 'eski-parola-1', 'https://github.com'));
    const parola = async () => (await app.revealRecord(id)).data.parola;
    return { app, id, parola, ilerlet: (ms: number) => void (now += ms) };
  }

  it('güncelleme birkaç dakika geri alınabilmeli; geri almak yeni bir değişiklik olarak yazılmalı', async () => {
    const { app, id, parola, ilerlet } = await kasaVeKayit();
    await app.saveRecord(kayit('GitHub', 'deniz', 'sahte-parola-2', 'https://github.com'), id, { undoable: true });
    expect(await parola()).toBe('sahte-parola-2');
    expect(app.canUndoUpdate(id)).toBe(true);

    ilerlet(UNDO_WINDOW_MS - 1000);
    expect(await app.undoUpdate(id)).toBe('undone');
    expect(await parola()).toBe('eski-parola-1');
    expect(app.getState().records.find((record) => record.id === id)?.metadata.lastUpdated).toBe(
      new Date(Date.parse('2026-11-28T12:00:00Z') + UNDO_WINDOW_MS - 1000).toISOString()
    );
    // Bir kez geri alınır
    expect(app.canUndoUpdate(id)).toBe(false);
    expect(await app.undoUpdate(id)).toBe('expired');
  });

  it('süre dolunca geri alınamamalı', async () => {
    const { app, id, parola, ilerlet } = await kasaVeKayit();
    await app.saveRecord(kayit('GitHub', 'deniz', 'yeni-parola-2'), id, { undoable: true });
    ilerlet(UNDO_WINDOW_MS);
    expect(app.canUndoUpdate(id)).toBe(false);
    expect(await app.undoUpdate(id)).toBe('expired');
    expect(await parola()).toBe('yeni-parola-2');
  });

  it('kayıt bu arada değiştiyse geri alınmamalı: sonraki değişiklik ezilmez', async () => {
    const { app, id, parola } = await kasaVeKayit();
    await app.saveRecord(kayit('GitHub', 'deniz', 'yeni-parola-2'), id, { undoable: true });
    await app.saveRecord(kayit('GitHub', 'deniz', 'elle-duzeltilen-3'), id);
    expect(app.canUndoUpdate(id)).toBe(false);
    expect(await app.undoUpdate(id)).toBe('changed');
    expect(await parola()).toBe('elle-duzeltilen-3');
  });

  it('kilitte ve kayıt silinince unutulmalı; geri alınabilir denmeyen güncelleme ve yeni kayıt geri alınamaz', async () => {
    const { app, id } = await kasaVeKayit();
    await app.saveRecord(kayit('GitHub', 'deniz', 'yeni-parola-2'), id, { undoable: true });
    app.lock();
    await app.unlock();
    expect(app.canUndoUpdate(id)).toBe(false);
    expect(await app.undoUpdate(id)).toBe('expired');

    await app.saveRecord(kayit('GitHub', 'deniz', 'elle-3'), id);
    expect(app.canUndoUpdate(id)).toBe(false);
    const yeni = await app.saveRecord(kayit('GitLab', 'deniz', 'p'), undefined, { undoable: true });
    expect(app.canUndoUpdate(yeni)).toBe(false);

    await app.saveRecord(kayit('GitHub', 'deniz', 'yeni-4'), id, { undoable: true });
    await app.deleteRecord(id);
    expect(app.canUndoUpdate(id)).toBe(false);
  });
});
