import { FIELD_KEYWORDS, words, type KeywordMatcher } from './keywords';
import { isVisible as isVisibleOnPage, parentOf } from './visibility';

export { words } from './keywords';

/**
 * Sayfadaki giriş alanları. Görünür parola alanı e-Devlet'teki gibi maskeli bir metin kutusuysa formun asıl
 * gönderdiği gizli parola alanları da doldurulur; başka hiçbir gizli alana dokunulmaz.
 */
export interface LoginFields {
  /** Çok adımlı girişin parola adımında kullanıcı adı alanı olmayabilir. */
  username?: HTMLInputElement;
  /** Parola değiştirme ya da kayıt formunda sadece mevcut parola alanı; yeni parola alanları doldurulmaz. */
  password?: HTMLInputElement;
  hiddenPasswords: HTMLInputElement[];
  /**
   * Parolasız kullanıcı adının giriş olduğu kesin değil: kutuda tarayıcı ipucu (username) yok, formunda giriş ipucu yok.
   * Simge ve liste ancak sitede hesap varsa çıkar (inline.ts): e-posta ve telefon kutusu bülten, iletişim ya da sipariş
   * formunda da olur.
   */
  unconfirmed?: true;
}

export interface FindOptions {
  /** Testlerde sayfa düzeni olmadığı için değiştirilebilir; sayfada gerçek görünürlük denetimi kullanılır. */
  isVisible?: (element: HTMLElement) => boolean;
  /**
   * Alan tanıma sözcükleri: varsayılanı bütün dillerin birleşimi (keywords/). Testler kendi dillerinden kurar
   * (compileKeywords): gerçek dil dosyalarını doldurmadan.
   */
  keywords?: KeywordMatcher;
}

/**
 * Görünürlüğü her kutu için bir kez hesaplayan arama ayarları. Denetim kutunun üst öğelerinin stillerini okur ve aynı
 * kutu bir aramada birkaç kez sorulur; önbelleksiz tarama parola kutusu olmayan büyük formda kareseldi (400 kutuda
 * 1,4 sn). Arka arkaya yapılan aramalar (aynı odakta giriş ve kod alanı) aynı önbelleği paylaşabilir; sayfa değişebileceği
 * için önbellek tek bir an içindir, saklanmaz.
 */
export function withVisibilityCache(options: FindOptions = {}): FindOptions & { isVisible: (element: HTMLElement) => boolean } {
  const visible = options.isVisible ?? isVisibleOnPage;
  const known = new Map<HTMLElement, boolean>();
  return {
    ...options,
    isVisible(element) {
      let result = known.get(element);
      if (result === undefined) {
        result = visible(element);
        known.set(element, result);
      }
      return result;
    },
  };
}

/** Kullanıcı adı ya da parola yazılabilen kutular; type'ı olmayan ya da tanınmayan kutu "text" sayılır. */
const TEXT_TYPES = new Set(['text', 'email', 'tel', 'number']);

// Alanlar sözcüklerinden tanınır: parola, kullanıcı adı, arama, doğrulama kodu... Sözcükler dil başına keywords/<kod>.ts'te,
// eşleştirme bütün dillerin birleşimiyle (FIELD_KEYWORDS; testler FindOptions.keywords ile kendi dillerini verir). Sözcük
// düzeyinde: "pass" passenger'ı, "pin" shipping'i tutmaz; "*" önektir.

