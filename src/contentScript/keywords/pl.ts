import type { FieldKeywords } from './types';

/**
 * Lehçe: henüz boş, doldurulmayı bekliyor. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 * ą, ę, ó, ś, ż sadeleşir, ł sadeleşmez: alan adlarında ASCII yazılır (haslo), "hasło" ile "haslo" ikisi de yazılır.
 * Çekimler için önek (użytkownik*: użytkownika, użytkownikiem).
 */
export const pl: FieldKeywords = {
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
