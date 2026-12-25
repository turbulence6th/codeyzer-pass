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
 * Güvenli rastgele parola: her karakter seçilen türlerin birleşik kümesinden eşit olasılıkla gelir (secureRandomIndex) ve
 * seçilen her türden en az bir karakter bulunur. Türü eksik çıkan parola atılıp baştan üretilir (reddetme): sonuç, kurala
 * uyan bütün parolalar arasında eşit dağılımlıdır. Eskiden türler sona eklenip karıştırılıyordu; bu küçük kümeleri
 * (rakamlar) fazla gösteriyordu. Uzunluk tür sayısından kısaysa her tür aranmaz (yoksa hiç bitmezdi).
 */
export function generatePassword(options: PasswordGeneratorOptions): string {
  const groups = [
    options.includeUppercase && UPPERCASE,
    options.includeLowercase && LOWERCASE,
    options.includeNumbers && NUMBERS,
    options.includeSymbols && SYMBOLS,
  ].filter((group): group is string => Boolean(group));
  // Hiçbir tür seçilmemişse küçük harf
  if (groups.length === 0) groups.push(LOWERCASE);
  const charset = groups.join('');
  const length = Math.max(0, Math.floor(options.length));
  const required = length >= groups.length ? groups : [];
  for (;;) {
    const password = randomString(charset, length);
    if (required.every((group) => [...group].some((char) => password.includes(char)))) return password;
  }
}

function randomString(charset: string, length: number): string {
  let value = '';
  for (let i = 0; i < length; i++) value += charset[secureRandomIndex(charset.length)];
  return value;
}

/**
 * Yalnız rakamlardan PIN (bankaların 6 haneli internet şifresi gibi): basamaklar eşit olasılıklı. Bankaların reddettiği
 * PIN'ler (hepsi aynı rakam: 111111; baştan sona ardışık: 123456, 654321) atılıp baştan üretilir.
 */
export function generatePin(length: number): string {
  for (;;) {
    const pin = randomString(NUMBERS, Math.max(1, Math.floor(length)));
    if (!isTrivialPin(pin)) return pin;
  }
}

function isTrivialPin(pin: string): boolean {
  if (pin.length < 2) return false;
  const steps = new Set<number>();
  for (let i = 1; i < pin.length; i++) steps.add(Number(pin[i]) - Number(pin[i - 1]));
  return steps.size === 1 && [0, 1, -1].includes([...steps][0]);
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

/** Üreticinin türü: karışık (harf, rakam, sembol) ya da yalnız rakam (PIN). */
export type GeneratorKind = 'karisik' | 'pin';

/**
 * Üreticinin son kullanılan ayarları (cihaza özel, AppSettings.generator; KASA_VE_ANAHTARLAR.md 3.4): kayıt formunun
 * "Üret" seçenekleri ve Üretici ekranı aynı ayarı okur ve yazar. Her türün uzunluğu ayrı durur: PIN'e geçip dönünce
 * karışık parolanın uzunluğu kaybolmaz. Harf ve rakam türlerini yalnız Üretici ekranı değiştirir (generateFromPreferences).
 */
export interface GeneratorPreferences {
  kind: GeneratorKind;
  /** Karışık parolanın uzunluğu. */
  length: number;
  /** PIN'in basamak sayısı. */
  pinLength: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}

/** Uzunluk aralıkları: karışık 8–64, PIN 4–12 (Türk bankalarının internet şifresi 6 hanedir). */
export const GENERATOR_LENGTHS: Record<GeneratorKind, { min: number; max: number }> = {
  karisik: { min: 8, max: 64 },
  pin: { min: 4, max: 12 },
};

export const DEFAULT_GENERATOR_PREFERENCES: GeneratorPreferences = {
  kind: 'karisik',
  length: 20,
  pinLength: 6,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
};

/** Uzunluğu türün aralığına çeker; sayı değilse undefined. */
export function clampLength(kind: GeneratorKind, value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const { min, max } = GENERATOR_LENGTHS[kind];
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Diskten okunan ayar: bozuk ya da eksik alan varsayılana döner, bütün türler kapalıysa türler varsayılana. */
export function normalizeGeneratorPreferences(raw: unknown): GeneratorPreferences {
  const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof GeneratorPreferences, unknown>>;
  const flag = (key: 'uppercase' | 'lowercase' | 'numbers' | 'symbols') =>
    typeof value[key] === 'boolean' ? (value[key] as boolean) : DEFAULT_GENERATOR_PREFERENCES[key];
  const classes = { uppercase: flag('uppercase'), lowercase: flag('lowercase'), numbers: flag('numbers'), symbols: flag('symbols') };
  const anyClass = Object.values(classes).some(Boolean);
  return {
    kind: value.kind === 'pin' ? 'pin' : 'karisik',
    length: clampLength('karisik', value.length) ?? DEFAULT_GENERATOR_PREFERENCES.length,
    pinLength: clampLength('pin', value.pinLength) ?? DEFAULT_GENERATOR_PREFERENCES.pinLength,
    ...(anyClass
      ? classes
      : {
          uppercase: DEFAULT_GENERATOR_PREFERENCES.uppercase,
          lowercase: DEFAULT_GENERATOR_PREFERENCES.lowercase,
          numbers: DEFAULT_GENERATOR_PREFERENCES.numbers,
          symbols: DEFAULT_GENERATOR_PREFERENCES.symbols,
        }),
  };
}

/**
 * Ayarlarla parola üretir. Kayıt formu ('form') karışık türde harfleri ve rakamları hep açar, yalnız sembolleri ayardan
 * alır: formun seçeneklerinde görünmeyen bir tür (Üretici'de kapatılmış büyük harf) formda gizlice kapalı kalmaz.
 */
export function generateFromPreferences(prefs: GeneratorPreferences, place: 'form' | 'screen'): string {
  if (prefs.kind === 'pin') return generatePin(clampLength('pin', prefs.pinLength) ?? DEFAULT_GENERATOR_PREFERENCES.pinLength);
  const all = place === 'form';
  return generatePassword({
    length: clampLength('karisik', prefs.length) ?? DEFAULT_GENERATOR_PREFERENCES.length,
    includeUppercase: all || prefs.uppercase,
    includeLowercase: all || prefs.lowercase,
    includeNumbers: all || prefs.numbers,
    includeSymbols: prefs.symbols,
  });
}
