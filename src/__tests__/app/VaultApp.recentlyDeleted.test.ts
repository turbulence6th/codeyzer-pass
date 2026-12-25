// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import { LocalCipher } from '../../core';
import type { StoredRecord } from '../../core';
import { RECENTLY_DELETED_MS } from '../../app/recentlyDeleted';
import { kayit, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * Son silinenler (KASA_VE_ANAHTARLAR.md 3.6 › Son silinenler): silinen kayıt bu cihazda 30 gün şifreli saklanır. Silme
 * eşitlemede değişmez; geri yükleme yeni bir değişiklik olarak her cihaza gider.
 */
const acik: VaultApp[] = [];
afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
  vi.restoreAllMocks();
});

const GUN = 24 * 60 * 60 * 1000;
const BIN = 'test.silinenler';

function uygulama(test = testPlatform()) {
  let simdi = Date.UTC(2026, 11, 1, 12);
  const app = new VaultApp(test.platform, { now: () => simdi, backupIterations: async () => 1_000 });
  acik.push(app);
  return { ...test, app, ilerlet: (ms: number) => (simdi += ms) };
}

async function kasa(test = testPlatform()) {
  const cihaz = uygulama(test);
  await cihaz.app.start();
  await cihaz.app.createVault('Mac');
  return cihaz;
}

const kaydi = (app: VaultApp, id: string) => app.getState().records.find((record) => record.id === id);
const silinenler = (app: VaultApp) => app.getState().deleted.map((bilgi) => bilgi.title);

async function eslesmis() {
  const hub = new NetworkHub();
  const mac = await kasa(testPlatform({ network: hub.join() }));
  const telefon = uygulama(testPlatform({ network: hub.join(), platform: 'ios' }));
  await telefon.app.start();
  await mac.app.startInvite();
  const davet = mac.app.getState().pairing;
  if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
  const katilim = telefon.app.joinWithCode('iPhone', davet.qr);
  await waitFor(() => mac.app.getState().pairing?.stage === 'confirm');
  mac.app.confirmPairing(true);
  await katilim;
  return { hub, mac, telefon };
}

const adresi = (cihaz: { platform: { network: unknown } }) => (cihaz.platform.network as { address: string }).address;
const diskteki = (storage: { items: Map<string, string> }): Array<{ record: StoredRecord; deletedAt: number; info?: unknown }> =>
  JSON.parse(storage.items.get(BIN) ?? '[]');

const anahtar = {
  credentialId: 'QUFB',
  rpId: 'google.com',
  userHandle: 'ZGVuaXo',
  userName: 'deniz@gmail.com',
  privateKey: 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg',
  createdAt: 1_790_000_000_000,
};

