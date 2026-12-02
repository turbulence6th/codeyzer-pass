// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { balancedWrap, plain, richLines, wrap } from './metin.mjs';

// Düz ölçü: her harf 1 birim (vurgu işaretleri ölçüye girmez: wrap onları çıkarıp verir)
const measure = (text) => [...text].length;

describe('satır kırma (promokit text.wrap)', () => {
  it('sığan paragraf tek satır; \\n kesin kırılır', () => {
    expect(wrap('Kasa açık', measure, 40)).toEqual(['Kasa açık']);
    expect(wrap('Bir\nİki', measure, 40)).toEqual(['Bir', 'İki']);
  });

  it('sığmayan satır önce " · " ifade sınırından kırılır, ayraç satır sonunda düşer', () => {
    expect(wrap('Hesap yok · Ana parola yok · Sunucu yok', measure, 26)).toEqual(['Hesap yok · Ana parola yok', 'Sunucu yok']);
  });

  it('ifade de sığmazsa kelime kelime; tek başına ayraç satır başlatmaz', () => {
    expect(wrap('Telefon / tablet / bilgisayar', measure, 18)).toEqual(['Telefon / tablet /', 'bilgisayar']);
  });

  it('vurgu işaretleri ölçülmez', () => {
    expect(wrap('Parolaların **sadece senin**', measure, 24)).toEqual(['Parolaların **sadece senin**']);
    expect(plain('a **b** c')).toBe('a b c');
  });

  it('kelime kelime kırılım dengelidir: açgözlü kırılım aynı satır sayısında tek kelimeyi alta bırakmaz', () => {
    // Açgözlü: "Parolaların sadece senin" / "cihazlarında."
    const text = 'Parolaların sadece senin cihazlarında.';
    expect(wrap(text, measure, 26)).toEqual(['Parolaların sadece', 'senin cihazlarında.']);
    expect(balancedWrap(text, measure, 26)).toEqual(['Parolaların sadece', 'senin cihazlarında.']);
    // Alt satır: açgözlü "… the same security" / "code" bırakıyordu
    expect(wrap('Confirm when both screens show the same security code', measure, 48)).toEqual(['Confirm when both screens', 'show the same security code']);
  });

  it('üç satırda tek kelime üstte kalmaz: satırların farkı en küçük bölünüş seçilir', () => {
    // Kelime genişlikleri (tarayıcıdaki gibi: "Your passwords," "on your devices."dan geniş); boşluk 1
    const W = { Your: 5.5, 'passwords,': 10, only: 4, on: 2, your: 4, 'devices.': 8 };
    const width = (text) => text.split(' ').reduce((sum, word) => sum + W[word], 0) + text.split(' ').length - 1;
    // Yalnız en geniş satıra bakan ölçüt "Your" / "passwords, only" / "on your devices." seçerdi (en geniş 16 < 16,5)
    expect(balancedWrap('Your passwords, only on your devices.', width, 16.5)).toEqual(['Your passwords,', 'only on your', 'devices.']);
  });

  it('alt satır ifade sınırını korur, başlık bütün paragrafı dengeler', () => {
    const text = 'Hesap yok · Ana parola yok · Bizim sunucumuz yok';
    expect(wrap(text, measure, 30)).toEqual(['Hesap yok · Ana parola yok', 'Bizim sunucumuz yok']);
    const balanced = balancedWrap(text, measure, 30);
    expect(balanced).toHaveLength(2);
    expect(Math.max(...balanced.map(measure))).toBeLessThanOrEqual(Math.max(...wrap(text, measure, 30).map(measure)));
  });

  it('dengeli kırılımda ifade ayracı satır sonunda düşer, satır başına geçmez', () => {
    const lines = balancedWrap('Hesap yok · Ana parola yok', measure, 20);
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line.startsWith('·')).toBe(false);
      expect(line.endsWith('·')).toBe(false);
    }
  });

  it('elle kırılmış başlık dengelenmez (yalnız sığmayan satırı kırılır), sığan başlık tek satır kalır', () => {
    expect(balancedWrap('Bir iki üç\ndört', measure, 12)).toEqual(['Bir iki üç', 'dört']);
    expect(balancedWrap('Kısa', measure, 10)).toEqual(['Kısa']);
  });
});

describe('vurgulu satırlar', () => {
  it('satıra bölünen vurgu her satırda kendi parçasıyla çizilir', () => {
    expect(richLines(['Parolaların **sadece', 'senin cihazlarında.**'])).toEqual([
      [
        { text: 'Parolaların ', em: false },
        { text: 'sadece', em: true },
      ],
      [{ text: 'senin cihazlarında.', em: true }],
    ]);
  });

  it('vurgusuz satır tek parça', () => {
    expect(richLines(['Düz metin'])).toEqual([[{ text: 'Düz metin', em: false }]]);
  });
});
