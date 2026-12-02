export interface PasswordGeneratorOptions {
  length: number;
  includeUppercase: boolean;
  includeLowercase: boolean;
  includeNumbers: boolean;
  includeSymbols: boolean;
}

const UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz';
const NUMBERS = '0123456789';
const SYMBOLS = '!@#$%^&*()_+-=[]{}|;:,.<>?';

/**
 * Güvenli rastgele parola oluşturur
 * @param options Parola oluşturma seçenekleri
 * @returns Oluşturulan güçlü parola
 */
export function generatePassword(options: PasswordGeneratorOptions): string {
  let charset = '';
  let password = '';

  // Karakter setini oluştur
  if (options.includeUppercase) charset += UPPERCASE;
  if (options.includeLowercase) charset += LOWERCASE;
  if (options.includeNumbers) charset += NUMBERS;
  if (options.includeSymbols) charset += SYMBOLS;

  // Hiçbir karakter seti seçilmemişse lowercase kullan
  if (charset.length === 0) {
    charset = LOWERCASE;
  }

  // Her seçili kategoriden en az bir karakter içersin
  const requiredChars: string[] = [];
  if (options.includeUppercase) {
    requiredChars.push(UPPERCASE[secureRandomIndex(UPPERCASE.length)]);
  }
  if (options.includeLowercase) {
    requiredChars.push(LOWERCASE[secureRandomIndex(LOWERCASE.length)]);
  }
  if (options.includeNumbers) {
    requiredChars.push(NUMBERS[secureRandomIndex(NUMBERS.length)]);
  }
  if (options.includeSymbols) {
    requiredChars.push(SYMBOLS[secureRandomIndex(SYMBOLS.length)]);
  }

  // Kalan karakterleri rastgele ekle
  const remainingLength = options.length - requiredChars.length;
  for (let i = 0; i < remainingLength; i++) {
    password += charset[secureRandomIndex(charset.length)];
  }

  // Zorunlu karakterleri ekle
  password += requiredChars.join('');

  // Parolayı karıştır
  password = shuffleString(password);

  return password;
}

/**
 * 0 ile max - 1 arasında kriptografik olarak güvenli ve eşit dağılımlı tamsayı.
 * Reddetme örneklemesi, mod almadan doğan sapmayı önler.
 */
export function secureRandomIndex(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % max;
}

/**
 * String'i karıştırır (Fisher-Yates shuffle algoritması)
 */
function shuffleString(str: string): string {
  const arr = str.split('');
  for (let i = arr.length - 1; i > 0; i--) {
    const j = secureRandomIndex(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join('');
}

/**
 * Parola gücünü hesaplar
 * @param password Kontrol edilecek parola
 * @returns 0-100 arası güç skoru
 */
export function calculatePasswordStrength(password: string): number {
  let score = 0;

  if (!password) return 0;

  // Uzunluk kontrolü (max 40 puan)
  score += Math.min(password.length * 2, 40);

  // Karakter çeşitliliği kontrolü
  if (/[a-z]/.test(password)) score += 15; // Küçük harf
  if (/[A-Z]/.test(password)) score += 15; // Büyük harf
  if (/[0-9]/.test(password)) score += 15; // Rakam
  if (/[^a-zA-Z0-9]/.test(password)) score += 15; // Özel karakter

  return Math.min(score, 100);
}

/**
 * Varsayılan parola oluşturucu ayarları
 */
export const DEFAULT_PASSWORD_OPTIONS: PasswordGeneratorOptions = {
  length: 16,
  includeUppercase: true,
  includeLowercase: true,
  includeNumbers: true,
  includeSymbols: true,
};
