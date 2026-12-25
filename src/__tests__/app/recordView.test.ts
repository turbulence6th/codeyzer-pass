// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { RecordSummary } from '../../app/recordSummary';
import { changePasswordAction, changePasswordUrl, isReused, passwordWarning, recordBadge, warningAction, formatAndroidApps, passwordParts, hasApps, isUnsecuredPage, isWeak, matchesQuery, parseAndroidApps, recordInitial, recordTitle, savedOverHttp, sortRecords, strengthBars, strengthSummary, unsecuredFill } from '../../app/recordView';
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


describe('açık parolanın okunurluğu', () => {
  it('harf, rakam ve sembol ayrı parçalara bölünür; parçalar birleşince parolanın kendisidir', () => {
    expect(passwordParts('Ol0l1-I|')).toEqual([
      { text: 'Ol', kind: 'harf' },
      { text: '0', kind: 'rakam' },
      { text: 'l', kind: 'harf' },
      { text: '1', kind: 'rakam' },
      { text: '-', kind: 'sembol' },
      { text: 'I', kind: 'harf' },
      { text: '|', kind: 'sembol' },
    ]);
    for (const password of ['Çağrı-Öz 2026!', 'a😀b', 'şifre123', '', '    ']) {
      expect(passwordParts(password).map((part) => part.text).join('')).toBe(password);
    }
  });

  it('Türkçe harfler harftir, boşluk ve emoji semboldür', () => {
    expect(passwordParts('ığüşöçİ')).toEqual([{ text: 'ığüşöçİ', kind: 'harf' }]);
    expect(passwordParts('a 😀')).toEqual([
      { text: 'a', kind: 'harf' },
      { text: ' 😀', kind: 'sembol' },
    ]);
  });
});

describe('parolayı sitede değiştirme bağlantısı', () => {
  it('kaydın sitesinin parola değiştirme adresi (/.well-known/change-password), her zaman https', () => {
    expect(changePasswordUrl('github.com')).toBe('https://github.com/.well-known/change-password');
    expect(changePasswordUrl('https://www.github.com/login?next=/')).toBe('https://www.github.com/.well-known/change-password');
    expect(changePasswordUrl('http://eski-site.com.tr/giris')).toBe('https://eski-site.com.tr/.well-known/change-password');
    expect(changePasswordUrl(' accounts.google.com ')).toBe('https://accounts.google.com/.well-known/change-password');
  });

  it('web adresi olmayan, herkese açık olmayan ya da başka hizmete giden adreste yoktur', () => {
    for (const url of [undefined, '', '   ', 'bozuk adres', 'android://com.banka', 'ftp://site.com', 'chrome://settings']) {
      expect(changePasswordUrl(url)).toBeUndefined();
    }
    // Modem, NAS, bu bilgisayar: değiştirme sayfası yok, masaüstü yalnız https açar
    for (const url of ['192.168.1.1', 'http://nas.local:5000', 'localhost:3000', 'router']) {
      expect(changePasswordUrl(url)).toBeUndefined();
    }
    // Başka port aynı adresteki başka hizmettir; kullanıcı bilgisi olan adres açılmaz
    expect(changePasswordUrl('https://site.com:8443')).toBeUndefined();
    expect(changePasswordUrl('https://ali@site.com')).toBeUndefined();
  });
});

describe('ayrıntıdaki "Sitede değiştir"', () => {
  const kayit = (parola: string, url: string | undefined, reusedWith?: string[]): RecordSummary => ({
    ...ozet({ id: 'k', payload: { data: { kullaniciAdi: 'deniz', parola }, metadata: url ? { url } : {} } }),
    ...(reusedWith && { reusedWith }),
  });

  it('zayıf ya da tekrar eden parolalı, web adresi olan kayıtta çıkar', () => {
    expect(changePasswordAction(kayit('123456', 'github.com'))).toBe('https://github.com/.well-known/change-password');
    expect(changePasswordAction(kayit('Kedi-Balik-42!-Uzun-Cumle', 'github.com', ['b']))).toBe('https://github.com/.well-known/change-password');
  });

  it('güçlü ve tek kullanılan parolada, adressiz kayıtta ve parolasız kayıtta çıkmaz', () => {
    expect(changePasswordAction(kayit('Kedi-Balik-42!-Uzun-Cumle', 'github.com'))).toBeUndefined();
    expect(changePasswordAction(kayit('123456', undefined))).toBeUndefined();
    expect(changePasswordAction(kayit('123456', '192.168.1.1'))).toBeUndefined();
    expect(changePasswordAction(kayit('', 'github.com', ['b']))).toBeUndefined();
  });
});

