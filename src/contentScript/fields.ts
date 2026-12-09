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

function autocompleteOf(input: HTMLInputElement): string[] {
  return (input.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
}

/** Alanı tarif eden metinler: adı, kimliği, yer tutucusu, erişilebilirlik adı ve bağlı etiketleri. */
function fieldWords(input: HTMLInputElement): readonly string[] {
  const labels = Array.from(input.labels ?? [], (label) => label.textContent);
  return words(input.name, input.id, input.getAttribute('placeholder'), input.getAttribute('aria-label'), input.title, ...labels);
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
  if (autocomplete.includes('one-time-code')) return false;
  const tokens = fieldWords(input);
  if (keywords.notPassword.test(tokens)) return false;
  if (input.type === 'password') return true;
  if (autocomplete.includes('current-password') || autocomplete.includes('new-password')) return true;
  if (autocomplete.includes('username') || autocomplete.includes('email') || input.type === 'email') return false;
  return isMasked(input) || keywords.password.test(tokens);
}

/**
 * Doğrulama kodu kutusu olma derecesi: 3 tarayıcı ipucu (one-time-code), 2 doğrulama kodu sözcükleri, 1 rakam bekleyen
 * "kod" kutusu (kullanıcı adı sözcüğü olmayan: "Müşteri kodu" kullanıcı adıdır), 0 değil. İndirim, posta, ülke
 * kodu gibi kutular sayılmaz.
 */
export function oneTimeCodeScore(input: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): number {
  if (!TEXT_TYPES.has(input.type) && input.type !== 'password') return 0;
  if (autocompleteOf(input).includes('one-time-code')) return 3;
  // Parola kutusu ancak tarayıcı ipucuyla kod kutusu sayılır (tek haneli kutular ayrıca bulunur): SMS şifresi kutusunda
  // da simge çıkmaz (9 Aralık 2026)
  if (input.type === 'password') return 0;
  const tokens = fieldWords(input);
  if (keywords.notOtp.test(tokens)) return 0;
  // İfadeler ("one-time code", "Doğrulama kodu", "security-code") birleşik metinde aranır
  const compact = tokens.join('');
  if (keywords.otp.test(tokens, compact) || keywords.otpPhrases.test(tokens, compact)) return 2;
  // "Kod" tek başına zayıf ipucu: indirim, posta, ülke kodu kutularında da geçer
  const digits =
    input.inputMode === 'numeric' ||
    input.type === 'tel' ||
    input.type === 'number' ||
    /\\d|\[0-9\]/.test(input.pattern) ||
    (input.maxLength >= 4 && input.maxLength <= 10);
  return digits && keywords.code.test(tokens, compact) && !keywords.username.test(tokens, compact) ? 1 : 0;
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
  if (oneTimeCodeScore(input, keywords) > 0) return false;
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
 * yazılıp gönderilen metin kullanıcı adı sayılmaz (inceleme bulgusu C8).
 */
export function isUsernameStep(input: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): boolean {
  return isUsernameCandidate(input, keywords) && (usernameScore(input, keywords) >= 2 || formHints(input.form, keywords).login);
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
 * Hesap oluşturma ya da parola belirleme kutusu: yeni parola alanı (tek de olsa) ya da giriş ipucu olmayan kayıt
 * formundaki kutu. Çok adımlı girişin parola adımında kendiliğinden yazılmaz (secondStep.ts; inceleme bulgusu C6). Elle
 * seçilen hesapta tek kutu yine doldurulur: girişini yanlış işaretleyen siteler var.
 */
export function isSignupPassword(password: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): boolean {
  if (isNewPassword(password, keywords)) return true;
  const hints = formHints(password.form, keywords);
  return hints.signup && !hints.login;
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
  if (best && bestGroup.length > 1 && isNewPassword(best, keywords)) return undefined;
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
 * penceresinde "Kime" ve "Konu", iletişim formu).
 */
function pickStandaloneUsername(inputs: HTMLInputElement[], usable: (input: HTMLInputElement) => boolean, keywords: KeywordMatcher) {
  // Formun ipuçları ve "birkaç kutulu mu" bilgisi form başına bir kez (aday başına bütün formu süzmek kareseldi)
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
  let best: HTMLInputElement | undefined;
  let bestScore = 1;
  for (const input of inputs) {
    if (!isUsernameCandidate(input, keywords) || !usable(input)) continue;
    let score = usernameScore(input, keywords);
    if (input.form) {
      const { hints, small } = formInfo(input.form);
      if (hints.newsletter) continue;
      if (score === 0 && !hints.login) continue;
      if (small) score += 2;
      if (hints.login) score += 2;
      if (hints.signup) score -= 2;
    }
    if (score > bestScore) {
      best = input;
      bestScore = score;
    }
  }
  return best;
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

  const username = pickStandaloneUsername(inputs, usable, keywords);
  return username ? { username, hiddenPasswords: [] } : null;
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
  if (isDigitBox(anchor)) {
    const group = digitGroups(collectInputs(anchor.ownerDocument), usable).find((candidate) => candidate.includes(anchor));
    if (group) return group;
  }
  return oneTimeCodeScore(anchor, options.keywords) > 0 ? [anchor] : null;
}

/** Her hanesi ayrı kutu olan doğrulama kodu alanında en az ve en çok kutu sayısı. */
const DIGIT_BOXES = { min: 4, max: 8 };

/**
 * Tek haneli kutu dizisi (aynı kapsayıcıda art arda). Görünmeyen ya da kullanılamayan kutu atlanır, diziyi bölmez;
 * kullanılabilir başka bir kutu böler. Görünürlük sadece tek haneli kutularda ve açık bir dizinin ardındaki kutuda
 * sorulur: sayfanın bütün kutularında değil.
 */
function digitGroups(inputs: HTMLInputElement[], usable: (input: HTMLInputElement) => boolean): HTMLInputElement[][] {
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
  return groups.filter((candidate) => candidate.length >= DIGIT_BOXES.min && candidate.length <= DIGIT_BOXES.max);
}

/**
 * Sayfadaki doğrulama kodu alanı: tek kutu ya da her hanesi ayrı kutu (sayfadaki sırayla). Her hanesi ayrı kutu
 * olan alan önce gelir: tarayıcı ipucu (one-time-code) çoğu zaman ilk hane kutusundadır, oraya bütün kod yazılmaz.
 */
export function findOneTimeCode(root: Document | ShadowRoot = document, options: FindOptions = {}): HTMLInputElement[] | null {
  const visible = withVisibilityCache(options).isVisible;
  const usable = (input: HTMLInputElement) => !input.disabled && !input.readOnly && visible(input);
  const inputs = collectInputs(root);
  const [group] = digitGroups(inputs, usable);
  if (group) return group;
  let best: HTMLInputElement | undefined;
  let bestScore = 0;
  for (const input of inputs) {
    // Görünürlük sadece öncekinden iyi aday için sorulur
    const score = oneTimeCodeScore(input, options.keywords);
    if (score > bestScore && usable(input)) {
      best = input;
      bestScore = score;
    }
  }
  return best ? [best] : null;
}

/**
 * Kutu doldurulabilecek bir alan olabilir mi: parola, kullanıcı adı adayı, doğrulama kodu kutusu ya da kodun bir hanesi.
 * Değilse sayfayı taramaya gerek yoktur: findLogin ve findOneTimeCode ancak bunlardan birini seçer. Odaklanılan her
 * kutuda sayfayı taramak büyük formda pahalıdır (arama kutusu, onay kutusu, not tablosundaki ızgara).
 */
export function mayBeFillable(input: HTMLInputElement, keywords: KeywordMatcher = FIELD_KEYWORDS): boolean {
  return isPasswordField(input, keywords) || isUsernameCandidate(input, keywords) || isDigitBox(input) || oneTimeCodeScore(input, keywords) > 0;
}
