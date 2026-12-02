// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DesktopStorageService } from '../../services/storage/DesktopStorageService';
import type { StorageService } from '../../services/storage/StorageService';

/** Ana süreçteki dosya deposunun yerine; istenirse yazdığını bozuk okur. */
function dosyalar(options: { bozuk?: boolean } = {}) {
  const icerik = new Map<string, string>();
  const service: StorageService = {
    getItem: async (key) => (icerik.has(key) ? (options.bozuk ? 'bozuk' : (icerik.get(key) as string)) : null),
    setItem: async (key, value) => void icerik.set(key, value),
    removeItem: async (key) => void icerik.delete(key),
  };
  return { icerik, service };
}

function tarayiciDeposu(baslangic: Record<string, string>) {
  const icerik = new Map(Object.entries(baslangic));
  return { icerik, legacy: { getItem: (key: string) => icerik.get(key) ?? null, removeItem: (key: string) => void icerik.delete(key) } };
}

describe('Masaüstü: kasa dosyaya taşınır', () => {
  it('dosyada olmayan anahtar tarayıcı deposundan bir kez taşınır: dosyaya yazılır, doğrulanır, sonra silinir', async () => {
    const disk = dosyalar();
    const eski = tarayiciDeposu({ 'codeyzer.kayitlar': '{"kayitlar":1}', 'codeyzer.cihaz': '{"ad":"Mac"}' });
    const depo = new DesktopStorageService(disk.service, eski.legacy);

    expect(await depo.getItem('codeyzer.kayitlar')).toBe('{"kayitlar":1}');
    expect(disk.icerik.get('codeyzer.kayitlar')).toBe('{"kayitlar":1}');
    expect(eski.icerik.has('codeyzer.kayitlar')).toBe(false);
    // Okunmayan anahtar yerinde kalır, okununca taşınır
    expect(eski.icerik.has('codeyzer.cihaz')).toBe(true);
    expect(await depo.getItem('olmayan')).toBeNull();
  });

  it('dosyadaki geri okunup doğrulanamazsa hata verir ve veri tarayıcı deposunda kalır', async () => {
    const disk = dosyalar({ bozuk: true });
    const eski = tarayiciDeposu({ 'codeyzer.kayitlar': '{"kayitlar":1}' });
    const depo = new DesktopStorageService(disk.service, eski.legacy);

    await expect(depo.getItem('codeyzer.kayitlar')).rejects.toThrow('Kasa dosyaya taşınamadı.');
    expect(eski.icerik.get('codeyzer.kayitlar')).toBe('{"kayitlar":1}');
  });

  it('dosya varsa tarayıcı deposundaki eski kopyaya bakılmaz; yazma ve silme eski kopyayı da kaldırır', async () => {
    const disk = dosyalar();
    disk.icerik.set('codeyzer.ayarlar', 'yeni');
    const eski = tarayiciDeposu({ 'codeyzer.ayarlar': 'eski', 'codeyzer.giden': 'eski-giden', 'codeyzer.gelen': 'eski-gelen' });
    const depo = new DesktopStorageService(disk.service, eski.legacy);

    expect(await depo.getItem('codeyzer.ayarlar')).toBe('yeni');
    await depo.setItem('codeyzer.giden', 'yeni-giden');
    await depo.removeItem('codeyzer.gelen');
    expect(eski.icerik.has('codeyzer.giden')).toBe(false);
    expect(eski.icerik.has('codeyzer.gelen')).toBe(false);
    expect(await depo.getItem('codeyzer.gelen')).toBeNull();
  });

  it('taşıma sürerken gelen yazma eski değerle ezilmez', async () => {
    const disk = dosyalar();
    const eski = tarayiciDeposu({ 'codeyzer.kayitlar': 'eski' });
    const depo = new DesktopStorageService(disk.service, eski.legacy);

    const okuma = depo.getItem('codeyzer.kayitlar');
    const yazma = depo.setItem('codeyzer.kayitlar', 'yeni');
    expect(await okuma).toBe('eski');
    await yazma;
    expect(await depo.getItem('codeyzer.kayitlar')).toBe('yeni');
  });
});
