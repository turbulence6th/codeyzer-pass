// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { RegistryOp } from '../../core';
import { testPlatform, waitFor } from './appTestHelpers';

/**
 * Cihazın Codeyzer Pass sürümünü duyurması (KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü; 27 Aralık 2026): sürüm platformdan
 * gelir (DeviceInfoService.appVersion), kilit açılınca listede duyurulandan farklıysa kendi duyurusuyla bir kez duyurulur. Bu
 * cihazın ayrıntısı sürümü kendisinden gösterir. Platform sürüm vermezse hiçbir şey duyurulmaz.
 */
const acik: VaultApp[] = [];
afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

async function ac(test: ReturnType<typeof testPlatform>, kur: boolean) {
  const app = new VaultApp(test.platform, { backupIterations: async () => 1_000 });
  acik.push(app);
  await app.start();
  if (kur) await app.createVault('Mac');
  else await app.unlock();
  return app;
}

/** Bu cihazın kendi duyuruları (cihaz listesinin deposundan), zaman sırasıyla. */
const duyurular = (test: ReturnType<typeof testPlatform>): RegistryOp[] =>
  (JSON.parse(test.storage.items.get('test.cihaz-listesi') ?? '[]') as RegistryOp[])
    .filter((op) => op.kind === 'add' && op.actor.deviceId === op.targetId)
    .sort((a, b) => (a.hlc < b.hlc ? -1 : 1));
const sonSurum = (test: ReturnType<typeof testPlatform>) => duyurular(test).at(-1)?.target?.appVersion;
const kendi = (app: VaultApp) => app.getState().devices.find((device) => device.isSelf);

describe('Codeyzer Pass sürümünün duyurulması', () => {
  it('kasa kurulunca sürüm duyurulur; bu cihazın ayrıntısı sürümü gösterir', async () => {
    const test = testPlatform({ appVersion: '4.2.0' });
    const app = await ac(test, true);

    await waitFor(() => sonSurum(test) === '4.2.0');
    expect(kendi(app)?.info.appVersion).toBe('4.2.0');
  });

  it('güncellemeden sonraki ilk açılışta yeni sürüm bir kez duyurulur; sürüm aynıysa yeniden duyurulmaz', async () => {
    const test = testPlatform({ appVersion: '4.2.0' });
    (await ac(test, true)).lock();
    await waitFor(() => sonSurum(test) === '4.2.0');
    const once = duyurular(test).length;

    test.platform.device.appVersion = async () => '4.2.1';
    const guncel = await ac(test, false);
    await waitFor(() => sonSurum(test) === '4.2.1');
    expect(duyurular(test)).toHaveLength(once + 1);
    expect(kendi(guncel)?.info.appVersion).toBe('4.2.1');
    guncel.lock();

    await ac(test, false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(duyurular(test)).toHaveLength(once + 1);
  });

  it('platform sürüm vermezse (tarayıcı) ya da okunamazsa duyurulmaz, ayrıntıda sürüm yok', async () => {
    const test = testPlatform();
    const app = await ac(test, true);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(duyurular(test).every((op) => op.target?.appVersion === undefined)).toBe(true);
    expect(kendi(app)?.info).not.toHaveProperty('appVersion');

    const bozuk = testPlatform();
    bozuk.platform.device.appVersion = async () => {
      throw new Error('okunamadı');
    };
    const bozukApp = await ac(bozuk, true);
    expect(kendi(bozukApp)?.info).not.toHaveProperty('appVersion');
  });
});
