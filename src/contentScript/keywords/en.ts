import type { FieldKeywords } from './types';

/**
 * İngilizce. Sitelerin alan adlarında ve kimliklerinde geçen dilden bağımsız kısaltmalar da burada (q, s, uid, pwd, otp,
 * 2fa, cvv): alan adları çoğu sitede İngilizcedir. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 */
export const en: FieldKeywords = {
  // "pass" ve "pw" tam sözcük: passenger, passport, bypass parola değildir
  password: ['password*', 'passwd*', 'passcode*', 'pass', 'pwd', 'pw'],
  // Parola kutusu olsa da hesabın parolası değil: SMS ve tek kullanımlık şifre (SmsPassword, txtOTP), kart güvenlik kodu
  // (cvv2), gönderilen kod ("Enter the passcode we sent"), yönetim panelinin gizli anahtarları (API secret, Access token,
  // Webhook secret) ve "pass" geçen biletler ("Boarding pass no"; "pass" parola sözcüğü olduğu için ifade değil öbür sözcük
  // girer). Tek başına "verification" ve "pin" girmez: "Password verification" parolanın tekrarı, PIN bankanın giriş
  // parolası
  notPassword: [
    'sms*', 'otp*', 'totp*', 'mfa*', 'tfa', '2fa*', 'twofactor*', 'onetime*', 'one time', 'authenticator*', 'verification code*',
    'security code*', 'authentication code*', 'two factor code*', 'cvv*', 'cvc*', 'we sent', 'sent to', 'api*', 'token*', 'secret*',
    'webhook*', 'boarding*', 'season*',
  ],
  // msisdn: telefon operatörlerinin numara kutusu
  username: ['user*', 'login*', 'email*', 'mail', 'account*', 'identifier', 'uid', 'phone', 'msisdn', 'customer*', 'member*'],
  identity: ['user*', 'customer*', 'member*', 'email*', 'mail', 'phone'],
  // q ve s: sitelerin arama kutusunun adı (Google, WordPress)
  search: ['search*', 'query', 'q', 's', 'find', 'keyword*', 'filter*'],
  // Gmail'in "To recipients", "Cc", "Bcc" kutuları
  recipient: ['recipient*', 'cc', 'bcc'],
  newsletter: ['newsletter*', 'subscribe*', 'subscription*'],
  oneTime: ['otp', 'totp', 'captcha*', 'verification', 'sms', 'cvv', 'cvc', 'pin', 'secret*'],
  newPassword: ['new', 'confirm*', 'repeat*', 'again', 'retype', 'verify'],
  // Alan adlarındaki bitişik biçimler (twofactorCode, onetimePassword) de tek sözcüktür
  otp: ['otp', 'totp', 'mfa', 'tfa', '2fa', 'authenticator*', 'twofactor*', 'onetime*', 'verification*', 'authcode', 'otpcode', 'mfacode'],
  otpPhrases: ['one-time code', 'one-time password', 'one-time passcode', 'two-factor', 'verification code', 'security code', 'authentication code'],
  code: ['code', 'token', 'pin'],
  // Resimdeki karakterler (captcha): resim sözcüğü yeter, "character" tek başına girmez ("6-character verification code")
  notOtp: [
    'promo*', 'coupon*', 'discount*', 'voucher*', 'gift*', 'referral*', 'invite*', 'zip*', 'postal*', 'postcode', 'country', 'area', 'captcha*',
    'search*', 'campaign*', 'order*', 'tracking*', 'shipment*', 'shipping*', 'parcel*', 'booking*', 'reservation*', 'pnr', 'branch*',
    'card*', 'cvv*', 'cvc*', 'csc', 'image*', 'picture*',
  ],
  // Kart, IBAN, açık adres ve mesaj kutuları; "address" tek başına girmez ("Email address")
  notLogin: [
    'card number', 'card no', 'cardnumber', 'cardno', 'cc number', 'ccnumber', 'credit card', 'debit card', 'cardholder*', 'card holder',
    'cvv*', 'cvc*', 'csc', 'expiry*', 'expiration*', 'iban', 'street*', 'address line*', 'shipping address', 'billing address', 'city',
    'zip*', 'postal*', 'postcode', 'message', 'comment*',
  ],
  currentPassword: ['current', 'old'],
  loginHints: ['login', 'sign in', 'logon', 'auth'],
  signupHints: ['sign up', 'register', 'create account'],
  submit: ['login', 'log', 'sign', 'signin', 'continue', 'next', 'submit', 'register', 'save', 'update', 'change', 'create'],
};
