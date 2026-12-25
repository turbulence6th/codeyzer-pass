import type { FieldKeywords } from './types';

/**
 * Türkçe arama fiilinin yaygın biçimleri: "aratın" (WhatsApp Web: "Ad, numara veya @kullanıcıadı aratın"), "arayın",
 * "Aradığınız…", "aramak". "ara*" öneki konmaz: araç, aralık, arayüz arama değildir.
 */
const search = ['ara', 'arama', 'arat*', 'arayın', 'arayınız', 'arayabilirsiniz', 'aradığınız', 'aramak', 'aranan', 'aranacak', 'aramıştınız'];

/** Türkçe. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri. */
export const tr: FieldKeywords = {
  password: ['parola*', 'şifre*'],
  // "Sms Şifresi", OTP ve CVV dilden bağımsız kısaltmalar: en.ts. "Kart güvenlik kodu" da "güvenlik kod*". "Şifre
  // doğrulama" parolanın tekrarıdır, girmez. "Gönderilen şifre": SMS ya da e-postayla gelen kod
  notPassword: ['tek kullanımlık', 'tek seferlik', 'doğrulama kod*', 'güvenlik kod*', 'onay kod*', 'gönderilen', 'gönderdiğimiz'],
  // "E-posta" iki sözcüğe bölünür ("posta"); "eposta*" alan adlarındaki bitişik yazım. tc, tckn, tcno: T.C. kimlik numarası
  username: ['posta', 'eposta*', 'kullanıcı*', 'kimlik*', 'tckn', 'tc', 'tcno', 'telefon*', 'gsm', 'müşteri*', 'üye*'],
  identity: ['kullanıcı*', 'kimlik*', 'tckn', 'tc', 'tcno', 'müşteri*', 'üye*', 'posta', 'eposta*', 'telefon*', 'gsm'],
  search,
  // Gmail'in "Kime" ve "Alıcılar" kutuları
  recipient: ['alıcı*', 'kime'],
  newsletter: ['abone*', 'bülten*', 'ebülten*'],
  oneTime: ['doğrulama*'],
  newPassword: ['yeni', 'tekrar*'],
  otp: ['doğrulama*'],
  // Metin içinde aranır: "doğrulama kod" "Doğrulama kodunuz"u da tutar
  otpPhrases: ['doğrulama kod', 'güvenlik kod', 'tek kullanımlık', 'tek seferlik'],
  code: ['kod', 'kodu'],
  // Kampanya, sipariş, kargo takip ve gönderi, rezervasyon ve şube kodu; kart güvenlik kodu; resimdeki karakterler (captcha:
  // resim sözcüğü yeter, "karakter" tek başına girmez: "6 karakterlik doğrulama kodu"). "Gönderi" önek değil: "gönderilen
  // doğrulama kodu" koddur
  notOtp: [
    'kupon*', 'indirim*', 'hediye*', 'referans*', 'davet*', 'posta', 'ülke*', 'kampanya*', 'sipariş*', 'kargo*', 'takip*', 'gönderi',
    'gönderiniz', 'gönderinizin', 'gönderinin', 'rezervasyon*', 'şube*', 'kart*', 'resim*', 'görsel*', ...search,
  ],
  // Kart, IBAN, açık adres ve mesaj kutuları; "adres" tek başına girmez ("E-posta adresi")
  notLogin: [
    'kart numara*', 'kart no', 'kredi kart*', 'banka kart*', 'kart sahibi', 'son kullanma', 'iban', 'sokak', 'cadde*', 'mahalle*', 'ilçe',
    'şehir', 'açık adres', 'teslimat adres*', 'fatura adres*', 'mesaj*', 'yorum*',
  ],
  currentPassword: ['mevcut', 'eski', 'şimdiki'],
  loginHints: ['giriş', 'oturum'],
  signupHints: ['kayıt', 'kaydol', 'üye ol', 'hesap oluştur'],
  submit: ['giriş', 'oturum', 'devam', 'ileri', 'gönder', 'kayıt', 'kaydol', 'üye', 'kaydet', 'güncelle', 'değiştir', 'oluştur'],
};
