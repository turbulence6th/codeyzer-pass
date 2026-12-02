import { describe, it, expect } from 'vitest';
import {
  analyzePasswordStrength,
  analyzeSecurityStatus,
  getStrengthText,
  getSecurityRecommendations,
} from '@/utils/passwordUtils';
import { generatePassword, secureRandomIndex } from '@/utils/passwordGenerator';
import { COMMON_WORDS } from '@/utils/passwordWords';

describe('passwordUtils - Parola Güvenlik Fonksiyonları', () => {

  describe('analyzePasswordStrength', () => {
    it('boş parola için en düşük puanı vermeli', () => {
      const result = analyzePasswordStrength('');
      expect(result.score).toBe(0);
      expect(result.level).toBe('zayif');
      expect(result.color).toBe('error');
      expect(result.requirements).toEqual({ length: false, lowercase: false, uppercase: false, numbers: false, symbols: false });
    });

    it('çok kullanılan parolalar ve kalıplar zayıf olmalı (karakter türü sayısı onları kurtarmamalı)', () => {
      const zayiflar = [
        // Eski kural "Parola1!"e 70 verip "Güçlü" diyordu
        'Parola1!',
        '123456',
        'qwerty',
        'şifre123',
        'ŞİFRE123',
        'Şifre123!',
        'password',
        'Password1',
        // Sitedeki rehberin örnekleri ("Kurallar tek başına güçlü yapmaz", iki dilde)
        'Password1!',
        'P@ssw0rd',
        'p4ssw0rd!',
        // Sözlük sözcüğü artı sona rakam ya da sembol
        'Galatasaray1905',
        'Fenerbahce1907!',
        'Besiktas.1903',
        'Ankara06',
        'Istanbul34!',
        'Mehmet1985',
        'iloveyou',
        'Seviyorum2024',
        // Klavye ve sıra dizileri
        'qwertyuiop',
        'asdfghjkl',
        'zaq12wsx',
        '1q2w3e4r',
        'abcdef',
        '12345678',
        '987654321',
        // Tekrarlar
        '11111111',
        'aaaaaaaaaaaa',
        'abcabcabcabc',
        'Parola1!Parola1!',
        // Yıl ve tarih
        '19051905',
        '01.01.1990',
        '15/07/2016',
        '29101923',
      ];
      for (const parola of zayiflar) {
        expect({ parola, level: analyzePasswordStrength(parola).level }).toEqual({ parola, level: 'zayif' });
      }
      expect(analyzePasswordStrength('Parola1!').score).toBeLessThan(40);
      // Dört parça (My, P@ssw0rd, 123, !): güçlü değil
      expect(analyzePasswordStrength('MyP@ssw0rd123!').level).toMatch(/zayif|orta/);
    });

    it('rastgele parola güçlü olmalı: üreticinin 20 karakterlik parolası çok güçlü', () => {
      for (let i = 0; i < 200; i++) {
        const parola = generatePassword({ length: 20, includeUppercase: true, includeLowercase: true, includeNumbers: true, includeSymbols: true });
        expect({ parola, level: analyzePasswordStrength(parola).level }).toEqual({ parola, level: 'cok-guclu' });
      }
      for (let i = 0; i < 100; i++) {
        const parola = generatePassword({ length: 16, includeUppercase: true, includeLowercase: true, includeNumbers: true, includeSymbols: false });
        expect(analyzePasswordStrength(parola).level).toBe('cok-guclu');
      }
      expect(analyzePasswordStrength('Kz8!mq2Vr4').level).toMatch(/guclu/);
    });

    it('rastgele beş kelimelik parola cümlesi güçlü olmalı (kelimeler en çok kullanılanlardan seçilse de)', () => {
      const kelimeler = COMMON_WORDS.filter((kelime) => kelime.length >= 3);
      expect(kelimeler.length).toBeGreaterThan(300);
      for (let i = 0; i < 200; i++) {
        // Beş farklı kelime: aynı kelimenin tekrarı (1 Aralık 2026'da "samsung samsung samsung") tekrar sayılır ve haklı
        // olarak orta çıkar; rastgele seçimde tekrar olabildiği için test arada bir düşüyordu
        const secilen: string[] = [];
        while (secilen.length < 5) {
          const kelime = kelimeler[secureRandomIndex(kelimeler.length)];
          if (!secilen.includes(kelime)) secilen.push(kelime);
        }
        for (const ayirac of [' ', '-', '.']) {
          const parola = secilen.join(ayirac);
          expect({ parola, level: analyzePasswordStrength(parola).level }).toMatchObject({ parola, level: expect.stringMatching(/guclu/) });
        }
        // Ayıraçsız: aynı kelime iki kez gelirse tekrar sayılır, en az orta
        expect(analyzePasswordStrength(secilen.join('')).level).not.toBe('zayif');
      }
      expect(analyzePasswordStrength('kırmızı elmalar sabah denize koşar').level).toBe('cok-guclu');
    });

    it('kısa rastgele parola orta ya da zayıf olmalı; uzadıkça güçlenmeli', () => {
      expect(analyzePasswordStrength('xk3').level).toBe('zayif');
      expect(['zayif', 'orta']).toContain(analyzePasswordStrength('Ab1!xY').level);
      const puanlar = ['k7', 'k7mq', 'k7mqx2', 'k7mqx2pd', 'k7mqx2pd9hfr', 'k7mqx2pd9hfrtw3n'].map((parola) => analyzePasswordStrength(parola).score);
      expect([...puanlar].sort((a, b) => a - b)).toEqual(puanlar);
    });

    it('harf yerine rakam yazmak ve büyük harf parolayı az güçlendirmeli', () => {
      const duz = analyzePasswordStrength('galatasaray').score;
      expect(analyzePasswordStrength('G4l4t4s4r4y').score - duz).toBeLessThan(15);
      expect(analyzePasswordStrength('GALATASARAY').score - duz).toBeLessThan(10);
    });

    it('çok uzun parola da hızlı hesaplanmalı', () => {
      const uzun = 'Kz8!mq2Vr4'.repeat(100);
      const basla = performance.now();
      expect(analyzePasswordStrength(uzun).level).toBeDefined();
      expect(analyzePasswordStrength(generatePassword({ length: 128, includeUppercase: true, includeLowercase: true, includeNumbers: true, includeSymbols: true })).level).toBe('cok-guclu');
      expect(performance.now() - basla).toBeLessThan(500);
    });

    it('puan 0-100 aralığında olmalı, düzeyle tutarlı olmalı', () => {
      for (const parola of ['1', '123', 'Parola1!', 'Kz8!mq2Vr4', 'MyV3ry!C0mpl3x&S3cur3P@ssw0rd2024!', 'x'.repeat(500)]) {
        const { score, level } = analyzePasswordStrength(parola);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
        const beklenen = score < 40 ? 'zayif' : score < 60 ? 'orta' : score < 80 ? 'guclu' : 'cok-guclu';
        expect(level).toBe(beklenen);
      }
    });

    it('gereksinimler karakter türlerini göstermeye devam etmeli', () => {
      expect(analyzePasswordStrength('P@ssw0rd123!').requirements).toEqual({ length: true, lowercase: true, uppercase: true, numbers: true, symbols: true });
      expect(analyzePasswordStrength('P@ssw0rd!').requirements.length).toBe(false);
    });
  });

  describe('analyzeSecurityStatus', () => {
    it('zayıf parola tespit edilmeli', () => {
      // Arrange
      const weakPassword = '12345678';

      // Act
      const result = analyzeSecurityStatus(weakPassword);

      // Assert
      expect(result.isWeak).toBe(true);
      expect(result.needsUpdate).toBe(true);
    });

    it('güçlü parola zayıf olarak işaretlenmemeli', () => {
      // Arrange
      const strongPassword = 'Vt7#qLm2!xR9wB';

      // Act
      const result = analyzeSecurityStatus(strongPassword);

      // Assert
      expect(result.isWeak).toBe(false);
    });

    it('90 günden eski parola tespit edilmeli', () => {
      // Arrange
      const password = 'Vt7#qLm2!xR9wB';
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100); // 100 gün önce

      // Act
      const result = analyzeSecurityStatus(password, oldDate);

      // Assert
      expect(result.isOld).toBe(true);
      expect(result.needsUpdate).toBe(true);
      expect(result.daysSinceUpdate).toBeGreaterThanOrEqual(100);
    });

    it('90 günden yeni parola eski olarak işaretlenmemeli', () => {
      // Arrange
      const password = 'Vt7#qLm2!xR9wB';
      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 30); // 30 gün önce

      // Act
      const result = analyzeSecurityStatus(password, recentDate);

      // Assert
      expect(result.isOld).toBe(false);
      expect(result.daysSinceUpdate).toBeLessThan(90);
    });

    it('tarih string olarak verilebilmeli', () => {
      // Arrange
      const password = 'Vt7#qLm2!xR9wB';
      const dateString = '2024-01-01';

      // Act
      const result = analyzeSecurityStatus(password, dateString);

      // Assert
      expect(result.lastUpdated).toBeInstanceOf(Date);
      expect(result.daysSinceUpdate).toBeGreaterThan(0);
    });

    it('lastUpdated verilmezse 0 gün döndürmeli', () => {
      // Arrange
      const password = 'Vt7#qLm2!xR9wB';

      // Act
      const result = analyzeSecurityStatus(password);

      // Assert
      expect(result.daysSinceUpdate).toBe(0);
      expect(result.lastUpdated).toBeUndefined();
      expect(result.isOld).toBe(false);
    });

    it('hem zayıf hem eski parola için needsUpdate true olmalı', () => {
      // Arrange
      const weakPassword = '12345678';
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100);

      // Act
      const result = analyzeSecurityStatus(weakPassword, oldDate);

      // Assert
      expect(result.isWeak).toBe(true);
      expect(result.isOld).toBe(true);
      expect(result.needsUpdate).toBe(true);
    });

    it('güçlü ve yeni parola için needsUpdate false olmalı', () => {
      // Arrange
      const strongPassword = 'Vt7#qLm2!xR9wB';
      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 30);

      // Act
      const result = analyzeSecurityStatus(strongPassword, recentDate);

      // Assert
      expect(result.isWeak).toBe(false);
      expect(result.isOld).toBe(false);
      expect(result.needsUpdate).toBe(false);
    });
  });

  describe('getStrengthText', () => {
    it('her seviye için doğru metin döndürmeli', () => {
      // Act & Assert
      expect(getStrengthText('zayif')).toBe('Zayıf');
      expect(getStrengthText('orta')).toBe('Orta');
      expect(getStrengthText('guclu')).toBe('Güçlü');
      expect(getStrengthText('cok-guclu')).toBe('Çok Güçlü');
    });
  });

  describe('getSecurityRecommendations', () => {
    it('zayıf parola için tüm önerileri vermeli', () => {
      // Arrange
      const strength = analyzePasswordStrength('abc');
      const status = analyzeSecurityStatus('abc');

      // Act
      const recommendations = getSecurityRecommendations(strength, status);

      // Assert
      expect(recommendations).toContain('En az 12 karakter kullanın');
      expect(recommendations).toContain('Büyük harf ekleyin');
      expect(recommendations).toContain('Rakam ekleyin');
      expect(recommendations).toContain('Özel karakter ekleyin (!@#$%...)');
    });

    it('güçlü parola için önerilerde bulunmamalı', () => {
      // Arrange
      const strength = analyzePasswordStrength('Vt7#qLm2!xR9wB');
      const status = analyzeSecurityStatus('Vt7#qLm2!xR9wB');

      // Act
      const recommendations = getSecurityRecommendations(strength, status);

      // Assert
      expect(recommendations).toHaveLength(0);
    });

    it('sadece büyük harf eksikse onu önermeli', () => {
      // Arrange
      const strength = analyzePasswordStrength('vt7#qlm2!xr9wb');
      const status = analyzeSecurityStatus('vt7#qlm2!xr9wb');

      // Act
      const recommendations = getSecurityRecommendations(strength, status);

      // Assert
      expect(recommendations).toContain('Büyük harf ekleyin');
      expect(recommendations).not.toContain('Küçük harf ekleyin');
      expect(recommendations).not.toContain('Rakam ekleyin');
    });

    it('sadece küçük harf eksikse onu önermeli', () => {
      // Arrange
      const strength = analyzePasswordStrength('VT7#QLM2!XR9WB');
      const status = analyzeSecurityStatus('VT7#QLM2!XR9WB');

      // Act
      const recommendations = getSecurityRecommendations(strength, status);

      // Assert
      expect(recommendations).toContain('Küçük harf ekleyin');
      expect(recommendations).not.toContain('Büyük harf ekleyin');
    });

    it('sadece özel karakter eksikse onu önermeli', () => {
      // Arrange
      const strength = analyzePasswordStrength('MyPassword123');
      const status = analyzeSecurityStatus('MyPassword123');

      // Act
      const recommendations = getSecurityRecommendations(strength, status);

      // Assert
      expect(recommendations).toContain('Özel karakter ekleyin (!@#$%...)');
    });

    it('eski parola için güncelleme önerisi vermeli', () => {
      // Arrange
      const strength = analyzePasswordStrength('Vt7#qLm2!xR9wB');
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 100);
      const status = analyzeSecurityStatus('Vt7#qLm2!xR9wB', oldDate);

      // Act
      const recommendations = getSecurityRecommendations(strength, status);

      // Assert
      expect(recommendations).toContain('Parolayı güncelleyin (90+ gün eski)');
    });

    it('kısa ama güçlü parola için sadece uzunluk önerisi vermeli', () => {
      // Arrange
      const strength = analyzePasswordStrength('P@ss1W!'); // 7 karakter, tüm gereksinimler var
      const status = analyzeSecurityStatus('P@ss1W!');

      // Act
      const recommendations = getSecurityRecommendations(strength, status);

      // Assert
      expect(recommendations).toContain('En az 12 karakter kullanın');
      expect(recommendations.length).toBeGreaterThanOrEqual(1);
    });
  });
});
