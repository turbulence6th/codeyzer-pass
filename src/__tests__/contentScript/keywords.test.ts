import { afterEach, describe, expect, it } from 'vitest';
import type { CapturedLogin } from '../../background/capture';
import { createCapture } from '../../contentScript/capture';
import { findLogin, isPasswordField, words } from '../../contentScript/fields';
import * as languages from '../../contentScript/keywords/languages';
import { compileKeywords } from '../../contentScript/keywords/match';
import { CATEGORIES, PHRASE_CATEGORIES, type FieldKeywords, type KeywordCategory } from '../../contentScript/keywords/types';
import { testVisible } from './testVisible';

// Alan tanıma sözcüklerinin dil altyapısı (CHROME_EKLENTISI.md 6.2 › Alan tanıma sözcükleri): dil başına dosya, bütün
// dillerin birleşimiyle eşleştirme, Unicode'a uyan sadeleştirme ve bitişik yazan diller. Altyapı testte verilen
// dillerle sınanır: gerçek dosyaları doldurmak gerekmez.

/** Testte verilen dil: verilmeyen kategoriler boş. */
const language = (keywords: Partial<FieldKeywords>): FieldKeywords =>
  ({ ...Object.fromEntries(CATEGORIES.map((category) => [category, []])), ...keywords }) as FieldKeywords;

const byId = (id: string) => document.getElementById(id) as HTMLInputElement;

/** Dosyalara ayrılmadan önceki listeler (fields.ts ve capture.ts, 30 Kasım 2026). */
const TURKISH_SEARCH_BEFORE = ['ara', 'arama', 'arat*', 'arayin', 'arayiniz', 'arayabilirsiniz', 'aradiginiz', 'aramak', 'aranan', 'aranacak', 'aramistiniz'];
const BEFORE: Record<KeywordCategory, string[]> = {
  password: ['password*', 'passwd*', 'passcode*', 'parola*', 'sifre*', 'pass', 'pwd', 'pw'],
  username: [
    'user*', 'login*', 'email*', 'mail', 'posta', 'eposta*', 'account*', 'kullanici*', 'kimlik*', 'tckn', 'tc',
    'tcno', 'identifier', 'uid', 'phone', 'telefon*', 'gsm', 'musteri*', 'customer*', 'member*', 'uye*',
  ],
  search: ['search*', 'query', 'q', 's', 'find', 'keyword*', 'filter*', ...TURKISH_SEARCH_BEFORE],
  recipient: ['recipient*', 'alici*', 'kime', 'cc', 'bcc'],
  newsletter: ['newsletter*', 'subscribe*', 'subscription*', 'abone*', 'bulten*', 'ebulten*'],
  oneTime: ['otp', 'totp', 'captcha*', 'verification', 'dogrulama*', 'sms', 'cvv', 'cvc', 'pin', 'secret*'],
  newPassword: ['new', 'yeni', 'confirm*', 'tekrar*', 'repeat*', 'again', 'retype', 'verify'],
  otp: ['otp', 'totp', 'mfa', 'tfa', '2fa', 'authenticator*', 'twofactor*', 'onetime*', 'dogrulama*', 'verification*', 'authcode', 'otpcode', 'mfacode'],
  otpPhrases: ['onetimecode', 'onetimepassword', 'twofactor', 'verificationcode', 'securitycode', 'authenticationcode', 'dogrulamakod', 'guvenlikkod', 'tekkullanimlik'],
  code: ['code', 'kod', 'kodu', 'token', 'pin'],
  notOtp: [
    'promo*', 'coupon*', 'kupon*', 'discount*', 'indirim*', 'voucher*', 'gift*', 'hediye*', 'referral*', 'referans*', 'invite*',
    'davet*', 'zip*', 'postal*', 'postcode', 'posta', 'country', 'ulke*', 'area', 'captcha*', 'search*', ...TURKISH_SEARCH_BEFORE,
  ],
  currentPassword: ['current', 'old', 'mevcut', 'eski', 'simdiki'],
  loginHints: ['login', 'signin', 'logon', 'giris', 'oturum', 'auth'],
  signupHints: ['signup', 'register', 'kayit', 'kaydol', 'uyeol', 'createaccount', 'hesapolustur'],
  submit: [
    'giris', 'oturum', 'login', 'log', 'sign', 'signin', 'devam', 'continue', 'next', 'ileri', 'gonder', 'submit',
    'kayit', 'kaydol', 'register', 'uye', 'kaydet', 'save', 'guncelle', 'update', 'degistir', 'change', 'olustur', 'create',
  ],
  // Kategori yoktu
  notPassword: [],
  notLogin: [],
  identity: [],
};

