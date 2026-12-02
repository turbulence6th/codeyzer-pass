import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOCALES } from '../lib/routes';
import { STATIC_FILES } from '../lib/site';
import { TOKEN_NAMES } from '../lib/tokens';
import { RAW_CONTENT } from './index';

/**
 * Yedek açıcı sitede yayımlanmaz (30 Kasım 2026; YEDEK_VE_KURTARMA.md 3.13, TANITIM_SITESI.md 12.9): uygulama onu
 * paketinden yedeğin yanına kaydeder. Site kapansa da yüklü uygulamadaki açıcı silinmez; açıcının kaynağı, testleri ve MIT
 * lisansı depodaki `yedek-acici/` klasöründedir. Metinler açıcıdan söz eder ama ona bağlanmaz.
 */
describe('yedek açıcı sitede yok', () => {
  it('statik dosya yok, statik dosya listesinde ve jetonlarda da yok', () => {
    expect(existsSync(new URL('../../public/yedek-acici.html', import.meta.url))).toBe(false);
    expect(Object.values(STATIC_FILES)).not.toContain('/yedek-acici.html');
    expect(TOKEN_NAMES).not.toContain('backupOpenerPath');
  });

  it('hiçbir metin açıcıya bağlanmaz; açıcıyı anan metin uygulamanın onu yedeğin yanına kaydettiğini söyler', () => {
    for (const locale of LOCALES) {
      const text = JSON.stringify(RAW_CONTENT[locale]);
      expect(text, locale).not.toMatch(/yedek-acici|backupOpener/);
    }
    expect(JSON.stringify(RAW_CONTENT.tr)).toMatch(/yedeğin(in)? yanına kaydeder/);
    expect(JSON.stringify(RAW_CONTENT.en)).toMatch(/saves the (MIT-licensed )?(backup )?opener next to your backup/);
  });
});
