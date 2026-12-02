// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import { PENDING_LOGIN_CONTEXT } from '../../app/savedLogins';
import { DeviceIdentity } from '../../core/crypto/DeviceIdentity';
import { sealBox } from '../../core/crypto/sealedBox';
import { utf8ToBytes } from '../../core/encoding';
import type { StorageService } from '../../services/storage/StorageService';
import { testPlatform, waitFor } from './appTestHelpers';

/**
 * Android'de otomatik doldurmada "Kaydet" denen parolalar: servis bu cihazın açık anahtarına mühürleyip bekletir
 * (PendingLogins.kt), uygulama kasa açılınca kayda yazar (savedLogins.ts). Biçimler diller arası örneklerle sınanır
 * (savedLogins.test.ts, sealedBox.test.ts); burada VaultApp'in akışı.
 */
const STORE = 'test.kaydedilecek';
const SAVE_KEY = 'test.kaydetme-anahtari';
const T0 = 1_790_000_000_000;
const acik: VaultApp[] = [];

afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

async function androidKasasi(saveLogins = true) {
  const test = testPlatform({ platform: 'android', autofillSaves: saveLogins });
  const app = new VaultApp(test.platform, { now: () => T0 + 60_000 });
  acik.push(app);
  await app.start();
  await app.createVault('Pixel');
  return { ...test, app };
}

type Kasa = Awaited<ReturnType<typeof androidKasasi>>;

/** Servisin yaptığı: kaydı bu cihazın (ya da verilen) açık anahtarına mühürleyip kutuya ekler. */
async function kutu(kasa: Kasa, items: Array<{ login: object; at?: number; to?: string }>): Promise<string> {
  const self = kasa.app.getState().self?.ecdhPublicKey as string;
  const sealed = await Promise.all(
    items.map(async ({ login, at = T0, to }) => ({ ...(await sealBox(to ?? self, utf8ToBytes(JSON.stringify(login)), PENDING_LOGIN_CONTEXT)), at }))
  );
  return JSON.stringify({ v: 1, items: sealed });
}

const giris = { kind: 'giris', url: 'https://giris.ornek.com', user: 'deniz', password: 'p1' };

