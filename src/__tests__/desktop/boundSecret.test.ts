// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { UserError } from '../../core/errors';
import { boundKeyName, isBound, openBound, sealBound, type BoundKey, type KeyBinding } from '../../../desktop/src/boundSecret';

/**
 * Sistemin bağlı anahtarının sahtesi (Windows'ta Windows Hello'nun TPM'deki, her kullanımda soran anahtarı; inceleme
 * bulgusu G2): anahtarlar bellekte, açmak "doğrulama ister" ve sonucu test belirler. Yardımcı program ve sistemin
 * penceresi yok.
 */
function sahteBaglama() {
  const anahtarlar = new Map<string, { key: Buffer; wrapped: Buffer }>();
  const durum = { sonuc: 'dogrulandi' as 'dogrulandi' | 'iptal', sorulan: [] as string[], olusturulan: 0 };
  const baglama: KeyBinding = {
    async create() {
      durum.olusturulan++;
      const bound: BoundKey = { name: randomBytes(16).toString('hex'), key: randomBytes(32), wrapped: randomBytes(256) };
      anahtarlar.set(bound.name, { key: Buffer.from(bound.key), wrapped: Buffer.from(bound.wrapped) });
      return bound;
    },
    async open(name, wrapped, message) {
      durum.sorulan.push(message);
      if (durum.sonuc === 'iptal') throw new UserError('Kimlik doğrulanamadı.');
      const kayit = anahtarlar.get(name);
      if (!kayit) throw UserError.text('Bağlı anahtar silinmiş.');
      if (!kayit.wrapped.equals(wrapped)) throw new Error('Sarılı anahtar bu anahtarın değil.');
      return Buffer.from(kayit.key);
    },
    async remove(name) {
      anahtarlar.delete(name);
    },
  };
  return { baglama, anahtarlar, durum };
}

/** Zarfın JSON'unu değiştirip yeniden yazar (dosyayı kurcalayan biri gibi). */
function kurcala(metin: string, degistir: (zarf: Record<string, unknown>) => void): string {
  const onek = metin.slice(0, metin.indexOf('{'));
  const zarf = JSON.parse(metin.slice(onek.length)) as Record<string, unknown>;
  degistir(zarf);
  return onek + JSON.stringify(zarf);
}

const SIR = 'codeyzer.anahtarlar';
const DEGER = JSON.stringify({ deviceId: 'mac', local: 'gizli-kasa-anahtari' });

