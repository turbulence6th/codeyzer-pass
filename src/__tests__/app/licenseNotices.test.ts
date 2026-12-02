// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { componentText, loadLicenseNotices, matchesNotice, NOTICE_FILE, parseLicenseNotices } from '../../app/licenseNotices';

const FILE = {
  packages: [
    { name: 'react', version: '19.3.1', license: 'MIT', text: 'MIT License' },
    { name: 'dosyasiz', version: '0.1.0', license: 'ISC', author: 'Örnek Kişi' },
    { name: 'eksik' },
    'bozuk',
  ],
  components: [
    { name: 'Electron', license: 'MIT', where: 'desktop', file: 'LICENSE.electron.txt' },
    { name: 'AndroidX', license: 'Apache-2.0', where: 'android', copyright: 'Copyright The Android Open Source Project' },
    { name: 'ML Kit', license: 'ML Kit Terms of Service', where: 'android', url: 'https://developers.google.com/ml-kit/terms' },
    { name: 'Kötü adres', license: 'MIT', where: 'all', url: 'javascript:alert(1)', text: 'Bildirim' },
    { name: 'Yeri bilinmeyen', license: 'MIT', where: 'mars' },
  ],
  licenseTexts: { 'Apache-2.0': 'Apache License 2.0', bos: '' },
};

describe('lisans bildirimi (lisanslar.json)', () => {
  it('biçime uyan kayıtlar okunur, uymayanlar atlanır; adres yalnız https', () => {
    const notices = parseLicenseNotices(FILE);
    expect(notices.packages).toEqual([
      { name: 'react', version: '19.3.1', license: 'MIT', text: 'MIT License' },
      { name: 'dosyasiz', version: '0.1.0', license: 'ISC', author: 'Örnek Kişi' },
    ]);
    expect(notices.components.map((component) => component.name)).toEqual(['Electron', 'AndroidX', 'ML Kit', 'Kötü adres']);
    expect(notices.components[3]).toEqual({ name: 'Kötü adres', license: 'MIT', where: 'all', text: 'Bildirim' });
    expect(notices.licenseTexts).toEqual({ 'Apache-2.0': 'Apache License 2.0' });
  });

  it('listeleri olmayan dosya hatadır', () => {
    expect(() => parseLicenseNotices(null)).toThrow();
    expect(() => parseLicenseNotices({ packages: [] })).toThrow();
    expect(() => parseLicenseNotices('<!doctype html>')).toThrow();
  });

  it('paketteki dosya okunur; bulunamazsa hata', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(FILE), { status: 200 }));
    const notices = await loadLicenseNotices(fetcher);
    expect(fetcher).toHaveBeenCalledWith(NOTICE_FILE, { cache: 'no-store' });
    expect(notices.packages).toHaveLength(2);
    await expect(loadLicenseNotices(async () => new Response('', { status: 404 }))).rejects.toThrow(/404/);
  });

  it('arama: ad ya da lisans, büyük küçük harften ve Türkçe klavyenin ı/İ’sinden bağımsız', () => {
    const react = { name: 'react-dom', license: 'MIT' };
    expect(matchesNotice(react, '')).toBe(true);
    expect(matchesNotice(react, '  DOM ')).toBe(true);
    expect(matchesNotice(react, 'mit')).toBe(true);
    expect(matchesNotice(react, 'mıt')).toBe(true);
    expect(matchesNotice(react, 'MİT')).toBe(true);
    expect(matchesNotice(react, 'apache')).toBe(false);
    expect(matchesNotice({ name: 'lisanssiz' }, 'mit')).toBe(false);
  });

  it('bileşenin metni: telif satırı ve lisansın paylaşılan metni; paketteki dosyası ya da yalnız adresi olanda metin yok', () => {
    const { components, licenseTexts } = parseLicenseNotices(FILE);
    const [electron, androidx, mlkit, notice] = components;
    expect(componentText(androidx, licenseTexts)).toBe('Copyright The Android Open Source Project\n\nApache License 2.0');
    expect(componentText(electron, licenseTexts)).toBeUndefined();
    expect(componentText(mlkit, licenseTexts)).toBeUndefined();
    expect(componentText(notice, licenseTexts)).toBe('Bildirim');
  });
});
