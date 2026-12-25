// Telefon paketinden Chrome eklentisinin dosyalarını çıkarır (IOS_UYGULAMASI.md 8.5, ANDROID_UYGULAMASI.md 14.4).
// Capacitor dist/'i olduğu gibi kopyalar; dist/ eklentinin de paketidir (AGENTS.md 10.3). Eklentinin manifesti, arka plan
// çalışanı, içerik betiği ve sayfa içi çerçeveleri telefonda hiç yüklenmez; Apple 21 Aralık 2026'da 4.0.6'yı "incelemede
// gizlenmiş özellik" diye reddetti (5.6), en güçlü aday bütün sitelere betik ekleyen bu manifestti. Capacitor her kopyadan
// sonra package.json › capacitor:copy:after'ı platformun adıyla çalıştırır (CAPACITOR_PLATFORM_NAME).
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Yalnız eklentinin kullandığı dosyalar (public/manifest.json'un andıkları ve dilleri; eklentisiz.test.mjs denetler). */
export const EXTENSION_ONLY = [
  'manifest.json',
  '_locales',
  'background.js',
  'contentScript.js',
  'inline.html',
  'inline.js',
  'kaydet.html',
  'kaydet.js',
];

/** Platformun web klasörü (Capacitor'ın kopyaladığı yer). */
export const PUBLIC_DIRS = {
  ios: 'ios/App/App/public',
  android: 'android/app/src/main/assets/public',
};

export function removeExtensionFiles(dir) {
  const removed = [];
  for (const name of EXTENSION_ONLY) {
    const file = path.join(dir, name);
    if (!existsSync(file)) continue;
    rmSync(file, { recursive: true, force: true });
    removed.push(name);
  }
  return removed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const platform = process.env.CAPACITOR_PLATFORM_NAME;
  const relative = PUBLIC_DIRS[platform];
  if (!relative) {
    console.log(`eklentisiz: ${platform ?? '(platform yok)'} için bir şey yapılmadı`);
  } else {
    const removed = removeExtensionFiles(path.join(process.env.CAPACITOR_ROOT_DIR ?? ROOT, relative));
    console.log(`eklentisiz: ${platform} paketinden çıkarıldı: ${removed.join(', ') || '(zaten yok)'}`);
  }
}
