/**
 * Bir dilin alan tanıma sözcükleri: başka sitelerin giriş alanlarını tanımak için (CHROME_EKLENTISI.md 6.2 › Alan tanıma
 * sözcükleri). Her dil kendi dosyasındadır (keywords/<kod>.ts) ve aynı kategorileri taşır; eşleştirme bütün dillerin
 * birleşimiyle yapılır, sayfanın dili seçilmez: alan adları ve kimlikler çoğu sitede İngilizce, yazılar sayfanın dilinde.
 *
 * Sözcükler doğal yazılır ("Şifre", "contraseña", "Пароль", "Benutzername"); yüklenirken sayfadaki metinle aynı yoldan
 * sadeleşir (match.ts › words): büyük/küçük harf, aksan ve noktalama fark etmez. Sonu "*" olan önektir ("user*":
 * username, userid), diğerleri tam sözcüktür ("pass" passenger'ı tutmaz). Birkaç sözcüklü giriş ("mot de passe",
 * "nome utente") art arda gelen sözcükleri tutar; "*" son sözcüğün önekidir.
 */
export interface FieldKeywords {
  /**
   * Sözcükler arasında boşluk yok (Çince, Japonca, Tay dili): bu dilin sözcükleri metnin içinde aranır, sözcük sınırı
   * aranmaz ("请输入用户名" içinde "用户名"); "*" gerekmez. Sözcük o yazının harfini taşımalı: Latin harfli kısaltma (ID,
   * PIN) metin içinde aranırsa "hidden"ı, "spin"i tutar, en.ts'e tam sözcük olarak girer.
   */
  continuous?: boolean;
  /** Parola: metin kutusu da olsa adı ya da etiketi bunlardan biriyse parola alanıdır (bazı siteler odaklanınca çevirir). */
  password: readonly string[];
  /**
   * Parola kutusunda da parola olmayan kutu: SMS ile gelen ya da tek kullanımlık şifre, iki adımlı doğrulama kodu, kart
   * güvenlik kodu (CVV). Doldurulmaz, kaydedilmez, kullanıcı adı da sayılmaz. İfadeler art arda gelen tam sözcüktür ("Tek
   * kullanımlık", "Doğrulama kodu"), metnin birleşik halinde aranmaz: etikete gömülü bir yardım yazısı gerçek parola
   * kutusunu dışlamasın. Parolanın tekrarını anlatan sözcük girmez ("Şifre doğrulama", "verification"); bankanın giriş
   * PIN'i de parola kalır.
   */
  notPassword: readonly string[];
  /** Kullanıcı adı: e-posta, telefon, kimlik numarası, müşteri ya da üye numarası. */
  username: readonly string[];
  /** Arama kutusu: kullanıcı adı sayılmaz (adı, etiketi ve sınıfı aranır). Doğrulama kodu da değildir: notOtp'ye de girer. */
  search: readonly string[];
  /** E-posta alıcısı ("Kime", "Bilgi", "Gizli"): içine e-posta yazılır ama kullanıcı adı değildir. */
  recipient: readonly string[];
  /** Bülten ve abonelik: kutusu da formu da kullanıcı adı sayılmaz. */
  newsletter: readonly string[];
  /** Gizli ama parola olmayan kutular (doğrulama, captcha, kart güvenlik kodu, PIN): kullanıcı adı da sayılmaz. */
  oneTime: readonly string[];
  /** Yeni parola ve tekrarı: kayıt ve parola değiştirme formunda doldurulmaz. */
  newPassword: readonly string[];
  /** Doğrulama kodu (iki adımlı doğrulama) kutusu. */
  otp: readonly string[];
  /** Doğrulama kodu ifadeleri: metnin birleşik halinde aranır ("one-time code", "Doğrulama kodu"). */
  otpPhrases: readonly string[];
  /** "Kod": tek başına zayıf ipucu, ancak rakam bekleyen ve kullanıcı adı sözcüğü olmayan kutuda doğrulama kodudur. */
  code: readonly string[];
  /** Kod geçse de doğrulama kodu olmayan kutular: indirim, hediye, posta ve ülke kodu, arama. */
  notOtp: readonly string[];
  /** Mevcut parola: parola değiştirme formunda doldurulan kutu. */
  currentPassword: readonly string[];
  /** Giriş formu (formun kimliği, adı, sınıfı, adresi ve düğmeleri): metnin birleşik halinde aranır. */
  loginHints: readonly string[];
  /** Kayıt formu: metnin birleşik halinde aranır. */
  signupHints: readonly string[];
  /** Form dışındaki giriş, kayıt ya da kaydetme düğmesinin yazısı: parolayı kaydetme önerisi için yakalama (capture.ts). */
  submit: readonly string[];
}

export type KeywordCategory = Exclude<keyof FieldKeywords, 'continuous'>;

/**
 * Kategoriler ve eşleşme biçimleri: sözcük (tam sözcük, önek ya da art arda sözcükler) ya da ifade (metnin birleşik
 * halinde aranır: "sign-up" ve "signUp" ikisi de "signup" olur).
 */
const KINDS: Readonly<Record<KeywordCategory, 'word' | 'phrase'>> = {
  password: 'word',
  notPassword: 'word',
  username: 'word',
  search: 'word',
  recipient: 'word',
  newsletter: 'word',
  oneTime: 'word',
  newPassword: 'word',
  otp: 'word',
  otpPhrases: 'phrase',
  code: 'word',
  notOtp: 'word',
  currentPassword: 'word',
  loginHints: 'phrase',
  signupHints: 'phrase',
  submit: 'word',
};

export const CATEGORIES = Object.keys(KINDS) as readonly KeywordCategory[];

/** Metnin birleşik halinde aranan kategoriler. */
export const PHRASE_CATEGORIES: ReadonlySet<KeywordCategory> = new Set(CATEGORIES.filter((category) => KINDS[category] === 'phrase'));
