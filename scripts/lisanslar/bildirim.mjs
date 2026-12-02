// Üçüncü taraf lisans bildiriminin diskten okunan kısmı (ARAYUZ_KURALLARI.md 5.10): kilit dosyaları, kurulu paketlerin
// package.json'ı ve lisans dosyaları. Küme ve kayıtlar kayitlar.mjs'te (saf), platform bileşenleri bilesenler.mjs'te; dosyayı
// yazan komut uret.mjs. Çıktı kararlıdır: sıralı, mutlak yol ve makine bilgisi yok; aynı kilit dosyasından her makinede aynı.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPONENTS } from './bilesenler.mjs';
import { componentRecords, isLicenseFile, packageRecords, reachablePackages, rootsOf } from './kayitlar.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../..');
/** Vite public/'i dist/'e kopyalar; dosya git'e girmez (.gitignore). */
export const OUTPUT = 'public/lisanslar.json';

/**
 * Dağıtılan paketler ve kökleri. Kök paket: arayüz, mobil kabuklar ve eklenti (Vite ve esbuild paketler; Capacitor'ın yerel
 * kodu da npm paketinden gelir). Masaüstü: ana süreç esbuild'le out/main.js'e paketlenir (desktop/derleme/ana-surec.mjs);
 * electron-builder node_modules kopyalamasın diye bütün paketleri devDependencies'tedir, derleme araçları BUILD_ONLY'de.
 */
export const SOURCES = [
  { dir: '.', fields: ['dependencies'] },
  { dir: 'desktop', fields: ['dependencies', 'devDependencies'] },
];

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** Bir kaynağın (kök ya da masaüstü) paketlerinin bilgileri: kurulu package.json ve kökteki lisans dosyaları. */
export function sourceInfos(root, { dir, fields }) {
  const base = path.join(root, dir);
  const lockFile = path.join(base, 'package-lock.json');
  if (!existsSync(lockFile)) throw new Error(`${path.join(dir, 'package-lock.json')} yok`);
  const lock = readJson(lockFile);
  const roots = rootsOf(readJson(path.join(base, 'package.json')), fields);
  return reachablePackages(lock, roots).map((location) => {
    const folder = path.join(base, location);
    const shown = path.join(dir, location);
    if (!existsSync(path.join(folder, 'package.json'))) {
      throw new Error(`${shown} kurulu değil: önce \`${dir === '.' ? 'npm install' : `npm --prefix ${dir} install`}\``);
    }
    const installed = readJson(path.join(folder, 'package.json'));
    const locked = lock.packages[location]?.version;
    // Pakete giren kurulu sürümdür; kilit dosyasıyla uyuşmuyorsa kurulum eskidir
    if (locked && installed.version !== locked) console.warn(`uyarı: ${shown} kurulu ${installed.version}, kilit dosyasında ${locked} (npm install)`);
    const files = readdirSync(folder)
      .filter((name) => isLicenseFile(name) && statSync(path.join(folder, name)).isFile())
      .map((name) => ({ name, text: readFileSync(path.join(folder, name), 'utf8') }));
    return { packageJson: installed, files };
  });
}

/** Bildirimin tamamı: npm paketleri, platform bileşenleri ve bileşenlerin paylaştığı lisans metinleri. */
export function buildNotice(root = ROOT) {
  const packages = packageRecords(SOURCES.flatMap((source) => sourceInfos(root, source)));
  const texts = { 'Apache-2.0': readFileSync(path.join(HERE, 'Apache-2.0.txt'), 'utf8') };
  const { components, licenseTexts } = componentRecords(COMPONENTS, texts);
  return { packages, components, licenseTexts };
}
