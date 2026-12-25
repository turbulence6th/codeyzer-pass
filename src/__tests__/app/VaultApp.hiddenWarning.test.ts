// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createExtensionGateway } from '../../app/extensionGateway';
import { isReused, isWeak } from '../../app/recordView';
import { VaultApp } from '../../app/VaultApp';
import type { RecordPayload, StoredRecord } from '../../core';
import { testPlatform, waitFor } from './appTestHelpers';

/**
 * Kayıt başına parola uyarısını gizlemek (ARAYUZ_KURALLARI.md 5.16, KASA_VE_ANAHTARLAR.md 3.6): bankanın 6 haneli parolası
 * gibi bilerek zayıf ya da tekrar eden parolada kullanıcı uyarıyı gizler. Bayrak kaydın metadata'sındadır
 * (uyariGizli: true; özette olduğu gibi durur, parola çözülmez), kullanıcının değişikliğidir, eşitlenir. Parola değişince
 * kalkar. Kaydı yeniden kuran yollar (önceki sürümün formu, eklenti, içe aktarma, geri alma, yedek) bayrağı korur.
 */
const PIN: RecordPayload = {
  data: { kullaniciAdi: 'deniz', parola: '482913' },
  metadata: { serviceName: 'Banka', url: 'https://banka.com.tr' },
};

const acik: VaultApp[] = [];
afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

async function kasa(test = testPlatform()) {
  const app = new VaultApp(test.platform, { backupIterations: async () => 1_000 });
  acik.push(app);
  await app.start();
  await app.createVault('Mac');
  const id = await app.saveRecord(PIN);
  return { ...test, app, id };
}

const ozeti = (app: VaultApp, id: string) => {
  const record = app.getState().records.find((candidate) => candidate.id === id);
  if (!record) throw new Error('kayıt yok');
  return record;
};

describe('parola uyarısını gizleme', () => {
  it('gizlenince bayrak özette durmalı, kayıt zayıf sayılmamalı; son değişiklik zamanı değişmemeli, damga değişmeli (eşitlenir)', async () => {
    const { app, id } = await kasa();
    const once = ozeti(app, id);
    expect(isWeak(once)).toBe(true);

    await app.setWarningHidden(id, true);
    const sonra = ozeti(app, id);
    expect(sonra.metadata.uyariGizli).toBe(true);
    expect(isWeak(sonra)).toBe(false);
    expect(sonra.metadata.lastUpdated).toBe(once.metadata.lastUpdated);
    expect(sonra.hlc).not.toBe(once.hlc);
    expect((await app.revealRecord(id)).data.parola).toBe('482913');

    await app.setWarningHidden(id, false);
    expect(ozeti(app, id).metadata).not.toHaveProperty('uyariGizli');
    expect(isWeak(ozeti(app, id))).toBe(true);
  });

  it('zaten öyleyse bir şey yazmamalı; olmayan kayıtta anlaşılır hata', async () => {
    const { app, id } = await kasa();
    const { hlc } = ozeti(app, id);
    await app.setWarningHidden(id, false);
    expect(ozeti(app, id).hlc).toBe(hlc);
    await expect(app.setWarningHidden('yok', true)).rejects.toThrow('Kayıt bulunamadı.');
  });

  it('formda parola değişince bayrak kalkmalı; yalnız ad ya da not değişince kalmalı', async () => {
    const { app, id } = await kasa();
    await app.setWarningHidden(id, true);
    // Form özetin metadata'sını (bayrak dahil) gönderir
    await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: '482913', not: 'şube 12' }, metadata: { ...ozeti(app, id).metadata, serviceName: 'Banka A.Ş.' } }, id);
    expect(ozeti(app, id).metadata.uyariGizli).toBe(true);

    await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: '111222' }, metadata: ozeti(app, id).metadata }, id);
    expect(ozeti(app, id).metadata).not.toHaveProperty('uyariGizli');
    expect(isWeak(ozeti(app, id))).toBe(true);
  });

  it('eklentide parola güncellenince bayrak kalkmalı, geri alınca geri gelmeli; aynı parolayla düzenlemede kalmalı', async () => {
    const { app, id } = await kasa();
    const gateway = createExtensionGateway(app);
    await app.setWarningHidden(id, true);

    await gateway({ type: 'kaydet', accountId: id, record: { serviceName: 'Banka', url: 'banka.com.tr', username: 'deniz', password: '482913' } });
    expect(ozeti(app, id).metadata.uyariGizli).toBe(true);

    await app.saveRecord({ data: { parola: '909090' } }, id, { undoable: true });
    expect(ozeti(app, id).metadata).not.toHaveProperty('uyariGizli');
    expect(await app.undoUpdate(id)).toBe('undone');
    expect(ozeti(app, id).metadata.uyariGizli).toBe(true);
  });

  it('tekrar eden parolada: gizleyen kayıt süzgeçten çıkmalı, aynı parolalı diğer kayıt uyarıyı göstermeye devam etmeli', async () => {
    const { app, id } = await kasa();
    const diger = await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: '482913' }, metadata: { serviceName: 'Banka 2' } });
    await app.setWarningHidden(id, true);
    expect(isReused(ozeti(app, id))).toBe(false);
    expect(isReused(ozeti(app, diger))).toBe(true);
  });

  it('kaydı yeniden kuran yollar bayrağı korumalı: Google Authenticator aktarması, silip geri alma, şifreli yedek', async () => {
    const { app, id } = await kasa();
    await app.setWarningHidden(id, true);
    await app.importRecords([{ id, data: { otp: 'otpauth://totp/Banka:deniz?secret=JBSWY3DPEHPK3PXP&issuer=Banka' } }]);
    expect(ozeti(app, id).metadata.uyariGizli).toBe(true);
    await app.deleteRecord(id);
    await app.restoreRecord(id);
    expect(ozeti(app, id).metadata.uyariGizli).toBe(true);

    const PAROLA = 'Çiçekli-Bahçe 2026!';
    const icerik = await app.readBackup((await app.createBackup(PAROLA)).text, PAROLA);
    const { app: yeni } = await kasa();
    await yeni.restoreBackup(icerik);
    expect(ozeti(yeni, id).metadata.uyariGizli).toBe(true);
  });

  it('önceki sürüm: bayrağı bilmeyen formu metadata\'yı olduğu gibi gönderir, bayrak kalır; önceki sürümün özetsiz yazdığı kayıtta da görünür', async () => {
    const test = testPlatform();
    const { app: once, id } = await kasa(test);
    await once.setWarningHidden(id, true);
    // Önceki sürümün formu: { ...record.metadata, serviceName, url }; bilmediği alanı korur
    await once.saveRecord({ data: { kullaniciAdi: 'deniz2', parola: '482913' }, metadata: { ...ozeti(once, id).metadata, serviceName: 'Banka' } }, id);
    expect(ozeti(once, id).metadata.uyariGizli).toBe(true);
    once.lock();

    const { storage } = test;
    const eski = (JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[]).map(({ summary: _s, summaryIv: _i, ...rest }) => rest);
    await storage.setItem('test.kayitlar', JSON.stringify(eski));
    const app = new VaultApp(test.platform, { backupIterations: async () => 1_000 });
    acik.push(app);
    await app.start();
    await app.unlock();
    expect(ozeti(app, id).metadata.uyariGizli).toBe(true);
    expect(isWeak(ozeti(app, id))).toBe(false);
    await waitFor(() => (JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[]).every((record) => record.summary !== undefined));
  });
});
