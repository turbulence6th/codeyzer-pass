import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** Manifestteki açık anahtardan türeyen eklenti kimliği (bölüm 6.5). */
export const EXTENSION_ID = 'afilhpmoecigmkpafckepgbclnbfbihd';

/**
 * Eklentinin derlenmiş parçalarını (npm run build:eklenti) geçici bir klasörde gerçek manifestle toplar. Açılır
 * pencere yerine boş bir eklenti sayfası konur (kontrol.html): testler eklentinin içinden mesaj ve depo işleri
 * için onu açar. tabs: test sayfasının sekmesini adresinden bulmak için (gerçek eklentide yok).
 */
export function prepareExtension(options: { tabs?: boolean } = {}): string {
  execFileSync('npm', ['run', '--silent', 'build:eklenti'], { cwd: ROOT, stdio: 'ignore' });
  const directory = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-eklenti-'));
  const manifest = JSON.parse(readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8'));
  manifest.action = { default_popup: 'kontrol.html' };
  delete manifest.icons;
  if (options.tabs) manifest.permissions = [...manifest.permissions, 'tabs'];
  writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(path.join(directory, 'kontrol.html'), '<!doctype html><title>kontrol</title>');
  for (const file of ['contentScript.js', 'background.js', 'inline.html', 'inline.js', 'kaydet.html', 'kaydet.js', 'fonts', '_locales']) {
    cpSync(path.join(ROOT, 'public', file), path.join(directory, file), { recursive: true });
  }
  return directory;
}
