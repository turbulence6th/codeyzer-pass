// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { RecordPayload, StoredRecord } from '../../core';
import { kayit, testPlatform, waitFor } from './appTestHelpers';

/**
 * Kasa açıkken bellekte yalnız liste bilgisi (KASA_VE_ANAHTARLAR.md 3.6, mimari 4.2): parola, doğrulama kodu anahtarı ve
 * geçiş anahtarının özel anahtarı arayüzün durumunda yoktur, kullanılacakları an yalnız o kayıttan çözülür. Kaydı yeniden
 * kuran her yazma tam içerikten yapılır: bilinmeyen gizli alanlar kaybolmaz.
 */
const PAROLA = 'Kedi-Balik-42!';
const OTP = 'otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=GitHub';
const OZEL = 'OZEL-ANAHTAR-MIGHAgEAMBMGByqGSM49';
const BILINMEYEN = 'sonraki-surumun-gizli-alani';
const ANAHTAR = { credentialId: 'QUFB', rpId: 'github.com', userHandle: 'ZGVuaXo', userName: 'deniz', privateKey: OZEL, createdAt: 1_790_000_000_000 };
const TAM: RecordPayload = {
  data: { kullaniciAdi: 'deniz', parola: PAROLA, otp: OTP, passkey: ANAHTAR, gelecek: BILINMEYEN } as RecordPayload['data'],
  metadata: { serviceName: 'GitHub', url: 'https://github.com', android: 'com.github.android' },
};

const acik: VaultApp[] = [];
afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

async function kasa(now = () => Date.now(), test = testPlatform()) {
  const app = new VaultApp(test.platform, { now, backupIterations: async () => 1_000 });
  acik.push(app);
  await app.start();
  await app.createVault('Mac');
  const id = await app.saveRecord(TAM);
  return { ...test, app, id };
}

/** Gizli alanların hepsi kayıtta duruyor mu. */
async function gizliAlanlarYerinde(app: VaultApp, id: string, otp = OTP): Promise<void> {
  const { data } = await app.revealRecord(id);
  expect(data).toMatchObject({ otp, passkey: ANAHTAR, gelecek: BILINMEYEN });
}

