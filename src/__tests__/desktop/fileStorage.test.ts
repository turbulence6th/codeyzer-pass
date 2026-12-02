// @vitest-environment node
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FileStorage } from '../../../desktop/src/fileStorage';

const temizlik: Array<() => void> = [];

afterEach(() => {
  temizlik.splice(0).forEach((temizle) => temizle());
});

function depo() {
  const kok = mkdtempSync(path.join(os.tmpdir(), 'cp-depo-'));
  temizlik.push(() => rmSync(kok, { recursive: true, force: true }));
  const klasor = path.join(kok, 'kasa');
  return { klasor, depo: new FileStorage(klasor) };
}

describe('Masaüstü kasa deposu (dosyalar)', () => {
  it('yazılan okunur, olmayan null; klasör ve dosya sadece bu kullanıcıya açık; silinen yok olur', async () => {
    const { klasor, depo: kasa } = depo();
    expect(await kasa.getItem('codeyzer.kayitlar')).toBeNull();

    await kasa.setItem('codeyzer.kayitlar', '{"sifreli":"..."}');
    expect(await kasa.getItem('codeyzer.kayitlar')).toBe('{"sifreli":"..."}');
    // Windows'ta erişim NTFS izinleriyle (kullanıcı klasörü sadece ona açık), POSIX kipi yok
    if (process.platform !== 'win32') {
      expect(statSync(klasor).mode & 0o777).toBe(0o700);
      expect(statSync(path.join(klasor, 'codeyzer.kayitlar.depo')).mode & 0o777).toBe(0o600);
    }

    await kasa.removeItem('codeyzer.kayitlar');
    expect(await kasa.getItem('codeyzer.kayitlar')).toBeNull();
  });

  it('büyük değer (giden kutusu birkaç MB) yazılır; geçici dosya kalmaz', async () => {
    const { klasor, depo: kasa } = depo();
    const buyuk = 'x'.repeat(9 * 1024 * 1024);
    await kasa.setItem('codeyzer.giden', buyuk);
    expect((await kasa.getItem('codeyzer.giden'))?.length).toBe(buyuk.length);
    expect(readdirSync(klasor)).toEqual(['codeyzer.giden.depo']);
  });

  it('aynı anahtara arka arkaya yazmalar sırayla uygulanır; yazdıktan hemen sonra okuyan yenisini görür', async () => {
    const { depo: kasa } = depo();
    const yazmalar = Array.from({ length: 20 }, (_, sira) => kasa.setItem('codeyzer.esitleme', String(sira)));
    const okunan = kasa.getItem('codeyzer.esitleme');
    await Promise.all(yazmalar);
    expect(await okunan).toBe('19');
  });

  it('klasör dışına çıkan, gizli ya da garip anahtar reddedilir; değer metin olmalı', async () => {
    const { depo: kasa } = depo();
    for (const anahtar of ['../disari', 'a/b', '.gizli', '', 'a..b', 'boşluk var', 5]) {
      await expect(kasa.setItem(anahtar, 'x')).rejects.toThrow('Geçersiz anahtar.');
      await expect(kasa.getItem(anahtar)).rejects.toThrow('Geçersiz anahtar.');
    }
    await expect(kasa.setItem('codeyzer.kayitlar', 42)).rejects.toThrow('Geçersiz değer.');
  });

  it('çöken bir yazmadan kalan geçici dosya açılışta silinir', async () => {
    const { klasor, depo: kasa } = depo();
    await kasa.setItem('codeyzer.kayitlar', 'eski');
    writeFileSync(path.join(klasor, 'codeyzer.kayitlar.depo.ab12cd.yaziliyor'), 'yarım');
    await kasa.cleanup();
    expect(readdirSync(klasor)).toEqual(['codeyzer.kayitlar.depo']);
    expect(await kasa.getItem('codeyzer.kayitlar')).toBe('eski');
  });
});
