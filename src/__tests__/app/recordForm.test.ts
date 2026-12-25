// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { appsSectionShown, codeFirstForm, initialSections, namesFromOtp, noteOf, urlHintShown } from '../../app/recordForm';

describe('kayıt formu: web adresi notu', () => {
  it('ad dolu, adres boşken çıkar: adressiz kayıt giriş sayfasında önerilmez', () => {
    expect(urlHintShown({ serviceName: 'Trendyol', url: '', android: '' })).toBe(true);
    expect(urlHintShown({ serviceName: 'Trendyol', url: '   ', android: '' })).toBe(true);
  });

  it('ad boşken, adres varken ya da bağlı uygulama varken çıkmaz', () => {
    expect(urlHintShown({ serviceName: '', url: '', android: '' })).toBe(false);
    expect(urlHintShown({ serviceName: '  ', url: '', android: '' })).toBe(false);
    expect(urlHintShown({ serviceName: 'Trendyol', url: 'trendyol.com', android: '' })).toBe(false);
    // Bağlı uygulaması olan kayıt Android'de adressiz de önerilir (autofill.ts › autofillIdentities)
    expect(urlHintShown({ serviceName: 'Trendyol', url: '', android: 'com.trendyol.android' })).toBe(false);
    expect(urlHintShown({ serviceName: 'Trendyol', url: '', android: ' , ' })).toBe(true);
  });
});

