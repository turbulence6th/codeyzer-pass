// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), 'utf8');

/**
 * Mac'in ağ ve iCloud yardımcısının yetkileri (inceleme bulgusu H20; MASAUSTU_UYGULAMASI.md 7.7): paket iCloud'un üretim
 * ortamıyla, geliştirme derlemesi (build.mjs --gelistirme) geliştirme ortamıyla imzalanır; geliştirmenin kutuları gerçek
 * cihazlarınkinden ayrıdır. İki dosya yalnız ortamlarda ayrılır: kapsayıcı ya da servis bir dosyada değişip diğerinde
 * unutulmasın. İmzadaki değer derlemeden sonra codesign'la görülür (TEST_STRATEJISI.md 9.4).
 */
describe('ağ yardımcısının iCloud ortamı', () => {
  const production = read('desktop', 'mac', 'ag', 'CodeyzerPassAg.entitlements');
  const development = read('desktop', 'mac', 'ag', 'CodeyzerPassAg.gelistirme.entitlements');
  const value = (plist: string, key: string) => new RegExp(`<key>${key.replaceAll('.', '\\.')}</key>\\s*<string>([^<]*)</string>`).exec(plist)?.[1];

  it('paket üretim, geliştirme derlemesi geliştirme ortamında (iCloud ve bildirimler)', () => {
    expect(value(production, 'com.apple.developer.icloud-container-environment')).toBe('Production');
    expect(value(production, 'com.apple.developer.aps-environment')).toBe('production');
    expect(value(development, 'com.apple.developer.icloud-container-environment')).toBe('Development');
    expect(value(development, 'com.apple.developer.aps-environment')).toBe('development');
  });

  it('iki dosya yalnız ortamlarda ayrılır', () => {
    const asDevelopment = production
      .replace('<string>Production</string>', '<string>Development</string>')
      .replace('<string>production</string>', '<string>development</string>');
    expect(development).toBe(asDevelopment);
  });

  it('geliştirme derlemesi o dosyayla arşivlenir ve dışa aktarılmaz; paket Developer ID ile dışa aktarılır', () => {
    const build = read('desktop', 'derleme', 'build.mjs');
    expect(build).toContain("'CODE_SIGN_ENTITLEMENTS=CodeyzerPassAg.gelistirme.entitlements'");
    expect(build).toMatch(/if \(development\) \{\s*execFileSync\('ditto', \[path\.join\(archive, 'Products', 'Applications'/);
    expect(read('desktop', 'mac', 'ag', 'ExportOptions.plist')).toMatch(/<key>method<\/key>\s*<string>developer-id<\/string>/);
    // Xcode projesi paketin dosyasını kullanır; geliştirme yalnız komut satırından değiştirir
    expect(read('desktop', 'mac', 'ag', 'CodeyzerPassAg.xcodeproj', 'project.pbxproj')).not.toContain('gelistirme.entitlements');
  });
});
