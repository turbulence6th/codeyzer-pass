import { UserError } from '../core/errors';
import type { MsgId } from '../i18n';
import {
  FEEDBACK_SCREENSHOT_MAX,
  FEEDBACK_TEXT_MAX,
  FEEDBACK_URL,
  feedbackPayloadProblem,
  HOST_OS_MAX,
  isValidScreenshot,
  REPLY_TO_MAX_BYTES,
  SCREENSHOT_TYPES,
  utf8Length,
  type ScreenshotType,
} from './feedbackContract';

export { FEEDBACK_SCREENSHOT_MAX, FEEDBACK_TEXT_MAX, FEEDBACK_URL, SCREENSHOT_TYPES, type ScreenshotType };

/*
 * Geri bildirim (MASAUSTU_UYGULAMASI.md 7.12; kullanıcının kararı, 9 Aralık 2026): Ayarlar › Destek › Geri bildirim gönder.
 * Kullanıcının yazdığı metin, isteğe bağlı cevap adresi ve kendi eklediği ekran görüntüsü Codeyzer'ın geri bildirim
 * sunucusuna gider (Codeyzer Screen'le ortak, ürün alanıyla ayrılır). Kasadan, cihaz listesinden ya da ayarlardan hiçbir şey
 * gitmez; uygulama yalnız kendi sürümünü, dilini ve işletim sisteminin sürümünü ekler. Uygulama sunucuya yalnız kullanıcı
 * Gönder'e basınca bağlanır. Sunucunun kuralları ve sınırlar `feedbackContract.ts`'te, Screen'le ortak sözleşmeye kilitli.
 * Gönderen ana süreçtir (desktop/src/feedback.ts): sayfa adresi, ürünü ve sürümü belirleyemez, yalnız taslağı verir.
 */

/**
 * Bağlanma ve cevap için en çok süre. Sunucu bu uçta gövdeyi 60 sn okur, cevabı 75 sn içinde yazar: görüntülü istek
 * (en çok 3 MiB) yavaş bağlantıda o kadar sürebilir.
 */
export const FEEDBACK_TIMEOUT_MS = 90_000;

export interface FeedbackScreenshot {
  type: ScreenshotType;
  /** Standart base64, `data:` öneki olmadan. */
  data: string;
}

/** Sayfanın verdiği taslak: yalnız kullanıcının yazdıkları ve eklediği görüntü. */
export interface FeedbackDraft {
  text: string;
  replyTo?: string;
  screenshot?: FeedbackScreenshot;
}

export type FeedbackPlatform = 'mac' | 'windows' | 'linux';

/** Ana sürecin eklediği bilgi. */
export interface FeedbackEnvironment {
  platform: FeedbackPlatform;
  version: string;
  locale: string;
  os: string;
}

/** Sunucuya giden istek (sözleşmenin v1'i; product ve screenshot 9 Aralık 2026'da eklendi). */
export interface FeedbackPayload {
  v: 1;
  product: 'pass';
  kind: 'message';
  text: string;
  replyTo?: string;
  app: { platform: FeedbackPlatform; version: string; locale: string };
  host: { model: string; os: string };
  screenshot?: FeedbackScreenshot;
}

/**
 * Sunucunun kuralı (FeedbackServer/feedback.go › emailRe; boşluk, açılı ayraç, tırnak, virgül yok: cevap adresi e-posta
 * başlığına gidebilir), bir parça katı: burada her Unicode boşluğu reddedilir.
 */
const EMAIL = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]+$/u;
/** Görünmeyen denetim karakterleri: sunucu reddeder, kullanıcı göremez; satır sonu ve sekme kalır. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/gu;
const ALL_CONTROL = /[\u0000-\u001f\u007f-\u009f]/gu;

function cleanText(text: string): string {
  return text.replace(CONTROL, '').trim();
}

function singleLine(value: string): string {
  return [...value.replace(ALL_CONTROL, '').trim()].slice(0, HOST_OS_MAX).join('');
}

/** Formun eksiği: arayüz gönder düğmesini buna göre açar ve iletiyi gösterir (`{count}`: FEEDBACK_TEXT_MAX); yoksa null. */
export function feedbackDraftProblem(draft: Pick<FeedbackDraft, 'text' | 'replyTo'>): MsgId | null {
  const text = cleanText(draft.text);
  if (!text) return 'Ne olduğunu ya da önerini yaz.';
  if ([...text].length > FEEDBACK_TEXT_MAX) return 'Metin en çok {count} karakter olabilir.';
  const replyTo = draft.replyTo?.trim();
  if (replyTo && (utf8Length(replyTo) > REPLY_TO_MAX_BYTES || !EMAIL.test(replyTo))) return 'E-posta adresi geçerli görünmüyor.';
  return null;
}

/** Görüntü sunucunun kabul edeceği gibi olmalı (tür, base64, boyut, ilk baytlar); yalnız türü ve verisi alınır. */
function checkScreenshot(input: unknown): FeedbackScreenshot {
  if (!isValidScreenshot(input)) throw new Error('Geçersiz ekran görüntüsü.');
  return { type: input.type, data: input.data };
}

/**
 * Ana süreç: sayfanın verdiği taslağı denetler. Yalnız metin, cevap adresi ve görüntü alınır; sayfanın eklediği başka alan
 * (adres, ürün, sürüm) düşer. Eksik form kullanıcının iletisiyle (arayüz zaten göndermez), bozuk taslak teknik hatayla
 * reddedilir.
 */
