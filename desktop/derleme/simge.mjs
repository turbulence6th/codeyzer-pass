// Mac uygulamasının simgesi (MASAUSTU_UYGULAMASI.md 7.7; ARAYUZ_KURALLARI.md 5.7). Paketin simgesi Icon Composer belgesidir
// (mac/icon.icon; package.json › mac.icon): electron-builder actool'la Assets.car derler, Info.plist'e CFBundleIconName yazar.
// Eski biçimi (.icns) macOS 26 ve sonrası küçük boyutta gri bir kutuya küçültüyordu (1x ekranda 16, 20 ve 32 pt; Finder
// listesi, menüler); yeni biçimi her boyda kendisi çizer. Codeyzer Screen'in yolu (afterPack.cjs › useFullLegacyIcns,
// copyAppIconInto). Testler: src/__tests__/desktop/macIcon.test.ts.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Icon Composer belgesi ve eski biçimin tam yedeği (scripts/uygulama-simgeleri.mjs üretir). */
export const ICON_DOCUMENT = path.join(desktop, 'mac', 'icon.icon');
export const FULL_ICNS = path.join(desktop, 'mac', 'icon.icns');
/** electron-builder'ın yazdığı adlar (macPackager › applyCommonInfo): CFBundleIconName ve CFBundleIconFile. */
export const ICON_NAME = 'Icon';
export const ICNS_NAME = 'icon.icns';

const plistOf = (app) => path.join(app, 'Contents', 'Info.plist');
const resourcesOf = (app) => path.join(app, 'Contents', 'Resources');
const stringValue = (plist, key) => new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(plist)?.[1] ?? null;

/**
 * macOS 15 yedeği: Icon Composer belgesinden actool'un ürettiği yedek .icns yalnız 16, 32, 128 ve 256 px taşır
 * (`--minimum-deployment-target 26.0`; ölçüldü): yeni biçimi okumayan macOS 13–15 büyük boyutta (Finder'ın büyük simgesi,
 * Bilgi Al) 256'dan büyütürdü. Yerine tam .icns'imiz (16–1024) konur; macOS 26 ve sonrası Assets.car'ı kullanır. Eski
 * biçimde (CFBundleIconName yok) dokunulmaz. Paketin afterPack'i (paket-kancasi.mjs) imzadan önce çağırır.
 * @returns değiştirildiyse true
 */
export function useFullLegacyIcns(app, fullIcns = FULL_ICNS) {
  const plist = readFileSync(plistOf(app), 'utf8');
  if (stringValue(plist, 'CFBundleIconName') === null) return false;
  copyFileSync(fullIcns, path.join(resourcesOf(app), stringValue(plist, 'CFBundleIconFile') ?? ICNS_NAME));
  return true;
}

/** Info.plist'e (XML) simge anahtarları: varsa değeri değişir, yoksa en dıştaki sözlüğün sonuna eklenir. */
export function withIconKeys(plist) {
  let out = plist;
  for (const [key, value] of [
    ['CFBundleIconFile', ICNS_NAME],
    ['CFBundleIconName', ICON_NAME],
  ]) {
    const existing = new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`);
    if (existing.test(out)) {
      out = out.replace(existing, `$1${value}$2`);
    } else {
      const end = out.lastIndexOf('</dict>');
      if (end < 0) throw new Error('Info.plist XML değil: simge anahtarları yazılamadı.');
      out = `${out.slice(0, end)}\t<key>${key}</key>\n\t<string>${value}</string>\n${out.slice(end)}`;
    }
  }
  return out;
}

/**
 * Yardımcının simgesi: eşitleme yardımcısı (Codeyzer Pass Sync.app) Sistem Ayarları'nın Yerel Ağ ve Güvenlik Duvarı
 * listelerinde ve izin pencerelerinde kendi adıyla görünür; paketinde simge yoktu, sistem boş ızgara çiziyordu (kurulu 4.0.0'da
 * `NSWorkspace.icon(forFile:)` ile ölçüldü). Ana uygulamanınkiyle aynı dosyalar konur: aynı belgeden derlenen Assets.car ve
 * tam .icns. Yardımcı electron-builder'ın imzasının dışında (mac.signIgnore): derleme betiği (build.mjs) bunu son imzadan önce
 * çağırır, imza kaynaklarla birlikte mühürler.
 */
export function installAppIcon(app, { assetCatalog, icns = FULL_ICNS }) {
  mkdirSync(resourcesOf(app), { recursive: true });
  writeFileSync(path.join(resourcesOf(app), 'Assets.car'), assetCatalog);
  copyFileSync(icns, path.join(resourcesOf(app), ICNS_NAME));
  writeFileSync(plistOf(app), withIconKeys(readFileSync(plistOf(app), 'utf8')));
}

/** Icon Composer belgesini electron-builder'ın kendi işleviyle derler (actool; Xcode 26 ve sonrası): ana uygulamanınkiyle aynı yol. */
export async function compileIconDocument(document = ICON_DOCUMENT) {
  const require = createRequire(path.join(desktop, 'package.json'));
  const { generateAssetCatalogForIcon } = require('app-builder-lib/out/util/macosIconComposer.js');
  return generateAssetCatalogForIcon(document);
}

/** Paketteki uygulamanın (ya da yardımcının) simgesinde eksik olanlar; boşsa tamam (derleme/mac-paket.mjs denetler). */
export function iconProblems(app, fullIcns = FULL_ICNS) {
  const name = path.basename(app);
  if (!existsSync(plistOf(app))) return [`${name}: Info.plist yok`];
  const plist = readFileSync(plistOf(app), 'utf8');
  const problems = [];
  if (stringValue(plist, 'CFBundleIconName') !== ICON_NAME) problems.push(`${name}: Info.plist › CFBundleIconName "${ICON_NAME}" değil`);
  if (!existsSync(path.join(resourcesOf(app), 'Assets.car'))) problems.push(`${name}: Contents/Resources/Assets.car yok`);
  const icns = path.join(resourcesOf(app), stringValue(plist, 'CFBundleIconFile') ?? ICNS_NAME);
  if (!existsSync(icns) || !readFileSync(icns).equals(readFileSync(fullIcns))) problems.push(`${name}: ${path.basename(icns)} tam yedek (mac/icon.icns) değil`);
  return problems;
}