describe('kasa açıkken bellekte yalnız liste bilgisi', () => {
  it('arayüzün durumunda parola, kod anahtarı, özel anahtar ve bilinmeyen gizli alan olmamalı', async () => {
    const { app } = await kasa();
    await app.saveRecord(kayit('Zayıf', 'ali', '123456'));

    const durum = JSON.stringify(app.getState());
    for (const gizli of [PAROLA, 'JBSWY3DP', OZEL, BILINMEYEN, '123456']) expect(durum).not.toContain(gizli);
    const github = app.getState().records.find((record) => record.metadata.serviceName === 'GitHub');
    // İki sık kelime ve sonda rakam: orta (güç kuralı, Aralık 2026)
    expect(github).toMatchObject({ kullaniciAdi: 'deniz', parola: true, guc: 'orta', otp: true, passkey: { rpId: 'github.com', credentialId: 'QUFB' } });
    expect(github?.passkey).not.toHaveProperty('privateKey');
    expect(app.getState().records.find((record) => record.metadata.serviceName === 'Zayıf')).toMatchObject({ parola: true, guc: 'zayif', otp: false });
  });

  it('gizli alan istenince yalnız o kayıttan: kopyalama ve kod arayüze anahtar vermez', async () => {
    let simdi = 1_790_000_005_000;
    const { app, id, clipboard } = await kasa(() => simdi);

    await app.copyField(id, 'password');
    expect(clipboard.value).toBe(PAROLA);
    await app.copyField(id, 'otp');
    expect(clipboard.value).toMatch(/^\d{6}$/);
    const kod = await app.currentCode(id);
    expect(kod).toEqual({ code: clipboard.value, expiresAt: 1_790_000_010_000, period: 30 });
    simdi += 30_000;
    expect((await app.currentCode(id)).expiresAt).toBe(1_790_000_040_000);
    expect((await app.revealRecord(id)).data.parola).toBe(PAROLA);

    const sadeKod = await app.saveRecord({ data: { kullaniciAdi: 'x', parola: '', otp: OTP }, metadata: { serviceName: 'Kod' } });
    await expect(app.copyField(sadeKod, 'password')).rejects.toThrow('Bu hesapta parola yok.');
    await expect(app.currentCode('olmayan')).rejects.toThrow('Kayıt bulunamadı.');
    app.lock();
    await expect(app.revealRecord(id)).rejects.toThrow('Kasa kilitli.');
  });

  it('kaydı yeniden kuran her yazma bilinmeyen gizli alanları korumalı', async () => {
    const { app, id } = await kasa();

    // Formdan ya da eklentiden düzenleme: verilmeyen alanlar kayıttaki gibi
    await app.saveRecord({ data: { kullaniciAdi: 'deniz2', parola: 'Yeni-Parola-2026' }, metadata: { serviceName: 'GitHub', url: 'https://github.com' } }, id);
    await gizliAlanlarYerinde(app, id);
    expect((await app.revealRecord(id)).data.parola).toBe('Yeni-Parola-2026');

    // Eklentinin "Güncelle"si ve geri alması
    await app.saveRecord({ data: { parola: 'Ucuncu-Parola-3' } }, id, { undoable: true });
    await gizliAlanlarYerinde(app, id);
    expect(await app.undoUpdate(id)).toBe('undone');
    await gizliAlanlarYerinde(app, id);
    expect((await app.revealRecord(id)).data.parola).toBe('Yeni-Parola-2026');

    // İçe aktarma (Google Authenticator, örnek kasa): yalnız verilen alanlar
    await app.importRecords([{ id, data: { otp: OTP.replace('GitHub:deniz', 'GitHub:deniz2') } }]);
    expect((await app.revealRecord(id)).data).toMatchObject({ parola: 'Yeni-Parola-2026', passkey: ANAHTAR, gelecek: BILINMEYEN });

    // Silme ve geri alma: önceki hali şifreli tutulur, içerik arayüzden alınmaz
    await app.deleteRecord(id);
    expect(app.getState().records.some((record) => record.id === id)).toBe(false);
    await app.restoreRecord(id);
    await gizliAlanlarYerinde(app, id, OTP.replace('GitHub:deniz', 'GitHub:deniz2'));

    // Geçiş anahtarı taşıma: hedefin ve kaynağın diğer alanları kalır
    const hedef = await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: 'h', gizli2: 'x' } as unknown as RecordPayload['data'], metadata: { url: 'https://github.com' } });
    expect(await app.movePasskeyRemovesSource(id, hedef)).toBe(false);
    await app.movePasskey(id, hedef);
    expect((await app.revealRecord(hedef)).data).toMatchObject({ parola: 'h', gizli2: 'x', passkey: ANAHTAR });
    expect((await app.revealRecord(id)).data).toMatchObject({ gelecek: BILINMEYEN, parola: 'Yeni-Parola-2026' });
    expect((await app.revealRecord(id)).data.passkey).toBeUndefined();
  });

  it('özeti olmayan eski kayıtlar (önceki sürüm) okunmalı, özetleri bir kez aynı damgayla yazılmalı', async () => {
    const test = testPlatform();
    const { id, app: once } = await kasa(undefined, test);
    const ikinci = await once.saveRecord(kayit('Banka', 'ali', 'kisa'));
    once.lock();
    // Önceki sürüm kayıtları özetsiz yazar; uygulama yeniden açılır
    const { storage } = test;
    const eski = (JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[]).map(({ summary: _s, summaryIv: _i, ...rest }) => rest);
    await storage.setItem('test.kayitlar', JSON.stringify(eski));
    const app = new VaultApp(test.platform, { backupIterations: async () => 1_000 });
    acik.push(app);
    await app.start();

    await app.unlock();
    expect(app.getState().records.map((record) => [record.id, record.kullaniciAdi, record.guc])).toEqual([
      [ikinci, 'ali', 'zayif'],
      [id, 'deniz', 'orta'],
    ]);
    await waitFor(() => (JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[]).every((record) => record.summary !== undefined));
    const sonra = JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[];
    expect(sonra.map(({ id: kimlik, hlc, ciphertext }) => ({ id: kimlik, hlc, ciphertext }))).toEqual(eski.map(({ id: kimlik, hlc, ciphertext }) => ({ id: kimlik, hlc, ciphertext })));
    await gizliAlanlarYerinde(app, id);
  });
});
