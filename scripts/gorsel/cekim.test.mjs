// @vitest-environment node
// Çekimin uygulamadan okuduğu metinler: düğmeler ve etiketler uygulamanın kataloğundan (src/i18n/en.ts) gelir, metin
// değişince araç da uyar; katalogda olmayan anahtar sessizce geçmez.
import { describe, expect, it } from 'vitest';
import { catalog, syncedPattern } from './cekim.mjs';

describe('çekimin metinleri', () => {
  it('Türkçe anahtarın kendisidir, İngilizcesi katalogdan; jetonlar doldurulur', async () => {
    const tr = await catalog('tr');
    const en = await catalog('en');
    expect(tr('Yeni cihaz ekle')).toBe('Yeni cihaz ekle');
    expect(en('Yeni cihaz ekle')).toBe('Add new device');
    expect(en('{count} cihazda eşitlendi', { count: 3 })).toBe('Synced on 3 devices');
    expect(() => en('Böyle bir metin yok')).toThrow(/katalogda yok/);
  });

  it('"N cihazda eşitlendi" her sayıyla eşleşir', async () => {
    expect(syncedPattern(await catalog('tr')).test('3 cihazda eşitlendi')).toBe(true);
    expect(syncedPattern(await catalog('en')).test('✓ Synced on 12 devices ›')).toBe(true);
    expect(syncedPattern(await catalog('en')).test('Synced on devices')).toBe(false);
  });
});
