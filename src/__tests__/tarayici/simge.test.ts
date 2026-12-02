// @vitest-environment node
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findChromium, launchChromium, serve, type TestPage } from './chromium';

// Simge kodlayıcısı (src/services/siteIcon/encodeIcon.ts) gerçek tarayıcıda: görseli çözmek ve yeniden çizmek sayfa
// düzeni ve tuval ister. Mac uygulaması da Chromium'da çalışır. Test görselleri sayfada tuvalle üretilir.
const CHROMIUM = findChromium();

const SAYFA = `<!doctype html><meta charset="utf-8"><script src="/simge.js"></script><body></body>`;

/**
 * Sayfada test görseli (PNG, base64): dolu (petrol zemin, kenardan kenara), siyah ya da kırmızı (saydam zeminde ortada
 * logo), saydam (boş).
 */
const PNG_URET = `(boyut, tur) => {
  const tuval = document.createElement('canvas');
  tuval.width = boyut;
  tuval.height = boyut;
  const c = tuval.getContext('2d');
  if (tur === 'dolu') { c.fillStyle = '#0B7A75'; c.fillRect(0, 0, boyut, boyut); c.fillStyle = '#fff'; c.fillRect(boyut / 4, boyut / 4, boyut / 2, boyut / 2); }
  if (tur === 'siyah' || tur === 'kirmizi') { c.fillStyle = tur === 'siyah' ? '#000' : '#E50914'; c.fillRect(boyut / 4, boyut / 4, boyut / 2, boyut / 2); }
  return tuval.toDataURL('image/png').split(',')[1];
}`;

/** Sayfada: PNG'yi içeren .ico (Windows Vista'dan beri geçerli biçim; favicon.ico'ların çoğu böyle). */
const ICO_URET = `(png, boyut) => {
  const govde = Uint8Array.from(atob(png), (k) => k.charCodeAt(0));
  const ico = new Uint8Array(22 + govde.length);
  const v = new DataView(ico.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, 1, true);
  ico[6] = boyut >= 256 ? 0 : boyut; ico[7] = boyut >= 256 ? 0 : boyut;
  v.setUint16(10, 1, true); v.setUint16(12, 32, true);
  v.setUint32(14, govde.length, true); v.setUint32(18, 22, true);
  ico.set(govde, 22);
  let ikili = ''; ico.forEach((b) => (ikili += String.fromCharCode(b)));
  return btoa(ikili);
}`;

/** Sayfada: PNG data adresinin boyutu. */
const OLCU = `async (adres) => { const g = new Image(); g.src = adres; await g.decode(); return [g.naturalWidth, g.naturalHeight]; }`;

/** Sayfada: simgenin sol üst köşesindeki pikselin rengi (zemin), [r, g, b, a]. */
const KOSE = `async (adres) => {
  const g = new Image(); g.src = adres; await g.decode();
  const t = document.createElement('canvas'); t.width = g.naturalWidth; t.height = g.naturalHeight;
  const c = t.getContext('2d'); c.drawImage(g, 0, 0);
  return Array.from(c.getImageData(3, 3, 1, 1).data);
}`;

/** Kayıplı sıkıştırma renkleri birkaç birim oynatır. */
function yakin(renk: number[], beklenen: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(beklenen.slice(i, i + 2), 16));
  expect(renk[3]).toBe(255);
  expect(Math.max(Math.abs(renk[0] - r), Math.abs(renk[1] - g), Math.abs(renk[2] - b))).toBeLessThanOrEqual(6);
}

describe.skipIf(!CHROMIUM)('simge kodlayıcısı gerçek tarayıcıda', () => {
  let server: Awaited<ReturnType<typeof serve>>;
  let browser: Awaited<ReturnType<typeof launchChromium>>;
  let page: TestPage;

  beforeAll(async () => {
    const result = await build({
      stdin: {
        contents: `import { encodeIcon } from ${JSON.stringify(fileURLToPath(new URL('../../services/siteIcon/encodeIcon.ts', import.meta.url)))}; window.__simge = encodeIcon;`,
        resolveDir: fileURLToPath(new URL('.', import.meta.url)),
        loader: 'ts',
      },
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: 'chrome120',
      write: false,
      logLevel: 'silent',
    });
    server = await serve({ '/': { type: 'text/html', body: SAYFA }, '/simge.js': { type: 'text/javascript', body: result.outputFiles![0].text } });
    browser = await launchChromium(CHROMIUM!);
    page = await browser.open(`${server.url}/`);
  });

  afterAll(async () => {
    await page?.close();
    await browser?.close();
    await server?.close();
  });

  const kodla = (tur: string, veri: string) => page.evaluate<string | null>(`window.__simge({ type: ${JSON.stringify(tur)}, data: ${veri} }).then((s) => s ?? null)`);

  const kose = (simge: string | null) => page.evaluate<number[]>(`(${KOSE})(${JSON.stringify(simge)})`);

  it('dolu kare simge (apple-touch-icon gibi) 180 px WebP olur, kenardan kenara: zemin eklenmez; boyut sınırının altında', async () => {
    const simge = await kodla('image/png', `(${PNG_URET})(512, 'dolu')`);
    expect(simge).toMatch(/^data:image\/webp;base64,/);
    expect(simge!.length).toBeLessThanOrEqual(24 * 1024);
    expect(await page.evaluate(`(${OLCU})(${JSON.stringify(simge)})`)).toEqual([180, 180]);
    yakin(await kose(simge), '#0b7a75');
  });

  it('saydam zeminli simgede zemin logoya göre: renkli logo koyu zeminde, siyah logo açık zeminde', async () => {
    yakin(await kose(await kodla('image/png', `(${PNG_URET})(64, 'kirmizi')`)), '#1d2127');
    yakin(await kose(await kodla('image/png', `(${PNG_URET})(64, 'siyah')`)), '#f2f4f7');
  });

  it('favicon.ico (içinde PNG) çözülür ve 180 px simge olur', async () => {
    const simge = await kodla('image/x-icon', `(${ICO_URET})((${PNG_URET})(32, 'dolu'), 32)`);
    expect(simge).toMatch(/^data:image\/webp;base64,/);
    expect(await page.evaluate(`(${OLCU})(${JSON.stringify(simge)})`)).toEqual([180, 180]);
  });

  it('izleme pikseli (1×1), tamamen saydam ve bozuk görsel simge sayılmaz', async () => {
    expect(await kodla('image/png', `(${PNG_URET})(1, 'dolu')`)).toBeNull();
    expect(await kodla('image/png', `(${PNG_URET})(64, 'saydam')`)).toBeNull();
    expect(await kodla('image/png', `btoa('not an image')`)).toBeNull();
  });
});
