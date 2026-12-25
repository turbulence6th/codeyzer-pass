// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import { chromeImportEntries } from '../../app/chromeImport';
import { SyncCoordinator } from '../../app/SyncCoordinator';
import { kayit, testPlatform } from './appTestHelpers';

/**
 * Chrome'dan parola aktarma, uygulama katmanı (YEDEK_VE_KURTARMA.md 3.19): dosya bellekte okunur, plan kasaya göre çıkar,
 * yalnız yeni kayıtlar kullanıcının değişikliği olarak yazılır; var olan kayıtlar değişmez.
 */
const dosya = (ad: string) => readFileSync(new URL(`../../../test-verileri/chrome-parolalari/${ad}`, import.meta.url), 'utf8');

const acik: VaultApp[] = [];
afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

async function kasa(test = testPlatform()) {
  const app = new VaultApp(test.platform, { now: () => Date.parse('2026-12-22T10:00:00Z'), backupIterations: async () => 1_000 });
  acik.push(app);
  await app.start();
  await app.createVault('Mac');
  return { ...test, app };
}

describe("VaultApp › Chrome'dan aktarma", () => {
  it('yeni kayıtları ekler, kasadakine dokunmaz; aynı dosyayı yeniden aktarmak bir şey eklemez', async () => {
    const { app } = await kasa();
    const github = await app.saveRecord(kayit('GitHub', 'deniz', 'Tz9#vQ2!pL@4', 'https://github.com'));
    const once = app.getState().records.find((record) => record.id === github);

    const plan = await app.chromeImportPlan(dosya('chrome.csv'));
    expect(plan).toMatchObject({ same: 1, duplicates: 1, empty: 1, conflicts: [] });
    expect(plan.add).toHaveLength(6);

    const added = await app.importChromePasswords(chromeImportEntries(plan, { includeConflicts: false }));
    expect(added).toBe(6);
    expect(app.getState().records).toHaveLength(7);
    // Var olan kayıt aynı damgayla duruyor
    expect(app.getState().records.find((record) => record.id === github)).toEqual(once);
    const banka = app.getState().records.find((record) => record.metadata.serviceName === 'bankam.com.tr');
    expect(banka?.metadata.lastUpdated).toBe('2026-12-22T10:00:00.000Z');
    // Dosyadaki not yeni kaydın notuna yazılır; özette yalnız var olduğu
    expect((await app.revealRecord(banka!.id)).data).toEqual({ kullaniciAdi: 'deniz.yilmaz', parola: 'Banka "tırnaklı" 2026', not: 'Müşteri no: 4411\nKart: 4444 **** 1234' });
    expect(banka).toMatchObject({ not: true });
    // Kasadaki kayda not yazılmaz (aynı parolalı satır atlanır)
    expect((await app.revealRecord(github)).data).not.toHaveProperty('not');

    const ikinci = await app.chromeImportPlan(dosya('chrome.csv'));
    expect(ikinci.add).toEqual([]);
    expect(ikinci.same).toBe(7);
  });

  it('farklı parolalı kayıt yalnız istenirse ayrı kayıt olarak eklenir; var olanın parolası değişmez', async () => {
    const { app } = await kasa();
    const github = await app.saveRecord(kayit('GitHub', 'deniz', 'kasadaki-parola', 'https://github.com'));

    const plan = await app.chromeImportPlan('name,url,username,password,note\ngithub.com,https://github.com/login,deniz,chromedaki-parola,eski hesap\n');
    expect(plan.conflicts.map((conflict) => [conflict.title, conflict.username, conflict.existing])).toEqual([['github.com', 'deniz', github]]);
    expect(await app.importChromePasswords(chromeImportEntries(plan, { includeConflicts: false }))).toBe(0);
    expect(app.getState().records).toHaveLength(1);

    expect(await app.importChromePasswords(chromeImportEntries(plan, { includeConflicts: true }))).toBe(1);
    const parolalar = await Promise.all(app.getState().records.map(async (record) => [record.id === github, (await app.revealRecord(record.id)).data.parola]));
    expect(parolalar.sort()).toEqual([
      [false, 'chromedaki-parola'],
      [true, 'kasadaki-parola'],
    ]);
    // Not yalnız ayrı eklenen yeni kayda yazılır, kasadakine değil
    const notlar = await Promise.all(app.getState().records.map(async (record) => [record.id === github, (await app.revealRecord(record.id)).data.not]));
    expect(notlar.sort()).toEqual([
      [false, 'eski hesap'],
      [true, undefined],
    ]);
  });

  it('karşılaştırma için yalnız aynı site ve kullanıcı adlı kayıtlar çözülür', async () => {
    const { app } = await kasa();
    const github = await app.saveRecord(kayit('GitHub', 'deniz', 'p', 'https://github.com'));
    await app.saveRecord(kayit('GitLab', 'deniz', 'p', 'https://gitlab.com'));
    await app.saveRecord(kayit('Banka', 'baska', 'p', 'https://bankam.com.tr'));
    const reveal = vi.spyOn(app, 'revealRecords');

    await app.chromeImportPlan(dosya('chrome.csv'));
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal.mock.calls[0][0]).toEqual([github]);
  });

  it('büyük dosyada hepsi yazılır; yükleme göstergesi iş boyunca açık, sonunda kapanır', async () => {
    const { app } = await kasa();
    const satirlar = Array.from({ length: 1200 }, (_, i) => `site${i}.com,https://site${i}.com/giris,kullanici${i},Parola-${i}`);
    const plan = await app.chromeImportPlan(['name,url,username,password', ...satirlar].join('\r\n'));
    expect(plan.add).toHaveLength(1200);

    const is = app.importChromePasswords(chromeImportEntries(plan, { includeConflicts: false }));
    expect(app.getState().busy).toBeGreaterThan(0);
    expect(await is).toBe(1200);
    expect(app.getState().busy).toBe(0);
    expect(app.getState().records).toHaveLength(1200);
  });

  it('bir parça yazılamazsa yazılanlar listede görünür ve eşitlenir; aynı dosya yeniden planlanınca yalnız kalanlar eklenir', async () => {
    const { app, storage } = await kasa();
    const metin = ['name,url,username,password', ...Array.from({ length: 300 }, (_, i) => `site${i}.com,https://site${i}.com/,kullanici${i},Parola-${i}`)].join('\n');
    const plan = await app.chromeImportPlan(metin);
    const changed = vi.spyOn(SyncCoordinator.prototype, 'changed');
    // İkinci parçanın yazılması düşer (disk dolu)
    const setItem = storage.setItem.bind(storage);
    let yazma = 0;
    storage.setItem = async (key, value) => {
      if (key === 'test.kayitlar' && ++yazma === 2) throw new Error('disk dolu');
      return setItem(key, value);
    };

    await expect(app.importChromePasswords(chromeImportEntries(plan, { includeConflicts: false }))).rejects.toThrow('disk dolu');
    expect(app.getState().records).toHaveLength(250);
    expect(changed).toHaveBeenCalled();
    expect(app.getState().busy).toBe(0);

    // Arayüz aynı dosyadan planı yeniden çıkarır: yazılanlar artık kasada, ikinci tıklama çift kayıt eklemez
    const yeniden = await app.chromeImportPlan(metin);
    expect(yeniden.same).toBe(250);
    expect(yeniden.add.map((entry) => entry.payload.data.kullaniciAdi)).toEqual(Array.from({ length: 50 }, (_, i) => `kullanici${250 + i}`));
    expect(await app.importChromePasswords(chromeImportEntries(yeniden, { includeConflicts: false }))).toBe(50);
    expect(app.getState().records).toHaveLength(300);
    changed.mockRestore();
  });

  it('Chrome dosyası olmayan dosya anlaşılır hatayla reddedilir', async () => {
    const { app } = await kasa();
    await expect(app.chromeImportPlan(dosya('baska-dosya.csv'))).rejects.toMatchObject({
      key: "Bu dosya tarayıcının parola dosyası değil. Tarayıcında Şifreleri dışa aktar'la indirilen CSV dosyasını seç.",
    });
  });

  it('kasa kilitliyken çalışmaz', async () => {
    const { app } = await kasa();
    const plan = await app.chromeImportPlan(dosya('chrome-eski.csv'));
    app.lock();
    await expect(app.chromeImportPlan(dosya('chrome-eski.csv'))).rejects.toMatchObject({ key: 'Kasa kilitli.' });
    await expect(app.importChromePasswords(chromeImportEntries(plan, { includeConflicts: false }))).rejects.toMatchObject({ key: 'Kasa kilitli.' });
  });
});
