// Mac kurulum DMG'sinin arka planını çizer (MASAUSTU_UYGULAMASI.md 7.7): desktop/mac/dmg-arka-plan.svg →
// dmg-arka-plan.png (660x420) ve dmg-arka-plan@2x.png (1320x840, Retina; electron-builder ikisini tek görsele birleştirir).
// Kelime işareti Manrope'la yazılır: yazı tipi bu bilgisayarda kurulu olmasa da public/fonts'tan yüklenir, bu yüzden çizim
// Chromium'da yapılır (rsvg-convert yalnız kurulu yazı tipini kullanır). Çıktılar depoya girer; SVG değişince yeniden
// çalıştırılır.
// Kullanım: node desktop/derleme/dmg-arka-plan.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, serveStatic } from '../../scripts/gorsel/cdp.mjs';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(desktop, '..');
const SVG = path.join(desktop, 'mac', 'dmg-arka-plan.svg');
const WIDTH = 660;
const HEIGHT = 420;

const svg = readFileSync(SVG, 'utf8').replace(/^<\?xml[^>]*>\s*/, '');
const page = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Manrope; src: url(/yazi/manrope-latin.woff2) format('woff2'); font-weight: 200 800; }
html, body { margin: 0; padding: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
svg { display: block; }
</style>${svg}`;

const temp = mkdtempSync(path.join(os.tmpdir(), 'dmg-arka-plan-'));
writeFileSync(path.join(temp, 'index.html'), page);
const server = await serveStatic({ '/yazi/': path.join(root, 'public', 'fonts'), '/': temp });
const browser = await launchBrowser({ windowSize: [WIDTH, HEIGHT] });
try {
  for (const [scale, name] of [[1, 'dmg-arka-plan.png'], [2, 'dmg-arka-plan@2x.png']]) {
    const tab = await browser.open(`${server.url}/index.html`, { width: WIDTH, height: HEIGHT, scale });
    const loaded = await tab.run(`document.fonts.ready.then(() => document.fonts.check('800 30px Manrope'))`);
    if (!loaded) throw new Error('Manrope yüklenmedi (public/fonts/manrope-latin.woff2)');
    writeFileSync(path.join(desktop, 'mac', name), await tab.screenshot());
    await tab.close();
    console.log(`✓ desktop/mac/${name} (${WIDTH * scale}x${HEIGHT * scale})`);
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(temp, { recursive: true, force: true });
}
