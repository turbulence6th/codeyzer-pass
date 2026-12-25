// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { chipScrollLeft, visibleFilters } from '../../ui/vaultFilters';

const totals = (all: number, weak = 0, reused = 0, apps = 0) => ({ all, weak, reused, apps });

describe('kasa süzgeç çipleri', () => {
  it('boş kasada çip satırı hiç görünmez ("Tümü · 0, Zayıf · 0…" yok)', () => {
    expect(visibleFilters(totals(0), 'all')).toEqual([]);
  });

  it('"Tümü" her zaman; diğer çip yalnız bir kayda uyabiliyorsa', () => {
    expect(visibleFilters(totals(3), 'all')).toEqual(['all']);
    expect(visibleFilters(totals(3, 1), 'all')).toEqual(['all', 'weak']);
    // Masaüstünde ve iPhone'da Android uygulaması bağlı kayıt çoğunlukla yok: "Uygulamalar" yalnız varsa
    expect(visibleFilters(totals(5, 1, 2), 'all')).toEqual(['all', 'weak', 'reused']);
    expect(visibleFilters(totals(5, 1, 2, 1), 'all')).toEqual(['all', 'weak', 'reused', 'apps']);
  });

  it('seçili çip sayısı sıfıra düşse de kalır: kullanıcı süzgeçte mahsur kalmaz', () => {
    // Zayıf parolayı düzeltti, "Zayıf" seçiliyken sayısı 0 oldu: çip kalkarsa boş listeden dönecek yol kalmazdı
    expect(visibleFilters(totals(3), 'weak')).toEqual(['all', 'weak']);
    expect(visibleFilters(totals(3, 0, 0, 0), 'apps')).toEqual(['all', 'apps']);
    // Son kayıt da silindi: "Tümü"ye dönülebilsin
    expect(visibleFilters(totals(0), 'reused')).toEqual(['all', 'reused']);
  });

  it('çiplerin sırası sabit', () => {
    expect(visibleFilters(totals(4, 1, 1, 1), 'apps')).toEqual(['all', 'weak', 'reused', 'apps']);
  });
});

describe('seçilen çipin görünmesi (yalnız satır yatay kayar)', () => {
  // Satır 300 px genişliğinde, kenarlarında 20 px'lik pay (solan kenar)
  const row = (scrollLeft: number) => ({ scrollLeft, width: 300 });

  it('çip zaten tam görünüyorsa satır kıpırdamaz', () => {
    expect(chipScrollLeft(row(0), { left: 20, width: 80 }, 20)).toBeUndefined();
    expect(chipScrollLeft(row(100), { left: 150, width: 80 }, 20)).toBeUndefined();
  });

  it('sağda kesik çip payıyla birlikte görünür alana gelir', () => {
    expect(chipScrollLeft(row(0), { left: 260, width: 100 }, 20)).toBe(80);
  });

  it('solda kesik çip payıyla birlikte görünür alana gelir', () => {
    expect(chipScrollLeft(row(200), { left: 150, width: 80 }, 20)).toBe(130);
    expect(chipScrollLeft(row(50), { left: 20, width: 80 }, 20)).toBe(0);
  });
});
