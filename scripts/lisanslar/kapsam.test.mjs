// @vitest-environment node
// Lisans bildiriminin kapsamı, deponun kendisine karşı (ARAYUZ_KURALLARI.md 5.10): kod yeni bir paket ya da Gradle
// kütüphanesi kullanmaya başlayınca bildirim eksik kalmasın. Küme kilit dosyasından hesaplanır (node_modules okunmaz).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COMPONENTS } from './bilesenler.mjs';
import { OUTPUT, SOURCES } from './bildirim.mjs';
import { reachablePackages, rootsOf } from './kayitlar.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (file) => JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'));

/** Bildirimdeki npm paketlerinin adları (kök ve masaüstü), kilit dosyalarından. */
function noticePackageNames() {
  const names = new Set();
  for (const { dir, fields } of SOURCES) {
    const lock = readJson(path.join(dir, 'package-lock.json'));
    for (const location of reachablePackages(lock, rootsOf(readJson(path.join(dir, 'package.json')), fields))) {
      names.add(location.slice(location.lastIndexOf('node_modules/') + 'node_modules/'.length));
    }
  }
  return names;
}

/** Klasördeki dağıtılan TypeScript kaynakları (testler ve tür bildirimleri hariç). */
function sources(dir, out = []) {
  for (const name of readdirSync(path.join(ROOT, dir))) {
    const relative = path.join(dir, name);
    if (name === '__tests__') continue;
    if (statSync(path.join(ROOT, relative)).isDirectory()) sources(relative, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name)) out.push(relative);
  }
  return out;
}

/** Kaynağın içe aktardığı paketler: `from '…'`, `import '…'`, `import('…')`, `require('…')`; göreli yollar ve Node'un modülleri hariç. */
function importedPackages(source) {
  const names = new Set();
  for (const match of source.matchAll(/\b(?:from|import|require)\s*\(?\s*['"]([^'"\n]+)['"]/g)) {
    const specifier = match[1];
    if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:') || builtinModules.includes(specifier.split('/')[0])) continue;
    const parts = specifier.split('/');
    names.add(specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]);
  }
  return names;
}

describe('lisans bildiriminin kapsamı', () => {
  it('dağıtılan kodun içe aktardığı her npm paketi bildirimde (arayüz, eklenti, masaüstünün ana süreci)', () => {
    const notice = noticePackageNames();
    const files = [...sources('src'), ...sources('desktop/src')];
    // Tarama kırılırsa yalancı yeşil olmasın
    expect(files.length).toBeGreaterThan(150);
    const imported = new Map();
    for (const file of files) for (const name of importedPackages(readFileSync(path.join(ROOT, file), 'utf8'))) imported.set(name, file);
    expect([...imported.keys()]).toEqual(expect.arrayContaining(['react', '@mui/material', 'tldts', 'dns-packet']));
    // Electron bir platform bileşenidir: lisansları masaüstünün paketinde gelir (bilesenler.mjs)
    const missing = [...imported].filter(([name]) => !notice.has(name) && name !== 'electron').map(([name, file]) => `${name} (${file})`);
    expect(missing, 'bildirimde olmayan paket: dependencies’e (masaüstünde devDependencies’e) eklenmeli ve BUILD_ONLY’de olmamalı').toEqual([]);
  });

  it('yazı tipleri ve Capacitor’ın yerel kodu bildirimde (Manrope, JetBrains Mono; iPhone ve Android kabukları)', () => {
    const notice = noticePackageNames();
    for (const name of ['@fontsource-variable/manrope', '@fontsource-variable/jetbrains-mono', '@capacitor/ios', '@capacitor/android']) {
      expect(notice.has(name), name).toBe(true);
    }
    for (const name of ['typescript', '@capacitor/cli', '@emotion/babel-plugin', '@types/react', 'electron', 'vite']) expect(notice.has(name), name).toBe(false);
  });

  it('Android’in her Gradle kütüphanesi bir platform bileşenine düşer (uygulama ve Capacitor modülleri)', () => {
    const files = [
      'android/app/build.gradle',
      'node_modules/@capacitor/android/capacitor/build.gradle',
      ...readdirSync(path.join(ROOT, 'node_modules/@capacitor'))
        .map((name) => `node_modules/@capacitor/${name}/android/build.gradle`)
        .filter((file) => {
          try {
            return statSync(path.join(ROOT, file)).isFile();
          } catch {
            return false;
          }
        }),
    ];
    const groups = new Set();
    for (const file of files) {
      const source = readFileSync(path.join(ROOT, file), 'utf8');
      // Testlerin bağımlılıkları (testImplementation, androidTestImplementation) ve derleme eklentileri (classpath) pakete girmez
      for (const match of source.matchAll(/^\s*(?:implementation|api|runtimeOnly)\s*\(?\s*['"]([^'":]+):[^'"]+['"]/gm)) groups.add(match[1]);
    }
    expect([...groups]).toEqual(expect.arrayContaining(['androidx.appcompat', 'io.github.zxing-cpp', 'com.google.android.gms', 'org.apache.cordova']));
    // Capacitor'ın kendisi yayın düzeninde Maven'dan gelir (com.capacitorjs:core), burada npm paketinden (@capacitor/android)
    const covered = (group) => group === 'com.capacitorjs' || COMPONENTS.some((component) => component.maven?.some((prefix) => group === prefix || group.startsWith(prefix)));
    expect([...groups].filter((group) => !covered(group)), 'bilesenler.mjs’e bileşen ya da maven grubu eklenmeli').toEqual([]);
  });

  it('pakete giren npm dışı veri bildirimde: Apple’ın bağlı siteler listesi, lisansının tam metniyle (CHROME_EKLENTISI.md 6.15)', () => {
    const component = COMPONENTS.find((item) => item.name === 'Apple Password Manager Resources');
    expect(component).toMatchObject({ license: 'MIT', where: 'all', url: 'https://github.com/apple/password-manager-resources' });
    expect(component.text).toBe(readFileSync(path.join(ROOT, 'veri/bagli-siteler/LICENSE.md'), 'utf8').trim());
  });

  it('Google Play In-App Review’in bağlantısı lisans sayfasına gider (Play Core SDK hizmet koşulları; ANDROID_UYGULAMASI.md 14.6)', () => {
    const component = COMPONENTS.find((item) => item.name === 'Google Play In-App Review');
    expect(component).toMatchObject({ where: 'android', url: 'https://developer.android.com/guide/playcore/license', maven: ['com.google.android.play'] });
  });

  it('bildirim derlemeyle üretilir ve git’e girmez', () => {
    const { scripts } = readJson('package.json');
    expect(scripts.prebuild).toContain('build:lisanslar');
    expect(scripts['build:lisanslar']).toBe('node scripts/lisanslar/uret.mjs');
    expect(readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split('\n')).toContain(`/${OUTPUT}`);
  });
});
