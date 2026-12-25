import type { FieldKeywords } from './types';

/**
 * Arapça: henüz boş, doldurulmayı bekliyor. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 * Hareke ve hemze işaretleri sadeleşir (أدخل → ادخل). Harf-i tarif sözcüğün parçasıdır (المرور); bağlaç ve edat da
 * bitişir (بكلمة): ekli biçimler ayrıca yazılır. "كلمة" tek başına "sözcük" demek: "كلمة المرور" gibi ifadenin bütünü yazılır.
 */
export const ar: FieldKeywords = {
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
