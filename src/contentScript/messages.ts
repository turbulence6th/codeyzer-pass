import { isTargetList, MAX_FORM_TARGETS } from '../background/formTargets';
import { fillLogin, fillOneTimeCode } from './fill';
import {
  findLogin,
  findLoginFor,
  findOneTimeCode,
  findOneTimeCodeFor,
  formTargets,
  loginForm,
  targetsAllowed,
  type FindOptions,
  type LoginFields,
} from './fields';

/** Açılır pencereden ve arka plandan içerik betiğine giden istekler. */
export type PageRequest =
  | { type: 'GET_TAB_INFO' }
  /**
   * Arka planın doğrulaması: istek hâlâ aynı belgeye mi gidiyor, belge hangi adreste. Form taranmaz, formdaki değerler
   * dönmez (inceleme bulgusu C11: önceden alan içi listenin her isteği GET_TAB_INFO'yla sayfayı iki kez tarıyor, yazılı
   * parolayı da arka plana taşıyordu).
   */
  | { type: 'GET_PAGE_ID' }
  /**
   * pageId: bilgisi alınan sayfanın kimliği; o sayfa artık sekmede değilse doldurma reddedilir. secondStep: çok adımlı
   * girişin parola adımı (secondStep.ts): sadece boş parola kutusu yazılır, dolu kullanıcı adı kutusuna dokunulmaz.
   * targets: formun başka kökenlere giden hedeflerinden kabul edilenler (formTargets; aynı sitedekiler ya da kullanıcının
   * onayladığı başka site). Doldurulacak formun hedeflerinden biri bunlarda yoksa (sayfa formu bu arada değiştirdi)
   * yazılmaz: sayfa-degisti (inceleme bulgusu H14).
   */
  | { type: 'FILL_LOGIN_FORM'; pageId: string; username: string; password: string; secondStep?: boolean; targets?: string[] }
  /** Doğrulama kodu alanına o anki kod (anahtar değil). targets verilirse giriş formundaki gibi denetlenir. */
  | { type: 'FILL_ONE_TIME_CODE'; pageId: string; code: string; targets?: string[] };

/** Yeni kayıt formu bunlarla dolar. Site adı yoksa açılır pencere alan adını kullanır. */
export interface PageInfo {
  success: true;
  /** Bu sayfaya (bu belgeye) özgü rastgele kimlik: başka sayfaya geçilince içerik betiği yenisini üretir. */
  pageId: string;
  url: string;
  siteName?: string;
  /** Giriş formuna o an yazılmış değerler. */
  username?: string;
  password?: string;
  /** Sayfada doğrulama kodu alanı var (iki adımlı doğrulamanın ikinci adımı). */
  oneTimeCode?: boolean;
  /**
   * Sayfadaki giriş formu: parola alanı görünüyor ya da sadece kullanıcı adı (çok adımlı girişin ilk adımı). Açılır
   * pencere form bir alt çerçevedeyse onu bununla bulur; kaydetme önerisi giriş başarısız mı buna bakar.
   */
  login?: 'parola' | 'kullanici-adi';
  /** Giriş formunun başka kökenlere giden hedefleri (formTargets): açılır pencere başka siteye gidiyorsa sorar (H14). */
  targets?: string[];
}

/** GET_PAGE_ID'nin cevabı. */
export interface PageIdentity {
  success: true;
  pageId: string;
  url: string;
  /**
   * Listenin açıldığı (ya da odaktaki) kutunun formunun başka kökenlere giden hedefleri: arka plan başka siteye
   * gidiyorsa listede uyarır, onaysız doldurmaz (H14). Kutunun formuna bakılır, sayfa taranmaz.
   */
  targets?: string[];
}

export type FillFailure = 'sayfa-degisti' | 'form-yok';
/** usernameOnly: sayfada parola kutusu yoktu, sadece kullanıcı adı yazıldı (çok adımlı girişin ilk adımı). */
export type FillReply = { success: true; usernameOnly?: true } | { success: false; reason: FillFailure };

/** Mesaja eklenecek hedefler: yoksa alan hiç yazılmaz. */
const withTargets = (targets: string[]) => (targets.length > 0 ? { targets: targets.slice(0, MAX_FORM_TARGETS) } : {});

export function isPageRequest(value: unknown): value is PageRequest {
  const request = value as Partial<Record<string, unknown>> | null;
  if (request?.type === 'GET_TAB_INFO' || request?.type === 'GET_PAGE_ID') return true;
  if (request?.targets !== undefined && !isTargetList(request.targets)) return false;
  if (request?.type === 'FILL_ONE_TIME_CODE') {
    return typeof request.pageId === 'string' && typeof request.code === 'string' && /^\d{6,8}$/.test(request.code);
  }
  return (
    request?.type === 'FILL_LOGIN_FORM' &&
    typeof request.pageId === 'string' &&
    typeof request.username === 'string' &&
    typeof request.password === 'string' &&
    (request.secondStep === undefined || typeof request.secondStep === 'boolean')
  );
}

