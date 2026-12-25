import type { CapturedLogin } from '../background/capture';
import {
  collectInputs,
  formInputs,
  isCurrentPassword,
  isNewPassword,
  isPasswordField,
  isUsernameCandidate,
  isUsernameStep,
  pickUsername,
  words,
  type FindOptions,
} from './fields';
import { filledByExtension } from './filled';
import { FIELD_KEYWORDS } from './keywords';
import { siteNameOf } from './messages';
import { isVisible as isVisibleOnPage, parentOf } from './visibility';

export interface CaptureOptions {
  pageId: string;
  send(capture: CapturedLogin): void;
  findOptions?: FindOptions;
  /** Olay kullanıcıdan mı; testlerde happy-dom'un olayları güvenilir sayılmadığı için değiştirilir. */
  isTrusted?(event: Event): boolean;
}

type Captured = Omit<CapturedLogin, 'pageId' | 'siteName'>;

/**
 * Kullanıcının yazdığı giriş bilgisini gönderimde yakalar: form gönderimi, giriş düğmesine tıklama ya da Enter.
 * Sadece kullanıcının kendi yazdığı (ya da yapıştırdığı) ve o andan beri değişmemiş parola sayılır: eklentinin
 * doldurduğu, sayfanın betikle yazdığı ya da sonradan değiştirdiği parola yakalanmaz. Var olan kaydı seçen değer
 * (kullanıcı adı; parola değiştirmede mevcut parola) kullanıcının yazdığı ya da eklentinin doldurduğu değilse yakalama
 * güvenilir sayılmaz (trusted yok): öneri o zaman "Güncelle" demez, sayfanın betikle yazdığı kullanıcı adı kasadaki bir
 * kaydın parolasını ezdiremez (inceleme bulgusu H16). Yakalanan bilgi arka plana gider, sayfada tutulmaz.
 */
