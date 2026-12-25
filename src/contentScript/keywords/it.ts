import type { FieldKeywords } from './types';

/**
 * İtalyanca: henüz boş, doldurulmayı bekliyor. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 * Dikkat: "parola" İtalyancada "sözcük" demek; Türkçenin "parola*" öneki İtalyanca arama kutusunu ("Parola chiave") parola
 * kutusu sayar. Arama sözcüğü eklenince çakışma testi bunu gösterir.
 */
export const it: FieldKeywords = {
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
