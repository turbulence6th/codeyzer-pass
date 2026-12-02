// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { classify, countStatuses, renderReview, reviewPlan, writeReview } from './inceleme.mjs';

let root;
let work;
const put = (base, relative, content = relative) => {
  const file = path.join(base, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
};

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'gorsel-inceleme-'));
  work = path.join(root, 'calisma/gorseller');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('görselin yeri', () => {
  it('mağazada dil kodu, sitede dil klasörü ya da og adı dili verir; dili olmayan görselde dil yok', () => {
    expect(classify('magaza/app-store/en-US/iphone/01-kasa.png')).toEqual({ section: 'app-store/iphone', row: '01-kasa.png', lang: 'en' });
    expect(classify('magaza/google-play/tr-TR/one-cikan-grafik.png')).toEqual({ section: 'google-play', row: 'one-cikan-grafik.png', lang: 'tr' });
    expect(classify('magaza/chrome/simge-128.png')).toEqual({ section: 'chrome', row: 'simge-128.png', lang: null });
    expect(classify('magaza/chrome/tr/ekran/01-alan-ici.png')).toEqual({ section: 'chrome/ekran', row: '01-alan-ici.png', lang: 'tr' });
    expect(classify('site/urun/mac-kasa.webp')).toEqual({ section: 'site/urun', row: 'mac-kasa.webp', lang: 'tr' });
    expect(classify('site/urun/en/mac-kasa.webp')).toEqual({ section: 'site/urun', row: 'mac-kasa.webp', lang: 'en' });
    expect(classify('site/og/en.png')).toEqual({ section: 'site/og', row: 'og', lang: 'en' });
  });
});

describe('inceleme planı ve sayfası', () => {
  const fixture = () => {
    put(work, 'magaza/google-play/tr-TR/telefon/01-kasa.png', 'yeni');
    put(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/01-kasa.png', 'eski');
    put(work, 'magaza/google-play/en-US/telefon/01-kasa.png', 'aynı');
    put(root, 'magaza/ekran-goruntuleri/google-play/en-US/telefon/01-kasa.png', 'aynı');
    put(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/06-eski.png');
    put(work, 'magaza/google-play/tr-TR/telefon/02-kayit.png');
    put(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/02-kayit.jpg');
    put(work, 'magaza/chrome/tr/ekran/03-a&b.png');
    put(work, 'site/urun/en/mac-kasa.webp');
    put(work, 'site/bilgi.json', JSON.stringify({ kod: { tr: '532 200' } }));
    put(root, 'site/pass.codeyzer.com/src/content/tr.ts', "      pairingMacAlt: 'Mac’te eşleştirme onayı, güvenlik kodu 877 008',\n");
  };

  it('durumlar taşımanın planından: yeni, değişir, aynı, silinir; sitenin metni ayrıca', () => {
    fixture();
    const plan = reviewPlan({ root, work });
    const status = Object.fromEntries(plan.items.map((item) => [path.relative(root, item.dest), item.status]));
    expect(status).toEqual({
      'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/01-kasa.png': 'degisir',
      'magaza/ekran-goruntuleri/google-play/en-US/telefon/01-kasa.png': 'ayni',
      'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/06-eski.png': 'silinir',
      'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/02-kayit.png': 'yeni',
      'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/02-kayit.jpg': 'silinir',
      'magaza/ekran-goruntuleri/chrome/tr/ekran/03-a&b.png': 'yeni',
      'site/pass.codeyzer.com/src/assets/urun/en/mac-kasa.webp': 'yeni',
    });
    expect(countStatuses(plan)).toEqual({ yeni: 3, degisir: 1, ayni: 1, silinir: 2 });
    // Biçimi değişen görselin eskisi (JPG yerine PNG) karşılaştırma için yenisiyle eşlenir
    const replaced = plan.items.find((item) => item.row === '02-kayit.png');
    expect(path.relative(root, replaced.replaces)).toBe('magaza/ekran-goruntuleri/google-play/tr-TR/telefon/02-kayit.jpg');
    expect(plan.texts.map((text) => [text.lang, text.code])).toEqual([['tr', '532 200']]);
    // Plan dosyalara dokunmaz
    expect(readFileSync(path.join(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/01-kasa.png'), 'utf8')).toBe('eski');
  });

  it('sayfa: yeni görsel çalışma klasöründen, bugünkü depodan göreli adresle; ad kaçışlı, aynı satır işaretli', () => {
    fixture();
    const html = renderReview(reviewPlan({ root, work }), { root, work, now: new Date(0) });
    expect(html).toContain('Google Play · telefon');
    expect(html).toContain('src="magaza/google-play/tr-TR/telefon/01-kasa.png"');
    expect(html).toContain('src="../../magaza/ekran-goruntuleri/google-play/tr-TR/telefon/01-kasa.png"');
    expect(html).toMatch(/class="eski" href="\.\.\/\.\.\/magaza\/ekran-goruntuleri\/google-play\/tr-TR\/telefon\/02-kayit\.jpg" target="_blank"><span class="etiket">bugün \(jpg, silinecek\)/);
    expect(html).toContain('src="magaza/chrome/tr/ekran/03-a%26b.png"');
    expect(html).toContain('<h3>03-a&amp;b</h3>');
    expect(html).toContain('İngilizce: bu dilde yok');
    expect(html).toMatch(/id="silinecek".*06-eski\.png/s);
    expect(html).toMatch(/güvenlik kodu <b>532 200<\/b> olur/);
    expect(html).not.toContain('class="satir hepsi-ayni"');
    // Bölüm sırası: Google Play, Chrome, site
    const order = ['Google Play · telefon', 'Chrome Web Store · ekran görüntüleri', 'Site · ürün görselleri'].map((title) => html.indexOf(title));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('yazılan sayfa ölçüyü ve boyutu gösterir, adres önbelleği aşar', async () => {
    fixture();
    const sharp = () => ({ metadata: async () => ({ width: 1080, height: 1920 }) });
    const { file, counts } = await writeReview({ root, work, sharp });
    expect(file).toBe(path.join(work, 'inceleme.html'));
    expect(counts.degisir).toBe(1);
    const html = readFileSync(file, 'utf8');
    expect(html).toContain('1080×1920 · 1 KB');
    expect(html).toMatch(/src="magaza\/google-play\/tr-TR\/telefon\/01-kasa\.png\?v=\d+"/);
  });
});