export function checkFeedbackDraft(input: unknown): FeedbackDraft {
  if (typeof input !== 'object' || input === null) throw new Error('Geçersiz geri bildirim.');
  const { text, replyTo, screenshot } = input as Record<string, unknown>;
  if (typeof text !== 'string' || (replyTo !== undefined && typeof replyTo !== 'string')) {
    throw new Error('Geçersiz geri bildirim.');
  }
  const problem = feedbackDraftProblem({ text, replyTo });
  if (problem) throw new UserError(problem, { params: { count: FEEDBACK_TEXT_MAX } });
  return {
    text,
    ...(replyTo?.trim() && { replyTo }),
    ...(screenshot !== undefined && { screenshot: checkScreenshot(screenshot) }),
  };
}

/** Sunucuya giden istek: taslak ve ana sürecin bilgisi. */
export function feedbackPayload(draft: FeedbackDraft, env: FeedbackEnvironment): FeedbackPayload {
  const replyTo = draft.replyTo?.trim();
  return {
    v: 1,
    product: 'pass',
    kind: 'message',
    text: cleanText(draft.text),
    ...(replyTo && { replyTo }),
    app: { platform: env.platform, version: env.version, locale: env.locale },
    host: { model: '', os: singleLine(env.os) },
    ...(draft.screenshot && { screenshot: draft.screenshot }),
  };
}

/** Ana sürecin `net.fetch`'i (sistemin vekil sunucusu ayarını izler); testte sahtesi. */
export type FeedbackFetch = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string; redirect: 'error'; signal: AbortSignal }
) => Promise<{ status: number; text(): Promise<string> }>;

/**
 * Gönderir. Adres sabittir, yönlendirme izlenmez. Sunucu kaydedince 202 döner; diğer cevaplar kullanıcıya ne yapacağını
 * söyler (FeedbackServer/README.md › Ne yapar): 429 hız sınırı, 413 boyut, 400 sözleşme (istemcinin hatası: bozuk alanın adı
 * günlüğe), 5xx ve 507 (kayıt klasörü dolu) sunucu. Taslak hiçbir yere saklanmaz: gönderilemezse pencere açık kalır,
 * kullanıcı yeniden dener.
 */
export async function sendFeedbackRequest(fetch: FeedbackFetch, draft: FeedbackDraft, env: FeedbackEnvironment): Promise<void> {
  const payload = feedbackPayload(draft, env);
  // Sunucunun reddedeceği istek gönderilmez (istemcinin hatası; bozuk alanın adı günlüğe)
  const problem = feedbackPayloadProblem(payload);
  if (problem) {
    throw new UserError("Geri bildirim gönderilemedi. Sorun sürerse support@codeyzer.com'a yazabilirsin.", {
      cause: new Error(`Geri bildirim sözleşmeye uymuyor: ${problem}`),
    });
  }
  const body = JSON.stringify(payload);
  let response: Awaited<ReturnType<FeedbackFetch>>;
  try {
    response = await fetch(FEEDBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(FEEDBACK_TIMEOUT_MS),
    });
  } catch (error) {
    throw new UserError('Geri bildirim gönderilemedi. İnternet bağlantını kontrol edip yeniden dene.', { cause: error });
  }
  if (response.status >= 200 && response.status < 300) return;
  const detail = await response.text().catch(() => '');
  const cause = `geri bildirim sunucusu ${response.status}: ${detail.slice(0, 200)}`;
  switch (response.status) {
    case 429:
      throw new UserError('Kısa sürede çok fazla geri bildirim gönderildi. Biraz sonra yeniden dene.', { cause });
    case 413:
      throw new UserError('Ekran görüntüsü çok büyük. Daha küçük bir görüntü ekle ya da görüntüyü kaldır.', { cause });
    case 400:
      throw new UserError("Geri bildirim gönderilemedi. Sorun sürerse support@codeyzer.com'a yazabilirsin.", { cause });
    default:
      throw new UserError("Geri bildirim şu an gönderilemedi. Biraz sonra yeniden dene; olmazsa support@codeyzer.com'a yazabilirsin.", { cause });
  }
}

export interface ScreenshotStep {
  width: number;
  height: number;
  /** JPEG kalitesi (0–1). */
  quality: number;
}

/** Ekran görüntüsünün uzun kenarı: metin okunur kalır, dosya küçük olur. */
const SCREENSHOT_SIDE = 1920;
/** Bundan küçüğe inilmez: metin okunmaz olur. */
const SCREENSHOT_MIN_SIDE = 640;

/**
 * Kullanıcının eklediği görüntünün yeniden kodlanma denemeleri, sırayla (arayüz ilk sığanı kullanır: FEEDBACK_SCREENSHOT_MAX):
 * uzun kenar en çok 1920 piksel (büyütülmez), JPEG 0,85; sığmazsa 0,7; sonra her adımda boyut dörtte üçüne iner, 640
 * pikselin altına inilmez. Yeniden kodlama görüntünün üst verisini de (konum, cihaz) atar.
 */
export function screenshotPlan(width: number, height: number): ScreenshotStep[] {
  const scale = Math.min(1, SCREENSHOT_SIDE / Math.max(width, height));
  let current = { width: Math.round(width * scale), height: Math.round(height * scale) };
  const steps: ScreenshotStep[] = [{ ...current, quality: 0.85 }];
  for (;;) {
    steps.push({ ...current, quality: 0.7 });
    const next = { width: Math.round(current.width * 0.75), height: Math.round(current.height * 0.75) };
    if (Math.max(next.width, next.height) < SCREENSHOT_MIN_SIDE) return steps;
    current = next;
  }
}
