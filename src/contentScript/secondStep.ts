import type { FrameRect } from '../background/frames';
import { findLogin, formTargets, isSignupPassword, type FindOptions } from './fields';

// Çok adımlı girişin parola adımı (Trendyol, Google, Microsoft, Apple, Amazon): kullanıcı listeden ya da açılır
// pencereden bir hesap seçtiğinde sayfada sadece kullanıcı adı kutusu vardıysa arka plan sitenin çerçevelerine haber
// verir (background/secondStep.ts). Bu belge kısa bir süre parola kutusunu bekler; görünür ve boş bir parola kutusu
// çıkınca arka plana sorar, arka plan köken aynıysa aynı hesabın parolasını yazdırır. Alt çerçevede kutu çerçevenin
// görünen alanında olmalı; arka plan çerçevenin üst sayfada görünür olduğunu da denetler, değilse beklemek sürer (H15).
// Parola içerik betiğinde beklemez:
// arka plan masaüstünden o an alır. Kutu doluysa (kullanıcı kendisi yazdı ya da seçti) beklenen adım iptal edilir. Hesap
// oluşturma ve parola belirleme kutuları (yeni parola kutusu, giriş ipucu olmayan kayıt formu) beklenen kutu sayılmaz.

/** IZLE: parola kutusunu bu ana kadar bekle; DUR: adım tükendi (başka çerçevede yazıldı ya da iptal edildi). */
export type SecondStepCommand = { type: 'IKINCI_ADIM_IZLE'; until: number } | { type: 'IKINCI_ADIM_DUR' };

/** Sayfa değiştikçe (kutu eklendi, gösterildi, türü değişti) en sık bu aralıkla bakılır; art arda değişiklikler tek bakışta. */
const CHANGE_MS = 250;
/**
 * Sayfa değişmese de bu aralıkla bakılır: kutu gölge DOM'da (gözlemci gölge köklerinin içini görmez) ya da yalnız CSS
 * geçişiyle gelebilir. Önceden her şey 250 ms'lik yoklamaydı: iki dakikada 480 tam tarama (inceleme bulgusu C7).
 */
const IDLE_MS = 1_000;
/** Arka plan ne derse desin bundan uzun beklenmez. */
const MAX_WATCH_MS = 2 * 60_000;

/** Arka planın cevabı; again: kutu (alt çerçevenin kendisi) üst sayfada görünmüyor, adım tükenmedi, beklemek sürsün. */
export interface SecondStepReply {
  ok?: boolean;
  again?: boolean;
}

export interface SecondStepOptions {
  /**
   * Parola kutusu çıktı: arka plan aynı hesabın parolasını yazdırsın; cancel: kutu dolu, beklenen adımı unut. targets:
   * kutunun formunun başka kökenlere giden hedefleri; form başka siteye gönderiyorsa arka plan yazmaz (H14). rect:
   * kutunun bu çerçevedeki yeri; alt çerçevede arka plan çerçevenin üst sayfada görünür olduğunu onunla denetler (H15).
   */
  ask(request: { cancel?: true; targets?: string[]; rect?: FrameRect }): Promise<SecondStepReply | undefined> | void;
  findOptions?: FindOptions;
  /** Sayfadaki parola kutusu (varsayılan: giriş formunun parola kutusu, findLogin). */
  find?(): HTMLInputElement | undefined;
  /** Sayfa değiştikçe haber verir (varsayılan: belgedeki her değişiklik, MutationObserver); dönen işlev izlemeyi bırakır. */
  watch?(onChange: () => void): () => void;
  now?(): number;
}

/**
 * Kutu bu çerçevenin görünen alanında mı. Alt çerçevede gerekir: çerçeve kutuyu göstermeyecek kadar küçükse (sayfa onu
 * 1 piksel yapıp kutuyu aşağıda bırakır) kutu kendi belgesinde görünür sayılsa da kullanıcı onu görmez (H15). En üst
 * çerçevede sayfa kaydırılabilir: aranmaz.
 */
function inFrameView(input: HTMLInputElement): boolean {
  if (window.top === window) return true;
  const rect = input.getBoundingClientRect();
  return rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight;
}

export function createSecondStep(options: SecondStepOptions) {
  const now = options.now ?? Date.now;
  const find =
    options.find ??
    (() => {
      const password = findLogin(document, options.findOptions)?.password;
      return password && inFrameView(password) ? password : undefined;
    });
  const watch = options.watch ?? watchDocument;
  let watching = false;
  let deadline = 0;
  let lastCheck = -Infinity;
  let unwatch: (() => void) | undefined;
  let idle: ReturnType<typeof setInterval> | undefined;
  let soon: ReturnType<typeof setTimeout> | undefined;

  function stop(): void {
    watching = false;
    unwatch?.();
    unwatch = undefined;
    clearInterval(idle);
    clearTimeout(soon);
    idle = soon = undefined;
  }

  function check(): void {
    if (!watching) return;
    if (now() > deadline) {
      stop();
      return;
    }
    lastCheck = now();
    const password = find();
    // Hesap oluşturma ya da parola belirleme kutusu beklenen kutu değildir ("hesap bulunamadı, oluştur"): eski parola
    // oraya yazılmaz, asıl parola adımı beklenmeye devam eder
    if (!password || isSignupPassword(password, options.findOptions?.keywords)) return;
    stop();
    if (password.value) {
      void options.ask({ cancel: true });
      return;
    }
    const targets = formTargets(password.form);
    const box = password.getBoundingClientRect();
    const rect = { left: box.left, top: box.top, width: box.width, height: box.height };
    const reply = options.ask({ ...(targets.length > 0 && { targets }), rect });
    // Alt çerçeve üst sayfada görünmüyor (açılış animasyonu ya da tuzak): adım tükenmedi, süre dolana kadar beklenir
    void reply?.then((answer) => {
      if (answer?.again && !watching && now() <= deadline) start();
    });
  }

  /** Sayfa değişti: son bakıştan çeyrek saniye geçtiyse hemen, geçmediyse dolunca bakılır. */
  function changed(): void {
    if (soon !== undefined) return;
    soon = setTimeout(() => {
      soon = undefined;
      check();
    }, Math.max(0, lastCheck + CHANGE_MS - now()));
  }

  function start(): void {
    watching = true;
    unwatch = watch(changed);
    idle = setInterval(check, IDLE_MS);
  }

  return {
    /** Arka plandan gelen komut; tanınırsa cevabı. */
    handle(message: unknown): { ok: true } | undefined {
      const command = message as SecondStepCommand | null;
      if (command?.type === 'IKINCI_ADIM_DUR') {
        stop();
        return { ok: true };
      }
      if (command?.type !== 'IKINCI_ADIM_IZLE' || !Number.isFinite(command.until)) return undefined;
      deadline = Math.min(command.until, now() + MAX_WATCH_MS);
      if (!watching) start();
      check();
      return { ok: true };
    },
    /** Parola kutusu bekleniyor: alan içi liste kendiliğinden açılmasın (birazdan doldurulacak). */
    active: () => watching,
    stop,
  };
}

/** Belgedeki her değişiklik: kutu eklendi, gösterildi (stil, sınıf, hidden), türü değişti. */
function watchDocument(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document, { subtree: true, childList: true, attributes: true });
  return () => observer.disconnect();
}
