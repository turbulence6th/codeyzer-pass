import { UserError } from '../../core/errors';
import type { MsgId } from '../../i18n';
import { cleanParams, I18nParams } from '../../i18n/text';

/*
 * Masaüstü köprüsünün hataları (inceleme bulguları E10 ve A7). Electron'un contextBridge'i preload'dan sayfaya atılan
 * Error'ın yalnız iletisini geçirir: kodu (iCloud'un ve Google Drive'ın reddi: icloud-dolu, drive-hesap), sınıfı ve
 * sebebi düşer; düz nesne ise alanlarıyla geçer. Bu yüzden hata köprüden düz nesne olarak geçer, sayfada yeniden Error
 * olur. Ana süreç (`desktop/src/main.ts` › handle), preload (`desktop/src/preload.ts` › call) ve sayfa (`getDesktopBridge`)
 * bu işlevleri kullanır.
 */

/**
 * Ana sürecin hatası: iletisi, kodu, kullanıcı için yazılmış mı (`UserError`: arayüz iletisini olduğu gibi gösterir) ve
 * kullanıcı hatasının sebebi metin olarak (sayfanın günlüğüne yazılır; ana süreçteki hata nesnesi köprüden geçemez).
 */
export interface BridgeFailure {
  ok: false;
  message: string;
  code?: string;
  user?: true;
  /** Kullanıcı hatasının katalog anahtarı ve değerleri: sayfa iletiyi o anki dilde gösterir (AGENTS.md 16). */
  key?: string;
  params?: I18nParams;
  cause?: string;
}

/** Ana sürecin IPC cevabı. */
export type BridgeResult<T> = { ok: true; value: T } | BridgeFailure;

/** Ana süreç: atılan hatayı köprüden geçecek biçime çevirir. */
export function failureOf(error: unknown): BridgeFailure {
  const code = (error as { code?: unknown } | null)?.code;
  const user = error instanceof UserError;
  return {
    ok: false,
    message: error instanceof Error ? error.message : String(error),
    ...(typeof code === 'string' && { code }),
    ...(user && { user: true as const, key: error.key }),
    ...(user && error.params && { params: error.params }),
    ...(user && error.cause !== undefined && { cause: String(error.cause) }),
  };
}

/** Preload: cevabın değeri. Başarısız cevap Error değil düz nesne olarak atılır: köprü Error'ın kodunu ve sınıfını düşürür. */
export function valueOf<T>(result: BridgeResult<T>): T {
  if (!result.ok) throw result;
  return result.value;
}

function isFailure(value: unknown): value is BridgeFailure {
  const failure = value as Partial<BridgeFailure> | null;
  return typeof failure === 'object' && failure !== null && failure.ok === false && typeof failure.message === 'string';
}

/** Sayfa: köprüden gelen hatayı yeniden Error'a çevirir; köprünün bilmediği hata (IPC'nin kendi hatası) olduğu gibi kalır. */
export function errorFromBridge(reason: unknown): unknown {
  if (!isFailure(reason)) return reason;
  const error = reason.user
    ? new UserError((typeof reason.key === 'string' ? reason.key : reason.message) as MsgId, {
        params: cleanParams(reason.params),
        ...(typeof reason.cause === 'string' && { cause: reason.cause }),
      })
    : new Error(reason.message);
  return typeof reason.code === 'string' ? Object.assign(error, { code: reason.code }) : error;
}

const wrapped = new WeakMap<object, object>();

/**
 * Sayfa: köprünün kopyası; her işlevin reddettiği ya da attığı değer errorFromBridge'den geçer. Değerler ve iç içe nesneler
 * korunur, eşzamanlı işlevin döndürdüğü (aboneliği bırakan işlev) olduğu gibi döner. Köprü bir kez sarılır.
 */
export function withPageErrors<T extends object>(bridge: T): T {
  let copy = wrapped.get(bridge);
  if (!copy) {
    copy = copyOf(bridge);
    wrapped.set(bridge, copy);
  }
  return copy as T;
}

function copyOf(value: object): object {
  return Object.fromEntries(Object.entries(value).map(([key, member]) => [key, wrap(member)]));
}

function wrap(member: unknown): unknown {
  if (typeof member === 'function') return guard(member as (...args: unknown[]) => unknown);
  if (typeof member === 'object' && member !== null && !Array.isArray(member)) return copyOf(member);
  return member;
}

function guard(work: (...args: unknown[]) => unknown): (...args: unknown[]) => unknown {
  return (...args) => {
    let result: unknown;
    try {
      result = work(...args);
    } catch (reason) {
      throw errorFromBridge(reason);
    }
    if (!isThenable(result)) return result;
    return Promise.resolve(result).catch((reason: unknown) => {
      throw errorFromBridge(reason);
    });
  };
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (typeof value === 'object' || typeof value === 'function') && value !== null && typeof (value as PromiseLike<unknown>).then === 'function';
}
