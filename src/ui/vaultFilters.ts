/** Kasa listesinin süzgeçleri (VaultScreen › FilterChips; masaüstü listesi de). */
export type VaultFilter = 'all' | 'weak' | 'reused' | 'apps';

const ORDER: VaultFilter[] = ['all', 'weak', 'reused', 'apps'];

/**
 * Görünen süzgeç çipleri (ARAYUZ_KURALLARI.md 5.4). Boş kasada satır hiç yok; "Tümü" hep var, diğer çip ancak bütün
 * kasada ona uyan kayıt varsa (masaüstünde Android uygulamasına bağlı kayıt çoğunlukla yok: "Uygulamalar" görünmez).
 * Seçili çip sayısı sıfıra düşse de kalır: kullanıcı boş süzgeçte mahsur kalmasın. Görünürlük aramadan bağımsızdır
 * (totals bütün kasanın sayıları): yazdıkça çipler gelip gitmez.
 */
export function visibleFilters(totals: Record<VaultFilter, number>, selected: VaultFilter): VaultFilter[] {
  if (totals.all === 0 && selected === 'all') return [];
  return ORDER.filter((filter) => filter === 'all' || filter === selected || totals[filter] > 0);
}

/**
 * Seçilen çip yarım görünüyorsa satırın yeni yatay konumu (görünüyorsa undefined). Konumlar satırın içeriğine göre
 * (chip.left: çipin satırın başından uzaklığı); margin: kenardaki pay (solan kenar). Yalnız satır kayar: scrollIntoView
 * sayfayı da dikey kaydırıyordu, kasa ekranına dönünce geri getirilen konum bozuluyordu (inceleme bulgusu, 25 Aralık 2026).
 */
export function chipScrollLeft(row: { scrollLeft: number; width: number }, chip: { left: number; width: number }, margin: number): number | undefined {
  if (chip.left - margin < row.scrollLeft) return Math.max(0, chip.left - margin);
  if (chip.left + chip.width + margin > row.scrollLeft + row.width) return chip.left + chip.width + margin - row.width;
  return undefined;
}
