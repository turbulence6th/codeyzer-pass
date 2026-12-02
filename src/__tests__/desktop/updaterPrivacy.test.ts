// @vitest-environment node
import { existsSync, mkdtempSync } from 'node:fs';
import type { OutgoingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AppUpdater, Provider } from '../../../desktop/node_modules/electron-updater';
import type { AppAdapter } from '../../../desktop/node_modules/electron-updater/out/AppAdapter';
import type { ProviderRuntimeOptions } from '../../../desktop/node_modules/electron-updater/out/providers/Provider';
import { withoutInstallId } from '../../../desktop/src/updater';

// Electron'un paketi düz Node'da programın yolunu verir (yoksa indirmeye kalkar): updater.ts'in içe aktardıkları sahtesiyle
vi.mock('../../../desktop/node_modules/electron/index.js', () => ({ app: {}, autoUpdater: {} }));

/**
 * Güncelleme denetimi bir kuruluma bağlanamaz (MASAUSTU_UYGULAMASI.md 7.11; gizlilik politikası). electron-updater kurulum
 * başına rastgele bir kimlik üretir (userData/.updaterId) ve aşamalı dağıtım için her denetimde x-user-staging-id başlığıyla
 * gönderir: GitHub aynı kurulumun denetimlerini ağ adresi değişse de birleştirebilirdi. Aşamalı dağıtım kullanılmıyor;
 * withoutInstallId herkese aynı değeri gönderir ve kimlik dosyası yazılmaz. Gerçek electron-updater'la, sahte sağlayıcı ve
 * uygulamayla (ağ yok): kütüphane güncellenince alanın adı değişirse bu test kırmızı olur.
 */
const sentHeaders: Array<OutgoingHttpHeaders | null> = [];

class RecordingProvider extends Provider<any> {
  constructor(_options: unknown, _updater: unknown, runtimeOptions: ProviderRuntimeOptions) {
    super(runtimeOptions);
  }

  override setRequestHeaders(value: OutgoingHttpHeaders | null): void {
    sentHeaders.push(value);
    super.setRequestHeaders(value);
  }

  async getLatestVersion() {
    return { version: '4.0.0', files: [{ url: 'x.zip', sha512: 'yok' }], path: 'x.zip', sha512: 'yok', releaseDate: '2026-11-29T00:00:00.000Z' };
  }

  resolveFiles() {
    return [];
  }
}

class TestUpdater extends AppUpdater {
  constructor(adapter: AppAdapter) {
    super(null, adapter);
  }

  protected doDownloadUpdate(): never {
    throw new Error('indirilmez');
  }

  quitAndInstall(): void {}
}

function updaterIn(userData: string): TestUpdater {
  const adapter: AppAdapter = {
    version: '4.0.0',
    name: 'codeyzer-pass-test',
    isPackaged: true,
    appUpdateConfigPath: path.join(userData, 'app-update.yml'),
    userDataPath: userData,
    baseCachePath: userData,
    whenReady: async () => undefined,
    relaunch: () => undefined,
    quit: () => undefined,
    onQuit: () => undefined,
  };
  const updater = new TestUpdater(adapter);
  updater.logger = null;
  updater.setFeedURL({ provider: 'custom', updateProvider: RecordingProvider as never });
  return updater;
}

describe('güncelleyicinin kurulum kimliği', () => {
  it('kendi hâlinde kurulum başına rastgele kimlik gönderir ve dosyaya yazar (testin kendisini sınar)', async () => {
    const userData = mkdtempSync(path.join(tmpdir(), 'cz-kimlik-'));
    sentHeaders.length = 0;
    await updaterIn(userData).checkForUpdates();
    const id = sentHeaders.at(-1)?.['x-user-staging-id'];
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(id).not.toBe('00000000-0000-4000-8000-000000000000');
    expect(existsSync(path.join(userData, '.updaterId'))).toBe(true);
  });

  it('withoutInstallId ile herkes aynı değeri gönderir, kimlik dosyası yazılmaz', async () => {
    const userData = mkdtempSync(path.join(tmpdir(), 'cz-kimlik-'));
    sentHeaders.length = 0;
    const updater = updaterIn(userData);
    withoutInstallId(updater);
    const result = await updater.checkForUpdates();
    expect(result?.isUpdateAvailable).toBe(false);
    expect(sentHeaders.at(-1)?.['x-user-staging-id']).toBe('00000000-0000-4000-8000-000000000000');
    expect(existsSync(path.join(userData, '.updaterId'))).toBe(false);
  });
});
