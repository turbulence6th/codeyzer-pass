// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  deriveSharedSecret,
  exportPrivateKeyJwk,
  exportPublicKey,
  generateEcdhKeyPair,
  generateEcdsaKeyPair,
  hkdfSha256,
  hmacSha256,
  hmacSha256Verify,
  importAesKey,
  importEcdhPrivateKeyJwk,
  importEcdhPublicKey,
  importEcdsaPublicKey,
  randomBytes,
  sha256,
  sign,
  verify,
} from '@/core/crypto/primitives';
import { utf8ToBytes } from '@/core/encoding';

const hex = (bytes: Uint8Array) => Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (value: string) => new Uint8Array(value.match(/../g)!.map((h) => parseInt(h, 16)));

describe('primitives - WebCrypto sarmalayıcıları', () => {
  describe('AES-GCM', () => {
    it('şifreleyip çözebilmeli', async () => {
      // Arrange
      const key = await importAesKey(randomBytes(32));
      const aad = utf8ToBytes('baglam');
      const veri = utf8ToBytes('gizli veri');

      // Act
      const sifreli = await aesGcmEncrypt(key, veri, aad);

      // Assert
      expect(await aesGcmDecrypt(key, sifreli, aad)).toEqual(veri);
    });

    it('her şifrelemede farklı IV kullanmalı', async () => {
      const key = await importAesKey(randomBytes(32));
      const aad = utf8ToBytes('baglam');

      const a = await aesGcmEncrypt(key, utf8ToBytes('ayni'), aad);
      const b = await aesGcmEncrypt(key, utf8ToBytes('ayni'), aad);

      expect(a.iv).not.toEqual(b.iv);
      expect(a.ciphertext).not.toEqual(b.ciphertext);
    });

    it('AAD farklıysa çözmeyi reddetmeli', async () => {
      const key = await importAesKey(randomBytes(32));
      const sifreli = await aesGcmEncrypt(key, utf8ToBytes('veri'), utf8ToBytes('baglam'));

      await expect(aesGcmDecrypt(key, sifreli, utf8ToBytes('baska'))).rejects.toThrow();
    });

    it('şifreli veri değiştirilirse çözmeyi reddetmeli', async () => {
      const key = await importAesKey(randomBytes(32));
      const aad = utf8ToBytes('baglam');
      const sifreli = await aesGcmEncrypt(key, utf8ToBytes('veri'), aad);
      sifreli.ciphertext[0] ^= 0x01;

      await expect(aesGcmDecrypt(key, sifreli, aad)).rejects.toThrow();
    });

    it('anahtar dışa aktarılamaz olmalı', async () => {
      const key = await importAesKey(randomBytes(32));

      await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
    });

    it('32 bayt olmayan anahtarı reddetmeli', async () => {
      await expect(importAesKey(randomBytes(16))).rejects.toThrow();
    });
  });

  describe('ECDH (P-256)', () => {
    it('iki taraf aynı 32 baytlık ortak sırrı türetmeli', async () => {
      const a = await generateEcdhKeyPair();
      const b = await generateEcdhKeyPair();

      const s1 = await deriveSharedSecret(a.privateKey, b.publicKey);
      const s2 = await deriveSharedSecret(b.privateKey, a.publicKey);

      expect(s1).toEqual(s2);
      expect(s1.length).toBe(32);
    });

    it('açık anahtar ham biçimde 65 bayt olmalı ve geri yüklenebilmeli', async () => {
      const a = await generateEcdhKeyPair();
      const b = await generateEcdhKeyPair();

      const ham = await exportPublicKey(a.publicKey);
      const geriYuklenen = await importEcdhPublicKey(ham);

      expect(ham.length).toBe(65);
      expect(ham[0]).toBe(4);
      expect(await deriveSharedSecret(b.privateKey, geriYuklenen)).toEqual(
        await deriveSharedSecret(a.privateKey, b.publicKey)
      );
    });

    it('özel anahtar JWK ile geri yüklenince aynı sırrı türetmeli', async () => {
      const a = await generateEcdhKeyPair();
      const b = await generateEcdhKeyPair();

      const geriYuklenen = await importEcdhPrivateKeyJwk(await exportPrivateKeyJwk(a.privateKey));

      expect(await deriveSharedSecret(geriYuklenen, b.publicKey)).toEqual(
        await deriveSharedSecret(a.privateKey, b.publicKey)
      );
    });

    it('eğri üzerinde olmayan açık anahtarı reddetmeli', async () => {
      const gecersiz = new Uint8Array(65);
      gecersiz[0] = 4;

      await expect(importEcdhPublicKey(gecersiz)).rejects.toThrow();
    });
  });

  describe('ECDSA (P-256, SHA-256)', () => {
    it('imzalayıp doğrulayabilmeli', async () => {
      const anahtar = await generateEcdsaKeyPair();
      const veri = utf8ToBytes('imzalanacak veri');

      const imza = await sign(anahtar.privateKey, veri);

      expect(imza.length).toBe(64);
      expect(await verify(anahtar.publicKey, imza, veri)).toBe(true);
    });

    it('veri değişirse doğrulama başarısız olmalı', async () => {
      const anahtar = await generateEcdsaKeyPair();
      const imza = await sign(anahtar.privateKey, utf8ToBytes('orijinal'));

      expect(await verify(anahtar.publicKey, imza, utf8ToBytes('degisti'))).toBe(false);
    });

    it('başka anahtarla doğrulama başarısız olmalı', async () => {
      const anahtar = await generateEcdsaKeyPair();
      const baska = await generateEcdsaKeyPair();
      const veri = utf8ToBytes('veri');
      const imza = await sign(anahtar.privateKey, veri);

      const baskaAcik = await importEcdsaPublicKey(await exportPublicKey(baska.publicKey));

      expect(await verify(baskaAcik, imza, veri)).toBe(false);
    });
  });

  describe('HKDF ve SHA-256', () => {
    it('RFC 5869 test vektörünü üretmeli (diğer platformlarla uyumluluk)', async () => {
      const ikm = new Uint8Array(22).fill(0x0b);
      const salt = fromHex('000102030405060708090a0b0c');
      const info = fromHex('f0f1f2f3f4f5f6f7f8f9');

      const okm = await hkdfSha256(ikm, salt, info, 42);

      expect(hex(okm)).toBe(
        '3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865'
      );
    });

    it('farklı info ile farklı anahtar üretmeli', async () => {
      const ikm = randomBytes(32);
      const salt = new Uint8Array(0);

      const a = await hkdfSha256(ikm, salt, utf8ToBytes('a'), 32);
      const b = await hkdfSha256(ikm, salt, utf8ToBytes('b'), 32);

      expect(a).not.toEqual(b);
      expect(await hkdfSha256(ikm, salt, utf8ToBytes('a'), 32)).toEqual(a);
    });

    it('HMAC-SHA256 RFC 4231 test vektörünü üretmeli', async () => {
      const key = new Uint8Array(20).fill(0x0b);

      expect(hex(await hmacSha256(key, utf8ToBytes('Hi There')))).toBe(
        'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'
      );
    });

    it('HMAC doğrulaması doğru etikette true, değiştirilmiş etikette false dönmeli', async () => {
      const key = randomBytes(32);
      const veri = utf8ToBytes('kanit');
      const etiket = await hmacSha256(key, veri);

      expect(await hmacSha256Verify(key, etiket, veri)).toBe(true);
      etiket[0] ^= 0x01;
      expect(await hmacSha256Verify(key, etiket, veri)).toBe(false);
    });

    it('sha256 bilinen test vektörünü üretmeli', async () => {
      expect(hex(await sha256(utf8ToBytes('abc')))).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
      );
    });
  });
});
