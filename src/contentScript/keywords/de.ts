import type { FieldKeywords } from './types';

/**
 * Almanca: henüz boş, doldurulmayı bekliyor. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 * Bileşik sözcükler bitişik yazılır (Benutzername, Kennwort): tam sözcük ya da önek. ä, ö, ü sadeleşir (ä → a), ß
 * sadeleşmez; alan adlarındaki ae, oe, ue yazımı (bestaetigen) ayrı sözcüktür.
 */
export const de: FieldKeywords = {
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
