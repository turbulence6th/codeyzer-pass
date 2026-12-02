// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Güncelleme kasanın anahtarlarına erişimi bozmaz (MASAUSTU_UYGULAMASI.md 7.11; KASA_VE_ANAHTARLAR.md 3.2). Güncelleme
 * yalnız uygulamanın dosyalarını değiştirir: kasa ve anahtarlar kullanıcı veri klasöründe (ürün adından), Mac'te kasa
 * anahtarlarını saran anahtar güvenlik çipinde ve veri koruma anahtar zincirindedir. Çipteki anahtara erişim uygulamanın
 * imzasının özetine, sürümüne ya da yoluna değil, uygulama kimliği yetkisine (takım ve paket kimliği; gömülü profilden) bağlıdır;
 * safeStorage'ın giriş anahtar zincirindeki öğesi de uygulamanın belirlenmiş gereksinimine (aynı kimlik, aynı takımın Developer
 * ID'si). Squirrel.Mac yeni sürümü ancak aynı Developer ID ve kimlikle imzalıysa kurar. Buradaki değerlerden biri değişirse
 * güncellenen uygulama kasayı açamazdı: değişiklik bilinçli olmalı.
 */
const ROOT = path.join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
const build = JSON.parse(read('desktop/package.json')).build;

describe('güncellemede değişmemesi gerekenler', () => {
  it('paket kimliği ve ürün adı (veri klasörü ve anahtar zinciri öğesinin adı) sabit', () => {
    expect(build.appId).toBe('com.codeyzer.pass');
    expect(build.productName).toBe('Codeyzer Pass');
  });

  it("Mac: Developer ID (takım 4JNG5348BY), gömülü profil; güncellemenin zip'i ve DMG aynı imzalı uygulamadan, DMG güncelleme listesine girmez", () => {
    expect(build.mac.identity).toMatch(/\(4JNG5348BY\)$/);
    expect(build.mac.provisioningProfile).toBe('out/CodeyzerPass.provisionprofile');
    expect(build.mac.target).toEqual([
      { target: 'dmg', arch: ['arm64'] },
      { target: 'zip', arch: ['arm64'] },
    ]);
    expect(build.dmg.writeUpdateInfo).toBe(false);
    // Notarizasyon yalnız bayrakla (derleme/mac-paket.mjs: CZ_NOTARIZE=1); yerel deneme derlemesi Apple'a göndermez
    expect(build.mac.notarize).toBe(false);
  });

  it('Mac: imza uygulama kimliği yetkisini taşır (veri koruma anahtar zincirinin erişim grubu)', () => {
    const entitlements = read('desktop/mac/entitlements.mac.plist');
    expect(entitlements).toMatch(/<key>com\.apple\.application-identifier<\/key>\s*<string>4JNG5348BY\.com\.codeyzer\.pass<\/string>/);
    expect(entitlements).not.toContain('keychain-access-groups');
  });

  it("Mac: çipteki anahtar etiketle bulunur; etiket sürüm, yol ya da imza taşımaz, erişim grubu uygulamanın varsayılanı", () => {
    const native = read('desktop/mac/oneriler/oneriler.mm');
    expect(native).toContain('[@"com.codeyzer.pass.kasa." stringByAppendingString:Text(name)]');
    expect(native).not.toContain('kSecAttrAccessGroup');
    // Oluşturma, açma ve silme veri koruma anahtar zincirinde, bu cihaza bağlı ve kullanıcının varlığını sorarak
    expect(native.match(/kSecUseDataProtectionKeychain: @YES/g)?.length).toBeGreaterThanOrEqual(3);
    expect(native).toContain('kSecAttrAccessibleWhenUnlockedThisDeviceOnly');
    expect(native).toContain('kSecAccessControlPrivateKeyUsage | kSecAccessControlUserPresence');
  });

  it('Windows: indirilen kurucunun IV imzası yayıncının adıyla denetlenir', () => {
    expect(build.win.signtoolOptions.publisherName).toEqual(['CN=Abdullah Oğuz Tanrıkulu, O=Abdullah Oğuz Tanrıkulu, L=Ankara, C=TR']);
    expect(build.win.verifyUpdateCodeSignature).not.toBe(false);
  });

  it("Windows: Program Files'a, bilgisayar geneline kurulur; güncelleme yönetici onayıyla ve sessiz kurulur (MASAUSTU_WINDOWS.md 7.9)", () => {
    expect(build.nsis).toMatchObject({ oneClick: false, perMachine: true, allowToChangeInstallationDirectory: false, runAfterFinish: true });
    // Güncelleme listesine isAdminRightsRequired yalnız bununla yazılır (app-builder-lib NsisTarget): güncelleyici kurucuyu
    // doğrudan elevate.exe ile başlatır; yazılmasaydı önce yükseltmeden dener, hata gelene kadar uygulama kapanmış olabilirdi
    expect(build.nsis.packElevateHelper).toBe(true);
    // Sessiz ve sonra aç: yardımlı kurulumun sihirbazı bitiş sayfasında beklemez, uygulama kullanıcı olarak yeniden açılır
    expect(read('desktop/src/updater.ts')).toContain('updater.quitAndInstall(true, true)');
  });

  it('dosya adları GitHub\'ın kabul ettiği karakterlerle (güncelleme listesindeki adla yüklenen dosya aynı olsun)', () => {
    for (const pattern of [build.mac.artifactName, build.nsis.artifactName, build.deb.artifactName, build.rpm.artifactName]) {
      expect(pattern.replace(/\$\{\w+\}/g, 'x')).toMatch(/^[0-9A-Za-z._-]+$/);
    }
  });

  it('paket derlemeleri hiçbir şey yayımlamaz (yükleme yayın adımında elle)', () => {
    const scripts = JSON.parse(read('desktop/package.json')).scripts;
    expect(scripts['paket:win']).toContain('--publish never');
    expect(scripts['paket:linux']).toContain('--publish never');
    expect(read('desktop/derleme/mac-paket.mjs')).toContain("'--publish', 'never'");
  });

  it('Linux: deb güncellemesi pkexec ister (Ubuntu 24.04 ve sonrasında ayrı paket)', () => {
    expect(build.deb.depends).toContain('pkexec | policykit-1');
    expect(build.rpm.depends).toContain('polkit');
  });
});
