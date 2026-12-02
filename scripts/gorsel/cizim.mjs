// Çizim: ham ekran görüntüsüne sistem çubukları, pazarlama kareleri ve marka karoları, başsız Chromium'da (sayfa/kare.html)
// ve kodlama (sharp: tanıtım sitesinin paketinden, scripts/uygulama-simgeleri.mjs gibi). Sayfa, yazı tipi ve görüntüler yerel
// bir sunucudan gelir (cdp.mjs serveStatic): /kod/ bu klasör, /yazi/ uygulamanın Manrope paketi, /dosya/ çalışma klasörü.
// Mağazaların görselleri saydamsızdır (Play ve App Store alfa kanalını reddeder; Chromium'un PNG'si alfa kanallı): PNG'ler
// alfasız yazılır, JPEG istenen tavana inene kadar sıkıştırılır.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GorselError, serveStatic, sleep } from './cdp.mjs';
import { ROOT } from './uygulama.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const sharp = createRequire(path.join(ROOT, 'site/pass.codeyzer.com/package.json'))('sharp');

/**
 * Çizici: browser (cdp.mjs launchBrowser), files (çalışma klasörü: görüntüler oradan /dosya/ adresiyle okunur). draw(spec,
 * görünüm) → { png, result }; close() sunucuyu kapatır.
 */
export async function createDrawer({ browser, files }) {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-cizim-'));
  const server = await serveStatic({
    '/kod/': HERE,
    '/yazi/': path.join(ROOT, 'node_modules/@fontsource-variable/manrope'),
    '/is/': scratch,
    '/dosya/': files,
  });
  let count = 0;
  /** Çalışma klasöründeki dosyanın sayfadaki adresi. */
  const url = (file) => {
    const relative = path.relative(files, file);
    if (relative.startsWith('..')) throw new GorselError(`çalışma klasörünün dışında: ${file}`);
    return `/dosya/${relative.split(path.sep).map(encodeURIComponent).join('/')}`;
  };
  async function draw(spec, view) {
    const name = `spec-${++count}.json`;
    writeFileSync(path.join(scratch, name), JSON.stringify(spec));
    const page = await browser.open(`${server.url}/kod/sayfa/kare.html?spec=/is/${name}`, { mobile: false, ...view });
    try {
      const started = Date.now();
      while (!(await page.run(`document.body?.dataset.hazir === '1'`))) {
        if (page.errors.length) throw new GorselError(`çizim sayfası hata verdi: ${page.errors[0].split('\n')[0]}`);
        if (Date.now() - started > 30000) throw new GorselError('çizim sayfası 30 sn içinde bitmedi');
        await sleep(100);
      }
      const result = await page.run(`window.__sonuc`);
      const png = await page.screenshot({ format: 'png' });
      return { png, result };
    } finally {
      await page.close();
    }
  }
  return {
    url,
    draw,
    close: async () => {
      await server.close();
      rmSync(scratch, { recursive: true, force: true });
    },
  };
}

/** Saydamsız PNG (24 bit): mağazaların ekran görüntüsü kuralı. */
export async function writePng(png, file, resize) {
  mkdirSync(path.dirname(file), { recursive: true });
  let image = sharp(png);
  if (resize) image = sharp(await image.resize(resize).toBuffer());
  await image.removeAlpha().png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(file);
}

/** JPEG, en çok maxBytes (AppGallery: 2 MB): kalite tavana inene kadar düşer (promokit _save_jpg). */
export async function writeJpeg(png, file, maxBytes = Infinity) {
  mkdirSync(path.dirname(file), { recursive: true });
  for (const quality of [94, 92, 90, 87, 84, 80, 76, 72]) {
    const buffer = await sharp(png).removeAlpha().jpeg({ quality, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
    if (buffer.length <= maxBytes || quality === 72) {
      if (buffer.length > maxBytes) throw new GorselError(`${path.basename(file)}: ${Math.round(buffer.length / 1024)} KB, sınır ${Math.round(maxBytes / 1024)} KB`);
      writeFileSync(file, buffer);
      return;
    }
  }
}

/** Kayıpsız WebP (sitenin görselleri; derleme AVIF ve WebP boyutlarını üretir, TANITIM_SITESI 12.4). */
export async function writeWebp(png, file, extract) {
  mkdirSync(path.dirname(file), { recursive: true });
  let image = sharp(png);
  if (extract) image = sharp(await image.extract(extract).toBuffer());
  await image.webp({ lossless: true, effort: 6 }).toFile(file);
}
