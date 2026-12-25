import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GENERATOR_PREFERENCES,
  DEFAULT_PASSWORD_OPTIONS,
  GENERATOR_LENGTHS,
  generateFromPreferences,
  generatePassword,
  generatePin,
  normalizeGeneratorPreferences,
  secureRandomIndex,
} from '../../utils/passwordGenerator';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('generatePassword', () => {
  it('istenen uzunlukta ve seçilen her karakter türünden en az bir tane içermeli', () => {
    for (let i = 0; i < 50; i++) {
      const parola = generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 12 });
      expect(parola).toHaveLength(12);
      expect(parola).toMatch(/[A-Z]/);
      expect(parola).toMatch(/[a-z]/);
      expect(parola).toMatch(/[0-9]/);
      expect(parola).toMatch(/[^A-Za-z0-9]/);
    }
  });

  it('Math.random yerine kriptografik rastgelelik kullanmalı', () => {
    const mathRandom = vi.spyOn(Math, 'random');
    const getRandomValues = vi.spyOn(crypto, 'getRandomValues');

    generatePassword(DEFAULT_PASSWORD_OPTIONS);

    expect(mathRandom).not.toHaveBeenCalled();
    expect(getRandomValues).toHaveBeenCalled();
  });

  it('sadece rakam seçilince sadece rakam üretmeli', () => {
    const parola = generatePassword({
      length: 20,
      includeUppercase: false,
      includeLowercase: false,
      includeNumbers: true,
      includeSymbols: false,
    });
    expect(parola).toMatch(/^[0-9]{20}$/);
  });

  it('her karakter karakter kümesinden eşit olasılıkla gelir: zorunlu türler küçük kümeleri (rakam) fazla göstermez', () => {
    // 64 karakterde her türün bulunmama olasılığı ihmal edilir (rakamsız parola ~%0,04): eşit dağılımda rakamlar
    // karakterlerin 10/88'idir. Türleri sona ekleyip karıştırmak rakamları ~%7,5 fazla gösteriyordu (~9 standart sapma).
    const count = 2000;
    const length = 64;
    let digits = 0;
    for (let i = 0; i < count; i++) {
      for (const char of generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length })) if (char >= '0' && char <= '9') digits++;
    }
    const total = count * length;
    const p = 10 / 88;
    const expected = total * p;
    const sd = Math.sqrt(total * p * (1 - p));
    expect(Math.abs(digits - expected)).toBeLessThan(4 * sd);
  });
});

describe('secureRandomIndex', () => {
  it('mod almanın sapmasına düşen değerleri atar (reddetme örneklemesi)', () => {
    // max 10: 4294967290 ve üstü atılır, yoksa 0–5 diğerlerinden sık gelirdi
    const values = [4294967295, 4294967290, 13];
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      (array as unknown as Uint32Array)[0] = values.shift()!;
      return array;
    });
    expect(secureRandomIndex(10)).toBe(3);
    expect(values).toHaveLength(0);
  });
});

describe('generatePin', () => {
  it('yalnız rakamlardan, istenen uzunlukta', () => {
    for (const length of [4, 6, 12]) {
      for (let i = 0; i < 50; i++) expect(generatePin(length)).toMatch(new RegExp(`^[0-9]{${length}}$`));
    }
  });

  it('bankaların reddettiği PIN’leri vermez: hepsi aynı rakam ya da baştan sona ardışık', () => {
    // Rastgelelik sırayla 111111, 123456, 654321 ve sonra 205813 verir: ilk üçü atılır
    const digits = [...'111111', ...'123456', ...'654321', ...'205813'].map(Number);
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      (array as unknown as Uint32Array)[0] = digits.shift()!;
      return array;
    });
    expect(generatePin(6)).toBe('205813');
  });

  it('her basamak eşit olasılıklı', () => {
    const counts = new Array(10).fill(0);
    const count = 4000;
    for (let i = 0; i < count; i++) for (const char of generatePin(6)) counts[Number(char)]++;
    const expected = (count * 6) / 10;
    const sd = Math.sqrt(count * 6 * 0.1 * 0.9);
    for (const value of counts) expect(Math.abs(value - expected)).toBeLessThan(4.5 * sd);
  });
});