describe('kayıt formu: ileri bölümler', () => {
  it('yeni kayıtta iki adımlı doğrulama, bağlı uygulamalar ve not kapalı başlar', () => {
    expect(initialSections({ otp: '', android: '', not: '' })).toEqual({ otp: false, apps: false, not: false });
  });

  it('kayıtta değer varsa bölüm açık başlar (düzenleme, eklentiden ya da aktarmadan gelen kayıt)', () => {
    expect(initialSections({ otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP', android: '', not: '' })).toEqual({ otp: true, apps: false, not: false });
    expect(initialSections({ otp: '', android: 'com.github.android', not: '' })).toEqual({ otp: false, apps: true, not: false });
    expect(initialSections({ otp: '', android: '', not: 'Müşteri no: 4411' })).toEqual({ otp: false, apps: false, not: true });
  });

  it('Kodlar ekranından açılınca iki adımlı doğrulama açık başlar', () => {
    expect(initialSections({ otp: '', android: '', not: '' }, { otpFirst: true })).toEqual({ otp: true, apps: false, not: false });
  });

  it('formdaki not kayda olduğu gibi yazılır; boş ya da yalnız boşluksa alan kalkar (undefined)', () => {
    expect(noteOf('Kurtarma kodları:\n1111 2222')).toBe('Kurtarma kodları:\n1111 2222');
    // Baştaki ve sondaki boş satırlar atılır, satır içi girinti kalır
    expect(noteOf('\n  Soru: ilk okul\n  Cevap: x\n\n')).toBe('Soru: ilk okul\n  Cevap: x');
    expect(noteOf('')).toBeUndefined();
    expect(noteOf(' \n\t ')).toBeUndefined();
  });

  it('bağlı uygulamalar yalnız onları kullanan platformda ya da kayıtta değer varsa görünür (değer silinmez)', () => {
    expect(appsSectionShown({ appSuggestions: true, android: '' })).toBe(true);
    expect(appsSectionShown({ appSuggestions: false, android: '' })).toBe(false);
    expect(appsSectionShown({ appSuggestions: false, android: 'com.github.android' })).toBe(true);
    expect(appsSectionShown({ appSuggestions: undefined, android: ' ' })).toBe(false);
  });
});

describe('codeFirstForm', () => {
  it('Kodlar ekranından açılan yeni kayıtta kod önce gelir; düzenlemede ve olağan formda değil', () => {
    expect(codeFirstForm({ editing: false, otpFirst: true })).toBe(true);
    expect(codeFirstForm({ editing: true, otpFirst: true })).toBe(false);
    expect(codeFirstForm({ editing: false })).toBe(false);
  });
});

describe('namesFromOtp', () => {
  const link = 'otpauth://totp/GitHub:deniz-dev?secret=JBSWY3DPEHPK3PXP&issuer=GitHub';

  it('okutulan bağlantının sitesi ve hesabı boş alanlara girer', () => {
    expect(namesFromOtp(link, { serviceName: '', kullaniciAdi: '' })).toEqual({ serviceName: 'GitHub', kullaniciAdi: 'deniz-dev' });
  });

  it('kullanıcının yazdığının üstüne yazmaz', () => {
    expect(namesFromOtp(link, { serviceName: 'İş GitHub', kullaniciAdi: '' })).toEqual({ kullaniciAdi: 'deniz-dev' });
    expect(namesFromOtp(link, { serviceName: 'İş GitHub', kullaniciAdi: 'ben' })).toEqual({});
  });

  it('yalnız kurulum anahtarı, okunamayan bağlantı ya da etiketsiz bağlantı bir şey doldurmaz', () => {
    expect(namesFromOtp('JBSW Y3DP EHPK 3PXP', { serviceName: '', kullaniciAdi: '' })).toEqual({});
    expect(namesFromOtp('otpauth://totp/x?secret=1', { serviceName: '', kullaniciAdi: '' })).toEqual({});
    expect(namesFromOtp('otpauth://totp/?secret=JBSWY3DPEHPK3PXP', { serviceName: '', kullaniciAdi: '' })).toEqual({});
  });

  const bos = { serviceName: '', kullaniciAdi: '' };

  it('etiketin hesap kısmı yoksa ("Binance") kullanıcı adına site yazılmaz; site boşsa site adına girer', () => {
    expect(namesFromOtp('otpauth://totp/Binance?secret=JBSWY3DPEHPK3PXP', bos)).toEqual({ serviceName: 'Binance' });
    expect(namesFromOtp('otpauth://totp/Binance?secret=JBSWY3DPEHPK3PXP', { serviceName: 'Borsa', kullaniciAdi: '' })).toEqual({});
    // Site parametresi de etiketle aynıysa yine yalnız site
    expect(namesFromOtp('otpauth://totp/Binance?secret=JBSWY3DPEHPK3PXP&issuer=Binance', bos)).toEqual({ serviceName: 'Binance' });
  });

  it('hesap siteyle aynıysa (büyük küçük harf fark etmez) kullanıcı adı doldurulmaz', () => {
    expect(namesFromOtp('otpauth://totp/Binance:binance?secret=JBSWY3DPEHPK3PXP', bos)).toEqual({ serviceName: 'Binance' });
    expect(namesFromOtp('otpauth://totp/BINANCE?secret=JBSWY3DPEHPK3PXP&issuer=Binance', bos)).toEqual({ serviceName: 'Binance' });
  });

  it('site parametresiyle gelen yalın etiket hesaptır (standart biçim); e-posta gibi yalın etiket de', () => {
    expect(namesFromOtp('otpauth://totp/alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Google', bos)).toEqual({ serviceName: 'Google', kullaniciAdi: 'alice@example.com' });
    expect(namesFromOtp('otpauth://totp/alice@example.com?secret=JBSWY3DPEHPK3PXP', bos)).toEqual({ kullaniciAdi: 'alice@example.com' });
  });

  it('elle yazılırken yalnız bağlantının geçerli olduğu anda doldurur; sonradan yazılan yarım site adı doldurmaz', () => {
    const tam = 'otpauth://totp/GitHub:deniz-dev?secret=JBSWY3DPEHPK3PXP';
    // Anahtar geçerli uzunluğa bu harfle ulaştı: etiket (anahtardan önce gelir) o anda tamam
    expect(namesFromOtp(tam, bos, tam.slice(0, -1))).toEqual({ serviceName: 'GitHub', kullaniciAdi: 'deniz-dev' });
    // Bağlantı zaten geçerliyken yazılmaya devam eden site parametresi bir şey doldurmaz
    expect(namesFromOtp(`${tam}&issuer=Gi`, bos, `${tam}&issuer=G`)).toEqual({});
    // Okutma ve yapıştırma: önceki değer boş ya da geçersiz
    expect(namesFromOtp(tam, bos, '')).toEqual({ serviceName: 'GitHub', kullaniciAdi: 'deniz-dev' });
  });
});