describe('otomatik doldurmada kaydedilen parolalar (Android)', () => {
  it('kurulunca servisin mühürleyeceği anahtar yazılmalı', async () => {
    const kasa = await androidKasasi();
    await waitFor(() => kasa.storage.items.has(SAVE_KEY));
    expect(JSON.parse(kasa.storage.items.get(SAVE_KEY) as string)).toEqual({ v: 1, ecdhPublicKey: kasa.app.getState().self?.ecdhPublicKey });
  });

  it('kaydetmeyen platformda anahtar yazılmamalı', async () => {
    const kasa = await androidKasasi(false);
    await kasa.app.saveRecord({ data: { kullaniciAdi: 'x', parola: 'y' }, metadata: { serviceName: 'X' } });
    expect(kasa.storage.items.has(SAVE_KEY)).toBe(false);
  });

  it('kilit açılınca kasaya yazılmalı, kutu boşalmalı, sonuç duyurulmalı; başka anahtara mühürlü öğe atılmalı', async () => {
    const kasa = await androidKasasi();
    const baska = (await DeviceIdentity.create('Başka', 'android')).identity.publicInfo.ecdhPublicKey;
    kasa.app.lock();
    await kasa.storage.setItem(STORE, await kutu(kasa, [{ login: giris }, { login: { ...giris, password: 'gizli' }, to: baska }]));
    await kasa.app.unlock();

    await waitFor(() => !kasa.storage.items.has(STORE));
    const [kayit] = kasa.app.getState().records;
    expect(await kasa.app.revealRecord(kayit?.id as string)).toEqual({
      data: { kullaniciAdi: 'deniz', parola: 'p1' },
      metadata: { serviceName: 'ornek.com', url: 'https://giris.ornek.com', lastUpdated: new Date(T0).toISOString() },
    });
    // Arayüz kayıtları adlarıyla bildirir (inceleme bulgusu H11): kimlik kasadaki kaydınki
    expect(kasa.app.getState().savedLogins).toEqual({ written: [{ id: kayit?.id, change: 'yeni' }], stale: [], seq: 1 });
  });

  it('kayıt sonradan değiştiyse yazılmamalı ve bu da duyurulmalı', async () => {
    const kasa = await androidKasasi();
    const id = await kasa.app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: 'daha-yeni' }, metadata: { serviceName: 'Örnek', url: 'https://ornek.com' } });
    await kasa.storage.setItem(STORE, await kutu(kasa, [{ login: giris, at: T0 }]));
    kasa.app.onForeground();

    await waitFor(() => !kasa.storage.items.has(STORE));
    expect((await kasa.app.revealRecord(id)).data.parola).toBe('daha-yeni');
    expect(kasa.app.getState().savedLogins).toEqual({ written: [], stale: [id], seq: 1 });
  });

  it('servis bu arada yeni kayıt eklediyse o kutuda kalmalı', async () => {
    const kasa = await androidKasasi();
    const ilk = await kutu(kasa, [{ login: giris }]);
    const sonraki = JSON.parse(await kutu(kasa, [{ login: { ...giris, user: 'ikinci' }, at: T0 + 1 }])).items[0];
    await kasa.storage.setItem(STORE, ilk);
    // Karşılaştırarak yazma (Android'de KeyFiles.replace): ilk denemeden hemen önce servis bir kayıt daha ekler
    let araya = true;
    (kasa.platform.storage as StorageService).replaceItem = async (key, value, expected) => {
      if (araya && key === STORE) {
        araya = false;
        const store = JSON.parse(kasa.storage.items.get(STORE) as string);
        kasa.storage.items.set(STORE, JSON.stringify({ v: 1, items: [...store.items, sonraki] }));
      }
      if ((kasa.storage.items.get(key) ?? null) !== expected) return false;
      if (value === null) kasa.storage.items.delete(key);
      else kasa.storage.items.set(key, value);
      return true;
    };
    kasa.app.onForeground();

    await waitFor(() => kasa.app.getState().savedLogins?.seq === 1);
    await waitFor(() => JSON.parse(kasa.storage.items.get(STORE) ?? '{"items":[]}').items.length === 1);
    expect(JSON.parse(kasa.storage.items.get(STORE) as string).items).toEqual([sonraki]);
  });

  // Giriş ekranı kapanınca Android önceki uygulamayı (Codeyzer Pass) öne getirir, "Kaydet" onun üstünde çıkar: öne gelişte
  // kutu henüz boştur, görünürlük de bir daha değişmez. Servisin haberiyle kasa açıksa hemen yazılır (emülatörde görüldü).
  it('servis bekleyen kayıt eklediğini haber verince kasa açıksa hemen yazılmalı', async () => {
    const kasa = await androidKasasi();
    await kasa.storage.setItem(STORE, await kutu(kasa, [{ login: giris }]));
    kasa.announceLoginsPending();
    await waitFor(() => !kasa.storage.items.has(STORE));
    expect(kasa.app.getState().records.map((record) => record.kullaniciAdi)).toEqual(['deniz']);
  });

  it('kilitliyken kutuya dokunulmamalı', async () => {
    const kasa = await androidKasasi();
    kasa.app.lock();
    const dolu = await kutu(kasa, [{ login: giris }]);
    await kasa.storage.setItem(STORE, dolu);
    kasa.app.onForeground();
    kasa.announceLoginsPending();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(kasa.storage.items.get(STORE)).toBe(dolu);
  });

  it('bu cihazdaki kasa silinince bekleyen kayıtlar ve anahtar da silinmeli', async () => {
    const kasa = await androidKasasi();
    await waitFor(() => kasa.storage.items.has(SAVE_KEY));
    kasa.app.lock();
    await kasa.storage.setItem(STORE, await kutu(kasa, [{ login: giris }]));
    await kasa.app.resetDevice();
    expect(kasa.storage.items.has(STORE)).toBe(false);
    expect(kasa.storage.items.has(SAVE_KEY)).toBe(false);
  });

  it('bu cihazdaki kasa silinince güvenilen tarayıcı izinleri de silinmeli (inceleme bulgusu H22, kullanıcının kararı)', async () => {
    const kasa = await androidKasasi();
    const izinler = 'test.guvenilen-tarayicilar';
    await kasa.storage.setItem(izinler, JSON.stringify({ v: 1, trusted: [{ package: 'com.chrome.beta', cert: 'AA:BB' }], asked: [] }));
    await kasa.app.resetDevice();
    expect(kasa.storage.items.has(izinler)).toBe(false);
  });
});

