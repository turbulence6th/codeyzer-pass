import type { FieldKeywords } from './types';

/**
 * Çince: henüz boş, doldurulmayı bekliyor. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 * Bitişik yazılır: sözcükler metin içinde aranır (en az iki harf, "*" gerekmez). Basitleştirilmiş ve geleneksel yazım
 * birlikte (密码, 密碼).
 */
export const zh: FieldKeywords = {
  continuous: true,
  password: [],
  notPassword: [],
  username: [],
  identity: [],
  search: [],
  recipient: [],
  newsletter: [],
  oneTime: [],
  newPassword: [],
  otp: [],
  otpPhrases: [],
  code: [],
  notOtp: [],
  notLogin: [],
  currentPassword: [],
  loginHints: [],
  signupHints: [],
  submit: [],
};
