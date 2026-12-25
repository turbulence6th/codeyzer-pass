import type { FieldKeywords } from './types';

/**
 * Fransızca: henüz boş, doldurulmayı bekliyor. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 * Aksanlar sadeleşir (é → e); kesme işareti sözcük ayırır ("nom d'utilisateur" üç sözcüktür). "mot de passe" gibi
 * ifadeler art arda sözcüklerle eşleşir.
 */
export const fr: FieldKeywords = {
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
