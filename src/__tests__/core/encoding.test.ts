// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToHex,
  bytesToUtf8,
  canonicalJson,
  concatBytes,
  hexToBytes,
  utf8ToBytes,
} from '@/core/encoding';

describe('encoding - Platformdan bağımsız dönüşümler', () => {
  describe('base64url', () => {
    it('farklı uzunluktaki baytları kayıpsız gidip gelmeli', () => {
      for (let uzunluk = 0; uzunluk < 70; uzunluk++) {
        // Arrange
        const bytes = new Uint8Array(uzunluk).map((_, i) => (i * 37 + uzunluk) % 256);

        // Act
        const geriDonen = base64UrlToBytes(bytesToBase64Url(bytes));

        // Assert
        expect(geriDonen).toEqual(bytes);
      }
    });

    it('URL güvenli olmalı ve dolgu (=) içermemeli', () => {
      const encoded = bytesToBase64Url(new Uint8Array([251, 255, 254, 0, 1]));

      expect(encoded).toBe('-__-AAE');
      expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    });

    it('büyük veriyi (1 MB) işleyebilmeli', () => {
      const bytes = new Uint8Array(1024 * 1024).map((_, i) => i % 251);

      expect(base64UrlToBytes(bytesToBase64Url(bytes))).toEqual(bytes);
    });

    it('aynı baytların standart olmayan (artık bitleri dolu) yazılışını reddetmeli', () => {
      // 65 baytlık bir açık anahtarın son karakterinde kullanılmayan 2 bit var; atob bunları yok sayar
      const alfabe = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
      const standart = bytesToBase64Url(new Uint8Array(65).map((_, i) => (i * 7) % 256));
      const son = standart[standart.length - 1];
      const alternatif = standart.slice(0, -1) + alfabe[alfabe.indexOf(son) ^ 1];

      expect(alternatif).not.toBe(standart);
      expect(() => base64UrlToBytes(alternatif)).toThrow();
      expect(() => base64UrlToBytes(standart)).not.toThrow();
    });

    it('geçersiz veriyi reddetmeli', () => {
      expect(() => base64UrlToBytes('ab+c')).toThrow();
      expect(() => base64UrlToBytes('ab/c')).toThrow();
      expect(() => base64UrlToBytes('a')).toThrow();
    });
  });

  describe('utf8', () => {
    it('Türkçe karakterleri korumalı', () => {
      const metin = 'Parola: ğüşöçİı €';

      expect(bytesToUtf8(utf8ToBytes(metin))).toBe(metin);
    });
  });

  describe('onaltılık', () => {
    it('baştaki sıfırlar dahil aynen geri dönmeli', () => {
      const bytes = new Uint8Array([0, 1, 15, 16, 171, 255]);

      expect(bytesToHex(bytes)).toBe('00010f10abff');
      expect(hexToBytes('00010F10ABff')).toEqual(bytes);
    });

    it('tek uzunluklu ya da onaltılık olmayan metni reddetmeli', () => {
      for (const bozuk of ['abc', '0g', '12 4']) {
        expect(() => hexToBytes(bozuk)).toThrow();
      }
    });
  });

  describe('concatBytes', () => {
    it('parçaları sırayla birleştirmeli', () => {
      const sonuc = concatBytes(new Uint8Array([1, 2]), new Uint8Array([]), new Uint8Array([3]));

      expect(sonuc).toEqual(new Uint8Array([1, 2, 3]));
    });
  });

  describe('canonicalJson', () => {
    it('anahtar sırasından bağımsız aynı çıktıyı üretmeli', () => {
      const beklenen = '{"a":{"c":3,"d":2},"b":1}';

      expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe(beklenen);
      expect(canonicalJson({ a: { c: 3, d: 2 }, b: 1 })).toBe(beklenen);
    });

    it('dizi sırasını korumalı ve undefined alanları atlamalı', () => {
      expect(canonicalJson({ x: [3, 1, 2], y: undefined })).toBe('{"x":[3,1,2]}');
    });
  });
});
