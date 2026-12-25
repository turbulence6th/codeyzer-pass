import type { FieldKeywords } from './types';

/**
 * Japonca: henüz boş, doldurulmayı bekliyor. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 * Bitişik yazılır: sözcükler metin içinde aranır (en az iki harf, "*" gerekmez). Ses işaretleri korunur (コード kod,
 * コート kort); tam genişlikli Latin harfleri (ＩＤ) sadeleşmez.
 */
export const ja: FieldKeywords = {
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
