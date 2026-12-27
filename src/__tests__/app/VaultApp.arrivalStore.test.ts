// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import { kayit, testPlatform, waitFor } from './appTestHelpers';

/**
 * Geliş sırası deposunun okunması (POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor; 4960d21 incelemesi, bulgu 2 ve 3): sıra yalnız
 * bilgidir, kaybolması kilidi açmayı engellememeli; kasa silinince eski kasanın sayacı ve halkası geri gelmemeli.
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

function uygulama(platform: ReturnType<typeof testPlatform>['platform']): VaultApp {
  const app = new VaultApp(platform, { backupIterations: async () => 1_000 });
  acik.push(app);
  return app;
}

describe('geliş sırası deposu', () => {
  it('giden kutusu okunamazsa kilit yine açılmalı: sayaç diskteki sıralardan devam etmeli (bulgu 2)', async () => {
    const test = testPlatform();
    const ilk = uygulama(test.platform);
    await ilk.start();
    await ilk.createVault('Mac');
    await ilk.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    ilk.lock();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const diskte = (JSON.parse(test.storage.items.get('test.kayitlar') as string) as Array<{ n?: number }>).reduce((max, record) => Math.max(max, record.n ?? 0), 0);
    expect(diskte).toBeGreaterThan(0);

    // Uygulama yeniden açılır; sıra deposunun tabanı için giden kutusundaki mektupların sırası okunamıyor (depo kilitli, disk
    // hatası)
    const yeni = uygulama(test.platform);
    (yeni as unknown as { post: { maxSeq(): Promise<number> } }).post.maxSeq = () => Promise.reject(new Error('Depo okunamadı.'));
    await yeni.start();
    await yeni.unlock();
    expect(yeni.getState().phase).toBe('unlocked');
    await yeni.saveRecord(kayit('Slack', 'deniz', 's2', 'slack.com'));
    await waitFor(() => (JSON.parse(test.storage.items.get('test.kayitlar') as string) as Array<{ n?: number }>).some((record) => (record.n ?? 0) > diskte));
  });

  it('sıra deposu hiç okunamazsa kilit yine açılmalı; bu açılışta yazılan kayıt sırasız yazılmalı (eşin eski sırası onu kapsamasın)', async () => {
    const test = testPlatform();
    const ilk = uygulama(test.platform);
    await ilk.start();
    await ilk.createVault('Mac');
    await ilk.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    ilk.lock();
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Sayaç diskteki kayıtların sırasından büyük olabilir (cihaz listesi işlemleri de sayar, eşlerin sırası onu taşır): diskteki
    // en büyük sıradan devam etmek eşin eski sırasının kapsadığı bir sıra verebilirdi, yeni kayıt yanlışlıkla "Eşitlendi" görünürdü
    const yeni = uygulama(test.platform);
    (yeni as unknown as { arrivalInfo(): Promise<never> }).arrivalInfo = () => Promise.reject(new Error('Depo okunamadı.'));
    await yeni.start();
    await yeni.unlock();
    expect(yeni.getState().phase).toBe('unlocked');
    const slack = await yeni.saveRecord(kayit('Slack', 'deniz', 's2', 'slack.com'));
    const diskte = JSON.parse(test.storage.items.get('test.kayitlar') as string) as Array<{ id: string; n?: number }>;
    expect(diskte.find((record) => record.id === slack)?.n).toBeUndefined();
  });

  it('kasa silinirken süren okuma eski kasanın sayacını ve halkasını geri getirmemeli (bulgu 3)', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    await app.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    app.lock();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(test.storage.items.get('test.gelis-sirasi')).toBeDefined();

    // Yeniden açılan uygulama sırayı okurken (yavaş depo) kasa silinir
    const getItem = test.storage.getItem.bind(test.storage);
    let birak: () => void = () => undefined;
    const bekle = new Promise<void>((resolve) => (birak = resolve));
    test.storage.getItem = async (key: string) => {
      if (key === 'test.gelis-sirasi') await bekle;
      return getItem(key);
    };
    const yeni = uygulama(test.platform);
    const basla = yeni.start();
    await new Promise((resolve) => setTimeout(resolve, 20));
    test.storage.getItem = getItem;
    await yeni.resetDevice();
    birak();
    await basla;
    await new Promise((resolve) => setTimeout(resolve, 50));
    // Eski kasanın sayacı yeni kasaya geçmez, depoya da yazılmaz
    expect(test.storage.items.get('test.gelis-sirasi')).toBeUndefined();
    await yeni.createVault('Mac');
    expect((yeni as unknown as { arrivals?: { n: number; ring: unknown[] } }).arrivals?.ring ?? []).toHaveLength(0);
  });

  it('sıra deposu okunmadan uygulanan cihaz listesi işlemi de sırasını almalı (okununca eklenir; yoksa hiç onarılmazdı)', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    type Ic = {
      arrivals?: { n: number; ops?: Array<[string, number, string?]> };
      arrivalsLoading?: Promise<unknown>;
      session?: { engine: { arrivalCount(): number } };
      noteOpArrivals(opIds: string[], n: number, src: string | undefined, current: ReadonlySet<string>): void;
      arrivalInfo(): Promise<{ ops?: Array<[string, number, string?]> }>;
    };
    const ic = app as unknown as Ic;
    await ic.arrivalInfo();
    const opId = 'esin-islemi';
    // Depo henüz okunmamış (kilit yeni açıldı, okuma sürüyor) ve işlem tam o arada uygulanır
    ic.arrivals = undefined;
    ic.arrivalsLoading = undefined;
    test.storage.items.delete('test.gelis-sirasi');
    const n = (ic.session?.engine.arrivalCount() ?? 0) + 1;
    ic.noteOpArrivals([opId], n, 'eş', new Set([opId]));
    const log = await ic.arrivalInfo();
    expect(log.ops).toContainEqual([opId, n, 'eş']);
  });
});