function autocompleteOf(input: HTMLElement): string[] {
  return (input.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
}

/** Kart bilgisinin tarayıcı ipucu (cc-number, cc-exp, cc-csc...). */
const isCardHint = (token: string) => token.startsWith('cc-');

/** Kart ve açık adres ipuçları: giriş formunda olmaz (keywords › notLogin). */
const isNotLoginHint = (token: string) => isCardHint(token) || token.startsWith('address-') || token === 'street-address';

type Labelled = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Alanı tarif eden metinler (adı ve kimliği dışında): yer tutucusu, erişilebilirlik adı, başlığı ve bağlı etiketleri. */
function describedBy(input: Labelled): Array<string | null> {
  const labels = Array.from(input.labels ?? [], (label) => label.textContent);
  return [input.getAttribute('placeholder'), input.getAttribute('aria-label'), input.getAttribute('title'), ...labels];
}

/**
 * Denetim önekli bitişik ad ve kimliklerin önekten sonraki parçası: ASP.NET ve Windows Forms sitelerinin "txtpass",
 * "txtsifre", "tbusername" kutuları (23 Aralık 2026, gerçek sitelerde tarama: bankanın küçük harfle bitişik "txtpass"
 * parola kutusu tanınmıyordu; "txtPassword" zaten iki sözcüktür).
 */
// Uzun önek kısasından önce: "inputpassword" "inp" ile "utpassword" olurdu
const CONTROL_PREFIX = /^(?:input|inp|txt|tbx|tb|fld|edt)(?=[a-z]{3,}$)/;

function nameParts(input: Labelled): string[] {
  const parts: string[] = [];
  for (const token of words(input.name, input.id)) {
    const prefix = CONTROL_PREFIX.exec(token);
    if (prefix) parts.push(token.slice(prefix[0].length));
  }
  return parts;
}

/** Sözcüklere denetim önekli adların parçalarını ekler (nameParts); önek yoksa sözcükler olduğu gibi döner. */
function withNameParts(input: Labelled, tokens: readonly string[]): readonly string[] {
  const parts = nameParts(input);
  return parts.length ? [...tokens, ...parts] : tokens;
}

/** Alanı tarif eden metinler: adı, kimliği, yer tutucusu, erişilebilirlik adı ve bağlı etiketleri. */
function fieldWords(input: Labelled): readonly string[] {
  return withNameParts(input, words(input.name, input.id, ...describedBy(input)));
}

/**
 * Giriş formunda olmayan kutu: kart bilgisi, IBAN, açık adres, mesaj (tarayıcı ipucu ya da keywords › notLogin). Ne
 * kullanıcı adı ne doğrulama kodudur. Kimlik sözcüğü (kullanıcı, müşteri, T.C. kimlik, e-posta, telefon) de olan kutu sözcüklerinden giriş dışı
 * sayılmaz: bankaların "Müşteri No / Kart No", "TC Kimlik / Kart No", "Card number or email" kutusu (23 Aralık 2026 incelemesi; Android'de LoginForm.isCard aynı kural).
 */
function isNotLoginField(input: Labelled, keywords: KeywordMatcher): boolean {
  if (autocompleteOf(input).some(isNotLoginHint)) return true;
  const tokens = fieldWords(input);
  return keywords.notLogin.test(tokens) && !keywords.identity.test(tokens);
}

/** Metin kutusunu parola yapabilen sözcükler: adı ve kimliği, kısa yazıları (en çok dört sözcük; cümle değil). */
const SHORT_TEXT = 4;
function passwordTextWords(input: HTMLInputElement): readonly string[] {
  const short = describedBy(input).filter((text) => text && words(text).length <= SHORT_TEXT);
  return withNameParts(input, words(input.name, input.id, ...short));
}

function isMasked(input: HTMLInputElement): boolean {
  const style = getComputedStyle(input) as CSSStyleDeclaration & { webkitTextSecurity?: string };
  const security = style.webkitTextSecurity || style.getPropertyValue('-webkit-text-security');
  return security === 'disc' || security === 'circle' || security === 'square';
}

/**
 * Parola alanı: gerçek parola kutusu, maskeli metin kutusu (e-Devlet) ya da adı parola olan metin kutusu (bazı siteler
 * odaklanınca parola kutusuna çevirir). Parola kutusu olsa da hesabın parolası olmayan kutu sayılmaz: tarayıcı ipucu
 * (one-time-code) ya da SMS ve tek kullanımlık şifre, doğrulama kodu, kart güvenlik kodu sözcükleri (keywords ›
 * notPassword). Siteler bu kutuları çoğu zaman parola kutusu yapar, tarayıcı doldurmasın diye "new-password" der. Önceden
 * parola sayılıyordu (9 Aralık 2026, "Sms Şifresi"): kutuda hesap listesi açılıyor, gönderilen SMS kodu parola diye
 * kaydetmeye öneriliyor, çok adımlı girişte hesabın parolası SMS kutusuna yazılabiliyordu. Böyle kutu ancak tarayıcı
 * ipucuyla doğrulama kodu kutusudur (oneTimeCodeScore); değilse eklenti orada bir şey göstermez.
 */
export function isPasswordField(input: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): boolean {
  if (input.type !== 'password' && !TEXT_TYPES.has(input.type)) return false;
  const autocomplete = autocompleteOf(input);
  if (autocomplete.includes('one-time-code') || autocomplete.some(isCardHint)) return false;
  const tokens = fieldWords(input);
  if (keywords.notPassword.test(tokens)) return false;
  if (input.type === 'password') return true;
  if (autocomplete.includes('current-password') || autocomplete.includes('new-password')) return true;
  if (autocomplete.includes('username') || autocomplete.includes('email') || input.type === 'email') return false;
  // Metin kutusu sözcükten ancak adı ya da kısa yazısıyla parola olur: cümle içindeki "şifre" ("E-postanı gir, şifre
  // sıfırlama bağlantısı gönderelim") kutuyu parola yapmaz
  return isMasked(input) || keywords.password.test(passwordTextWords(input));
}

/**
 * Doğrulama kodu kutusu olma derecesi: 3 tarayıcı ipucu (one-time-code), 2 doğrulama kodu sözcükleri, 1 rakam bekleyen
 * "kod" kutusu (kullanıcı adı sözcüğü olmayan: "Müşteri kodu" kullanıcı adıdır), 0 değil. İndirim, posta, ülke
 * kodu gibi kutular sayılmaz.
 */
export function oneTimeCodeScore(input: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): number {
  if (!TEXT_TYPES.has(input.type) && input.type !== 'password') return 0;
  const autocomplete = autocompleteOf(input);
  if (autocomplete.includes('one-time-code')) return 3;
  // Parola kutusu ancak tarayıcı ipucuyla kod kutusu sayılır (tek haneli kutular ayrıca bulunur): SMS şifresi kutusunda
  // da simge çıkmaz (9 Aralık 2026)
  if (input.type === 'password' || autocomplete.some(isNotLoginHint)) return 0;
  const tokens = fieldWords(input);
  if (keywords.notOtp.test(tokens)) return 0;
  // İfadeler ("one-time code", "Doğrulama kodu", "security-code") birleşik metinde aranır
  const compact = tokens.join('');
  let score = 0;
  // Açık doğrulama kodu ifadesi giriş dışı sözcüğe yenilmez: "Telefonunuza gelen mesajdaki doğrulama kodu" (24 Aralık 2026
  // incelemesi); kart güvenlik kodu notOtp'dedir
  if (keywords.otp.test(tokens, compact) || keywords.otpPhrases.test(tokens, compact)) score = 2;
  else if (keywords.notLogin.test(tokens)) return 0;
  // "Kod" tek başına zayıf ipucu: indirim, posta, ülke kodu kutularında da geçer
  else if (expectsDigits(input) && keywords.code.test(tokens, compact) && !keywords.username.test(tokens, compact)) score = 1;
  // Resmin yanındaki "Güvenlik kodu" resimdeki karakterlerdir (captcha)
  return score > 0 && captchaNear(input) ? 0 : score;
}

function expectsDigits(input: HTMLInputElement): boolean {
  return (
    input.inputMode === 'numeric' ||
    input.type === 'tel' ||
    input.type === 'number' ||
    /\\d|\[0-9\]/.test(input.pattern) ||
    (input.maxLength >= 4 && input.maxLength <= 10)
  );
}

/** Sabit resim dosyası (logo, simge): adresi resim uzantısıyla biter. */
const STATIC_IMAGE = /\.(?:png|jpe?g|gif|svg|webp|avif|ico)(?:[?#]|$)/i;

/** Captcha'nın "başka resim" düğmesi: yazısı, başlığı, erişilebilirlik adı ya da sınıfı. */
const REFRESH = /yenile|refresh|reload/i;

/**
 * Kutunun yanında (üst öğesinde ya da onun üstünde) resimli doğrulama (captcha) var mı: tuval, adında captcha geçen resim
 * ya da sunucunun o an ürettiği resim (adresi resim dosyası değil: "/Captcha.ashx", "/guvenlik-resmi?t=…"). Üretilmiş resim
 * ancak kutunun (ya da kutuyu saran öğenin) hemen yanındaysa ya da yakında yenile düğmesi varsa sayılır: Next.js'in
 * "/_next/image?url=…" logosu ve Gravatar gibi uzantısız adresli resimler de vardır (24 Aralık 2026 incelemesi: 2FA
 * sayfasındaki kod kutusunda simge çıkmıyordu). Logo gibi sabit resim, satır içi resim (data:) ve iki adımlı doğrulamayı
 * kurarken gösterilen QR kodu sayılmaz: QR'ı okutan kullanıcı kodu kasadan doldurabilir.
 */
function captchaNear(input: HTMLInputElement): boolean {
  const adjacent = new Set<Element | null>();
  for (const node of [input, input.parentElement]) adjacent.add(node?.previousElementSibling ?? null).add(node?.nextElementSibling ?? null);
  let node = input.parentElement;
  for (let depth = 0; node && depth < 2; depth++, node = node.parentElement) {
    let generated = false;
    for (const media of Array.from(node.querySelectorAll('img, canvas'))) {
      if (media instanceof HTMLCanvasElement) return true;
      const src = media.getAttribute('src') ?? '';
      const named = `${src} ${media.id} ${media.getAttribute('class') ?? ''} ${media.getAttribute('alt') ?? ''}`;
      if (/captcha/i.test(named)) return true;
      if (/\bqr/i.test(named) || src === '' || src.startsWith('data:') || STATIC_IMAGE.test(src)) continue;
      // Yalnız resmi saran öğe de yanında sayılır ("<span><img></span>"); yazılı kutu değil (kullanıcının adı ve resmi)
      const wrapper = media.parentElement;
      if (adjacent.has(media) || (wrapper && adjacent.has(wrapper) && !wrapper.textContent?.trim())) return true;
      generated = true;
    }
    if (generated && hasRefreshControl(node)) return true;
  }
  return false;
}

function hasRefreshControl(container: Element): boolean {
  return Array.from(container.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="image"]')).some((control) =>
    REFRESH.test(
      [control.textContent, control.getAttribute('title'), control.getAttribute('aria-label'), control.getAttribute('class'), control.id]
        .filter(Boolean)
        .join(' '),
    ),
  );
}

/** Her hanesi ayrı kutu olan doğrulama kodu alanının bir kutusu olabilir mi (görünürlük ayrıca denetlenir). */
function isDigitBox(input: HTMLInputElement): boolean {
  return (TEXT_TYPES.has(input.type) || input.type === 'password') && input.maxLength === 1;
}

/**
 * Sayfanın arama diye işaretlediği kutu: arama rolü, arama bölgesinin içi (`role="search"`, `<search>`), klavyenin "Ara"
 * tuşu (`enterkeyhint`). Yazısında kullanıcı adı geçse de giriş alanı değildir.
 */
function markedAsSearch(input: HTMLInputElement): boolean {
  return (
    input.getAttribute('role')?.toLowerCase() === 'searchbox' ||
    input.getAttribute('enterkeyhint')?.toLowerCase() === 'search' ||
    input.closest('[role="search"], search') !== null
  );
}

/**
 * Kullanıcı adı olabilecek kutu: arama, bülten, e-posta alıcısı, tek kullanımlık kod ya da parola kutusu değil. Parola
 * sayılmayan SMS ve tek kullanımlık şifre, kart güvenlik kodu kutusu (notPassword) kullanıcı adı adayı da olmaz.
 */
export function isUsernameCandidate(input: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): boolean {
  if (!TEXT_TYPES.has(input.type) || isPasswordField(input, keywords) || markedAsSearch(input)) return false;
  if (oneTimeCodeScore(input, keywords) > 0 || isNotLoginField(input, keywords)) return false;
  const tokens = fieldWords(input);
  if (keywords.notPassword.test(tokens)) return false;
  const withClass = [...tokens, ...words(input.getAttribute('class'))];
  return (
    !keywords.search.test(withClass) &&
    !keywords.newsletter.test(withClass) &&
    !keywords.recipient.test(tokens) &&
    !keywords.oneTime.test(tokens)
  );
}

/**
 * Çok adımlı girişin ilk adımındaki kullanıcı adı kutusu (formda parola kutusu yokken): kullanıcı adı ipucu taşır
 * (tarayıcı ipucu, e-posta türü, kullanıcı adı sözcükleri) ya da giriş formundadır. Sohbet, yorum ve destek kutusuna
 * yazılıp gönderilen metin kullanıcı adı sayılmaz (inceleme bulgusu C8); öbeği bülten ya da mesaj, kart, adres kutulu
 * kutu da (alan içi simgedeki gibi; 23 Aralık 2026, gerçek sitelerde tarama: yorum formunun e-postası yakalanıyordu).
 */
export function isUsernameStep(
  input: HTMLInputElement,
  keywords: KeywordMatcher = FIELD_KEYWORDS,
  visible: (element: HTMLElement) => boolean = isVisibleOnPage,
): boolean {
  if (!isUsernameCandidate(input, keywords)) return false;
  const form = input.form;
  const group = form ? groupOf(input, form) : formlessGroupOf(input);
  if (group) {
    const hints = groupHints(group, form, visible, keywords);
    if (hints.newsletter || hints.notLogin) return false;
  }
  return usernameScore(input, keywords) >= 2 || formHints(form, keywords).login;
}

function usernameScore(input: HTMLInputElement, keywords: KeywordMatcher): number {
  const autocomplete = autocompleteOf(input);
  let score = 0;
  if (autocomplete.includes('username') || autocomplete.includes('email')) score += 5;
  if (input.type === 'email') score += 3;
  if (keywords.username.test(fieldWords(input))) score += 2;
  return score;
}

/**
 * Formun giriş mi kayıt mı olduğuna dair ipuçları: kimliği, adı, sınıfı, adresi ve düğmelerinin yazısı. Giriş ve kayıt
 * ipuçları birleşik metinde aranır: "sign-up" ve "signUp" ikisi de "signup" olur.
 */
function formHints(form: HTMLFormElement | null, keywords: KeywordMatcher): { login: boolean; signup: boolean; newsletter: boolean } {
  if (!form) return { login: false, signup: false, newsletter: false };
  const buttons = Array.from(form.querySelectorAll<HTMLElement>('button, input[type="submit"]'), (button) =>
    button instanceof HTMLInputElement ? button.value : button.textContent,
  );
  const own = words(form.id, form.getAttribute('name'), form.getAttribute('class'), form.getAttribute('action'), form.getAttribute('aria-label'));
  const tokens = [...own, ...words(...buttons)];
  const compact = tokens.join('');
  return {
    login: keywords.loginHints.test(tokens, compact),
    signup: keywords.signupHints.test(tokens, compact),
    newsletter: keywords.newsletter.test(tokens, compact),
  };
}

/** Formu gönderen düğmeler (temizle, parolayı göster gibi type="button" düğmeler değil). */
const SUBMIT = 'button:not([type="button"]):not([type="reset"]), input[type="submit"], input[type="image"]';

/**
 * Betikle gönderen düğmeler: ASP.NET'in bağlantı düğmesi (`<a href="javascript:__doPostBack(…)">`), düğme rolündeki öğe,
 * type="button" kutusu. Yazısı olanlar sayılır: parolayı göster, temizle gibi simge düğmeleri yazısızdır.
 */
const SCRIPT_SUBMIT = 'a[href^="javascript:" i], [role="button"], input[type="button"]';

function hasText(control: Element): boolean {
  return Boolean((control instanceof HTMLInputElement ? control.value : control.textContent)?.trim());
}

/** Öbeğin gönder düğmeleri: formun düğmeleri ve yazılı betik düğmeleri. */
function submitControls(group: Element): Element[] {
  return [...Array.from(group.querySelectorAll(SUBMIT)), ...Array.from(group.querySelectorAll(SCRIPT_SUBMIT)).filter(hasText)];
}

/**
 * Kutunun formdaki öbeği: kutudan yukarı çıkarak gönder düğmesi (betikle gönderen yazılı düğmeler dahil) olan ilk
 * kapsayıcı, yoksa form. Sayfayı saran tek formda (ASP.NET) giriş kutusu, alttaki bülten ve iletişim kutuları ayrı
 * öbeklerdir (23 Aralık 2026 incelemesi: düğmesi `__doPostBack` bağlantısı olan girişte öbek bütün form oluyor, başka
 * yerdeki yorum kutusu ilk adımı gizliyordu).
 */
function groupOf(input: HTMLInputElement, form: HTMLFormElement): Element {
  for (let node = input.parentElement; node && node !== form; node = node.parentElement) {
    if (hasSubmit(node)) return node;
  }
  return form;
}

function hasSubmit(node: Element): boolean {
  return node.querySelector(SUBMIT) !== null || Array.from(node.querySelectorAll(SCRIPT_SUBMIT)).some(hasText);
}

/** Formsuz kutunun öbeği en çok bu kadar üst öğe yukarıdadır: sayfanın bütününe çıkılmaz. */
const FORMLESS_GROUP_DEPTH = 6;

/**
 * Formsuz kutunun öbeği: kutudan yukarı çıkarak gönder düğmesi olan ilk kapsayıcı (en çok altı üst öğe, gövdeye kadar);
 * yoksa undefined. Formsuz giriş sayfasının "Giriş Yap" düğmesi kutuyu giriş alanı yapar, bülten ve mesaj kutulu öbek
 * dışlar (23 Aralık 2026, gerçek sitelerde tarama: formsuz giriş sayfasının e-posta kutusu giriş olduğu kesin sayılmıyordu).
 */
function formlessGroupOf(input: HTMLInputElement): Element | undefined {
  let node = input.parentElement;
  for (let depth = 0; node && depth < FORMLESS_GROUP_DEPTH && node !== input.ownerDocument.body; depth++, node = node.parentElement) {
    if (hasSubmit(node)) return node;
  }
  return undefined;
}

/**
 * Öbek bülten mi (düğmeleri, kimliği ve sınıfı; öbek formun kendisiyse formun ipuçları) ve giriş formunda olmayan görünür
 * bir kutusu var mı: mesaj kutusu (textarea), kart, IBAN, açık adres (isNotLoginField).
 */
function groupHints(group: Element, form: HTMLFormElement | null, visible: (element: HTMLElement) => boolean, keywords: KeywordMatcher) {
  let newsletter: boolean;
  let login = false;
  let signup = false;
  if (group === form) newsletter = formHints(form, keywords).newsletter;
  else {
    const buttons = [...Array.from(group.querySelectorAll('button')), ...submitControls(group)].map((button) =>
      button instanceof HTMLInputElement ? button.value : button.textContent,
    );
    const tokens = [...words(group.id, group.getAttribute('class')), ...words(...buttons)];
    newsletter = keywords.newsletter.test(tokens);
    // Formsuz öbeğin giriş ve kayıt ipuçları (formlu kutuda formun ipuçları kullanılır)
    if (!form) {
      const compact = tokens.join('');
      login = keywords.loginHints.test(tokens, compact);
      signup = keywords.signupHints.test(tokens, compact);
    }
  }
  const notLogin = Array.from(group.querySelectorAll<Labelled>('input, select, textarea')).some(
    (element) =>
      (element instanceof HTMLTextAreaElement || isNotLoginField(element, keywords)) && !element.disabled && visible(element),
  );
  return { newsletter, notLogin, login, signup };
}

/** Kökteki bütün kutular, açık gölge köklerinin içindekiler dahil; sıra sayfadaki sırayla aynı. */
export function collectInputs(root: ParentNode): HTMLInputElement[] {
  const inputs: HTMLInputElement[] = [];
  const walk = (node: ParentNode) => {
    for (const element of Array.from(node.querySelectorAll('*'))) {
      if (element instanceof HTMLInputElement) inputs.push(element);
      if (element.shadowRoot) walk(element.shadowRoot);
    }
  };
  walk(root);
  return inputs;
}

export function formInputs(form: HTMLFormElement): HTMLInputElement[] {
  return Array.from(form.elements).filter((element): element is HTMLInputElement => element instanceof HTMLInputElement);
}

/**
 * Parola alanıyla birlikte doldurulacak kutular: formu varsa formunkiler, yoksa (1000Kitap gibi formsuz sayfalar)
 * parola alanından yukarı çıkarak kullanıcı adı adayı içeren ilk kutunun içindekiler. Böylece sayfanın başka
 * yerindeki bir e-posta kutusu seçilmez.
 */
function scopeOf(password: HTMLInputElement, usable: (input: HTMLInputElement) => boolean, keywords: KeywordMatcher): HTMLInputElement[] {
  if (password.form) return formInputs(password.form);
  let container = parentOf(password);
  for (let depth = 0; container && depth < 12; depth++, container = parentOf(container)) {
    const inputs = collectInputs(container);
    const index = inputs.indexOf(password);
    if (inputs.some((input, position) => position < index && usable(input) && isUsernameCandidate(input, keywords))) return inputs;
  }
  return [password];
}

function passwordScore(password: HTMLInputElement, group: HTMLInputElement[], keywords: KeywordMatcher): number {
  const autocomplete = autocompleteOf(password);
  const tokens = fieldWords(password);
  const hints = formHints(password.form, keywords);
  let score = 0;
  if (autocomplete.includes('current-password')) score += 3;
  if (autocomplete.includes('new-password')) score -= 2;
  if (keywords.currentPassword.test(tokens)) score += 2;
  if (keywords.newPassword.test(tokens)) score -= 2;
  // Birden çok parola alanı olan form kayıt ya da parola değiştirmedir; tek parolalı form öne geçer
  if (group.length > 1) score -= 1;
  if (group.indexOf(password) > 0) score -= 2;
  if (hints.login) score += 2;
  if (hints.signup) score -= 2;
  return score;
}

/** Mevcut parola alanı: autocomplete="current-password" ya da adında "current", "mevcut", "eski"... */
export function isCurrentPassword(password: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): boolean {
  return autocompleteOf(password).includes('current-password') || keywords.currentPassword.test(fieldWords(password));
}

/** Yeni parola alanı: autocomplete="new-password" ya da adında "new", "yeni", "tekrar", "confirm"... */
export function isNewPassword(password: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): boolean {
  if (isCurrentPassword(password, keywords)) return false;
  return autocompleteOf(password).includes('new-password') || keywords.newPassword.test(fieldWords(password));
}

/**
 * Hesap oluşturma ya da parola belirleme kutusu: yeni parola alanı (tek de olsa), giriş ipucu olmayan kayıt formundaki
 * kutu ya da parolası tekrarlanan kayıt formunun ilk kutusu (pairedSignup). Çok adımlı girişin parola adımında
 * kendiliğinden yazılmaz (secondStep.ts; inceleme bulgusu C6). Elle seçilen hesapta tek kutu yine doldurulur: girişini
 * yanlış işaretleyen siteler var.
 */
export function isSignupPassword(password: HTMLInputElement, options: FindOptions = {}): boolean {
  const keywords = options.keywords ?? FIELD_KEYWORDS;
  if (isNewPassword(password, keywords)) return true;
  // Formun kendi nitelikleri ve öbeğin gönder düğmeleri: type="button" "Sign up" giriş formunu kayıt yapmaz (submitHints)
  const hints = submitHints(password, keywords);
  if (hints.signup && !hints.login) return true;
  if (!password.form) return false;
  // Yalnız görünür parola kutuları: giriş formunun gizli "password_confirm" kutusu formu kayıt yapmaz
  const visible = options.isVisible ?? isVisibleOnPage;
  const group = formInputs(password.form).filter((input) => isPasswordField(input, keywords) && (input === password || visible(input)));
  return pairedSignup(password, group, keywords);
}

/**
 * İpucusuz kayıt formu: iki parola kutusu, ilki mevcut parola değil, ikincisi yeni parola ya da tekrarı ("Şifre tekrar"),
 * ilkinden önce kullanıcı adı olabilecek bir kutu (ad, e-posta) var. Böyle formda ilk kutu da yeni paroladır: hesap
 * listesi açılmaz. Kullanıcı adı kutusu olmayan "Şifre" ve "Yeni şifre" parola değiştirmedir. Görünmeyen parola kutusu
 * sayılmaz (23 Aralık 2026 incelemesi: giriş formundaki gizli "password_confirm" kutusu formu kayıt yapıyordu).
 */
function pairedSignup(password: HTMLInputElement, group: HTMLInputElement[], keywords: KeywordMatcher): boolean {
  if (group.length !== 2 || group[0] !== password || isCurrentPassword(password, keywords) || !isNewPassword(group[1], keywords)) return false;
  const form = password.form;
  if (!form) return false;
  const inputs = formInputs(form);
  return inputs.slice(0, inputs.indexOf(password)).some((input) => isUsernameCandidate(input, keywords));
}

/**
 * Doldurulacak parola alanı. Tek parolalı form, mevcut parola ipucu ve giriş formu öne geçer. Birden çok parola
 * alanı olan formda seçilen alan yeni parola alanıysa (kayıt formu) parola doldurulmaz.
 */
function pickPassword(passwords: HTMLInputElement[], keywords: KeywordMatcher): HTMLInputElement | undefined {
  let best: HTMLInputElement | undefined;
  let bestScore = -Infinity;
  let bestGroup: HTMLInputElement[] = [];
  for (const password of passwords) {
    const group = passwords.filter((other) => other.form === password.form);
    const score = passwordScore(password, group, keywords);
    if (score > bestScore) {
      best = password;
      bestScore = score;
      bestGroup = group;
    }
  }
  if (best && bestGroup.length > 1 && (isNewPassword(best, keywords) || pairedSignup(best, bestGroup, keywords))) return undefined;
  return best;
}

/** Parola alanından önceki en iyi kullanıcı adı adayı; puanlar eşitse parolaya en yakını. */
export function pickUsername(
  scope: HTMLInputElement[],
  password: HTMLInputElement,
  usable: (input: HTMLInputElement) => boolean,
  keywords: KeywordMatcher = FIELD_KEYWORDS,
) {
  const before = scope.slice(0, Math.max(scope.indexOf(password), 0));
  let best: HTMLInputElement | undefined;
  let bestScore = -Infinity;
  for (const input of before) {
    if (!isUsernameCandidate(input, keywords) || !usable(input)) continue;
    const score = usernameScore(input, keywords);
    if (score >= bestScore) {
      best = input;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Parola alanı olmayan sayfada (çok adımlı girişin ilk adımı) kullanıcı adı alanı: tarayıcı ipucu, e-posta türü
 * ve adı öne geçer; birkaç kutulu giriş formundaki alan, bülten ya da kayıt formundakinin önüne geçer. Kutu ya kendisi
 * kullanıcı adı ipucu taşır ya da giriş formundadır: sadece birkaç kutulu formda olmak yetmez (Gmail'in yazma
 * penceresinde "Kime" ve "Konu", iletişim formu). Öbeği bülten ya da giriş olmayan form (mesaj, kart, adres kutulu) olan
 * kutu ve "Yeni e-posta" kutusu seçilmez. confirmed: giriş olduğu kesin (tarayıcı ipucu ya da giriş formu); değilse simge
 * ancak sitede hesap varsa çıkar (LoginFields.unconfirmed).
 */
function pickStandaloneUsername(
  inputs: HTMLInputElement[],
  usable: (input: HTMLInputElement) => boolean,
  visible: (element: HTMLElement) => boolean,
  keywords: KeywordMatcher,
): { username: HTMLInputElement; confirmed: boolean } | undefined {
  // Formun ipuçları ve "birkaç kutulu mu" bilgisi form başına, öbeğinki öbek başına bir kez (aday başına bütün formu
  // süzmek kareseldi)
  const forms = new Map<HTMLFormElement, { hints: ReturnType<typeof formHints>; small: boolean }>();
  const formInfo = (form: HTMLFormElement) => {
    let info = forms.get(form);
    if (!info) {
      let textInputs = 0;
      for (const other of formInputs(form)) if (TEXT_TYPES.has(other.type) && usable(other) && ++textInputs > 2) break;
      info = { hints: formHints(form, keywords), small: textInputs <= 2 };
      forms.set(form, info);
    }
    return info;
  };
  const groups = new Map<Element, ReturnType<typeof groupHints>>();
  const groupInfo = (group: Element, form: HTMLFormElement | null) => {
    let info = groups.get(group);
    if (!info) {
      info = groupHints(group, form, visible, keywords);
      groups.set(group, info);
    }
    return info;
  };
  let best: HTMLInputElement | undefined;
  let bestScore = 1;
  let bestConfirmed = false;
  for (const input of inputs) {
    if (!isUsernameCandidate(input, keywords) || !usable(input)) continue;
    // "Yeni e-posta", "E-posta tekrar": ayarlardaki e-posta değiştirme ya da kayıt formu
    if (isNewValueBox(input, keywords)) continue;
    let score = usernameScore(input, keywords);
    let login = false;
    if (input.form) {
      const { hints, small } = formInfo(input.form);
      // Bülten ve giriş olmayan form (ödeme, adres, iletişim) kutunun öbeğinde aranır: sayfayı saran tek formun altındaki
      // bülten düğmesi giriş kutusunu dışlamasın
      const group = groupInfo(groupOf(input, input.form), input.form);
      if (group.newsletter || group.notLogin) continue;
      login = hints.login;
      if (score === 0 && !login) continue;
      if (small) score += 2;
      if (login) score += 2;
      if (hints.signup) score -= 2;
    } else {
      // Formsuz sayfa: öbeğin düğmeleri ve sınıfı giriş ya da bülten der
      const group = formlessGroupOf(input);
      if (group) {
        const info = groupInfo(group, null);
        if (info.newsletter || info.notLogin) continue;
        login = info.login;
        if (login) score += 2;
        if (info.signup) score -= 2;
      }
    }
    if (score > bestScore) {
      best = input;
      bestScore = score;
      bestConfirmed = login || autocompleteOf(input).includes('username');
    }
  }
  return best && { username: best, confirmed: bestConfirmed };
}

/**
 * Yeni değer ya da tekrar kutusu ("Yeni e-posta", "E-posta tekrar", "confirmEmail"): yeni ya da tekrar sözcüğü kutunun
 * kullanıcı adı sözcüğünü niteler, aynı yazıda hemen yanındadır (tek harfli parça atlanır: "e-posta"). Cümle içindeki
 * sözcük ("Tekrar hoş geldin! E-posta", "Verify your email") kutuyu tekrar kutusu yapmaz (23 Aralık 2026 incelemesi).
 */
function isNewValueBox(input: HTMLInputElement, keywords: KeywordMatcher): boolean {
  for (const text of [input.name, input.id, ...describedBy(input)]) {
    const tokens = words(text).filter((token) => token.length > 1);
    for (let index = 0; index < tokens.length; index++) {
      if (!keywords.newPassword.test([tokens[index]])) continue;
      const neighbours = [tokens[index - 1], tokens[index + 1]].filter((token): token is string => token !== undefined);
      if (neighbours.some((token) => keywords.username.test([token]))) return true;
    }
  }
  return false;
}

/**
 * Sayfadaki giriş alanları; hiçbiri yoksa null. Salt okunur kutu seçilmez (gösterimdir: çok adımlı girişte e-posta,
 * tarih seçici), tek istisna boş salt okunur parola kutusu: site tarayıcının otomatik doldurmasını engellemek için
 * kutuyu kilitli açar, kullanıcı odaklanınca kilidi kaldırır (Findeks). Kilidi açılmayan kutuya yazılmaz (fill.ts).
 */
export function findLogin(root: Document | ShadowRoot = document, options: FindOptions = {}): LoginFields | null {
  return loginIn(collectInputs(root), options);
}

/**
 * Verilen kutunun (listenin açıldığı ya da odaktaki kutu) giriş alanları: kutunun formundaki, formsuz sayfada kutunun
 * kapsayıcısındaki kutular arasından; giriş alanı yoksa null. Belgedeki en yüksek puanlı form değil (inceleme bulgusu
 * H14): sayfaya form ekleyebilen biri daha yüksek puan alan bir formla parolayı kendi formuna yazdırabilirdi.
 */
export function findLoginFor(anchor: HTMLInputElement, options: FindOptions = {}): LoginFields | null {
  const keywords = options.keywords ?? FIELD_KEYWORDS;
  // Arama, onay kutusu gibi kutunun giriş formu yoktur
  if (!mayBeFillable(anchor, keywords)) return null;
  if (anchor.form) return loginIn(formInputs(anchor.form), options);
  const visible = withVisibilityCache(options).isVisible;
  const usable = (input: HTMLInputElement) => !input.disabled && visible(input);
  // Formsuz sayfa: kutudan yukarı çıkarak, içinde başka bir giriş kutusu da olan ilk kapsayıcı (1000Kitap)
  let container = parentOf(anchor);
  for (let depth = 0; container && depth < 12; depth++, container = parentOf(container)) {
    const inputs = collectInputs(container);
    if (inputs.some((input) => input !== anchor && (isPasswordField(input, keywords) || isUsernameCandidate(input, keywords)) && usable(input))) {
      return loginIn(inputs, options);
    }
  }
  return loginIn([anchor], options);
}

function loginIn(inputs: HTMLInputElement[], options: FindOptions): LoginFields | null {
  const keywords = options.keywords ?? FIELD_KEYWORDS;
  const visible = withVisibilityCache(options).isVisible;
  const usable = (input: HTMLInputElement) => !input.disabled && !input.readOnly && visible(input);
  const lockedUntilFocus = (input: HTMLInputElement) => !input.disabled && input.readOnly && input.value === '' && visible(input);

  // Ucuz denetimler görünürlükten önce: görünürlük sadece parola olabilecek kutularda hesaplanır
  const password = pickPassword(
    inputs.filter((input) => isPasswordField(input, keywords) && (usable(input) || lockedUntilFocus(input))),
    keywords,
  );
  if (password) {
    const scope = scopeOf(password, usable, keywords);
    const hiddenPasswords =
      password.type === 'password'
        ? []
        : scope.filter((input) => input.type === 'password' && input !== password && !input.disabled && !visible(input));
    return { username: pickUsername(scope, password, usable, keywords), password, hiddenPasswords };
  }

  const found = pickStandaloneUsername(inputs, usable, visible, keywords);
  if (!found) return null;
  return { username: found.username, hiddenPasswords: [], ...(!found.confirmed && { unconfirmed: true as const }) };
}

/** Giriş alanlarının formu (parola kutusununki, yoksa kullanıcı adınınki); formsuz sayfada null. */
export function loginForm(fields: LoginFields | null | undefined): HTMLFormElement | null {
  return fields?.password?.form ?? fields?.username?.form ?? null;
}

/**
 * Formun gönderileceği kökenler: formun hedefi (action) ve gönder düğmelerinin hedefleri (formaction), formun
 * belgesinin kökeni dışındakiler (http ve https; tekrarsız). Sitenin karşılaştırması (kayıt edilebilir alan adı) arka
 * planda ve açılır pencerede yapılır: içerik betiğine Public Suffix List yüklenmez (inceleme bulgusu H14). Formsuz
 * kutunun hedefi yoktur: gönderimi sayfanın betiği yapar, o betik kutudakini zaten okuyabilir.
 */
export function formTargets(form: HTMLFormElement | null | undefined): string[] {
  if (!form) return [];
  const urls = [form.action];
  for (const element of Array.from(form.elements)) {
    const submit =
      (element instanceof HTMLButtonElement && element.type === 'submit') ||
      (element instanceof HTMLInputElement && (element.type === 'submit' || element.type === 'image'));
    // formaction yoksa düğmenin hedefi formunkidir
    if (submit && element.hasAttribute('formaction')) urls.push((element as HTMLButtonElement | HTMLInputElement).formAction);
  }
  const own = (form.ownerDocument.defaultView ?? window).location.origin;
  const targets = new Set<string>();
  for (const url of urls) {
    try {
      const parsed = new URL(url);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.origin !== own) targets.add(parsed.origin);
    } catch {
      // Çözülemeyen adres gönderilemez
    }
  }
  return [...targets];
}

/**
 * Formun hedeflerinin hepsi izin verilenlerden mi (doldurma isteğinin taşıdığı, arka planın ya da açılır pencerenin
 * kabul ettiği kökenler). Sayfa formu sonradan başka yere gönderecek şekilde değiştirdiyse değildir.
 */
export function targetsAllowed(form: HTMLFormElement | null | undefined, allowed: readonly string[] = []): boolean {
  return formTargets(form).every((target) => allowed.includes(target));
}

/**
 * Verilen kutunun doğrulama kodu alanı: kutu her hanesi ayrı kutu olan bir alandaysa o grup, kendisi kod kutusuysa
 * kendisi; değilse null (listenin açıldığı kutuya yazılır, belgedeki ilk kod alanına değil; inceleme bulgusu H14).
 */
export function findOneTimeCodeFor(anchor: HTMLInputElement, options: FindOptions = {}): HTMLInputElement[] | null {
  const visible = withVisibilityCache(options).isVisible;
  const usable = (input: HTMLInputElement) => !input.disabled && !input.readOnly && visible(input);
  if (!usable(anchor)) return null;
  const keywords = options.keywords ?? FIELD_KEYWORDS;
  if (isDigitBox(anchor)) {
    const group = digitGroups(collectInputs(anchor.ownerDocument), usable, keywords).find((candidate) => candidate.includes(anchor));
    if (group) return group;
  }
  const score = oneTimeCodeScore(anchor, keywords);
  return score > 0 && !inNotLoginForm(anchor, score, visible, keywords) ? [anchor] : null;
}

/**
 * Sözcüklerinden bulunan kod kutusu giriş olmayan bir formda mı (kart numarası, adres, mesaj kutusu olan öbek): ödeme
 * formundaki "Security code" kart güvenlik kodudur. Tarayıcı ipucu (one-time-code) olan kutuya bakılmaz.
 */
function inNotLoginForm(input: HTMLInputElement, score: number, visible: (element: HTMLElement) => boolean, keywords: KeywordMatcher): boolean {
  return score < 3 && input.form !== null && groupHints(groupOf(input, input.form), input.form, visible, keywords).notLogin;
}

/** Her hanesi ayrı kutu olan doğrulama kodu alanında en az ve en çok kutu sayısı. */
const DIGIT_BOXES = { min: 4, max: 8 };

/**
 * Tek haneli kutu dizisi (aynı kapsayıcıda art arda). Görünmeyen ya da kullanılamayan kutu atlanır, diziyi bölmez;
 * kullanılabilir başka bir kutu böler. Görünürlük sadece tek haneli kutularda ve açık bir dizinin ardındaki kutuda
 * sorulur: sayfanın bütün kutularında değil.
 */
function digitGroups(inputs: HTMLInputElement[], usable: (input: HTMLInputElement) => boolean, keywords: KeywordMatcher): HTMLInputElement[][] {
  const near = (a: HTMLInputElement, b: HTMLInputElement) =>
    a.parentElement === b.parentElement || (a.parentElement?.parentElement ?? null) === (b.parentElement?.parentElement ?? undefined);
  const groups: HTMLInputElement[][] = [];
  let group: HTMLInputElement[] = [];
  for (const input of inputs) {
    if (!isDigitBox(input)) {
      if (group.length > 0 && usable(input)) {
        groups.push(group);
        group = [];
      }
      continue;
    }
    if (!usable(input)) continue;
    if (group.length > 0 && !near(group[group.length - 1], input)) {
      groups.push(group);
      group = [];
    }
    group.push(input);
  }
  if (group.length > 0) groups.push(group);
  return groups.filter(
    (candidate) => candidate.length >= DIGIT_BOXES.min && candidate.length <= DIGIT_BOXES.max && codeLike(candidate, keywords),
  );
}

/**
 * Tek haneli kutu dizisi kod alanı gibi mi: bir kutusu rakam bekler (sayısal klavye, tel ya da sayı türü, rakam deseni) ya
 * da tarayıcı ipucu taşır; değilse kutuların ya da yakınındaki yazının sözcükleri kod der ("Enter the code", "OTP
 * character 1"). Rakam beklemeyen ve kod demeyen dizi (beş harflik kelime oyunu) kod alanı değildir.
 */
function codeLike(group: HTMLInputElement[], keywords: KeywordMatcher): boolean {
  const digits = (input: HTMLInputElement) =>
    input.inputMode === 'numeric' ||
    input.inputMode === 'decimal' ||
    input.type === 'tel' ||
    input.type === 'number' ||
    /\\d|\[0-9\]/.test(input.pattern) ||
    autocompleteOf(input).includes('one-time-code');
  if (group.some(digits)) return true;
  const saysCode = (tokens: readonly string[]) => {
    const compact = tokens.join('');
    return keywords.otp.test(tokens, compact) || keywords.otpPhrases.test(tokens, compact) || keywords.code.test(tokens, compact);
  };
  if (group.some((input) => saysCode(fieldWords(input)))) return true;
  const around = group[0].parentElement?.parentElement ?? group[0].parentElement;
  const text = around?.textContent ?? '';
  return text.length <= 500 && saysCode(words(text));
}

/**
 * Sayfadaki doğrulama kodu alanı: tek kutu ya da her hanesi ayrı kutu (sayfadaki sırayla). Her hanesi ayrı kutu
 * olan alan önce gelir: tarayıcı ipucu (one-time-code) çoğu zaman ilk hane kutusundadır, oraya bütün kod yazılmaz.
 */
export function findOneTimeCode(root: Document | ShadowRoot = document, options: FindOptions = {}): HTMLInputElement[] | null {
  const visible = withVisibilityCache(options).isVisible;
  const usable = (input: HTMLInputElement) => !input.disabled && !input.readOnly && visible(input);
  const keywords = options.keywords ?? FIELD_KEYWORDS;
  const inputs = collectInputs(root);
  const [group] = digitGroups(inputs, usable, keywords);
  if (group) return group;
  let best: HTMLInputElement | undefined;
  let bestScore = 0;
  for (const input of inputs) {
    // Görünürlük ve form sadece öncekinden iyi aday için sorulur
    const score = oneTimeCodeScore(input, keywords);
    if (score > bestScore && usable(input) && !inNotLoginForm(input, score, visible, keywords)) {
      best = input;
      bestScore = score;
    }
  }
  return best ? [best] : null;
}

/**
 * Alan içi simgenin kipi ve birlikte kendiliğinden açılma hakkını kullanan kutular. unconfirmed: giriş olduğu kesin
 * olmayan tek kullanıcı adı kutusu (e-posta ya da telefon; bülten, iletişim ya da sipariş formunda da olur): simge ve
 * liste ancak sitede hesap varsa (23 Aralık 2026).
 */
export interface InlineField {
  mode: 'giris' | 'kod';
  group: HTMLInputElement[];
  unconfirmed?: true;
}

/**
 * Odaklanılan kutuya simge konacak mı, hangi kipte (inline.ts): doğrulama kodu alanı (önce: 2FA sayfasındaki kod kutusu)
 * ya da giriş alanının seçilen kullanıcı adı veya parola kutusu. Doldurulabilecek bir kutu değilse sayfa hiç taranmaz;
 * iki arama görünürlük önbelleğini paylaşır (C1: büyük formda her odakta tarama).
 */
export function inlineFieldOf(input: HTMLInputElement, options: FindOptions = {}): InlineField | undefined {
  if (!mayBeFillable(input, options.keywords)) return undefined;
  const search = withVisibilityCache(options);
  const root = input.ownerDocument;
  const code = findOneTimeCode(root, search);
  if (code?.includes(input)) return { mode: 'kod', group: code };
  const fields = findLogin(root, search);
  if (input !== fields?.password && input !== fields?.username) return undefined;
  if (inSignupForm(fields, search)) return undefined;
  if (input === fields.password) return { mode: 'giris', group: [input] };
  return { mode: 'giris', group: [input], ...(fields.unconfirmed && { unconfirmed: true as const }) };
}

/**
 * Bulunan giriş alanları bir kayıt formunda mı: parolası seçilmeyen kullanıcı adının formunda görünür parola kutuları var
 * (yalnız yeni parolalar: findLogin onları seçmez) ya da form kayıt diyor, giriş demiyor ("Üye Ol", "create_account";
 * mevcut parola ve kullanıcı adı ipuçlu kutu hariç). Alan içi simge ve liste orada çıkmaz; açılır pencere yeni kaydı yine
 * bu alanlardan doldurur, elle seçilen hesap da doldurulur (23 Aralık 2026, gerçek sitelerde tarama: üyelik formlarının
 * telefon, e-posta ve parola kutularında hesap listesi açılıyordu).
 */
function inSignupForm(fields: LoginFields, options: FindOptions & { isVisible: (element: HTMLElement) => boolean }): boolean {
  const keywords = options.keywords ?? FIELD_KEYWORDS;
  if (fields.password) {
    const hints = submitHints(fields.password, keywords);
    return hints.signup && !hints.login && !isCurrentPassword(fields.password, keywords);
  }
  const username = fields.username;
  const form = username?.form;
  if (!username || !form) return false;
  if (formInputs(form).some((input) => isPasswordField(input, keywords) && !input.disabled && options.isVisible(input))) return true;
  // Kayıt diyen, giriş demeyen formun parolasız ilk adımı ("create_account", "Devam Et"); tarayıcı ipuçlu kutu hariç
  const hints = submitHints(username, keywords);
  return hints.signup && !hints.login && !autocompleteOf(username).includes('username');
}

/**
 * Kutunun formu kayıt mı giriş mi diyor: formun kendi nitelikleri (kimliği, adı, sınıfı, adresi) ve kutunun öbeğinin
 * gönder düğmeleri (groupOf; `__doPostBack` bağlantısı ve düğme rolündeki öğe dahil). Formdaki type="button" düğmeler
 * sayılmaz: giriş formunun "Hesap oluştur", "Sign up", "Google ile kaydol" düğmesi başka sayfaya götürür, formu
 * göndermez. Sayfayı saran tek formda (ASP.NET) başka öbeğin düğmesi de sayılmaz: alttaki bültenin "Kaydol" düğmesi
 * (23 Aralık 2026 incelemesi: giriş formlarında alan içi simge kayboluyordu). Öbeğin kendi gönder düğmesi yoksa giriş
 * ipucu formun asıl gönder düğmelerinden de okunur.
 */
function submitHints(input: HTMLInputElement, keywords: KeywordMatcher): { login: boolean; signup: boolean } {
  const form = input.form;
  if (!form) return { login: false, signup: false };
  const textOf = (button: Element) => (button instanceof HTMLInputElement ? button.value : button.textContent);
  const group = groupOf(input, form);
  const buttons = submitControls(group).map(textOf);
  const own = words(form.id, form.getAttribute('name'), form.getAttribute('class'), form.getAttribute('action'), form.getAttribute('aria-label'));
  const tokens = [...own, ...words(...buttons)];
  const compact = tokens.join('');
  // Öbeğin kendi gönder düğmesi yoksa (yalnız betik bağlantılarında durdu) formun asıl gönder düğmeleri giriş diyebilir:
  // parola kutusunun yanındaki "Şifremi unuttum", "Hesap oluştur" bağlantıları formun "Giriş" düğmesini dışarıda
  // bırakıyordu (24 Aralık 2026 incelemesi). Kendi düğmesi olan öbekte bakılmaz: sayfayı saran formda başlığın "Giriş Yap"
  // düğmesi "Üye Ol" öbeğini giriş yapmaz (25 Aralık 2026 incelemesi). Kayıt ipucu yalnız öbekten: alttaki bültenin
  // "Kaydol" düğmesi giriş öbeğini kayıt yapmaz
  const submits = group.querySelector(SUBMIT) ? [] : words(...Array.from(form.querySelectorAll(SUBMIT), textOf));
  const login = keywords.loginHints.test(tokens, compact) || (submits.length > 0 && keywords.loginHints.test(submits, submits.join('')));
  return { login, signup: keywords.signupHints.test(tokens, compact) };
}

/**
 * Kutu doldurulabilecek bir alan olabilir mi: parola, kullanıcı adı adayı, doğrulama kodu kutusu ya da kodun bir hanesi.
 * Değilse sayfayı taramaya gerek yoktur: findLogin ve findOneTimeCode ancak bunlardan birini seçer. Odaklanılan her
 * kutuda sayfayı taramak büyük formda pahalıdır (arama kutusu, onay kutusu, not tablosundaki ızgara).
 */
export function mayBeFillable(input: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): boolean {
  return isPasswordField(input, keywords) || isUsernameCandidate(input, keywords) || isDigitBox(input) || oneTimeCodeScore(input, keywords) > 0;
}
