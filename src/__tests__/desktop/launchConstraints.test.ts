// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  APP_IDENTIFIER,
  APPLE_TEAM,
  BROWSERS,
  DEVELOPMENT_BROWSERS,
  DEVELOPMENT_ELECTRON,
  bridgeParentConstraint,
  plist,
  syncParentConstraint,
} from '../../../desktop/derleme/baslatma-kisitlari.mjs';
import { APPLE_TEAM as CODE_SIGNATURE_TEAM } from '../../../desktop/src/codeSignatures';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), 'utf8');

/**
 * macOS başlatma kısıtları (desktop/derleme/baslatma-kisitlari.mjs; inceleme bulguları H20, H23): çekirdek Chrome köprüsünü
 * yalnız imzalı bir tarayıcı, ağ yardımcısını yalnız Developer ID'li Codeyzer Pass başlatınca açar. Kısıtın çekirdekte
 * uygulandığı uçtan uca testte denenir (src/__tests__/uctan-uca/eklenti.test.ts).
 */
describe('başlatma kısıtları', () => {
  it("köprünün kısıtındaki tarayıcılar köprünün çalışma anındaki listesiyle aynı (apple/…/codeyzer-pass-host/main.swift)", () => {
    const bridge = read('apple', 'Sources', 'codeyzer-pass-host', 'main.swift');
    const listed = /let browsers[^=]*= \[([\s\S]*?)\n\]/.exec(bridge)?.[1] ?? '';
    const runtime = [...listed.matchAll(/\("([A-Z0-9]{10})", \[([^\]]*)\]\)/g)].map(([, team, identifiers]) => ({
      team,
      identifiers: [...identifiers!.matchAll(/"([^"]+)"/g)].map(([, identifier]) => identifier),
    }));
    expect(runtime).toEqual(BROWSERS);
    const development = /#if GELISTIRME([\s\S]*?)#endif/.exec(bridge)?.[1] ?? '';
    expect([...development.matchAll(/identifier \\"([^\\]+)\\"/g)].map(([, identifier]) => identifier)).toEqual(DEVELOPMENT_BROWSERS);
  });

  it('paketli köprü yalnız takımıyla birlikte tarayıcı kimliklerini kabul eder; imzasız tarayıcılar yalnız geliştirmede', () => {
    const production = bridgeParentConstraint(false);
    expect(production).toEqual({
      '$or-array': BROWSERS.map(({ team, identifiers }) => ['$and', { 'team-identifier': team, 'signing-identifier': { $in: identifiers } }]),
    });
    expect(JSON.stringify(production)).not.toMatch(/Chrome for Testing|Chromium/);
    expect(bridgeParentConstraint(true)['$or-array'].at(-1)).toEqual(['$and', { 'signing-identifier': { $in: DEVELOPMENT_BROWSERS } }]);
  });

  it('ağ yardımcısını yalnız Developer ID imzalı Codeyzer Pass başlatır; geliştirme derlemesi geliştirme Electron’unu da kabul eder', () => {
    const app = { 'team-identifier': APPLE_TEAM, 'signing-identifier': APP_IDENTIFIER, 'validation-category': 6 };
    expect(syncParentConstraint(false)).toEqual(app);
    expect(syncParentConstraint(true)).toEqual({ '$or-array': [['$and', app], ['$and', { 'signing-identifier': DEVELOPMENT_ELECTRON }]] });
    // Takım ve uygulamanın kimliği tek kaynaktan: imza denetimi ve paketin ayarı
    expect(APPLE_TEAM).toBe(CODE_SIGNATURE_TEAM);
    expect(JSON.parse(read('desktop', 'package.json')).build.appId).toBe(APP_IDENTIFIER);
  });

  it('kısıt XML property list olarak yazılır', () => {
    expect(plist({ a: ['x<&>', 6, { b: 'c' }] })).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
        '<plist version="1.0">',
        '<dict>',
        '\t<key>a</key>',
        '\t<array>',
        '\t\t<string>x&lt;&amp;&gt;</string>',
        '\t\t<integer>6</integer>',
        '\t\t<dict>',
        '\t\t\t<key>b</key>',
        '\t\t\t<string>c</string>',
        '\t\t</dict>',
        '\t</array>',
        '</dict>',
        '</plist>',
        '',
      ].join('\n'),
    );
    expect(() => plist({ a: true })).toThrow(/desteklenmeyen/);
  });

  it.runIf(process.platform === 'darwin')("kısıtları macOS'un codesign'ı geçerli sayar (bilinmeyen anahtar yok)", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-kisit-'));
    try {
      for (const development of [false, true]) {
        for (const [name, value] of [
          ['kopru', bridgeParentConstraint(development)],
          ['esitleme', syncParentConstraint(development)],
        ] as const) {
          const file = path.join(dir, `${name}-${development}.plist`);
          writeFileSync(file, plist(value));
          // Geçersiz kısıtta codesign 0 koduyla çıkar, hatayı standart hataya yazar: iki çıktı da boş olmalı
          const result = spawnSync('codesign', ['--validate-constraint', file], { encoding: 'utf8' });
          expect({ status: result.status, output: result.stdout + result.stderr }).toEqual({ status: 0, output: '' });
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === 'darwin')('geçersiz kısıtı codesign reddeder (yukarıdaki denetim boşa geçmesin)', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-kisit-'));
    try {
      const file = path.join(dir, 'gecersiz.plist');
      writeFileSync(file, plist({ $or: [{ 'signing-identifier': 'a' }] }));
      expect(spawnSync('codesign', ['--validate-constraint', file], { encoding: 'utf8' }).stderr).toMatch(/failed validation/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("köprü ve ağ yardımcısı kısıtla imzalanır; paketleme köprüyü yeniden imzalamaz (desktop/derleme/build.mjs, package.json)", () => {
    const build = read('desktop', 'derleme', 'build.mjs');
    expect(build).toContain("'--launch-constraint-parent', bridgeConstraint, bridge");
    expect(build).toContain("'--launch-constraint-parent', syncConstraint, syncApp");
    const signIgnore: string[] = JSON.parse(read('desktop', 'package.json')).build.mac.signIgnore;
    const ignored = (file: string) => signIgnore.some((pattern) => new RegExp(pattern).test(file));
    expect(ignored('/paket/Codeyzer Pass.app/Contents/MacOS/Codeyzer Pass Bridge')).toBe(true);
    expect(ignored('/paket/Codeyzer Pass.app/Contents/Helpers/Codeyzer Pass Sync.app')).toBe(true);
    expect(ignored('/paket/Codeyzer Pass.app/Contents/MacOS/Codeyzer Pass')).toBe(false);
  });
});
