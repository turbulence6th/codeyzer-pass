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
  /**
   * Kimlik sözcükleri (kullanıcı adının alt kümesi: kullanıcı, müşteri, üye, T.C. kimlik, e-posta, telefon): giriş dışı
   * sözcükle (notLogin) aynı kutuda geçse de kutu kullanıcı adıdır ("Müşteri No / Kart No", "TC Kimlik / Kart No", "Card
   * number or email"; e-posta ve telefon 24 Aralık 2026 incelemesiyle). Hesap girmez: "Account number (IBAN)" giriş dışı kalır.
   */
  identity: readonly string[];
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
  /**
   * Kod geçse de doğrulama kodu olmayan kutular: indirim, hediye, posta ve ülke kodu, arama; kampanya, sipariş, takip,
   * rezervasyon ve şube kodu; kart güvenlik kodu; resimdeki karakterler (captcha).
   */
  notOtp: readonly string[];
  /**
   * Giriş formunda olmayan kutular: kart numarası, son kullanma tarihi, kart güvenlik kodu, IBAN, açık adres, mesaj. Kutu ne
   * kullanıcı adı ne doğrulama kodudur; böyle kutusu olan formda (ödeme, adres, iletişim) parolasız kullanıcı adı ve tek
   * başına doğrulama kodu aranmaz. "Adres" tek başına girmez: "E-posta adresi" kullanıcı adıdır.
   */
  notLogin: readonly string[];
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
  identity: 'word',
  search: 'word',
  recipient: 'word',
  newsletter: 'word',
  oneTime: 'word',
  newPassword: 'word',
  otp: 'word',
  otpPhrases: 'phrase',
  code: 'word',
  notOtp: 'word',
  notLogin: 'word',
  currentPassword: 'word',
  loginHints: 'phrase',
  signupHints: 'phrase',
  submit: 'word',
};

export const CATEGORIES = Object.keys(KINDS) as readonly KeywordCategory[];

/** Metnin birleşik halinde aranan kategoriler. */
export const PHRASE_CATEGORIES: ReadonlySet<KeywordCategory> = new Set(CATEGORIES.filter((category) => KINDS[category] === 'phrase'));

/**
 * Sözcük içinde aranmayan ifade kategorileri (formun giriş ve kayıt ipuçları): ifade metnin birleşik halinde bir sözcüğün
 * başında ya da sonunda olmalı ("loginForm", "userlogin", "uyegiris"; "designinspiration" içindeki "signin" değil), dört
 * harf ve kısası sözcüğün tamamı ("auth"; "author" değil). Beş harf ve uzunu sözcüğün ortasında da tutar, önündeki parça
 * kullanıcı adı sözcüğüyse ("userloginform", "kullanicigirisi"; match.ts › atBoundary). Bitişik yazan dillerin sözcükleri
 * yine metnin içinde aranır.
 */
export const BOUNDED_CATEGORIES: ReadonlySet<KeywordCategory> = new Set<KeywordCategory>(['loginHints', 'signupHints']);
