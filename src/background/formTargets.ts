/**
 * Formun hedefleri: formun gönderileceği kökenler (içerik betiği bulur: contentScript/fields.ts › formTargets; site
 * karşılaştırması arka planda ve açılır pencerede: app/recordView.ts › otherSiteOf). İçerik betiğiyle arka plan arasındaki
 * mesajlarda taşınır (inceleme bulgusu H14). Bu dosya DOM'a dokunmaz: arka plan çalışanında (DOM yok) da yüklenir.
 */

/** Mesajlarda en çok bu kadar form hedefi taşınır. */
export const MAX_FORM_TARGETS = 16;

/** Hedef listesi: http(s) kökenleri ("https://ornek.com", yolsuz), en çok MAX_FORM_TARGETS. */
export function isTargetList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_FORM_TARGETS &&
    value.every((target) => typeof target === 'string' && target.length <= 2048 && /^https?:\/\/[^/]+$/.test(target))
  );
}
