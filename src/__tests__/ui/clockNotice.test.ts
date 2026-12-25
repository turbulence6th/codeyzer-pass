// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { clockNotice } from '../../ui/clockNotice';
import { setLanguage } from '../../i18n/locale';

// İki cihazın saati arasında bir günden fazla fark (inceleme bulgusu S4; ARAYUZ_KURALLARI.md 5.11): saatler uyuşuyorsa not
// yok; değilse sade dille hangi yönün beklediği ve ne yapılacağı.

const GUN = 24 * 60 * 60 * 1000;
const es = (clockOffsetMs: number | undefined, clockRejected = 0, isSelf = false) => ({ isSelf, clockOffsetMs, clockRejected });

describe('saat farkı notu', () => {
  afterEach(() => setLanguage('tr'));

  it('saatler uyuşuyorsa ya da bu cihazsa not yok', () => {
    expect(clockNotice(es(undefined))).toBeUndefined();
    expect(clockNotice(es(23 * 60 * 60 * 1000))).toBeUndefined();
    expect(clockNotice(es(-23 * 60 * 60 * 1000))).toBeUndefined();
    expect(clockNotice(es(3 * GUN, 4, true))).toBeUndefined();
  });

  it('eşin saati bir günden çok ileride ya da değişiklikleri saat yüzünden alınamadı: onunkiler alınamıyor', () => {
    const ileri = clockNotice(es(3 * GUN));
    expect(ileri?.title).toBe('Bu cihazdan gelen değişiklikler alınamıyor');
    expect(ileri?.detail).toBe('İki cihazın saati arasında bir günden fazla fark var: değişiklikler saatler uyuşana kadar bekler.');
    expect(ileri?.fix).toBe('İki cihazda da tarihin ve saatin otomatik ayarlandığını kontrol et; saatler düzelince eşitleme kendiliğinden sürer.');
    // Bulut yolu: saat ölçülmedi, alınamayan değişiklik var
    expect(clockNotice(es(undefined, 2))?.title).toBe('Bu cihazdan gelen değişiklikler alınamıyor');
  });

  it('eşin saati bir günden çok geride: bu cihazınkileri alamıyor', () => {
    expect(clockNotice(es(-3 * GUN))?.title).toBe('Bu cihaz değişiklikleri alamıyor');
  });

  it('saatler ölçülüp uyuşuyorsa eski ileri tarihli değişikliklerin beklemesi not çıkarmaz: yapılacak bir şey yok', () => {
    expect(clockNotice(es(5 * 60 * 1000, 3))).toBeUndefined();
  });

  it('İngilizcesi', () => {
    setLanguage('en');
    expect(clockNotice(es(3 * GUN))?.title).toBe("Changes from this device can't be received");
    expect(clockNotice(es(-3 * GUN))?.title).toBe("This device can't receive changes");
    expect(clockNotice(es(3 * GUN))?.fix).toBe(
      'Check that both devices set their date and time automatically; syncing resumes on its own once the clocks are right.'
    );
  });
});