describe('parola uyarısını gizleme (ARAYUZ_KURALLARI.md 5.16)', () => {
  const kayit = (parola: string, metadata: Record<string, unknown>, reusedWith?: string[]): RecordSummary => ({
    ...ozet({ id: 'k', payload: { data: { kullaniciAdi: 'deniz', parola }, metadata } }),
    ...(reusedWith && { reusedWith }),
  });

  it('gizlenen kayıt zayıf ve tekrar eden sayılmamalı (süzgeç, sayı, etiket); "Sitede değiştir" çıkmamalı', () => {
    const pin = kayit('482913', { url: 'banka.com', uyariGizli: true }, ['b']);
    expect(isWeak(pin)).toBe(false);
    expect(isReused(pin)).toBe(false);
    expect(changePasswordAction(pin)).toBeUndefined();
  });

  it('uyarısı olan kayıtta gizleme, gizlenmişte yeniden gösterme önerilmeli', () => {
    expect(warningAction(kayit('482913', {}))).toBe('gizle');
    expect(warningAction(kayit('Kedi-Balik-42!-Uzun-Cumle', {}, ['b']))).toBe('gizle');
    expect(warningAction(kayit('482913', { uyariGizli: true }))).toBe('goster');
    expect(warningAction(kayit('Kedi-Balik-42!-Uzun-Cumle', { uyariGizli: true }, ['b']))).toBe('goster');
  });

  it('uyarısı olmayan kayıtta (güçlü ve tek, parolasız, artık tekrar etmeyen gizli) eylem yok', () => {
    expect(warningAction(kayit('Kedi-Balik-42!-Uzun-Cumle', {}))).toBeUndefined();
    expect(warningAction(kayit('', { uyariGizli: true }, ['b']))).toBeUndefined();
    expect(warningAction(kayit('Kedi-Balik-42!-Uzun-Cumle', { uyariGizli: true }))).toBeUndefined();
  });
});

describe('tek etiket ve tek uyarı satırı (ARAYUZ_KURALLARI.md 5.18)', () => {
  const kayit = (parola: string, metadata: Record<string, unknown>, reusedWith?: string[]): RecordSummary => ({
    ...ozet({ id: 'k', payload: { data: { kullaniciAdi: 'deniz', parola }, metadata } }),
    ...(reusedWith && { reusedWith }),
  });

  it('satırda tek etiket olmalı: ikisi birden ise Zayıf', () => {
    expect(recordBadge(kayit('482913', {}, ['b']))).toBe('zayif');
    expect(recordBadge(kayit('482913', {}))).toBe('zayif');
    expect(recordBadge(kayit('Kedi-Balik-42!-Uzun-Cumle', {}, ['b']))).toBe('tekrar');
    expect(recordBadge(kayit('Kedi-Balik-42!-Uzun-Cumle', {}))).toBeUndefined();
    expect(recordBadge(kayit('482913', { uyariGizli: true }, ['b']))).toBeUndefined();
  });

  it('uyarı satırı tekrar edende hesap sayısını (bu kayıt dahil), yalnız zayıfta zayıflığı söylemeli', () => {
    expect(passwordWarning(kayit('482913', {}, ['b', 'c']))).toEqual({ kind: 'tekrar', count: 3 });
    expect(passwordWarning(kayit('Kedi-Balik-42!-Uzun-Cumle', {}, ['b']))).toEqual({ kind: 'tekrar', count: 2 });
    expect(passwordWarning(kayit('482913', {}))).toEqual({ kind: 'zayif' });
    expect(passwordWarning(kayit('Kedi-Balik-42!-Uzun-Cumle', {}))).toBeUndefined();
    expect(passwordWarning(kayit('482913', { uyariGizli: true }, ['b']))).toBeUndefined();
  });
});
