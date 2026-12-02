// Chrome Web Store paketi (AGENTS.md 10.7): derlenmiş eklentinin (dist/, `npm run build`) zip'i, manifestteki `key`
// çıkarılmış. Web Store `key`'li paketi kabul etmez, eklentiye kimliği kendisi verir: mağaza kimliği köprünün izin
// listesine eklenir (desktop/src/extensionBridge.ts › EXTENSION_ORIGINS, bölüm 6.5). Geliştirmede `key` kalır, kimlik
// değişmez.
// Kullanım: npm run build && node scripts/magaza/chrome-paket.mjs → magaza/paket/codeyzer-pass-chrome-<sürüm>.zip
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const fail = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};

if (!existsSync(path.join(DIST, 'manifest.json'))) fail('dist/manifest.json yok: önce `npm run build`');
const manifest = JSON.parse(readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
const { version } = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
if (manifest.version !== version) fail(`manifestin sürümü ${manifest.version}, package.json'unki ${version}: ikisi aynı olmalı`);
if (statSync(path.join(ROOT, 'public/manifest.json')).mtimeMs > statSync(path.join(DIST, 'manifest.json')).mtimeMs) {
  fail('public/manifest.json dist/’tekinden yeni: önce `npm run build`');
}

// Manifestin andığı dosyalar pakette olmalı (Web Store eksik dosyalı paketi yükleme sırasında reddeder)
const referenced = [
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  // Araç çubuğunun simgesi: tek dosya ya da boyut başına dosya (1x'te 16, 2x'te 32 px; ARAYUZ_KURALLARI.md 5.7)
  ...(typeof manifest.action?.default_icon === 'string' ? [manifest.action.default_icon] : Object.values(manifest.action?.default_icon ?? {})),
  ...Object.values(manifest.icons ?? {}),
  ...(manifest.content_scripts ?? []).flatMap((script) => script.js ?? []),
  ...(manifest.web_accessible_resources ?? []).flatMap((entry) => entry.resources ?? []),
  ...(manifest.default_locale ? [`_locales/${manifest.default_locale}/messages.json`] : []),
].filter(Boolean);
const missing = referenced.filter((file) => !existsSync(path.join(DIST, file)));
if (missing.length) fail(`manifestin andığı dosyalar dist/’te yok: ${missing.join(', ')}`);
// Eklenti paketlediği kütüphanelerin lisans bildirimini de taşır (ARAYUZ_KURALLARI.md 5.10; derleme üretir)
if (!existsSync(path.join(DIST, 'lisanslar.json'))) fail('dist/lisanslar.json yok: önce `npm run build`');

const work = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-chrome-'));
try {
  const folder = path.join(work, 'eklenti');
  cpSync(DIST, folder, { recursive: true, filter: (source) => path.basename(source) !== '.DS_Store' });
  delete manifest.key;
  writeFileSync(path.join(folder, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const outDir = path.join(ROOT, 'magaza/paket');
  mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `codeyzer-pass-chrome-${version}.zip`);
  rmSync(out, { force: true });
  // -X: dosya sistemine özgü ek alanlar (sahiplik, macOS öznitelikleri) pakete girmez
  execFileSync('zip', ['-r', '-X', '-q', out, '.'], { cwd: folder });
  console.log(`✓ ${path.relative(ROOT, out)} (${(statSync(out).size / 1024).toFixed(0)} KB, sürüm ${version}, key yok)`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
