// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createExtensionGateway } from '../../app/extensionGateway';
import { VaultApp } from '../../app/VaultApp';
import type { RecordPayload, StoredRecord } from '../../core';
import { testPlatform, waitFor } from './appTestHelpers';

/**
 * Kaydın notu (KASA_VE_ANAHTARLAR.md 3.6): gizli alandır. Arayüzün durumunda (özette) yalnız var olduğu durur, not
 * "Göster"e basınca ya da kopyalanınca o kayıttan çözülür; eklentiye gitmez. Kaydı yeniden kuran her yol (formun önceki
 * sürümü, eklenti, içe aktarma, geri alma) notu korur; yedekle gider ve geri gelir.
 */
const NOT = 'Kurtarma kodları:\n1111-2222\n3333-4444\nMüşteri no: 4411';
const OTP = 'otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=GitHub';
const NOTLU: RecordPayload = {
  data: { kullaniciAdi: 'deniz', parola: 'Kedi-Balik-42!', not: NOT },
  metadata: { serviceName: 'GitHub', url: 'https://github.com' },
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
  const id = await app.saveRecord(NOTLU);
  return { ...test, app, id };
}

const notu = async (app: VaultApp, id: string) => (await app.revealRecord(id)).data.not;
const ozeti = (app: VaultApp, id: string) => app.getState().records.find((record) => record.id === id);

describe('kaydın notu', () => {
  it('özette yalnız var olduğu durmalı; not arayüzün durumunda olmamalı, istenince o kayıttan çözülmeli', async () => {
    const { app, id } = await kasa();
    const notsuz = await app.saveRecord({ data: { kullaniciAdi: 'ali', parola: 'p' }, metadata: { serviceName: 'Notsuz' } });

    expect(ozeti(app, id)).toMatchObject({ not: true });
    expect(ozeti(app, notsuz)).not.toHaveProperty('not');
    expect(JSON.stringify(app.getState())).not.toContain('Kurtarma');
    expect(await notu(app, id)).toBe(NOT);
  });

  it('kopyalama: not panoya gizli ve süreli yazılmalı (parola gibi); notsuz kayıtta anlaşılır hata', async () => {
    const { app, id, clipboard } = await kasa();
    await app.copyField(id, 'note');
    expect(clipboard.value).toBe(NOT);
    expect(clipboard.options).toMatchObject({ localOnly: true });

    const notsuz = await app.saveRecord({ data: { kullaniciAdi: 'ali', parola: 'p' }, metadata: { serviceName: 'Notsuz' } });
    await expect(app.copyField(notsuz, 'note')).rejects.toThrow('Bu kayıtta not yok.');
  });

  it('formdan silinen not kayıttan kalkmalı, özetteki bayrak da', async () => {
    const { app, id } = await kasa();
    await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: 'Kedi-Balik-42!', not: undefined } }, id);

    expect(await notu(app, id)).toBeUndefined();
    expect(ozeti(app, id)).not.toHaveProperty('not');
  });

  it('kaydı yeniden kuran her yol notu korumalı (önceki sürümün formu notu göndermez)', async () => {
    const { app, id } = await kasa();
    const gateway = createExtensionGateway(app);

    // Önceki sürümün formu: data { kullaniciAdi, parola, otp }; not verilmez, kayıttaki gibi kalır
    await app.saveRecord({ data: { kullaniciAdi: 'deniz2', parola: 'Yeni-Parola-2026', otp: OTP }, metadata: { serviceName: 'GitHub', url: 'https://github.com' } }, id);
    expect(await notu(app, id)).toBe(NOT);

    // Eklentiden düzenleme ve "Güncelle", geri alma
    await gateway({ type: 'kaydet', accountId: id, record: { serviceName: 'GitHub', url: 'github.com', username: 'deniz3', password: 'Ucuncu-3' } });
    expect(await notu(app, id)).toBe(NOT);
    await app.saveRecord({ data: { parola: 'Dorduncu-4' } }, id, { undoable: true });
    expect(await app.undoUpdate(id)).toBe('undone');
    expect(await notu(app, id)).toBe(NOT);

    // Google Authenticator aktarması: yalnız kod
    await app.importRecords([{ id, data: { otp: OTP.replace('GitHub:deniz', 'GitHub:deniz3') } }]);
    expect(await notu(app, id)).toBe(NOT);

    // Silme ve geri alma
    await app.deleteRecord(id);
    await app.restoreRecord(id);
    expect(await notu(app, id)).toBe(NOT);
    expect(ozeti(app, id)).toMatchObject({ not: true });
  });

  it('eklentiye not gitmemeli: hesap listesi, kaydı getirme ve kimlik bilgisi notsuz', async () => {
    const { app, id } = await kasa();
    const gateway = createExtensionGateway(app);
    const cevaplar = [
      await gateway({ type: 'hesaplar' }),
      await gateway({ type: 'ara', query: 'github' }),
      await gateway({ type: 'kayit-getir', accountId: id }),
      await gateway({ type: 'kimlik-bilgisi', accountId: id }),
    ];
    for (const cevap of cevaplar) {
      expect(cevap).not.toHaveProperty('error');
      expect(JSON.stringify(cevap)).not.toContain('Kurtarma');
    }
  });

  it('şifreli yedekle gitmeli ve geri yüklenince gelmeli', async () => {
    const { app, id } = await kasa();
    const PAROLA = 'Çiçekli-Bahçe 2026!';
    const icerik = await app.readBackup((await app.createBackup(PAROLA)).text, PAROLA);
    expect(icerik.records.find((record) => record.id === id)?.payload.data.not).toBe(NOT);

    const { app: yeni } = await kasa();
    expect(await yeni.restoreBackup(icerik)).toMatchObject({ added: 1 });
    expect(await notu(yeni, id)).toBe(NOT);
    expect(ozeti(yeni, id)).toMatchObject({ not: true });
  });

  it('önceki sürümün özetsiz yazdığı notlu kayıt açılışta bayrağıyla görünmeli; not korunmalı', async () => {
    const test = testPlatform();
    const { app: once, id } = await kasa(test);
    once.lock();
    const { storage } = test;
    const eski = (JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[]).map(({ summary: _s, summaryIv: _i, ...rest }) => rest);
    await storage.setItem('test.kayitlar', JSON.stringify(eski));
    const app = new VaultApp(test.platform, { backupIterations: async () => 1_000 });
    acik.push(app);
    await app.start();
    await app.unlock();

    expect(ozeti(app, id)).toMatchObject({ not: true });
    await waitFor(() => (JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[]).every((record) => record.summary !== undefined));
    expect(await notu(app, id)).toBe(NOT);
  });
});