/** og:site_name ya da application-name; uzun pazarlama başlıkları site adı sayılmaz. */
export function siteNameOf(document: Document): string | undefined {
  for (const selector of ['meta[property="og:site_name"]', 'meta[name="application-name"]']) {
    const content = document.querySelector(selector)?.getAttribute('content')?.trim();
    if (content && content.length < 40) return content;
  }
  return undefined;
}

/** Her sayfa (belge) için yeni kimlik. randomUUID sadece https sayfalarında var; getRandomValues her yerde. */
export function newPageId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export interface PageHandlerOptions extends FindOptions {
  onFilled?(): void;
  /**
   * Doldurmanın kutusu: listenin açıldığı ya da odaktaki kutu (inline.ts › anchor). Doldurma onun formuna gider; kutu
   * giriş alanı değilse (arama kutusu) ya da yoksa belgedeki giriş formuna (inceleme bulgusu H14).
   */
  anchor?(): HTMLInputElement | undefined;
}

/**
 * Açılır pencerenin isteklerini karşılar. Açılır pencere hesapları sayfanın bilgisini aldığı andaki adrese göre
 * gösterir; doldurma isteği o sayfanın kimliğini taşır. Arada sekme başka bir sayfaya geçtiyse yeni sayfanın
 * betiği kimliği tanımaz ve parolayı yazmaz. Doldurma cevabı yazma bitince gelir (fill.ts sayfanın odağa tepkisini bekler).
 * Doldurma listenin açıldığı ya da odaktaki kutunun formuna gider, belgedeki en yüksek puanlı forma değil; formun
 * hedefi kabul edilenlerden değilse yazılmaz (H14).
 */
export function createPageHandler(pageId: string, options: PageHandlerOptions = {}) {
  /** Doldurulacak giriş alanları: kutunun formu, yoksa belgedeki giriş formu. */
  function loginFields(): LoginFields | null {
    const anchor = options.anchor?.();
    return (anchor && findLoginFor(anchor, options)) || findLogin(document, options);
  }

  async function fill(message: Exclude<PageRequest, { type: 'GET_TAB_INFO' | 'GET_PAGE_ID' }>): Promise<FillReply> {
    if (message.pageId !== pageId) return { success: false, reason: 'sayfa-degisti' };
    if (message.type === 'FILL_ONE_TIME_CODE') {
      const anchor = options.anchor?.();
      const inputs = (anchor && findOneTimeCodeFor(anchor, options)) || findOneTimeCode(document, options);
      if (inputs && message.targets && !targetsAllowed(inputs[0].form, message.targets)) return { success: false, reason: 'sayfa-degisti' };
      if (!inputs || !(await fillOneTimeCode(inputs, message.code))) return { success: false, reason: 'form-yok' };
      options.onFilled?.();
      return { success: true };
    }
    // İkinci adım parola kutusunu bekleyen betiğin bulduğu kutuya yazar (secondStep.ts: belgedeki giriş formu)
    const fields = message.secondStep ? findLogin(document, options) : loginFields();
    // İkinci adımda sadece boş parola kutusu: kullanıcı bu arada kendisi yazdıysa ya da kutu yoksa yazılmaz
    if (message.secondStep && (!fields?.password || fields.password.value)) return { success: false, reason: 'form-yok' };
    if (fields && !targetsAllowed(loginForm(fields), message.targets)) return { success: false, reason: 'sayfa-degisti' };
    if (!fields || !(await fillLogin(fields, message.username, message.password, { keepUsername: message.secondStep }))) {
      return { success: false, reason: 'form-yok' };
    }
    options.onFilled?.();
    return fields.password ? { success: true } : { success: true, usernameOnly: true };
  }

  return (message: unknown): PageInfo | PageIdentity | Promise<FillReply> | undefined => {
    if (!isPageRequest(message)) return undefined;
    if (message.type === 'GET_PAGE_ID') {
      return { success: true, pageId, url: location.href, ...withTargets(formTargets(options.anchor?.()?.form)) };
    }
    if (message.type === 'GET_TAB_INFO') {
      const fields = loginFields();
      return {
        success: true,
        pageId,
        url: location.href,
        siteName: siteNameOf(document),
        username: fields?.username?.value || undefined,
        password: fields?.password?.value || undefined,
        ...(findOneTimeCode(document, options) && { oneTimeCode: true }),
        ...(fields && { login: fields.password ? 'parola' : 'kullanici-adi' }),
        ...withTargets(formTargets(loginForm(fields))),
      };
    }
    return fill(message);
  };
}