describe('VaultApp - son silinenler', () => {
  it('silinen kayıt listede başlığı, kullanıcı adı ve silinme anıyla görünmeli; kilitten sonra da durmalı, diskte şifreli', async () => {
    const { app, storage } = await kasa();
    const id = await app.saveRecord(kayit('GitHub', 'deniz', 'Gizli-Parola-1', 'https://github.com'));
    await app.saveRecord(kayit('Banka', 'ali', 'Baska-Parola-2'));

    await app.deleteRecord(id);

    expect(kaydi(app, id)).toBeUndefined();
    expect(app.getState().deleted).toEqual([
      { id, title: 'GitHub', kullaniciAdi: 'deniz', url: 'https://github.com', deletedAt: Date.UTC(2026, 11, 1, 12), expiresAt: Date.UTC(2026, 11, 1, 12) + RECENTLY_DELETED_MS },
    ]);
    // Diskte açık metin yok (1.4): ne parola ne başlık
    const disk = storage.items.get(BIN) ?? '';
    expect(disk).not.toBe('');
    expect(disk).not.toContain('Gizli-Parola-1');
    expect(disk).not.toContain('GitHub');

    // Kilitte bellekten bırakılır, açılınca yeniden okunur
    app.lock();
    expect(app.getState().deleted).toEqual([]);
    await app.unlock();
    expect(silinenler(app)).toEqual(['GitHub']);
  });

  it('geri yüklenen kayıt aynı kimlik ve içerikle dönmeli, listeden çıkmalı; kilitten sonra da geri yüklenebilmeli', async () => {
    const { app } = await kasa();
    const id = await app.saveRecord(kayit('GitHub', 'deniz', 'Gizli-Parola-1'));
    const once = await app.revealRecord(id);
    await app.deleteRecord(id);
    app.lock();
    await app.unlock();

    await app.restoreRecord(id);

    expect(await app.revealRecord(id)).toEqual(once);
    expect(app.getState().deleted).toEqual([]);
    await expect(app.restoreRecord(id)).rejects.toThrow('Kayıt bulunamadı.');
  });

  it('kalıcı silme ve hepsini boşaltma geri dönüşsüz olmalı', async () => {
    const { app, storage } = await kasa();
    const a = await app.saveRecord(kayit('A', 'u', 'p'));
    const b = await app.saveRecord(kayit('B', 'u', 'p'));
    const c = await app.saveRecord(kayit('C', 'u', 'p'));
    for (const id of [a, b, c]) await app.deleteRecord(id);

    await app.purgeDeleted(b);
    expect(silinenler(app).sort()).toEqual(['A', 'C']);
    await expect(app.restoreRecord(b)).rejects.toThrow('Kayıt bulunamadı.');

    await app.emptyDeleted();
    expect(app.getState().deleted).toEqual([]);
    expect(storage.items.has(BIN)).toBe(false);
  });

  it('30 günü dolan açılışta ve kilit açılışında kalıcı silinmeli', async () => {
    const test = testPlatform();
    const { app, ilerlet } = await kasa(test);
    const eski = await app.saveRecord(kayit('Eski', 'u', 'p'));
    await app.deleteRecord(eski);
    ilerlet(10 * GUN);
    const yeni = await app.saveRecord(kayit('Yeni', 'u', 'p'));
    await app.deleteRecord(yeni);
    app.lock();

    ilerlet(20 * GUN);
    await app.unlock();
    expect(silinenler(app)).toEqual(['Yeni']);
    await expect(app.restoreRecord(eski)).rejects.toThrow('Kayıt bulunamadı.');

    // Açılışta (kasa kilitliyken) de: süresi dolan öğe diskten gider
    app.lock();
    const ikinci = uygulama(test);
    // "Yeni" 10. günde silindi: 40. günde süresi dolar
    ikinci.ilerlet(40 * GUN);
    await ikinci.app.start();
    expect(test.storage.items.has(BIN)).toBe(false);
  });

  it('başka cihazda silinen kayıt bu cihazın listesine de girmeli; buradan geri yüklenince silen cihaza da dönmeli', async () => {
    const { mac, telefon } = await eslesmis();
    const id = await mac.app.saveRecord(kayit('GitHub', 'deniz', 'Gizli-Parola-1'));
    await waitFor(() => Boolean(kaydi(telefon.app, id)));

    await telefon.app.deleteRecord(id);
    await waitFor(() => !kaydi(mac.app, id));

    expect(silinenler(mac.app)).toEqual(['GitHub']);
    expect(silinenler(telefon.app)).toEqual(['GitHub']);

    await mac.app.restoreRecord(id);
    await waitFor(() => Boolean(kaydi(telefon.app, id)));
    expect((await telefon.app.revealRecord(id)).data.parola).toBe('Gizli-Parola-1');
    // Kayıt yeniden kasada: telefonun listesinden de çıkar
    expect(silinenler(mac.app)).toEqual([]);
    await waitFor(() => telefon.app.getState().deleted.length === 0);
  });

  it('bu cihazın anahtarıyla açılmayan öğe (önceki sürümün sildiği kasadan kalan) gösterilmemeli, depodan çıkmalı', async () => {
    const test = testPlatform();
    const yabanci = { v: 1, deletedAt: Date.UTC(2026, 11, 1), record: { v: 1, id: 'yabanci', hlc: 'h', deleted: false, iv: 'aaaa', ciphertext: 'bbbb', summaryIv: 'cccc', summary: 'dddd' } };
    test.storage.items.set(BIN, JSON.stringify([yabanci]));
    const { app } = await kasa(test);
    await app.deleteRecord(await app.saveRecord(kayit('GitHub', 'deniz', 'p')));

    expect(silinenler(app)).toEqual(['GitHub']);
    expect(JSON.parse(test.storage.items.get(BIN) ?? '[]')).toHaveLength(1);
  });

  it('bu cihazdaki kasa silinince son silinenler de silinmeli', async () => {
    const { app, storage } = await kasa();
    await app.deleteRecord(await app.saveRecord(kayit('GitHub', 'deniz', 'p')));
    expect(storage.items.has(BIN)).toBe(true);

    await app.resetDevice();

    expect(storage.items.has(BIN)).toBe(false);
  });

  it('yerel silmede kopya silme işaretinden önce saklanmalı; silme yazılamazsa son silinenlerde kalmamalı', async () => {
    const { app, storage } = await kasa();
    const id = await app.saveRecord(kayit('GitHub', 'deniz', 'p'));
    const sira: string[] = [];
    const yaz = storage.setItem.bind(storage);
    let bozuk = false;
    storage.setItem = async (key, value) => {
      sira.push(key);
      if (bozuk && key === 'test.kayitlar') throw new Error('disk dolu');
      return yaz(key, value);
    };

    await app.deleteRecord(id);
    // Arada kapanan uygulama kopyayı kaybettirmez: önce kopya, sonra silme işareti
    expect(sira.indexOf(BIN)).toBeGreaterThanOrEqual(0);
    expect(sira.indexOf(BIN)).toBeLessThan(sira.indexOf('test.kayitlar'));

    const ikinci = await app.saveRecord(kayit('Banka', 'ali', 'q'));
    bozuk = true;
    await expect(app.deleteRecord(ikinci)).rejects.toThrow();
    bozuk = false;
    expect(kaydi(app, ikinci)).toBeDefined();
    expect(silinenler(app)).toEqual(['GitHub']);
    expect(diskteki(storage).map((girdi) => girdi.record.id)).toEqual([id]);
  });

  it('liste kaydın içeriğini çözmeden kurulmalı: bilgi öğede şifreli; önceki öğe bir kez çıkarılıp yükseltilmeli (1.4)', async () => {
    const test = testPlatform();
    const { app, storage } = await kasa(test);
    const yeni = await app.saveRecord(kayit('GitHub', 'deniz', 'Gizli-Parola-1', 'https://github.com'));
    const eski = await app.saveRecord(kayit('Banka', 'ali', 'Baska-Parola-2'));
    await app.deleteRecord(yeni);
    await app.deleteRecord(eski);
    // Yeni öğe bilgisini taşır, açık metin yok
    expect(diskteki(storage).every((girdi) => girdi.info !== undefined)).toBe(true);
    expect(storage.items.get(BIN)).not.toContain('deniz');
    // Önceki sürümün öğesi: bilgisi yok, kaydın özeti de okunmuyor (özet biçimi değişti)
    app.lock();
    storage.items.set(
      BIN,
      JSON.stringify(
        diskteki(storage).map(({ record, deletedAt, info }) => {
          if (record.id !== eski) return { v: 1, record, deletedAt, info };
          const { summary: _summary, summaryIv: _iv, ...ozetsiz } = record;
          return { v: 1, record: ozetsiz, deletedAt };
        })
      )
    );
    const icerik = vi.spyOn(LocalCipher.prototype, 'decryptRecord');
    const ozet = vi.spyOn(LocalCipher.prototype, 'decryptSummary');
    const cozulen = (spy: typeof icerik | typeof ozet, id: string) =>
      spy.mock.calls.filter(([stored]) => (stored as StoredRecord).id === id && !(stored as StoredRecord).deleted).length;
    const ikinci = uygulama(test);
    await ikinci.app.start();

    await ikinci.app.unlock();
    expect(silinenler(ikinci.app).sort()).toEqual(['Banka', 'GitHub']);
    expect(cozulen(icerik, yeni) + cozulen(ozet, yeni)).toBe(0);
    expect(cozulen(icerik, eski)).toBe(1);
    expect(diskteki(storage).every((girdi) => girdi.info !== undefined)).toBe(true);

    ikinci.app.lock();
    icerik.mockClear();
    ozet.mockClear();
    const ucuncu = uygulama(test);
    await ucuncu.app.start();
    await ucuncu.app.unlock();
    expect(silinenler(ucuncu.app).sort()).toEqual(['Banka', 'GitHub']);
    expect(cozulen(icerik, eski) + cozulen(ozet, eski) + cozulen(icerik, yeni) + cozulen(ozet, yeni)).toBe(0);
  });

  it('geçiş anahtarı taşınınca silinen kaynak kayıt bu cihazda geri yüklenmemeli', async () => {
    const { app } = await kasa(testPlatform({ platform: 'ios' }));
    const hedef = await app.saveRecord(kayit('Google', 'deniz', 'eski-gizli', 'https://accounts.google.com'));
    const kaynak = await app.saveRecord({ data: { kullaniciAdi: 'deniz@gmail.com', parola: '', passkey: anahtar }, metadata: { url: 'https://google.com' } });

    await app.movePasskey(kaynak, hedef);

    expect(app.getState().deleted).toEqual([]);
    await expect(app.restoreRecord(kaynak)).rejects.toThrow('Kayıt bulunamadı.');
  });

  it('geçiş anahtarı sonradan başka bir kayda gelince silinen kayıt listeden çıkmalı: anahtar iki kayıtta olurdu', async () => {
    const { app } = await kasa(testPlatform({ platform: 'ios' }));
    const eski = await app.saveRecord({ data: { kullaniciAdi: 'deniz@gmail.com', parola: '', passkey: anahtar }, metadata: { url: 'https://google.com' } });
    await app.deleteRecord(eski);
    expect(app.getState().deleted).toHaveLength(1);

    await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: 'p', passkey: anahtar }, metadata: { url: 'https://accounts.google.com' } });

    await waitFor(() => app.getState().deleted.length === 0);
    await expect(app.restoreRecord(eski)).rejects.toThrow('Kayıt bulunamadı.');
  });

  it('geçiş anahtarı başka cihazda taşınınca silinen kaynak kayıt bu cihazda da geri yüklenmemeli: anahtar iki kayıtta olurdu', async () => {
    const { mac, telefon } = await eslesmis();
    const hedef = await telefon.app.saveRecord(kayit('Google', 'deniz', 'eski-gizli', 'https://accounts.google.com'));
    const kaynak = await telefon.app.saveRecord({ data: { kullaniciAdi: 'deniz@gmail.com', parola: '', passkey: anahtar }, metadata: { url: 'https://google.com' } });
    await waitFor(() => Boolean(kaydi(mac.app, kaynak) && kaydi(mac.app, hedef)));

    await telefon.app.movePasskey(kaynak, hedef);
    await waitFor(() => !kaydi(mac.app, kaynak) && kaydi(mac.app, hedef)?.passkey !== undefined);

    await waitFor(() => mac.app.getState().deleted.length === 0);
    await expect(mac.app.restoreRecord(kaynak)).rejects.toThrow('Kayıt bulunamadı.');
    expect(mac.app.getState().records.filter((record) => record.passkey?.credentialId === anahtar.credentialId)).toHaveLength(1);
  }, 20_000);

  it('kayıt başka cihazda geri yüklenip değiştirildikten sonra yeniden silinirse uzaktaki cihaz eski hali sunmamalı', async () => {
    const { hub, mac, telefon } = await eslesmis();
    const id = await mac.app.saveRecord(kayit('GitHub', 'deniz', 'Eski-Parola-1'));
    await waitFor(() => Boolean(kaydi(telefon.app, id)));
    await telefon.app.deleteRecord(id);
    await waitFor(() => silinenler(mac.app).length === 1);

    // Mac uzakta: telefon geri yükler, değiştirir, yeniden siler
    hub.leave(adresi(mac));
    await telefon.app.restoreRecord(id);
    await telefon.app.saveRecord(kayit('GitHub', 'deniz', 'Yeni-Parola-2'), id);
    await telefon.app.deleteRecord(id);
    // Bekleyen mektuplar düştü (giden kutusu sınırlı, bulut kutusu boşaltıldı): Mac yalnız son silme işaretini alır
    await new Promise((resolve) => setTimeout(resolve, 50));
    telefon.storage.items.delete('test.giden');
    const isaret = await telefon.app.saveRecord(kayit('İşaret', 'u', 'p'));
    hub.arrive(adresi(mac));
    await telefon.app.syncNow();
    await waitFor(() => Boolean(kaydi(mac.app, isaret)));

    // Mac'te ya hiç yok ya da son içerik: değişiklikten önceki parola geri gelmez
    await waitFor(() => !mac.app.getState().deleted.some((bilgi) => bilgi.id === id));
    await expect(mac.app.restoreRecord(id)).rejects.toThrow('Kayıt bulunamadı.');
  }, 20_000);

  it('liste yenilenirken kasa kilitlenirse silinenlerin listesi kilitli duruma geri yazılmamalı (1.4)', async () => {
    const { app, storage, ilerlet } = await kasa();
    const eski = await app.saveRecord(kayit('Eski', 'ali', 'Eski-Parola-1'));
    await app.deleteRecord(eski);
    ilerlet(RECENTLY_DELETED_MS + GUN);
    const yeni = await app.saveRecord(kayit('GitHub', 'deniz', 'Gizli-Parola-1', 'https://github.com'));

    // Süresi dolan öğe listelenirken depodan çıkarılır: o yazma sürerken kasa kilitlenir
    let yazma = 0;
    let birak!: () => void;
    const bekle = new Promise<void>((resolve) => (birak = resolve));
    const setItem = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation(async (key, value) => {
      if (key === BIN && ++yazma === 2) await bekle;
      return setItem(key, value);
    });
    const silme = app.deleteRecord(yeni);
    await waitFor(() => yazma === 2);
    app.lock();
    birak();
    await silme.catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(app.getState().phase).toBe('locked');
    expect(app.getState().deleted).toEqual([]);
  });

  it('silme işareti yazılırken başka yerden gelen yenileme yeni öğeyi "geri yüklenmiş" sayıp atmamalı', async () => {
    const { app, storage } = await kasa();
    const id = await app.saveRecord(kayit('GitHub', 'deniz', 'Gizli-Parola-1', 'https://github.com'));

    // Kopya son silinenlere girdi, silme işareti henüz diske yazılmadı (motor kaydı hâlâ canlı görüyor)
    let birak!: () => void;
    const bekle = new Promise<void>((resolve) => (birak = resolve));
    let tutuldu = false;
    const setItem = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation(async (key, value) => {
      if (key === 'test.kayitlar' && !tutuldu) {
        tutuldu = true;
        await bekle;
      }
      return setItem(key, value);
    });
    const silme = app.deleteRecord(id);
    await waitFor(() => tutuldu);
    expect(diskteki(storage).map((oge) => oge.record.id)).toEqual([id]);
    // Aynı anda başka bir iş listeyi yeniler (başka cihazın değişikliği, kalıcı silme)
    await app.purgeDeleted('baska-kayit');
    birak();
    await silme;

    expect(silinenler(app)).toEqual(['GitHub']);
    expect(diskteki(storage).map((oge) => oge.record.id)).toEqual([id]);
  });

  it('başka cihazın sildiği kayıt saklanamasa da (bilgisi şifrelenemedi) silme bu cihaza eşitlenmeli', async () => {
    const { mac, telefon } = await eslesmis();
    const id = await mac.app.saveRecord(kayit('GitHub', 'deniz', 'Gizli-Parola-1'));
    await waitFor(() => Boolean(kaydi(telefon.app, id)));
    const encryptBlob = LocalCipher.prototype.encryptBlob;
    vi.spyOn(LocalCipher.prototype, 'encryptBlob').mockImplementation(function (this: LocalCipher, name: string, value: unknown) {
      if (name.startsWith('silinenler:')) return Promise.reject(new Error('şifrelenemedi'));
      return encryptBlob.call(this, name, value);
    } as typeof encryptBlob);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await telefon.app.deleteRecord(id);
    await waitFor(() => !kaydi(mac.app, id));
    // Öğe bilgisiz saklandı: liste bilgisi özetten çıkarılır, geri yüklenebilir
    await waitFor(() => silinenler(mac.app).includes('GitHub'));
  });

  it('kasa silinirken süren son silinenler yazması eski kasanın şifreli öğelerini depoya geri yazmamalı', async () => {
    const { app, storage, ilerlet } = await kasa();
    const eski = await app.saveRecord(kayit('Eski', 'ali', 'Eski-Parola-1'));
    await app.deleteRecord(eski);
    ilerlet(RECENTLY_DELETED_MS + GUN);
    const yeni = await app.saveRecord(kayit('GitHub', 'deniz', 'Gizli-Parola-1', 'https://github.com'));

    // Süresi dolan öğe listelenirken depodan çıkarılır: o yazma sürerken bu cihazdaki kasa silinir
    let yazma = 0;
    let birak!: () => void;
    const bekle = new Promise<void>((resolve) => (birak = resolve));
    const setItem = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation(async (key, value) => {
      if (key === BIN && ++yazma === 2) await bekle;
      return setItem(key, value);
    });
    const silme = app.deleteRecord(yeni);
    await waitFor(() => yazma === 2);
    const sifirlama = app.resetDevice();
    await new Promise((resolve) => setTimeout(resolve, 50));
    birak();
    await silme.catch(() => undefined);
    await sifirlama;
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(app.getState().phase).toBe('setup');
    expect(storage.items.has(BIN)).toBe(false);
  });
});
