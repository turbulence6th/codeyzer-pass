// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { LocalFingerprint } from '@/core/crypto/LocalFingerprint';
import { base64UrlToBytes } from '@/core/encoding';
import { randomBytes } from '@/core/crypto/primitives';
import { testVerisi } from '../testVerisi';

interface Ornekler {
  localKey: string;
  fingerprintPurpose: string;
  cases: Array<{ name: string; payload: { data: { parola?: string } } | null; summary: { iz?: string } | null; rebuilt?: { iz?: string } }>;
}

/** Değerin yerel izi (KASA_VE_ANAHTARLAR.md 3.6, mimari 4.2): kasa anahtarından türeyen anahtarla HMAC, yalnız bu cihazda. */
describe('LocalFingerprint', () => {
  it('aynı değer aynı izi, farklı değer farklı izi vermeli; iz 16 bayt base64url olmalı ve değeri taşımamalı', async () => {
    const iz = await LocalFingerprint.fromVaultKey(randomBytes(32), 'parola');
    const a = await iz.of('Kedi-Balik-42!');

    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(await iz.of('Kedi-Balik-42!')).toBe(a);
    expect(await iz.of('Kedi-Balik-42')).not.toBe(a);
    expect(await iz.of('kedi-balik-42!')).not.toBe(a);
    expect(a).not.toContain('Kedi');
  });

  it('farklı kasa anahtarı (başka cihaz) ve farklı amaç farklı iz vermeli', async () => {
    const anahtar = randomBytes(32);
    const bu = await (await LocalFingerprint.fromVaultKey(anahtar, 'parola')).of('123456');

    expect(await (await LocalFingerprint.fromVaultKey(anahtar, 'parola')).of('123456')).toBe(bu);
    expect(await (await LocalFingerprint.fromVaultKey(randomBytes(32), 'parola')).of('123456')).not.toBe(bu);
    expect(await (await LocalFingerprint.fromVaultKey(anahtar, 'baska')).of('123456')).not.toBe(bu);
  });

  it('kasa anahtarı 32 bayt olmalı', async () => {
    await expect(LocalFingerprint.fromVaultKey(randomBytes(16), 'parola')).rejects.toThrow('32 bayt');
  });

  it('ortak örneklerdeki iz (node:crypto ile, bu koddan bağımsız) aynı çıkmalı (test-verileri/yerel-kasa)', async () => {
    const dosya = testVerisi<Ornekler>('yerel-kasa/ornekler.json');
    const iz = await LocalFingerprint.fromVaultKey(base64UrlToBytes(dosya.localKey), dosya.fingerprintPurpose);
    let sayi = 0;
    for (const ornek of dosya.cases) {
      const beklenen = (ornek.rebuilt ?? ornek.summary)?.iz;
      const parola = ornek.payload?.data.parola;
      if (!beklenen || !parola) continue;
      expect(await iz.of(parola), ornek.name).toBe(beklenen);
      sayi++;
    }
    expect(sayi).toBeGreaterThanOrEqual(4);
  });
});
