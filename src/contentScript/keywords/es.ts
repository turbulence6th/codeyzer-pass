import type { FieldKeywords } from './types';

/**
 * İspanyolca: henüz boş, doldurulmayı bekliyor. Biçim: types.ts; kurallar: CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri.
 * Aksan ve ñ sadeleşir (contraseña → contrasena). "nombre de usuario" gibi ifadeler art arda sözcüklerle eşleşir.
 */
export const es: FieldKeywords = {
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
