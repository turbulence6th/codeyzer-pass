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
  // doğrulama" parolanın tekrarıdır, girmez
  notPassword: ['tek kullanımlık', 'doğrulama kod*', 'güvenlik kod*', 'onay kod*'],
  // "E-posta" iki sözcüğe bölünür ("posta"); "eposta*" alan adlarındaki bitişik yazım. tc, tckn, tcno: T.C. kimlik numarası
  username: ['posta', 'eposta*', 'kullanıcı*', 'kimlik*', 'tckn', 'tc', 'tcno', 'telefon*', 'gsm', 'müşteri*', 'üye*'],
  search,
  // Gmail'in "Kime" ve "Alıcılar" kutuları
  recipient: ['alıcı*', 'kime'],
  newsletter: ['abone*', 'bülten*', 'ebülten*'],
  oneTime: ['doğrulama*'],
  newPassword: ['yeni', 'tekrar*'],
  otp: ['doğrulama*'],
  // Metin içinde aranır: "doğrulama kod" "Doğrulama kodunuz"u da tutar
  otpPhrases: ['doğrulama kod', 'güvenlik kod', 'tek kullanımlık'],
  code: ['kod', 'kodu'],
  notOtp: ['kupon*', 'indirim*', 'hediye*', 'referans*', 'davet*', 'posta', 'ülke*', ...search],
  currentPassword: ['mevcut', 'eski', 'şimdiki'],
  loginHints: ['giriş', 'oturum'],
  signupHints: ['kayıt', 'kaydol', 'üye ol', 'hesap oluştur'],
  submit: ['giriş', 'oturum', 'devam', 'ileri', 'gönder', 'kayıt', 'kaydol', 'üye', 'kaydet', 'güncelle', 'değiştir', 'oluştur'],
};
