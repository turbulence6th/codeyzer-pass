// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { strandedNotice, unannouncedNotice } from '../../ui/introductionNotice';
import { listNames, setLocale } from '../../i18n/locale';

afterEach(() => setLocale('tr'));

describe('yeni cihazın duyurusu: metinler (25 Aralık 2026 olayı)', () => {
  it('adlar dilin bağlacıyla birleşir', () => {
    expect(listNames(['Casper'])).toBe('Casper');
    expect(listNames(['Casper', 'Honor'])).toBe('Casper ve Honor');
    setLocale('en');
    expect(listNames(['Casper', 'Honor'])).toBe('Casper and Honor');
  });

  it('ekleyende yeni cihazın kartı: kimin tanıtabileceği ve ne yapılacağı', () => {
    expect(unannouncedNotice('Fedora', 'Samsung')).toBe(
      'Fedora henüz diğer cihazlarına duyurulmadı. Fedora cihazını onlara yalnız Samsung tanıtabilir: Samsung ile diğer cihazlarından birini aynı ağda açık tut.'
    );
  });

  it('yeni cihazda ekleyen ayrıldıysa: tekil ve çoğul tam cümle', () => {
    expect(strandedNotice('Samsung', ['Casper'])).toBe('Samsung cihazı seni Casper cihazına tanıtamadan kasadan ayrıldı. Casper seni tanımıyor; yeniden bağlanman gerekiyor.');
    expect(strandedNotice('Samsung', ['Casper', 'Honor'])).toBe(
      'Samsung cihazı seni diğer cihazlarına tanıtamadan kasadan ayrıldı. Casper ve Honor seni tanımıyor; yeniden bağlanman gerekiyor.'
    );
  });

  it('İngilizce', () => {
    setLocale('en');
    expect(unannouncedNotice('Fedora', 'Samsung')).toContain('Only Samsung can introduce Fedora');
    expect(strandedNotice('Samsung', ['Casper', 'Honor'])).toContain("Casper and Honor don't know this device");
  });
});

