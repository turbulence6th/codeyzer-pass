// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { move, movePlan, updatePairingAlts } from './tasi.mjs';

let root;
let work;
const put = (base, relative, content = relative) => {
  const file = path.join(base, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
};
const rel = (plan) => ({
  copy: plan.copy.map(([from, to]) => [path.relative(work, from), path.relative(root, to)]),
  remove: plan.remove.map((file) => path.relative(root, file)),
});

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'gorsel-kok-'));
  work = path.join(root, 'calisma/gorseller');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('taşıma planı', () => {
  it('mağaza: çıktıdaki klasörün eski görselleri silinir, çıktıda olmayan klasöre dokunulmaz', () => {
    put(work, 'magaza/google-play/tr-TR/telefon/01-kasa.png');
    put(work, 'magaza/google-play/tr-TR/one-cikan-grafik.png');
    put(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/01-kasa.jpg');
    put(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/06-eski.jpg');
    put(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/one-cikan-grafik.jpg');
    put(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/tablet-10/01-kasa.png');
    put(root, 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/BENİOKU.txt');
    const plan = rel(movePlan(path.join(work, 'magaza'), path.join(root, 'magaza/ekran-goruntuleri'), { prune: true }));
    expect(plan.copy).toEqual([
      ['magaza/google-play/tr-TR/one-cikan-grafik.png', 'magaza/ekran-goruntuleri/google-play/tr-TR/one-cikan-grafik.png'],
      ['magaza/google-play/tr-TR/telefon/01-kasa.png', 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/01-kasa.png'],
    ]);
    expect(plan.remove.sort()).toEqual([
      'magaza/ekran-goruntuleri/google-play/tr-TR/one-cikan-grafik.jpg',
      'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/01-kasa.jpg',
      'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/06-eski.jpg',
    ]);
  });

  it('site: yalnız üretilenler yazılır, hiçbir şey silinmez (simülatörden gelen görsel yerinde kalır)', () => {
    put(work, 'site/urun/mac-kasa.webp');
    put(work, 'site/urun/en/mac-kasa.webp');
    put(root, 'site/pass.codeyzer.com/src/assets/urun/iphone-kilit.webp');
    const plan = rel(movePlan(path.join(work, 'site/urun'), path.join(root, 'site/pass.codeyzer.com/src/assets/urun'), { prune: false }));
    expect(plan.copy.map(([, to]) => to)).toEqual(['site/pass.codeyzer.com/src/assets/urun/mac-kasa.webp', 'site/pass.codeyzer.com/src/assets/urun/en/mac-kasa.webp']);
    expect(plan.remove).toEqual([]);
  });
});

describe('taşıma', () => {
  it('varsayılanı prova: rapor yazar, dosyalara dokunmaz; --commit uygular ve aynısını yeniden yazmaz', () => {
    put(work, 'magaza/appgallery/tr-TR/ekran/01-kasa.jpg', 'yeni');
    put(root, 'magaza/ekran-goruntuleri/appgallery/tr-TR/ekran/01-kasa.jpg', 'eski');
    put(root, 'magaza/ekran-goruntuleri/appgallery/tr-TR/ekran/09-fazla.jpg', 'eski');
    const target = path.join(root, 'magaza/ekran-goruntuleri/appgallery/tr-TR/ekran');
    const prova = move({ root, work, what: 'magaza' });
    expect(prova[0]).toBe('2 değişiklik:');
    expect(prova.at(-1)).toMatch(/^PROVA/);
    expect(readFileSync(path.join(target, '01-kasa.jpg'), 'utf8')).toBe('eski');
    move({ root, work, what: 'magaza', commit: true });
    expect(readFileSync(path.join(target, '01-kasa.jpg'), 'utf8')).toBe('yeni');
    expect(existsSync(path.join(target, '09-fazla.jpg'))).toBe(false);
    expect(move({ root, work, what: 'magaza' })).toEqual(['Değişiklik yok.']);
  });

  it('site: eşleşme görsellerinin alt metnindeki güvenlik kodu çekimdeki kodla güncellenir', () => {
    put(work, 'site/bilgi.json', JSON.stringify({ kod: { tr: '532 200' } }));
    const content = "      pairingMacAlt: 'Mac’te eşleştirme onayı: iPhone bağlanmak istiyor, güvenlik kodu 877 008',\n      pairingIphoneAlt: 'iPhone’da aynı güvenlik kodu, 877 008, Mac’in onayı bekleniyor',\n      syncAlt: 'Mac’te cihazlar listesi 123 456',\n";
    put(root, 'site/pass.codeyzer.com/src/content/tr.ts', content);
    const lines = move({ root, work, what: 'site', commit: true });
    expect(lines.join('\n')).toMatch(/güvenlik kodu 532 200/);
    const after = readFileSync(path.join(root, 'site/pass.codeyzer.com/src/content/tr.ts'), 'utf8');
    expect(after).toContain('güvenlik kodu 532 200');
    expect(after).toContain('aynı güvenlik kodu, 532 200, Mac’in');
    expect(after).toContain('cihazlar listesi 123 456');
  });

  it('kod biçimi bozuksa ya da metin değişmiyorsa alt metne dokunulmaz', () => {
    expect(updatePairingAlts("pairingMacAlt: 'kod 111 222',", '12 3456')).toBeNull();
    expect(updatePairingAlts("pairingMacAlt: 'kod 111 222',", '111 222')).toBeNull();
    expect(() => move({ root, work, what: 'hepsi-degil' })).toThrow(/bilinmeyen taşıma/);
  });
});
