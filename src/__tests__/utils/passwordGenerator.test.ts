import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PASSWORD_OPTIONS, generatePassword } from '../../utils/passwordGenerator';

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
});
