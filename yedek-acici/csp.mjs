// Yedek açıcının içerik güvenliği politikasını (CSP) yeniler: node yedek-acici/csp.mjs
//
// Sayfa yalnız kendi betiklerini ve stilini çalıştırır, tarayıcı onları SHA-256 özetleriyle tanır ('sha256-…'). Betiği ya
// da stili değiştiren bu komutu çalıştırır; çalıştırmazsa tarayıcı betiği engeller ve sayfa açılmaz. Politikanın geri
// kalanı sabittir: hiçbir şey yüklenmez, hiçbir yere bağlanılmaz, form hiçbir yere gönderilmez.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('./yedek-acici.html', import.meta.url);
const html = readFileSync(file, 'utf8');

// Tarayıcı özeti öğenin metninden alır; HTML ayrıştırıcısı satır sonlarını LF'ye çevirir
const hashes = (tag) =>
  [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map(
    ([, body]) => `'sha256-${createHash('sha256').update(body.replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'`,
  );

const policy = [
  "default-src 'none'",
  `script-src ${hashes('script').join(' ')}`,
  `style-src ${hashes('style').join(' ')}`,
  'img-src data:',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const meta = /(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/;
if (!meta.test(html)) throw new Error('İçerik güvenliği politikasının meta etiketi bulunamadı.');
const updated = html.replace(meta, `$1${policy}$2`);
if (updated !== html) writeFileSync(file, updated);
console.log(updated === html ? 'Politika güncel.' : `Politika yenilendi: ${policy}`);
