// Chrome eklentisinin Vite dışındaki parçaları public/'e derlenir, Vite oradan dist/'e kopyalar:
//   contentScript.js  her sayfadaki içerik betiği (alan bulma, doldurma, alan içi simge)
//   background.js     arka plan çalışanı (alan içi doldurmanın masaüstü bağlantısı)
//   inline.js         alan içi hesap listesi (public/inline.html), yazı tipleriyle birlikte
//   kaydet.js         kaydetme önerisi (public/kaydet.html)
// Çıktılar git'e girmez; npm run build bunu kendisi çalıştırır.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const common = { bundle: true, format: 'iife', minify: true, target: 'chrome120', platform: 'browser', logLevel: 'warning' };

await Promise.all(
  [
    ['src/contentScript/index.ts', 'public/contentScript.js'],
    ['src/background/index.ts', 'public/background.js'],
    ['src/inline/index.ts', 'public/inline.js'],
    ['src/inline/kaydet.ts', 'public/kaydet.js'],
  ].map(([entry, out]) => build({ ...common, entryPoints: [path.join(root, entry)], outfile: path.join(root, out) })),
);

const fonts = path.join(root, 'public/fonts');
mkdirSync(fonts, { recursive: true });
for (const subset of ['latin', 'latin-ext']) {
  copyFileSync(
    path.join(root, `node_modules/@fontsource-variable/manrope/files/manrope-${subset}-wght-normal.woff2`),
    path.join(fonts, `manrope-${subset}.woff2`),
  );
}