/** Dosyalara ayrıldıktan sonra eklenen sözcükler, tarihiyle: birleşim önceki listelerle bunların toplamıdır. */
const ADDED: Partial<Record<KeywordCategory, string[]>> = {
  // 9 Aralık 2026: parola kutusu olsa da hesabın parolası olmayan kutu (SMS ve tek kullanımlık şifre, doğrulama ve kart güvenlik kodu)
  notPassword: [
    'sms*', 'otp*', 'totp*', 'mfa*', 'tfa', '2fa*', 'twofactor*', 'onetime*', 'one time', 'authenticator*', 'verification code*',
    'security code*', 'authentication code*', 'two factor code*', 'cvv*', 'cvc*', 'tek kullanimlik', 'dogrulama kod*', 'guvenlik kod*',
    'onay kod*',
    // 23 Aralık 2026: tek seferlik ve gönderilen şifre, yönetim panelinin gizli anahtarları, "pass" geçen biletler (boarding pass)
    'tek seferlik', 'gonderilen', 'gonderdigimiz', 'we sent', 'sent to', 'api*', 'token*', 'secret*', 'webhook*', 'boarding*',
    'season*',
  ],
  // 23 Aralık 2026: tek seferlik şifre ve parola (passcode)
  otpPhrases: ['onetimepasscode', 'tekseferlik'],
  // 23 Aralık 2026: kampanya, sipariş, takip, rezervasyon, şube kodu; kart güvenlik kodu; resimdeki karakterler (captcha; 24 Aralık
  // incelemesi: "karakter" tek başına girmez, "6 karakterlik doğrulama kodu")
  notOtp: [
    'campaign*', 'order*', 'tracking*', 'booking*', 'reservation*', 'pnr', 'branch*', 'card*', 'cvv*', 'cvc*', 'csc', 'image*', 'picture*',
    'kampanya*', 'siparis*', 'kargo*', 'takip*', 'rezervasyon*', 'sube*', 'kart*', 'resim*', 'gorsel*',
    // 23 Aralık 2026, gerçek sitelerde tarama: kargo sitesinin "Gönderi kodu" kutusu (önek değil: "gönderilen doğrulama kodu")
    'gonderi', 'gonderiniz', 'gonderinizin', 'gonderinin', 'shipment*', 'shipping*', 'parcel*',
  ],
  // 23 Aralık 2026, gerçek sitelerde tarama: telefon operatörünün numara kutusu
  username: ['msisdn'],
  // 23 Aralık 2026: kart sözcüğüyle aynı kutuda geçince kutuyu kullanıcı adı yapan kimlik sözcükleri ("Müşteri No / Kart No")
  identity: [
    'user*', 'customer*', 'member*', 'kullanici*', 'kimlik*', 'tckn', 'tc', 'tcno', 'musteri*', 'uye*',
    // 24 Aralık 2026 incelemesi: "Card number or email" gibi birleşik giriş kutusu
    'email*', 'mail', 'phone', 'posta', 'eposta*', 'telefon*', 'gsm',
  ],
  // 23 Aralık 2026: giriş formunda olmayan kutular (kart, IBAN, açık adres, mesaj)
  notLogin: [
    'card number', 'card no', 'cardnumber', 'cardno', 'cc number', 'ccnumber', 'credit card', 'debit card', 'cardholder*', 'card holder',
    'cvv*', 'cvc*', 'csc', 'expiry*', 'expiration*', 'iban', 'street*', 'address line*', 'shipping address', 'billing address', 'city',
    'zip*', 'postal*', 'postcode', 'message', 'comment*', 'kart numara*', 'kart no', 'kredi kart*', 'banka kart*', 'kart sahibi',
    'son kullanma', 'sokak', 'cadde*', 'mahalle*', 'ilce', 'sehir', 'acik adres', 'teslimat adres*', 'fatura adres*', 'mesaj*', 'yorum*',
  ],
};