export function createCapture(options: CaptureOptions) {
  const trusted = options.isTrusted ?? ((event: Event) => event.isTrusted);
  const visible = options.findOptions?.isVisible ?? isVisibleOnPage;
  const keywords = options.findOptions?.keywords ?? FIELD_KEYWORDS;
  const usable = (input: HTMLInputElement) => !input.disabled && visible(input);
  /** Kullanıcının bu kutuya en son yazdığı değer. */
  const typed = new WeakMap<HTMLInputElement, string>();
  let lastSent = '';

  const isTyped = (input: HTMLInputElement) => input.value !== '' && typed.get(input) === input.value;
  /** Değer kullanıcının ya da eklentinin: sayfanın betikle yazdığı ya da sonradan değiştirdiği değil. */
  const isOwn = (input: HTMLInputElement | undefined) => Boolean(input && (isTyped(input) || filledByExtension(input)));
  const trust = (input: HTMLInputElement | undefined): { trusted?: true } => (isOwn(input) ? { trusted: true } : {});

  function classify(scope: HTMLInputElement[]): Captured | undefined {
    const passwords = scope.filter((input) => usable(input) && isPasswordField(input, keywords) && input.value);
    if (passwords.length === 0) {
      // Çok adımlı girişin ilk adımı: sadece kullanıcı adı, kullanıcının yazdığı ya da eklentinin doldurduğu (parola adımında
      // var olan kaydı o seçer). Kutu kullanıcı adına benzemeli: sohbete, yoruma ya da destek formuna yazılıp gönderilen
      // metin kullanıcı adı diye arka plana gitmez
      const username = scope.find((input) => isOwn(input) && isUsernameStep(input, keywords, visible) && usable(input));
      return username && { kind: 'kullanici-adi', username: username.value.trim() };
    }
    if (!passwords.some(isTyped)) return undefined;
    const usernameInput = pickUsername(scope, passwords[0], usable, keywords);
    const username = usernameInput?.value.trim() || undefined;
    if (passwords.length === 1) return { kind: 'giris', username, password: passwords[0].value, ...trust(usernameInput) };

    // Birden çok parola alanı: kayıt (yeni parola + tekrarı) ya da parola değiştirme (mevcut + yeni + tekrarı)
    const current =
      passwords.find((input) => isCurrentPassword(input, keywords)) ??
      (passwords.every((input) => isNewPassword(input, keywords)) || (passwords.length === 2 && passwords[0].value === passwords[1].value)
        ? undefined
        : passwords[0]);
    const fresh = passwords.filter((input) => input !== current);
    // Yeni parola ile tekrarı tutmuyorsa form hatalı gönderilmiştir
    if (fresh.length >= 2 && fresh[0].value !== fresh[1].value) return undefined;
    if (!current) return { kind: 'kayit', username, password: fresh[0].value, ...trust(usernameInput) };
    // Parola değiştirmede kaydı mevcut parola seçer (formda kullanıcı adı çoğu zaman yok ya da sitenin yazdığı)
    return { kind: 'degistir', username, currentPassword: current.value, password: fresh[0].value, ...trust(current) };
  }

  function captureFrom(scope: HTMLInputElement[]): void {
    const captured = classify(scope);
    if (!captured) return;
    // Aynı gönderim (düğmeye tıklama ve ardından form gönderimi) bir kez iletilir
    const key = JSON.stringify(captured);
    if (key === lastSent) return;
    lastSent = key;
    options.send({ ...captured, pageId: options.pageId, siteName: siteNameOf(document) });
  }

  /** Formsuz sayfada (1000Kitap gibi) düğmenin ya da kutunun kapsayıcısı: giriş kutularını içeren ilk üst öğe. */
  function scopeAround(element: Element): HTMLInputElement[] {
    let container = parentOf(element);
    for (let depth = 0; container && depth < 10; depth++, container = parentOf(container)) {
      const inputs = collectInputs(container);
      if (inputs.some((input) => usable(input) && (isPasswordField(input, keywords) || isUsernameCandidate(input, keywords)))) return inputs;
    }
    return [];
  }

  function onInput(event: Event): void {
    const target = event.composedPath()[0];
    if (!(target instanceof HTMLInputElement)) return;
    if (trusted(event)) typed.set(target, target.value);
    else typed.delete(target);
  }

  function onSubmit(event: Event): void {
    const form = event.composedPath()[0];
    if (form instanceof HTMLFormElement) captureFrom(formInputs(form));
  }

  function onClick(event: MouseEvent): void {
    if (!trusted(event)) return;
    const button = event
      .composedPath()
      .find(
        (node): node is HTMLElement =>
          node instanceof HTMLButtonElement ||
          (node instanceof HTMLInputElement && ['submit', 'button', 'image'].includes(node.type)) ||
          (node instanceof HTMLElement && node.getAttribute('role') === 'button'),
      );
    if (!button) return;
    const form = (button as HTMLButtonElement).form ?? null;
    const submits = (button instanceof HTMLButtonElement || button instanceof HTMLInputElement) && button.type === 'submit';
    // Formdaki gönder düğmesi form gönderimini zaten tetikler. Gölge DOM'daki formun gönderim olayı gölge sınırını
    // geçmez (document'a ulaşmaz): orada düğmeden yakalanır. Diğer düğmeler yazısından tanınır.
    const inShadow = button.getRootNode() instanceof ShadowRoot;
    if (form && submits && inShadow) {
      captureFrom(formInputs(form));
      return;
    }
    if (form && submits) return;
    // Form dışındaki düğme yazısından tanınır: giriş, kayıt ya da kaydetme (keywords/ › submit)
    const label = button instanceof HTMLInputElement ? button.value : (button.textContent ?? '');
    if (!keywords.submit.test(words(label, button.getAttribute('aria-label')))) return;
    captureFrom(form ? formInputs(form) : scopeAround(button));
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || !trusted(event)) return;
    const target = event.composedPath()[0];
    if (!(target instanceof HTMLInputElement)) return;
    // Formdaki Enter form gönderimini tetikler; formsuz sayfada kapsayıcıdan yakalanır
    if (target.form) captureFrom(formInputs(target.form));
    else captureFrom(scopeAround(target));
  }

  const listeners: Array<[string, (event: never) => void]> = [
    ['input', onInput],
    ['submit', onSubmit],
    ['click', onClick],
    ['keydown', onKeyDown],
  ];

  return {
    start(): void {
      for (const [type, listener] of listeners) document.addEventListener(type, listener as EventListener, true);
    },
    stop(): void {
      for (const [type, listener] of listeners) document.removeEventListener(type, listener as EventListener, true);
    },
  };
}
