// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BACKUP_ITERATIONS, calibrateBackupIterations, MAX_BACKUP_ITERATIONS, openBackup, parseBackupFile, sealBackup } from '@/core/backup';
import type { BackupContents } from '@/core/backup';
import { BackupFormatError, BackupPasswordError, UserError } from '@/core/errors';
import { HybridLogicalClock } from '@/core/hlc';
import { flipByte, parolaKaydi } from './coreTestHelpers';

/** Testler hızlı olsun diye az turla; varsayılan tur sayısı ayrı denenir. */
const HIZLI = { iterations: 1_000 };
const PAROLA = 'Çağrı-Işık 2026';

const icerik = (): BackupContents => ({
  createdAt: 1_761_900_000_000,
  device: { name: 'MacBook', platform: 'macos' },
  records: [
    { id: 'kayit-1', hlc: HybridLogicalClock.format({ wallMs: 1_000, counter: 0, nodeId: 'cihazA' }), payload: parolaKaydi('GitHub', 'Tz9#vQ2!pL@4') },
    {
      id: 'kayit-2',
      hlc: HybridLogicalClock.format({ wallMs: 2_000, counter: 1, nodeId: 'cihazB' }),
      payload: {
        data: { kullaniciAdi: 'deniz', parola: '', otp: 'otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP' },
        metadata: { serviceName: 'Örnek' },
      },
    },
  ],
});

