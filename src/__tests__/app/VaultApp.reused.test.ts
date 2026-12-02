// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import { createExtensionGateway } from '../../app/extensionGateway';
import { autofillIdentities } from '../../app/autofill';
import { readRecordInfo, summarizeRecord } from '../../app/recordSummary';
import { isReused } from '../../app/recordView';
import { base64UrlToBytes, LocalCipher } from '../../core';
import type { RecordPayload, StoredRecord } from '../../core';
import { kayit, testPlatform, waitFor } from './appTestHelpers';

/**
 * Parola sağlığı (KASA_VE_ANAHTARLAR.md 3.6): güç düzeyi ve tekrar eden parolalar özetten gelir, parolalar çözülmez.
 * Tekrar eden parolalar parolanın yerel iziyle bulunur (özette, yerel anahtarla HMAC); iz listeye, eklentiye ve sistem
 * önerilerine çıkmaz, yalnız hangi kayıtların aynı parolayı paylaştığı çıkar.
 */
const acik: VaultApp[] = [];
afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

async function kasa(test = testPlatform()) {
  const app = new VaultApp(test.platform, { backupIterations: async () => 1_000 });
  acik.push(app);
  await app.start();
  await app.createVault('Mac');
  return { ...test, app };
}

const tekrar = (app: VaultApp) => Object.fromEntries(app.getState().records.map((record) => [record.metadata.serviceName, record.reusedWith?.length ?? 0]));

describe('tekrar eden parolalar', () => {
  it('aynı parolayı kullanan hesaplar birbirini göstermeli; silinen sayılmamalı, parola değişince grup güncellenmeli', async () => {
    const { app } = await kasa();
    const github = await app.saveRecord(kayit('GitHub', 'deniz', 'Ortak-Parola-77'));
    const banka = await app.saveRecord(kayit('Banka', 'deniz', 'Ortak-Parola-77'));
    const posta = await app.saveRecord(kayit('Posta', 'deniz', 'Ortak-Parola-77'));
    await app.saveRecord(kayit('Oyun', 'deniz', 'Baska-Parola-88'));
    await app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: '', otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' }, metadata: { serviceName: 'Kod' } });

    expect(tekrar(app)).toEqual({ GitHub: 2, Banka: 2, Posta: 2, Oyun: 0, Kod: 0 });
    expect(app.getState().records.find((record) => record.id === github)?.reusedWith?.sort()).toEqual([banka, posta].sort());
    expect(app.getState().records.filter(isReused).map((record) => record.metadata.serviceName).sort()).toEqual(['Banka', 'GitHub', 'Posta']);

    await app.deleteRecord(posta);
    expect(tekrar(app)).toEqual({ GitHub: 1, Banka: 1, Oyun: 0, Kod: 0 });

    await app.saveRecord(kayit('Banka', 'deniz', 'Yeni-Banka-Parolasi-2026'), banka);
    expect(tekrar(app)).toEqual({ GitHub: 0, Banka: 0, Oyun: 0, Kod: 0 });

    // Oyun'un parolası GitHub'ınkine değişince ikisi aynı grupta
    const oyun = app.getState().records.find((record) => record.metadata.serviceName === 'Oyun')?.id as string;
    await app.saveRecord(kayit('Oyun', 'deniz', 'Ortak-Parola-77'), oyun);
    expect(tekrar(app)).toEqual({ GitHub: 1, Banka: 0, Oyun: 1, Kod: 0 });
  });

  it('iz arayüzün durumuna, eklentiye ve sistem önerilerine çıkmamalı', async () => {
    const { app } = await kasa();
    await app.saveRecord(kayit('GitHub', 'deniz', 'Ortak-Parola-77', 'https://github.com'));
    await app.saveRecord(kayit('GitLab', 'deniz', 'Ortak-Parola-77', 'https://gitlab.com'));

    expect(app.getState().records.every((record) => !('iz' in record))).toBe(true);
    const gecit = createExtensionGateway(app);
    const cevaplar = await Promise.all([
      gecit({ type: 'hesaplar', urls: ['https://github.com'] }),
      gecit({ type: 'site-hesaplari', url: 'https://github.com/login' }),
      gecit({ type: 'ara', query: 'git' }),
    ]);
    for (const cevap of cevaplar) expect(JSON.stringify(cevap)).not.toMatch(/reusedWith|"iz"/);
    expect(JSON.stringify(autofillIdentities(app.getState().records, { apps: true, passkeys: true }))).not.toMatch(/reusedWith|"iz"/);
  });
});

describe('güç kuralı değişince (özetin sürümü)', () => {
  it('eski kuralla yazılmış özetler açılışta yeniden hesaplanmalı: düzey düzelmeli, iz eklenmeli, kayıt yeniden yazılmamalı', async () => {
    const test = testPlatform();
    const { app: once, storage, secrets } = await kasa(test);
    await once.saveRecord(kayit('Eski', 'oya', 'Parola1!'));
    await once.saveRecord(kayit('Eski 2', 'oya', 'Parola1!'));
    once.lock();
    // Önceki sürüm (özet v 1): eski güç kuralı "Parola1!"e güçlü diyordu, iz yoktu
    const { localKey } = JSON.parse(secrets.items.get('test.anahtarlar') as string) as { localKey: string };
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(localKey));
    const yeni = JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[];
    const eski = await Promise.all(
      yeni.map(async (record) => {
        const { payload } = await cipher.decryptRecord<RecordPayload>(record);
        return cipher.withSummary(record, { ...summarizeRecord(payload as RecordPayload), v: 1, guc: 'guclu' });
      })
    );
    await storage.setItem('test.kayitlar', JSON.stringify(eski));

    const app = new VaultApp(test.platform, { backupIterations: async () => 1_000 });
    acik.push(app);
    await app.start();
    await app.unlock();

    expect(app.getState().records.map((record) => [record.metadata.serviceName, record.guc, record.reusedWith?.length])).toEqual([
      ['Eski', 'zayif', 1],
      ['Eski 2', 'zayif', 1],
    ]);
    await waitFor(() =>
      (JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[]).every((record) => record.summary !== eski.find((each) => each.id === record.id)?.summary)
    );
    const sonra = JSON.parse(storage.items.get('test.kayitlar') as string) as StoredRecord[];
    // Aynı damga ve aynı şifreli içerik: eşitlenen bir değişiklik değil
    expect(sonra.map(({ id, hlc, iv, ciphertext }) => ({ id, hlc, iv, ciphertext }))).toEqual(eski.map(({ id, hlc, iv, ciphertext }) => ({ id, hlc, iv, ciphertext })));
    for (const record of sonra) expect(readRecordInfo(await cipher.decryptSummary(record))).toMatchObject({ guc: 'zayif', iz: expect.any(String) });
  });
});
