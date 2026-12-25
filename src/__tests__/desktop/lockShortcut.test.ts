// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');
const kaynak = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

/**
 * Mac'in uygulama menüsündeki "Kasayı kilitle" (⌘L) arayüzün kısayol kuralına uyar: açık pencerede (kaydedilmemiş form, onay)
 * kilitlemez (ARAYUZ_KURALLARI.md 5.15). Ana süreç karar vermez, isteği arayüze ayrı kanaldan iletir, arayüz karar verir
 * (vaultKeys.ts › menuLockAllowed). Ekran kilidi, uyku ve menü çubuğu simgesinin "Kasayı kilitle"si her zaman kilitler.
 */
describe('menünün ⌘L kilidi arayüzün kuralına uyar', () => {
  it('uygulama menüsünün öğesi kısayol kanalını kullanır; menü çubuğu simgesi doğrudan kilitler', () => {
    const main = kaynak('desktop/src/main.ts');
    const menuItem = main.split('\n').find((line) => line.includes("accelerator: 'CmdOrCtrl+L'"));
    expect(menuItem).toContain('requestShortcutLock()');
    expect(main).toMatch(/function requestShortcutLock\(\): void \{\s*if \(window && !window\.isDestroyed\(\)\) window\.webContents\.send\('kasa:kilitle-kisayol'\);/);
    expect(main).toMatch(/label: t\('Kasayı kilitle'\), click: \(\) => requestLock\(\)/);
  });

  it('köprü kısayol kanalını onShortcutLock dinleyicilerine iletir', () => {
    const preload = kaynak('desktop/src/preload.ts');
    expect(preload).toContain("ipcRenderer.on('kasa:kilitle-kisayol', () => shortcutLockListeners.forEach((onLock) => onLock()));");
    expect(preload).toMatch(/onShortcutLock: \(onLock\) => \{\s*shortcutLockListeners\.add\(onLock\);/);
  });

  it('arayüz kısayol kilidini açık pencere yokken uygular', () => {
    const index = kaynak('src/index.tsx');
    expect(index).toMatch(/platform\.lockSignals\.onShortcutLock\(\(\) => \{\s*if \(menuLockAllowed\(modalOpen\(\)\)\) app\.lock\(\);/);
  });
});