describe('üreticinin ayarları', () => {
  it('varsayılan: karışık, 20 karakter, sembollü; PIN 6 basamak', () => {
    expect(DEFAULT_GENERATOR_PREFERENCES).toEqual({
      kind: 'karisik',
      length: 20,
      pinLength: 6,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    });
    expect(GENERATOR_LENGTHS).toEqual({ karisik: { min: 8, max: 64 }, pin: { min: 4, max: 12 } });
  });

  it('bozuk ya da eksik değer varsayılana, uzunluk aralığına çekilir; bütün türler kapalıysa türler varsayılana döner', () => {
    expect(normalizeGeneratorPreferences(undefined)).toEqual(DEFAULT_GENERATOR_PREFERENCES);
    expect(normalizeGeneratorPreferences('bozuk')).toEqual(DEFAULT_GENERATOR_PREFERENCES);
    expect(normalizeGeneratorPreferences({ kind: 'pin', pinLength: 6 })).toEqual({ ...DEFAULT_GENERATOR_PREFERENCES, kind: 'pin' });
    expect(normalizeGeneratorPreferences({ kind: 'emoji', length: 3, pinLength: 40 })).toEqual({ ...DEFAULT_GENERATOR_PREFERENCES, length: 8, pinLength: 12 });
    expect(normalizeGeneratorPreferences({ length: 12.6, pinLength: Number.NaN })).toEqual({ ...DEFAULT_GENERATOR_PREFERENCES, length: 13 });
    expect(normalizeGeneratorPreferences({ uppercase: false, lowercase: false, numbers: false, symbols: false })).toEqual(DEFAULT_GENERATOR_PREFERENCES);
    expect(normalizeGeneratorPreferences({ symbols: false, uppercase: 'evet' })).toEqual({ ...DEFAULT_GENERATOR_PREFERENCES, symbols: false });
  });

  it('PIN türü yalnız rakam ve PIN uzunluğunda üretir', () => {
    const prefs = { ...DEFAULT_GENERATOR_PREFERENCES, kind: 'pin' as const, pinLength: 6 };
    expect(generateFromPreferences(prefs, 'form')).toMatch(/^[0-9]{6}$/);
    expect(generateFromPreferences(prefs, 'screen')).toMatch(/^[0-9]{6}$/);
  });

  it('karışık türde semboller kapatılabilir', () => {
    const prefs = { ...DEFAULT_GENERATOR_PREFERENCES, length: 16, symbols: false };
    for (let i = 0; i < 20; i++) {
      const parola = generateFromPreferences(prefs, 'form');
      expect(parola).toMatch(/^[A-Za-z0-9]{16}$/);
      expect(parola).toMatch(/[A-Z]/);
      expect(parola).toMatch(/[a-z]/);
      expect(parola).toMatch(/[0-9]/);
    }
  });

  it('kayıt formu harfleri ve rakamları hep açar: Üretici’de kapatılan tür formda gizli kalmaz', () => {
    const prefs = { ...DEFAULT_GENERATOR_PREFERENCES, length: 24, uppercase: false, numbers: false, symbols: false };
    expect(generateFromPreferences(prefs, 'screen')).toMatch(/^[a-z]{24}$/);
    const form = generateFromPreferences(prefs, 'form');
    expect(form).toMatch(/^[A-Za-z0-9]{24}$/);
    expect(form).toMatch(/[A-Z]/);
    expect(form).toMatch(/[0-9]/);
  });

  it('aralık dışındaki uzunluk üretimde de sınıra çekilir', () => {
    expect(generateFromPreferences({ ...DEFAULT_GENERATOR_PREFERENCES, kind: 'pin', pinLength: 2 }, 'form')).toHaveLength(4);
    expect(generateFromPreferences({ ...DEFAULT_GENERATOR_PREFERENCES, length: 200 }, 'form')).toHaveLength(64);
  });
});
