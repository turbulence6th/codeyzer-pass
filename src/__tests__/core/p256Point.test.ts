// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { compressP256Point, decompressP256Point } from '@/core/crypto/p256Point';
import { exportPublicKey, generateEcdhKeyPair, generateEcdsaKeyPair, importEcdhPublicKey } from '@/core/crypto/primitives';
import { IdentityError } from '@/core/errors';

/** 33 baytlık sıkıştırılmış nokta: önek ve sağa yaslanmış x. */
const nokta = (onEk: number, x: number[]): Uint8Array => {
  const bytes = new Uint8Array(33);
  bytes[0] = onEk;
  bytes.set(x, 33 - x.length);
  return bytes;
};

describe('P-256 nokta sıkıştırma (eşleştirme QR\'ı)', () => {
  it('sıkıştırılan anahtar aynen geri açılmalı, y\'nin iki işaretinde de', async () => {
    const onEkler = new Set<number>();
    for (let i = 0; i < 24; i++) {
      const cift = i % 2 ? await generateEcdhKeyPair() : await generateEcdsaKeyPair();
      const ham = await exportPublicKey(cift.publicKey);

      const sikistirilmis = compressP256Point(ham);

      onEkler.add(sikistirilmis[0]);
      expect(sikistirilmis).toHaveLength(33);
      expect(decompressP256Point(sikistirilmis)).toEqual(ham);
    }
    expect([...onEkler].sort()).toEqual([2, 3]);
  });

  it('açılan nokta WebCrypto\'ya içe alınabilmeli', async () => {
    // x = 5 eğri üzerinde
    await expect(importEcdhPublicKey(decompressP256Point(nokta(0x02, [5])))).resolves.toBeDefined();
    await expect(importEcdhPublicKey(decompressP256Point(nokta(0x03, [5])))).resolves.toBeDefined();
  });

  it('eğri üzerinde olmayan ya da biçimi bozuk nokta reddedilmeli', () => {
    expect(() => decompressP256Point(nokta(0x02, [1]))).toThrow(IdentityError); // x = 1 eğride değil
    expect(() => decompressP256Point(nokta(0x02, Array(32).fill(0xff)))).toThrow(IdentityError); // x ≥ p
    expect(() => decompressP256Point(nokta(0x04, [5]))).toThrow(IdentityError);
    expect(() => decompressP256Point(new Uint8Array(32))).toThrow(IdentityError);
    expect(() => compressP256Point(new Uint8Array(33))).toThrow(IdentityError);
  });
});
