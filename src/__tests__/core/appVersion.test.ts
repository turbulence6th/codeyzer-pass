// @vitest-environment node
/**
 * Codeyzer Pass'in sürüm numarası (KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü): noktalı sayılar. Mağazanın sürüm denetimi
 * (DUYURU_BILDIRIMLERI.md 17) ve eşin duyurduğu sürüm (KARMA_MUHUR.md 3.14 › gösterge) aynı karşılaştırmayı kullanır.
 */
import { describe, expect, it } from 'vitest';
import { isAppVersion, isNewerVersion } from '../../core';

describe('sürüm numarası', () => {
  it('noktalı sayılar sürümdür; boş, harfli, boşluklu, çok uzun ya da metin olmayan değer değildir', () => {
    expect(isAppVersion('4.1.0')).toBe(true);
    expect(isAppVersion('4')).toBe(true);
    expect(isAppVersion('4.0.10')).toBe(true);
    expect(isAppVersion('')).toBe(false);
    expect(isAppVersion('4.1.0-beta')).toBe(false);
    expect(isAppVersion(' 4.1.0')).toBe(false);
    expect(isAppVersion('4..1')).toBe(false);
    expect(isAppVersion('1.'.repeat(20) + '1')).toBe(false);
    expect(isAppVersion(410)).toBe(false);
    expect(isAppVersion(undefined)).toBe(false);
  });

  it('noktalı sayılar parça parça karşılaştırılır', () => {
    expect(isNewerVersion('4.0.1', '4.0.0')).toBe(true);
    expect(isNewerVersion('4.0.10', '4.0.9')).toBe(true);
    expect(isNewerVersion('4.1', '4.0.9')).toBe(true);
    expect(isNewerVersion('4.0.0', '4.0.0')).toBe(false);
    expect(isNewerVersion('4.0', '4.0.0')).toBe(false);
    expect(isNewerVersion('3.9.9', '4.0.0')).toBe(false);
    // Okunamayan sürüm yeni sayılmaz: kullanıcıya yanlış teklif gitmesin
    expect(isNewerVersion('', '4.0.0')).toBe(false);
    expect(isNewerVersion('beta', '4.0.0')).toBe(false);
  });
});