describe('Bağlı sır: kasanın anahtarı sistemin doğrulamasına bağlı anahtarla şifreli (inceleme bulgusu G2)', () => {
  it('sır açık metinde görünmemeli; açmak bağlı anahtarı açtırmalı (doğrulama bir kez sorulur)', async () => {
    const { baglama, durum } = sahteBaglama();
    const anahtar = await baglama.create();

    const metin = sealBound(SIR, DEGER, anahtar);

    expect(isBound(metin)).toBe(true);
    expect(metin).not.toContain('gizli-kasa-anahtari');
    expect(metin).not.toContain(anahtar.key.toString('base64'));
    expect(boundKeyName(metin)).toBe(anahtar.name);
    expect(await openBound(SIR, metin, baglama, 'Kasayı aç')).toBe(DEGER);
    expect(durum.sorulan).toEqual(['Kasayı aç']);
  });

  it('doğrulama iptal edilirse sır verilmemeli, sebep olduğu gibi gelmeli', async () => {
    const { baglama, durum } = sahteBaglama();
    const metin = sealBound(SIR, DEGER, await baglama.create());

    durum.sonuc = 'iptal';
    await expect(openBound(SIR, metin, baglama, 'Kasayı aç')).rejects.toThrow('Kimlik doğrulanamadı.');
    await expect(openBound(SIR, metin, baglama, 'Kasayı aç')).rejects.toBeInstanceOf(UserError);
  });

  it('başka sırrın adıyla açılamamalı: zarf bir sırdan ötekine taşınamaz', async () => {
    const { baglama } = sahteBaglama();
    const metin = sealBound(SIR, DEGER, await baglama.create());

    await expect(openBound('codeyzer.baska', metin, baglama, 'Kasayı aç')).rejects.toThrow(/çözülemedi/);
  });

  it('kurcalanan şifreli metin, IV ve başka bir anahtarla yazılmış zarf reddedilmeli', async () => {
    const { baglama, anahtarlar } = sahteBaglama();
    const anahtar = await baglama.create();
    const metin = sealBound(SIR, DEGER, anahtar);

    const veri = kurcala(metin, (zarf) => {
      const bytes = Buffer.from(zarf.veri as string, 'base64');
      bytes[0] ^= 1;
      zarf.veri = bytes.toString('base64');
    });
    await expect(openBound(SIR, veri, baglama, 'Kasayı aç')).rejects.toThrow(/çözülemedi/);
    const iv = kurcala(metin, (zarf) => {
      zarf.iv = randomBytes(12).toString('base64');
    });
    await expect(openBound(SIR, iv, baglama, 'Kasayı aç')).rejects.toThrow(/çözülemedi/);
    // Bağlı anahtar başka bir anahtar veriyor (yerine başkası konmuş)
    anahtarlar.set(anahtar.name, { key: randomBytes(32), wrapped: Buffer.from(anahtar.wrapped) });
    await expect(openBound(SIR, metin, baglama, 'Kasayı aç')).rejects.toThrow(/çözülemedi/);
  });

  it('eski biçim (yalnız safeStorage) bağlı sayılmamalı', () => {
    expect(isBound(DEGER)).toBe(false);
    expect(isBound('')).toBe(false);
    expect(isBound('{"ad":"00","sarili":"","iv":"","veri":""}')).toBe(false);
    expect(boundKeyName(DEGER)).toBeUndefined();
  });

  it('bozuk zarf doğrulama sorulmadan reddedilmeli; adı yalnız onaltılık 32 karakter olabilir', async () => {
    const { baglama, durum } = sahteBaglama();
    const metin = sealBound(SIR, DEGER, await baglama.create());
    const bozuklar = [
      metin.slice(0, metin.indexOf('{')) + '{bozuk',
      kurcala(metin, (zarf) => delete zarf.ad),
      kurcala(metin, (zarf) => {
        zarf.ad = '..\\..\\baska';
      }),
      kurcala(metin, (zarf) => {
        zarf.ad = 'ABCDEF0123456789ABCDEF0123456789';
      }),
      kurcala(metin, (zarf) => {
        zarf.iv = randomBytes(8).toString('base64');
      }),
      kurcala(metin, (zarf) => {
        zarf.veri = randomBytes(8).toString('base64');
      }),
      kurcala(metin, (zarf) => {
        zarf.sarili = '';
      }),
      kurcala(metin, (zarf) => {
        zarf.sarili = 'base64 değil!';
      }),
    ];

    for (const bozuk of bozuklar) {
      await expect(openBound(SIR, bozuk, baglama, 'Kasayı aç'), bozuk).rejects.toThrow(/bozuk/);
      expect(boundKeyName(bozuk), bozuk).toBeUndefined();
    }
    expect(durum.sorulan).toEqual([]);
  });

  it('her mühürde yeni IV kullanılmalı', async () => {
    const { baglama } = sahteBaglama();
    const anahtar = await baglama.create();

    expect(sealBound(SIR, DEGER, anahtar)).not.toBe(sealBound(SIR, DEGER, anahtar));
  });

  it('anahtar 32 bayt olmalı (yazarken ve açılınca)', async () => {
    const { baglama } = sahteBaglama();
    const anahtar = await baglama.create();
    const metin = sealBound(SIR, DEGER, anahtar);

    expect(() => sealBound(SIR, DEGER, { ...anahtar, key: randomBytes(16) })).toThrow(/32 bayt/);
    const kisa: KeyBinding = { ...baglama, open: async () => randomBytes(16) };
    await expect(openBound(SIR, metin, kisa, 'Kasayı aç')).rejects.toThrow(/32 bayt/);
  });
});
