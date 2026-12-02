/**
 * Mağaza istemcilerinin (App Store, Google Play) ortak parçaları: hata, belge ayrıştırma, sadece sahibinin
 * okuduğu anahtar dosyaları, görsel başlığı, adres denetimi, fark satırı. Bağımlılık yok.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export class MagazaError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** Codeyzer Screen'in mağaza anahtarlarıyla aynı klasör. */
export const CRED_DIR = path.join(os.homedir(), '.config', 'codeyzer-promo');

export const PROVA = 'PROVA: hiçbir şey gönderilmedi. Farka bakıp yazmak için aynı komutu --commit ile çalıştır.';

/** Karakter sayısı (Türkçe harf ve emoji tek karakter). */
export const chars = (s) => [...s].length;

// ── belge ──

/** `marker` başlıklarına böler; kod bloklarının içindeki satırlar başlık sayılmaz. */
export function splitSections(text, marker) {
  const out = [];
  let cur = null;
  let fence = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) fence = !fence;
    if (!fence && line.startsWith(marker)) {
      cur = { title: line.slice(marker.length).trim(), lines: [] };
      out.push(cur);
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  return out.map((s) => ({ title: s.title, body: s.lines.join('\n') }));
}

/** Bölümdeki ilk kod bloğunun içeriği (bloğun son satır sonu hariç); blok yoksa null. */
export function fenced(body) {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => l.startsWith('```'));
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && l.trimEnd() === '```');
  if (end < 0) return null;
  return lines.slice(start + 1, end).join('\n');
}

/** `- Ad: \`değer\`` satırları. */
export function bullets(body, where) {
  const out = [];
  for (const line of body.split('\n')) {
    if (!line.startsWith('- ')) continue;
    const m = line.match(/^- ([^:]+):\s*`([^`]*)`\s*$/);
    if (!m) throw new MagazaError(`${where}: satır "- Ad: \`değer\`" biçiminde değil: ${line}`);
    out.push([m[1].trim(), m[2]]);
  }
  return out;
}

/** Dil bölümünün başlığındaki kod: `## Türkçe (\`tr\`)` → `tr`. */
export const localeOf = (title) => title.match(/\(`([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,4})?)`\)\s*$/)?.[1] ?? null;

export function isHttpsUrl(v) {
  try {
    return new URL(v).protocol === 'https:' && !/\s/.test(v);
  } catch {
    return false;
  }
}

// ── görsel ──

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG ya da JPEG başlığından ölçü, alfa ve biçim (görüntü çözülmez). */
export function readImageHeader(buf) {
  if (buf.length > 26 && buf.subarray(0, 8).equals(PNG_SIG) && buf.toString('latin1', 12, 16) === 'IHDR') {
    const colorType = buf[25];
    return { format: 'png', mime: 'image/png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), alpha: colorType === 4 || colorType === 6 || pngHasChunk(buf, 'tRNS') };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let off = 2;
    while (off + 9 < buf.length) {
      if (buf[off] !== 0xff) break;
      const marker = buf[off + 1];
      if (marker === 0xff) { off += 1; continue; }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { off += 2; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { format: 'jpeg', mime: 'image/jpeg', height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7), alpha: false };
      off += 2 + buf.readUInt16BE(off + 2);
    }
  }
  return null;
}

function pngHasChunk(buf, name) {
  let off = 8;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    if (type === name) return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    off += 12 + len;
  }
  return false;
}

/** Görsel dosyası: başlık, boyut, SHA-256 ve içeriğin özetini taşıyan ad (`01-kasa-<10 hane>.png`). */
export function imageInfo(file) {
  const buf = fs.readFileSync(file);
  const head = readImageHeader(buf);
  const ext = path.extname(file).toLowerCase();
  if (!head) throw new MagazaError(`${file}: PNG ya da JPEG değil`);
  if ((head.format === 'png') !== (ext === '.png') || (head.format === 'jpeg' && !['.jpg', '.jpeg'].includes(ext)))
    throw new MagazaError(`${file}: uzantı biçimle uyuşmuyor (${head.format})`);
  const sha256 = createHash('sha256').update(buf).digest('hex');
  const stem = path.basename(file, path.extname(file));
  return { file, name: path.basename(file), ...head, size: buf.length, sha256, ref: `${stem}-${sha256.slice(0, 10)}${ext}` };
}

/** Klasördeki PNG ve JPEG'ler, ada göre sıralı (dosya adının sırası mağazadaki sıra). */
export function imagesIn(dir) {
  return fs
    .readdirSync(dir)
    .filter((n) => /\.(png|jpe?g)$/i.test(n) && !n.startsWith('.'))
    .sort()
    .map((n) => imageInfo(path.join(dir, n)));
}

// ── anahtar dosyaları ──

/**
 * Dosya izinleri POSIX mi: Windows'ta yoktur (stat her dosyayı 0o666 bildirir, chmod sadece salt okunurluğu
 * değiştirir); orada kullanıcının klasörünü ACL'ler korur (kullanıcı, SYSTEM, yöneticiler).
 */
export const POSIX_MODES = process.platform !== 'win32';

/** Sadece sahibinin okuyabildiği JSON; başkası okuyabiliyorsa çalışmaz (Windows'ta izin denetimi yok: POSIX_MODES). */
export function readPrivateJson(p, missing) {
  if (!fs.existsSync(p)) throw new MagazaError(`${p} yok — ${missing}`);
  if (POSIX_MODES && fs.statSync(p).mode & 0o077) throw new MagazaError(`${p}: izinler çok açık (başkaları okuyabiliyor) — chmod 600 ${p}`);
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    throw new MagazaError(`${p}: JSON okunamadı`);
  }
}

/** Sahibinden başkası okuyamaz: klasör 700, dosya 600 (oluşturulurken; arada açık izinli an yok). */
export function writePrivate(dst, data) {
  const dir = path.dirname(path.resolve(dst));
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
  const tmp = `${dst}.part`;
  fs.rmSync(tmp, { force: true });
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    fs.writeSync(fd, data);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, dst);
}

// ── ağ ──

export async function fetchSend(method, url, headers, body) {
  const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(120_000) });
  return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
}

/** Adres yayında mı (inceleme destek ve gizlilik sayfasını açar). Dönüş: null = sorun yok, yoksa sebep. */
export async function probeUrl(url) {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15_000) });
    return res.ok ? null : `HTTP ${res.status}`;
  } catch (e) {
    return `bağlanılamadı (${e.cause?.code ?? e.name})`;
  }
}

// ── rapor ──

export function diffLine(at, old, now) {
  const o = old ?? '';
  if (o === now) return `  ${at}: aynı`;
  if (typeof now !== 'string' || (now.length <= 90 && !now.includes('\n') && String(o).length <= 90))
    return `  ${at}: ${JSON.stringify(old ?? null)} → ${JSON.stringify(now)}`;
  return `  ${at}: ${chars(String(o))} → ${chars(now)} karakter (değişiyor)`;
}
