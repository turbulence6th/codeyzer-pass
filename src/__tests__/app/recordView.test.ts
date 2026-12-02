// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { RecordSummary } from '../../app/recordSummary';
import { formatAndroidApps, hasApps, isUnsecuredPage, isWeak, matchesQuery, parseAndroidApps, recordInitial, recordTitle, savedOverHttp, sortRecords, strengthBars, strengthSummary, unsecuredFill } from '../../app/recordView';
import { ozet } from './ozet';

describe('şifrelenmemiş bağlantı', () => {
  it('herkese açık sitenin http sayfası şifrelenmemiştir; https, bu bilgisayardaki ve yerel ağdaki sayfa değildir', () => {
    expect(isUnsecuredPage('http://github.com/login')).toBe(true);
    expect(isUnsecuredPage('HTTP://GITHUB.COM')).toBe(true);
    expect(isUnsecuredPage('http://deniz.github.io/')).toBe(true);
    expect(isUnsecuredPage('https://github.com')).toBe(false);
    for (const url of ['http://localhost:3000', 'http://deneme.localhost:4400/', 'http://127.0.0.1:8080', 'http://127.4.5.6', 'http://[::1]/']) {
      expect(isUnsecuredPage(url)).toBe(false);
    }
    // Modem, NAS: https sunmaz, her seferinde çıkan uyarı uyarıyı değersizleştirirdi
    for (const url of ['http://192.168.1.1/', 'http://nas.local:5000/', 'http://router.lan', 'http://router/']) {
      expect(isUnsecuredPage(url)).toBe(false);
    }
    expect(isUnsecuredPage('bozuk adres')).toBe(false);
    expect(isUnsecuredPage('chrome://settings')).toBe(false);
  });

  it('güvenli sitede kaydedilen hesap şifrelenmemiş sayfada onay ister; http ile kaydedilen istemez', () => {
    expect(unsecuredFill('http://github.com/login', 'https://github.com')).toBe(true);
    // Şemasız adres https sayılır (siteler bugün https)
    expect(unsecuredFill('http://github.com/login', 'github.com/login')).toBe(true);
    expect(unsecuredFill('http://github.com/login', undefined)).toBe(true);
    expect(unsecuredFill('http://modem.ev/', ' HTTP://modem.ev')).toBe(false);
    expect(unsecuredFill('https://github.com/login', 'https://github.com')).toBe(false);
    expect(unsecuredFill('http://localhost:3000', 'https://localhost:3000')).toBe(false);
  });

  it('yerel ağdaki cihazın sayfasında (modem, NAS) kaydın şeması ne olursa olsun onay istenmez', () => {
    expect(unsecuredFill('http://192.168.1.1/', '192.168.1.1')).toBe(false);
    expect(unsecuredFill('http://nas.local:5000/', 'nas.local:5000')).toBe(false);
    expect(unsecuredFill('http://192.168.1.1/', 'https://192.168.1.1')).toBe(false);
  });

  it('http ile kaydedilen hesap: şemayı açıkça http yazan adres', () => {
    expect(savedOverHttp(' HTTP://modem.ev/giris')).toBe(true);
    expect(savedOverHttp('http://eskisite.com')).toBe(true);
    for (const url of ['https://github.com', 'github.com/login', 'httpbin.org', '', undefined]) expect(savedOverHttp(url)).toBe(false);
  });
});

describe('birden çok Android uygulaması (inceleme bulgusu O4)', () => {
  const kayit = (metadata: Record<string, unknown>): RecordSummary => ozet({ id: 'k', payload: { data: { kullaniciAdi: 'deniz', parola: 'p' }, metadata } });

  it('formdaki uygulamalar virgülle, noktalı virgülle, boşlukla ya da satırla ayrılabilmeli', () => {
    expect(parseAndroidApps('com.instagram.android, com.instagram.barcelona\ncom.instagram.android ;com.facebook.katana')).toEqual([
      'com.instagram.android',
      'com.instagram.barcelona',
      'com.facebook.katana',
    ]);
    expect(parseAndroidApps('  ')).toEqual([]);
    // Çok satırlı alanda her uygulama kendi satırında görünür
    expect(formatAndroidApps(['com.instagram.android', 'com.instagram.barcelona'])).toBe('com.instagram.android\ncom.instagram.barcelona');
  });

  it('ikinci uygulamayla da aranmalı; yalnız ikinci uygulaması kalan kaydın da uygulaması olmalı', () => {
    const ikisi = kayit({ serviceName: 'Instagram', android: 'com.instagram.android', androidApps: ['com.instagram.barcelona'] });

    expect(matchesQuery(ikisi, 'barcelona')).toBe(true);
    expect(matchesQuery(ikisi, 'katana')).toBe(false);
    expect(hasApps(kayit({ androidApps: ['com.instagram.barcelona'] }))).toBe(true);
    // Adı ve adresi olmayan kaydın adı ilk uygulamasıdır (Android'in çözücüsü de böyle: VaultCrypto.credential)
    expect(recordTitle(kayit({ androidApps: ['com.instagram.barcelona'] }))).toBe('com.instagram.barcelona');
    expect(hasApps(kayit({ serviceName: 'Site' }))).toBe(false);
  });
});

describe('liste ve ayrıntı ayrıntıları (incelemenin önerileri)', () => {
  const kayit = (id: string, serviceName?: string, url?: string): RecordSummary =>
    ozet({ id, payload: { data: { kullaniciAdi: 'deniz', parola: 'p' }, metadata: { serviceName, url } } });

  it('adlardaki sayılar sayı gibi sıralanmalı', () => {
    const sirali = sortRecords([kayit('a', 'Kargo 104'), kayit('b', 'Kargo 26'), kayit('c', 'kargo 3'), kayit('d', 'Ankara')]);
    expect(sirali.map((record) => recordTitle(record))).toEqual(['Ankara', 'kargo 3', 'Kargo 26', 'Kargo 104']);
  });

  it('simgedeki baş harf büyük harf olmalı (adsız kaydın adresi küçük harfle başlar)', () => {
    expect(recordInitial(recordTitle(kayit('a', undefined, 'https://reddit.com')))).toBe('R');
    expect(recordInitial('  ışık')).toBe('I');
    expect(recordInitial('izmir')).toBe('İ');
    expect(recordInitial('')).toBe('?');
  });

  it('formdaki güç etiketi uzunluğu yazmalı; kayıttaki düzeyden çizilen gösterge uzunluk bilmez', () => {
    expect(strengthSummary('kisa').label).toMatch(/ · 4 karakter$/);
    expect(strengthBars('zayif')).toEqual({ bars: 1, tone: 'danger', label: 'Zayıf' });
    expect(strengthBars('cok-guclu').bars).toBe(4);
  });

  it('zayıf etiketi özetteki güç düzeyinden: parola okunmaz', () => {
    expect(isWeak(ozet({ id: 'a', payload: { data: { kullaniciAdi: 'd', parola: '123456' }, metadata: {} } }))).toBe(true);
    expect(isWeak(ozet({ id: 'b', payload: { data: { kullaniciAdi: 'd', parola: 'Kedi-Balik-42!' }, metadata: {} } }))).toBe(false);
    expect(isWeak(ozet({ id: 'c', payload: { data: { kullaniciAdi: 'd', parola: '', otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' }, metadata: {} } }))).toBe(false);
  });
});