/**
 * Uygulama hiçbir kayda sorusuz bağlanmaz (inceleme bulgusu H11): bağlı kaydı olmayan girişin aynı kullanıcı adı ve
 * parolalı kaydı varsa nereye yazılacağı arayüzde sorulur; giriş cevaba kadar kutuda mühürlü bekler.
 */
describe('nereye yazılacağı sorulan girişler (inceleme bulgusu H11)', () => {
  const CERT = Array.from({ length: 32 }, () => 'AB').join(':');
  const uygulamada = { kind: 'giris', app: 'com.ornek.posta', appCerts: [CERT], title: 'Örnek Posta', user: 'deniz@ornek.com', password: 'ortak-Parola-7' };
  const gmail = { data: { kullaniciAdi: 'deniz@ornek.com', parola: 'ortak-Parola-7' }, metadata: { serviceName: 'Gmail', url: 'https://mail.google.com' } };
  const kayitOf = (kasa: Kasa, id: string) => kasa.app.revealRecord(id);

  /** Kasa kilitliyken servis girişi mühürler; kilit açılınca soru gelir. */
  async function soruylaKasa() {
    const kasa = await androidKasasi();
    const gmailId = await kasa.app.saveRecord(gmail);
    kasa.app.lock();
    await kasa.storage.setItem(STORE, await kutu(kasa, [{ login: uygulamada }]));
    await kasa.app.unlock();
    await waitFor(() => kasa.app.getState().savedLoginQuestions.length === 1);
    return { kasa, gmailId, soru: kasa.app.getState().savedLoginQuestions[0]! };
  }

  it('sorulur: kayıt bağlanmaz, giriş kutuda mühürlü kalır, soruda parola yok', async () => {
    const { kasa, gmailId, soru } = await soruylaKasa();
    expect(soru).toEqual({ id: expect.any(String), kind: 'bagla', app: 'com.ornek.posta', title: 'Örnek Posta', user: 'deniz@ornek.com', candidates: [gmailId] });
    expect(JSON.stringify(soru)).not.toContain('ortak-Parola-7');
    expect((await kayitOf(kasa, gmailId)).metadata.android).toBeUndefined();
    expect(JSON.parse(kasa.storage.items.get(STORE) as string).items).toHaveLength(1);
    // Soru sırasında diske açık veri yazılmaz: ne parola ne kullanıcı adı ne uygulama
    for (const value of kasa.storage.items.values()) {
      expect(value).not.toContain('ortak-Parola-7');
      expect(value).not.toContain('deniz@ornek.com');
      expect(value).not.toContain('com.ornek.posta');
    }
    expect(kasa.app.getState().savedLogins).toBeUndefined();
  });

  it('"bağla": uygulama seçilen kayda imzasıyla bağlanır, kutu boşalır, kayıt adıyla bildirilir ve birkaç dakika geri alınabilir', async () => {
    const { kasa, gmailId, soru } = await soruylaKasa();
    await kasa.app.answerSavedLogin(soru.id, { record: gmailId });

    await waitFor(() => !kasa.storage.items.has(STORE));
    expect(kasa.app.getState().savedLoginQuestions).toEqual([]);
    const bagli = await kayitOf(kasa, gmailId);
    expect(bagli?.metadata.android).toBe('com.ornek.posta');
    expect(bagli?.metadata.androidCerts).toEqual({ 'com.ornek.posta': [CERT] });
    expect(bagli?.data.parola).toBe('ortak-Parola-7');
    expect(kasa.app.getState().savedLogins).toEqual({ written: [{ id: gmailId, change: 'baglandi', app: 'Örnek Posta' }], stale: [], seq: 1 });

    expect(kasa.app.canUndoUpdate(gmailId)).toBe(true);
    expect(await kasa.app.undoUpdate(gmailId)).toBe('undone');
    expect((await kayitOf(kasa, gmailId)).metadata.android).toBeUndefined();
  });

  it('"yeni kayıt olarak kaydet": aday kayda dokunulmaz, uygulamaya bağlı yeni kayıt açılır', async () => {
    const { kasa, gmailId, soru } = await soruylaKasa();
    await kasa.app.answerSavedLogin(soru.id, 'yeni');

    await waitFor(() => !kasa.storage.items.has(STORE));
    expect((await kayitOf(kasa, gmailId)).metadata.android).toBeUndefined();
    const yeni = kasa.app.getState().records.find((record) => record.id !== gmailId);
    expect(yeni?.metadata).toMatchObject({ serviceName: 'Örnek Posta', android: 'com.ornek.posta', androidCerts: { 'com.ornek.posta': [CERT] } });
    expect(kasa.app.getState().savedLogins?.written).toEqual([{ id: yeni?.id, change: 'yeni' }]);
  });

  it('"şimdi değil": giriş kutuda kalır, öne gelince yeniden sorulmaz, kasa bir sonraki açılışta yeniden sorar', async () => {
    const { kasa, soru } = await soruylaKasa();
    await kasa.app.answerSavedLogin(soru.id, 'sonra');
    expect(kasa.app.getState().savedLoginQuestions).toEqual([]);
    kasa.app.onForeground();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(kasa.app.getState().savedLoginQuestions).toEqual([]);
    expect(JSON.parse(kasa.storage.items.get(STORE) as string).items).toHaveLength(1);

    kasa.app.lock();
    expect(kasa.app.getState().savedLoginQuestions).toEqual([]);
    await kasa.app.unlock();
    await waitFor(() => kasa.app.getState().savedLoginQuestions.length === 1);
    expect(kasa.app.getState().savedLoginQuestions[0]?.id).toBe(soru.id);
  });

  it('uygulama cevapsız kapanırsa giriş kaybolmaz: yeniden açılınca yine sorulur', async () => {
    const { kasa, gmailId, soru } = await soruylaKasa();
    kasa.app.lock();
    // Uygulama kapanıp yeniden açılır: aynı depo, yeni süreç
    const yeniden = new VaultApp(kasa.platform, { now: () => T0 + 60_000 });
    acik.push(yeniden);
    await yeniden.start();
    await yeniden.unlock();
    await waitFor(() => yeniden.getState().savedLoginQuestions.length === 1);
    expect(yeniden.getState().savedLoginQuestions[0]).toMatchObject({ id: soru.id, candidates: [gmailId] });
  });

  it('cevap verilirken seçilen kayıt silindiyse ve aday kalmadıysa yeni kayıt açılır', async () => {
    const { kasa, gmailId, soru } = await soruylaKasa();
    await kasa.app.deleteRecord(gmailId);
    await kasa.app.answerSavedLogin(soru.id, { record: gmailId });
    await waitFor(() => !kasa.storage.items.has(STORE));
    expect(kasa.app.getState().records.map((record) => record.metadata.android)).toEqual(['com.ornek.posta']);
  });

  it('imzası tutan bağlı kayıt sorusuz güncellenir; önceki parola birkaç dakika geri alınabilir, kasada saklanmaz', async () => {
    const kasa = await androidKasasi();
    const id = await kasa.app.saveRecord({
      data: { kullaniciAdi: 'deniz@ornek.com', parola: 'eski-Parola-1' },
      metadata: { serviceName: 'Örnek Posta', android: 'com.ornek.posta', androidCerts: { 'com.ornek.posta': [CERT] } },
    });
    await kasa.storage.setItem(STORE, await kutu(kasa, [{ login: uygulamada, at: T0 + 120_000 }]));
    kasa.announceLoginsPending();

    await waitFor(() => !kasa.storage.items.has(STORE));
    expect(kasa.app.getState().savedLoginQuestions).toEqual([]);
    expect((await kayitOf(kasa, id)).data.parola).toBe('ortak-Parola-7');
    expect(kasa.app.getState().savedLogins?.written).toEqual([{ id, change: 'guncellendi' }]);
    expect(JSON.stringify(await kayitOf(kasa, id))).not.toContain('eski-Parola-1');
    for (const value of kasa.storage.items.values()) expect(value).not.toContain('eski-Parola-1');

    expect(kasa.app.canUndoUpdate(id)).toBe(true);
    expect(await kasa.app.undoUpdate(id)).toBe('undone');
    expect((await kayitOf(kasa, id)).data.parola).toBe('eski-Parola-1');
  });

  it('kilitliyken cevap verilemez', async () => {
    const { kasa, soru } = await soruylaKasa();
    kasa.app.lock();
    await expect(kasa.app.answerSavedLogin(soru.id, 'yeni')).rejects.toThrow();
    expect(JSON.parse(kasa.storage.items.get(STORE) as string).items).toHaveLength(1);
  });
});
