import type { FieldKeywords } from './types';

/**
 * İngilizce. Sitelerin alan adlarında ve kimliklerinde geçen dilden bağımsız kısaltmalar da burada (q, s, uid, pwd, otp,
 * 2fa, cvv): alan adları çoğu sitede İngilizcedir. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 */
export const en: FieldKeywords = {
  // "pass" ve "pw" tam sözcük: passenger, passport, bypass parola değildir
  password: ['password*', 'passwd*', 'passcode*', 'pass', 'pwd', 'pw'],
  // Parola kutusu olsa da hesabın parolası değil: SMS ve tek kullanımlık şifre (SmsPassword, txtOTP), kart güvenlik kodu
  // (cvv2). Tek başına "verification" ve "pin" girmez: "Password verification" parolanın tekrarı, PIN bankanın giriş parolası
  notPassword: [
    'sms*', 'otp*', 'totp*', 'mfa*', 'tfa', '2fa*', 'twofactor*', 'onetime*', 'one time', 'authenticator*', 'verification code*',
    'security code*', 'authentication code*', 'two factor code*', 'cvv*', 'cvc*',
  ],
  username: ['user*', 'login*', 'email*', 'mail', 'account*', 'identifier', 'uid', 'phone', 'customer*', 'member*'],
  // q ve s: sitelerin arama kutusunun adı (Google, WordPress)
  search: ['search*', 'query', 'q', 's', 'find', 'keyword*', 'filter*'],
  // Gmail'in "To recipients", "Cc", "Bcc" kutuları
  recipient: ['recipient*', 'cc', 'bcc'],
  newsletter: ['newsletter*', 'subscribe*', 'subscription*'],
  oneTime: ['otp', 'totp', 'captcha*', 'verification', 'sms', 'cvv', 'cvc', 'pin', 'secret*'],
  newPassword: ['new', 'confirm*', 'repeat*', 'again', 'retype', 'verify'],
  // Alan adlarındaki bitişik biçimler (twofactorCode, onetimePassword) de tek sözcüktür
  otp: ['otp', 'totp', 'mfa', 'tfa', '2fa', 'authenticator*', 'twofactor*', 'onetime*', 'verification*', 'authcode', 'otpcode', 'mfacode'],
  otpPhrases: ['one-time code', 'one-time password', 'two-factor', 'verification code', 'security code', 'authentication code'],
  code: ['code', 'token', 'pin'],
  notOtp: ['promo*', 'coupon*', 'discount*', 'voucher*', 'gift*', 'referral*', 'invite*', 'zip*', 'postal*', 'postcode', 'country', 'area', 'captcha*', 'search*'],
  currentPassword: ['current', 'old'],
  loginHints: ['login', 'sign in', 'logon', 'auth'],
  signupHints: ['sign up', 'register', 'create account'],
  submit: ['login', 'log', 'sign', 'signin', 'continue', 'next', 'submit', 'register', 'save', 'update', 'change', 'create'],
};