describe('Şifreli yedek dosyası', () => {
  it('yedek doğru parolayla aynen açılmalı', async () => {
    const dosya = await sealBackup(icerik(), PAROLA, HIZLI);

    expect(await openBackup(dosya, PAROLA)).toEqual(icerik());
  });

  it('dosyada açık bilgi olmamalı; başlıkta sadece biçim ve türetme ayarları durmalı', async () => {
    const dosya = await sealBackup(icerik(), PAROLA, HIZLI);

    for (const gizli of ['Tz9#vQ2!pL@4', 'JBSWY3DPEHPK3PXP', 'GitHub', 'deniz', 'MacBook', 'kayit-1', PAROLA]) {
      expect(dosya).not.toContain(gizli);
    }
    expect(Object.keys(JSON.parse(dosya)).sort()).toEqual(['ciphertext', 'format', 'iv', 'kdf', 'v']);
  });

  it('tur sayısı cihazda ölçülmeli: türetme yaklaşık bir saniye sürsün, 600 000 ile 5 milyon arasında (inceleme bulgusu H9)', async () => {
    // Ölçüm 100 000 turluk gerçek bir türetmedir; süre sahte saatten okunur
    const saat = (sure: number) => {
      const anlar = [0, sure];
      return () => anlar.shift() ?? sure;
    };
    // 100 000 tur 50 ms sürdü: bir saniyede 2 milyon
    expect(await calibrateBackupIterations(saat(50))).toBe(2_000_000);
    // Aşağı yuvarlanır (100 000'in katı)
    expect(await calibrateBackupIterations(saat(37))).toBe(2_700_000);
    // Hızlı cihazda üst sınır: yavaş bir telefon da birkaç saniyede açsın
    expect(await calibrateBackupIterations(saat(5))).toBe(MAX_BACKUP_ITERATIONS);
    expect(MAX_BACKUP_ITERATIONS).toBe(5_000_000);
    // Yavaş cihazda en az OWASP'ın turu
    expect(await calibrateBackupIterations(saat(400))).toBe(BACKUP_ITERATIONS);
    // Saat ilerlemediyse (kaba saat) üst sınır
    expect(await calibrateBackupIterations(saat(0))).toBe(MAX_BACKUP_ITERATIONS);
    // Gerçek saatle de sınırların içinde
    const gercek = await calibrateBackupIterations();
    expect(gercek).toBeGreaterThanOrEqual(BACKUP_ITERATIONS);
    expect(gercek).toBeLessThanOrEqual(MAX_BACKUP_ITERATIONS);
    expect(gercek % 100_000).toBe(0);
  });

  it('ölçülen tur sayısı dosyaya yazılmalı, dosya onunla açılmalı', async () => {
    const dosya = await sealBackup(icerik(), PAROLA, { iterations: 1_200 });
    expect(parseBackupFile(dosya).kdf.iterations).toBe(1_200);
    expect(await openBackup(dosya, PAROLA)).toEqual(icerik());
  });

  it('varsayılan türetme 600 000 turluk PBKDF2-SHA-256 olmalı', async () => {
    const dosya = await sealBackup(icerik(), PAROLA);

    expect(parseBackupFile(dosya).kdf).toMatchObject({ name: 'PBKDF2-SHA-256', iterations: BACKUP_ITERATIONS });
    expect(BACKUP_ITERATIONS).toBe(600_000);
    expect(await openBackup(dosya, PAROLA)).toEqual(icerik());
  });

  it('yanlış parolayla açılmamalı', async () => {
    const dosya = await sealBackup(icerik(), PAROLA, HIZLI);

    await expect(openBackup(dosya, 'Çağrı-Işık 2025')).rejects.toBeInstanceOf(BackupPasswordError);
    await expect(openBackup(dosya, '')).rejects.toBeInstanceOf(BackupPasswordError);
  });

  it('parola başka bir klavyede ayrışık harflerle (NFD) yazılsa da açılmalı', async () => {
    const dosya = await sealBackup(icerik(), PAROLA.normalize('NFD'), HIZLI);

    expect(PAROLA.normalize('NFD')).not.toBe(PAROLA);
    expect(await openBackup(dosya, PAROLA)).toEqual(icerik());
  });

  it('her yedekte tuz ve IV yeni olmalı', async () => {
    const [a, b] = await Promise.all([sealBackup(icerik(), PAROLA, HIZLI), sealBackup(icerik(), PAROLA, HIZLI)]);

    expect(parseBackupFile(a).kdf.salt).not.toBe(parseBackupFile(b).kdf.salt);
    expect(parseBackupFile(a).iv).not.toBe(parseBackupFile(b).iv);
  });

  it('kurcalanan şifreli metin, IV ya da tuz reddedilmeli', async () => {
    const dosya = JSON.parse(await sealBackup(icerik(), PAROLA, HIZLI));
    const kurcala = (degisen: object) => JSON.stringify({ ...dosya, ...degisen });

    await expect(openBackup(kurcala({ ciphertext: flipByte(dosya.ciphertext) }), PAROLA)).rejects.toBeInstanceOf(BackupPasswordError);
    await expect(openBackup(kurcala({ iv: flipByte(dosya.iv) }), PAROLA)).rejects.toBeInstanceOf(BackupPasswordError);
    await expect(openBackup(kurcala({ kdf: { ...dosya.kdf, salt: flipByte(dosya.kdf.salt) } }), PAROLA)).rejects.toBeInstanceOf(
      BackupPasswordError
    );
  });

  it('yedek olmayan, yeni sürümlü ya da bozuk dosya parola denenmeden reddedilmeli', async () => {
    const dosya = JSON.parse(await sealBackup(icerik(), PAROLA, HIZLI));
    const bozuk = (degisen: object) => JSON.stringify({ ...dosya, ...degisen });

    for (const metin of [
      'düz metin',
      '{}',
      JSON.stringify([{ id: 'v3 dışa aktarma' }]),
      bozuk({ format: 'baska-uygulama' }),
      bozuk({ v: 2 }),
      bozuk({ kdf: { ...dosya.kdf, name: 'PBKDF2-SHA-1' } }),
      bozuk({ kdf: { ...dosya.kdf, iterations: 0 } }),
      // Çok yüksek tur sayısı cihazı dakikalarca meşgul ederdi
      bozuk({ kdf: { ...dosya.kdf, iterations: 1_000_000_000 } }),
      bozuk({ kdf: { ...dosya.kdf, salt: 'kisa' } }),
      bozuk({ iv: '' }),
    ]) {
      await expect(openBackup(metin, PAROLA)).rejects.toBeInstanceOf(BackupFormatError);
    }
  });

  it('geçersiz kayıt kimliği ya da HLC taşıyan içerik reddedilmeli (kasaya ulaşmadan)', async () => {
    const bozukKayit = (degisen: object) => ({ ...icerik(), records: [{ ...icerik().records[0], ...degisen }] });

    for (const degisen of [{ id: '' }, { id: 'x'.repeat(1000) }, { hlc: 'dün' }, { payload: { data: null, metadata: {} } }]) {
      await expect(openBackup(await sealBackup(bozukKayit(degisen), PAROLA, HIZLI), PAROLA)).rejects.toBeInstanceOf(BackupFormatError);
    }
  });

  it('boş parolayla yedek alınmamalı', async () => {
    await expect(sealBackup(icerik(), '', HIZLI)).rejects.toThrow('Yedek için bir parola gerekli.');
    await expect(sealBackup(icerik(), '', HIZLI)).rejects.toBeInstanceOf(UserError);
  });
});