/** Dosyalara ayrılmadan önceki sözcüklere bölme: yalnız Türkçe ve İngilizce harfler, diğerleri ayırıcıydı. */
function wordsBefore(...texts: Array<string | null | undefined>): string[] {
  return texts
    .filter((text): text is string => Boolean(text))
    .join(' ')
    .replace(/([a-zçğıöşü0-9])([A-ZÇĞİÖŞÜ])/g, '$1 $2')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Tekrarlanabilir rastgele sayılar (mulberry32). */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Birbirini dışlayan kategoriler: birinin sözcüğünü öteki tutarsa alan yanlış tanınır. */
const DISJOINT: Array<[KeywordCategory, KeywordCategory]> = [
  ['password', 'username'],
  ['password', 'search'],
  ['password', 'recipient'],
  ['password', 'newsletter'],
  ['password', 'oneTime'],
  ['password', 'otp'],
  ['password', 'code'],
  ['username', 'search'],
  ['username', 'recipient'],
  ['username', 'newsletter'],
  ['username', 'oneTime'],
  ['otp', 'notOtp'],
  ['currentPassword', 'newPassword'],
  ['loginHints', 'signupHints'],
  // Parola olmayan kutunun sözcüğü parolanın, mevcut ya da yeni parolanın, kullanıcı adının sözcüğü olamaz: o kutular
  // parola ya da kullanıcı adı kalmalı
  ['password', 'notPassword'],
  ['currentPassword', 'notPassword'],
  ['newPassword', 'notPassword'],
  ['username', 'notPassword'],
  // Giriş formunda olmayan kutunun sözcüğü parolanın, kullanıcı adının ya da doğrulama kodunun sözcüğü olamaz
  ['password', 'notLogin'],
  ['username', 'notLogin'],
  ['identity', 'notLogin'],
  ['otp', 'notLogin'],
];

/** Dillerin birleşiminde bir kategorinin sözcüğünü, onu dışlayan kategori tutuyor mu (diller arası çakışma). */
function collisionsOf(set: Record<string, FieldKeywords>): string[] {
  const matcher = compileKeywords(Object.values(set));
  const found: string[] = [];
  for (const [a, b] of DISJOINT) {
    for (const [matching, entries] of [
      [a, b],
      [b, a],
    ] as const) {
      for (const [code, keywords] of Object.entries(set)) {
        for (const entry of keywords[entries]) {
          if (matcher[matching].test(words(entry.replace(/\*$/, '')))) found.push(`${code}.${entries} "${entry}" → ${matching}`);
        }
      }
    }
  }
  return found;
}

describe('alan tanıma sözcükleri: dil dosyaları', () => {
  it('her dil dosyası aynı kategorileri taşır, sözcükler dizgi', () => {
    expect(Object.keys(languages).sort()).toEqual(['ar', 'de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'zh']);
    for (const [code, keywords] of Object.entries(languages)) {
      expect(Object.keys(keywords).filter((key) => key !== 'continuous').sort(), code).toEqual([...CATEGORIES].sort());
      for (const category of CATEGORIES) {
        const entries: unknown = keywords[category];
        expect(Array.isArray(entries) && entries.every((entry) => typeof entry === 'string'), `${code}.${category}`).toBe(true);
      }
    }
  });

  it('Çince ve Japonca bitişik yazılır (metin içinde aranır), diğerleri boşlukla', () => {
    const continuous = Object.entries(languages)
      .filter(([, keywords]) => (keywords as FieldKeywords).continuous)
      .map(([code]) => code);
    expect(continuous.sort()).toEqual(['ja', 'zh']);
  });

  it('boş dil hiçbir şey eklemez', () => {
    const filled = compileKeywords([languages.en, languages.tr]);
    const withEmpty = compileKeywords([languages.en, language({}), languages.tr, language({ continuous: true })]);
    const empty = compileKeywords([language({}), language({ continuous: true })]);
    for (const category of CATEGORIES) {
      expect(withEmpty[category].entries(), category).toEqual(filled[category].entries());
      expect(empty[category].entries(), category).toEqual([]);
      expect(empty[category].test(['password', 'kullanici', 'ara']), category).toBe(false);
    }
  });

  it('İngilizce ve Türkçenin birleşimi dosyalara ayrılmadan önceki listelerle ve sonra eklenenlerle aynı: alan tanıma habersiz değişmedi', () => {
    const matcher = compileKeywords([languages.en, languages.tr]);
    for (const category of CATEGORIES) {
      // Önceki listelerde ifadeler metnin birleşik halinde aranıyordu ("*x*"), sözcükler tam ("x") ya da önekti ("x*")
      const before = [...BEFORE[category], ...(ADDED[category] ?? [])].map((entry) => (PHRASE_CATEGORIES.has(category) ? `*${entry}*` : entry));
      expect(matcher[category].entries(), category).toEqual([...new Set(before)].sort());
    }
  });

  it('yazım kuralları: "*" yalnız sonda ve sözcük kategorisinde, önek en az üç harf; bitişik dilin sözcüğü o yazının harfini taşır', () => {
    const problems: string[] = [];
    for (const [code, keywords] of Object.entries(languages) as Array<[string, FieldKeywords]>) {
      for (const category of CATEGORIES) {
        for (const entry of keywords[category]) {
          const where = `${code}.${category} "${entry}"`;
          const star = entry.indexOf('*');
          const prefix = star === entry.length - 1;
          if (star !== -1 && !prefix) problems.push(`${where}: "*" yalnız sonda`);
          if (prefix && (PHRASE_CATEGORIES.has(category) || keywords.continuous)) problems.push(`${where}: metin içinde aranan sözcükte "*" gereksiz`);
          const tokens = words(entry.replace(/\*$/, ''));
          if (tokens.length === 0) problems.push(`${where}: sadeleşince boş`);
          else if (prefix && [...tokens[tokens.length - 1]].length < 3) problems.push(`${where}: önek en az üç harf`);
          if (keywords.continuous) {
            if ([...tokens.join('')].length < 2) problems.push(`${where}: metin içinde aranan sözcük en az iki harf`);
            if (![...entry].some((char) => /\p{L}/u.test(char) && !/\p{Script=Latin}/u.test(char))) {
              problems.push(`${where}: Latin harfli sözcük metin içinde aranmaz, en.ts'e`);
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('diller arası çakışma: bir kategorinin sözcüğünü onu dışlayan kategori tutmaz', () => {
    expect(collisionsOf(languages)).toEqual([]);
    // Çakışma testi gerçek bir çakışmayı yakalar: Türkçenin "parola*"sı İtalyancanın arama kutusunu ("Parola chiave",
    // anahtar sözcük) parola kutusu sayardı
    const italian = language({ search: ['parola chiave'] });
    expect(collisionsOf({ ...languages, it: italian })).toEqual(['it.search "parola chiave" → password']);
  });
});

describe('alan tanıma sözcükleri: sözcüklere bölme', () => {
  it('Türkçe ve İngilizce metinde sonuç bugünküyle aynı (örnekler ve rastgele metin)', () => {
    const samples = [
      ['ŞİFRENİZ'],
      ['E-posta veya kullanıcı adı'],
      ['userPassword', 'tridField'],
      ['fake_password', null, undefined, ''],
      ['Ad, numara veya @kullanıcıadı aratın'],
      ['T.C. Kimlik No', 'e-Devlet Şifresi', 'egpField'],
      ['Doğrulama kodu', 'Güvenlik Kodu', 'otpCode', 'one-time-code', '2FA', 'mfa_code'],
      ['İLERİ', 'Giriş Yap', 'Üye Ol', 'Hesap oluştur', 'Bültene abone ol'],
      ['IĞDIR', 'ığüşöç ÇĞİÖŞÜ', 'yeniŞifre', 'eskiParola', 'şifreTekrar', 'kullanıcıAdı', 'TCKimlikNo'],
      ['sifre2', 'pass123Word', 'HTMLParser', 'XMLHttpRequest', 'ctl00$ContentPlaceHolder1$txtUserName'],
      ['Müşteri No', 'GSM No', 'Kime', 'Gizli alıcılar', 'Aradığınız kullanıcının e-postası'],
      ['Sign in', 'Log In', 'Create account', 'One-time code', 'Re-enter password', 'E-mail’inizi girin'],
    ];
    for (const sample of samples) expect(words(...sample), sample.join(' | ')).toEqual(wordsBefore(...sample));

    const next = random(20261130);
    const alphabet = [...'abcçdefgğhıijklmnoöpqrsştuüvwxyzABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZ0123456789 -_.@:/()\'’"!?,;*#&+\t'];
    const text = () => Array.from({ length: Math.floor(next() * 24) }, () => alphabet[Math.floor(next() * alphabet.length)]).join('');
    const different: string[][] = [];
    for (let index = 0; index < 20_000; index++) {
      const parts = Array.from({ length: 1 + Math.floor(next() * 4) }, text);
      if (JSON.stringify(words(...parts)) !== JSON.stringify(wordsBefore(...parts))) different.push(parts);
    }
    expect(different.slice(0, 5)).toEqual([]);
  });

  it('tek bilinçli fark: her küçük harften sonra gelen büyük harf sözcük başıdır (önceden yalnız Türkçe ve İngilizce harfler)', () => {
    expect(words('hâlâGeçerli', 'caféLogin')).toEqual(['hala', 'gecerli', 'cafe', 'login']);
    expect(wordsBefore('hâlâGeçerli', 'caféLogin')).toEqual(['halagecerli', 'cafelogin']);
  });

  it('Kiril, Yunan ve Arap harfli metin sözcüklere bölünür; aksan, hareke ve hemze sadeleşir', () => {
    expect(words('Введите пароль')).toEqual(['введите', 'пароль']);
    expect(words('имяПользователя', 'Ещё раз')).toEqual(['имя', 'пользователя', 'еще', 'раз']);
    expect(words('ΚΩΔΙΚΟΣ ΠΡΟΣΒΑΣΗΣ', 'Κωδικός πρόσβασης')).toEqual(['κωδικος', 'προσβασης', 'κωδικος', 'προσβασης']);
    expect(words('كَلِمَةُ المُرُورِ')).toEqual(['كلمة', 'المرور']);
    expect(words('أدخل اسم المستخدم')).toEqual(['ادخل', 'اسم', 'المستخدم']);
    // Önceden bu harfler ayırıcıydı: sözcük hiç çıkmıyordu
    expect(wordsBefore('Введите пароль', 'كلمة المرور')).toEqual([]);
  });

  it('Latin olmayan yazıya bitişik Latin sözcük bugünkü gibi ayrı kalır', () => {
    expect(words('密码Password')).toEqual(['密码', 'password']);
    expect(words('Пароль/Password')).toEqual(['пароль', 'password']);
    expect(words('ログインID')).toEqual(['ログイン', 'id']);
  });

  it('başka yazılarda işaret harfin parçasıdır: Japonca ses işareti, Korece hece, Tay ve Hint ünlüleri korunur', () => {
    expect(words('コード')).not.toEqual(words('コート'));
    expect(words('パスワードを入力')).toEqual(['パスワードを入力']);
    expect(words('비밀번호를 입력하세요')).toEqual(['비밀번호를', '입력하세요']);
    expect(words('รหัสผ่าน')).toEqual(['รหัสผ่าน']);
    expect(words('पासवर्ड')).toEqual(['पासवर्ड']);
  });
});

describe('alan tanıma sözcükleri: eşleştirme (testte verilen dillerle)', () => {
  it('doğal yazılan sözcük sadeleşir', () => {
    const matcher = compileKeywords([
      language({ password: ['Contraseña', 'Пароль', 'Κωδικός', 'Şifre*', 'Passwort'], username: ['Benutzername', 'E-Mail-Adresse'] }),
    ]);
    expect(matcher.password.entries()).toEqual(['contrasena', 'passwort', 'sifre*', 'κωδικος', 'пароль']);
    expect(matcher.username.entries()).toEqual(['benutzername', 'e mail adresse']);
    expect(matcher.password.test(words('CONTRASEÑA'))).toBe(true);
    expect(matcher.password.test(words('contrasena'))).toBe(true);
    expect(matcher.username.test(words('Ihre E-Mail-Adresse'))).toBe(true);
  });

  it('Kiril, Yunan ve Arap harfli etiketler eşleşir', () => {
    const matcher = compileKeywords([language({ password: ['пароль', 'κωδικός', 'كلمة المرور'] })]);
    for (const label of ['Введите пароль', 'ПАРОЛЬ', 'Κωδικός πρόσβασης', 'ΚΩΔΙΚΟΣ', 'أدخل كَلِمَةَ المُرُور']) {
      expect(matcher.password.test(words(label)), label).toBe(true);
    }
    // "كلمة" tek başına "sözcük" demek: ifadenin bütünü gerekir
    for (const label of ['Код из СМС', 'كلمة', 'المرور']) expect(matcher.password.test(words(label)), label).toBe(false);
  });

  it('Çince ve Japonca bitişik metin içinde aramayla eşleşir; boşluklu dilde aynı sözcük metin içinde aranmaz', () => {
    const matcher = compileKeywords([
      language({ continuous: true, username: ['用户名', '用戶名'], password: ['密码', '密碼'] }),
      language({ continuous: true, password: ['パスワード'], code: ['コード'] }),
    ]);
    expect(matcher.username.test(words('请输入用户名'))).toBe(true);
    expect(matcher.password.test(words('請輸入密碼'))).toBe(true);
    expect(matcher.password.test(words('パスワードを入力してください'))).toBe(true);
    expect(matcher.password.test(words('パスワード（半角英数字）'))).toBe(true);
    expect(matcher.code.test(words('確認コードを入力'))).toBe(true);
    // Ses işareti korunur: コート (kort) コード (kod) değildir
    expect(matcher.code.test(words('テニスコートを予約'))).toBe(false);
    expect(matcher.username.test(words('请输入手机号'))).toBe(false);
    expect(matcher.password.entries()).toEqual(['*パスワード*', '*密码*', '*密碼*']);

    const spaced = compileKeywords([language({ username: ['用户名'] })]);
    expect(spaced.username.test(words('请输入用户名'))).toBe(false);
    expect(spaced.username.test(words('用户名'))).toBe(true);
  });

  it('önek kuralı: "*" ile biten önek, diğerleri tam sözcük', () => {
    const matcher = compileKeywords([language({ password: ['pass', 'парол*'], username: ['user*'] })]);
    expect(matcher.password.test(['pass'])).toBe(true);
    expect(matcher.password.test(['passenger'])).toBe(false);
    expect(matcher.password.test(words('Пароля нет'))).toBe(true);
    expect(matcher.username.test(['username'])).toBe(true);
    expect(matcher.username.test(['superuser'])).toBe(false);
    const exact = compileKeywords([language({ password: ['пароль'] })]);
    expect(exact.password.test(words('Пароль'))).toBe(true);
    expect(exact.password.test(words('Пароля'))).toBe(false);
  });

  it('birkaç sözcüklü giriş art arda gelen sözcükleri tutar; "*" son sözcüğün önekidir', () => {
    const matcher = compileKeywords([language({ password: ['mot de passe'], username: ['nome utente', "nom d'utilisateur*"] })]);
    expect(matcher.password.test(words('Votre mot de passe'))).toBe(true);
    expect(matcher.password.test(words('passe'))).toBe(false);
    expect(matcher.password.test(words('passe de mot'))).toBe(false);
    expect(matcher.username.test(words('Nome utente'))).toBe(true);
    expect(matcher.username.test(words('Cognome utente'))).toBe(false);
    expect(matcher.username.test(words('Nom d’utilisateurs'))).toBe(true);
    expect(matcher.username.entries()).toEqual(['nom d utilisateur*', 'nome utente']);
  });

  it('ifade kategorileri metnin birleşik halinde aranır', () => {
    const matcher = compileKeywords([language({ loginHints: ['sign in'], otpPhrases: ['código de verificación'] })]);
    expect(matcher.loginHints.test(words('signInForm'))).toBe(true);
    expect(matcher.loginHints.test(words('btn-sign-in'))).toBe(true);
    expect(matcher.loginHints.entries()).toEqual(['*signin*']);
    expect(matcher.otpPhrases.test(words('Introduce el código de verificación'))).toBe(true);
    expect(matcher.otpPhrases.entries()).toEqual(['*codigodeverificacion*']);
  });
});

describe('alan tanıma sözcükleri: testte verilen dilin sözcükleriyle alan bulma', () => {
  const russian = language({ password: ['пароль'], username: ['логин', 'имя пользователя'], submit: ['войти'] });
  const keywords = compileKeywords([languages.en, languages.tr, russian]);

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('Rusça "Пароль" ile parola alanı, "Логин" ile kullanıcı adı bulunur; gerçek dosyalarda Rusça yokken bulunmaz', () => {
    // Odaklanınca parola kutusuna dönen metin kutusu: alan yalnız etiketinden tanınır
    document.body.innerHTML = '<form><label for="u">Логин</label><input id="u" name="f1"><label for="p">Пароль</label><input id="p" name="f2"></form>';
    expect(isPasswordField(byId('p'))).toBe(false);
    expect(findLogin(document, { isVisible: testVisible })).toBeNull();
    expect(isPasswordField(byId('p'), keywords)).toBe(true);
    expect(findLogin(document, { isVisible: testVisible, keywords })).toMatchObject({ username: byId('u'), password: byId('p') });
  });

  it('Çince bitişik etiketlerle formsuz sayfada giriş alanları bulunur', () => {
    const chinese = language({ continuous: true, password: ['密码'], username: ['用户名', '手机号'] });
    document.body.innerHTML = '<div><input id="u" placeholder="请输入用户名/手机号"><input id="p" placeholder="请输入密码"></div>';
    expect(findLogin(document, { isVisible: testVisible })).toBeNull();
    const withChinese = compileKeywords([languages.en, languages.tr, chinese]);
    expect(findLogin(document, { isVisible: testVisible, keywords: withChinese })).toMatchObject({ username: byId('u'), password: byId('p') });
  });

  it('kaydetme önerisi: formsuz sayfada Rusça "Войти" düğmesine tıklama girişi yakalar', () => {
    const capturedWith = (options: { keywords?: typeof keywords }) => {
      const sent: CapturedLogin[] = [];
      const capture = createCapture({ pageId: 'sayfa-1', send: (captured) => sent.push(captured), findOptions: { isVisible: testVisible, ...options }, isTrusted: () => true });
      capture.start();
      document.body.innerHTML = '<div class="vhod"><input name="login"><input type="password" name="password"><div role="button">Войти</div></div>';
      for (const [name, value] of [['login', 'deniz'], ['password', 'gizli']]) {
        const input = document.querySelector(`[name="${name}"]`) as HTMLInputElement;
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      }
      document.querySelector('[role="button"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      capture.stop();
      return sent;
    };
    expect(capturedWith({})).toEqual([]);
    expect(capturedWith({ keywords })).toEqual([expect.objectContaining({ kind: 'giris', username: 'deniz', password: 'gizli' })]);
  });
});
