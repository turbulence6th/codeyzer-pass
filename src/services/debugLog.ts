/**
 * Hata ayıklama günlüğü (mimari bölüm 7, 25 Aralık 2026): yalnız geliştirme sunucusunda (Vite) ve telefonun hata ayıklama
 * derlemesinde yazar (yerel kabuk sayfaya `Capacitor.DEBUG` der); mağaza ve paket derlemesinde, testlerde susar. Kasanın
 * içeriği, anahtarlar, keşif etiketleri ve tam cihaz kimliği yazılmaz: kimlik kısa önekiyle (shortId).
 */
export function debugLog(message: string, ...details: unknown[]): void {
  if (debugEnabled()) console.debug(`[cz] ${message}`, ...details);
}

/** Cihaz kimliğinin günlüğe yazılan kısa öneki. */
export function shortId(id: string): string {
  return id.slice(0, 6);
}

/** Adresin türü, adresin kendisi değil: "scheme:..." biçiminde şeması, yoksa "host:port". */
export function endpointKind(address: string): string {
  return /^([a-z]+):/i.exec(address)?.[1] ?? 'host:port';
}

function debugEnabled(): boolean {
  if (import.meta.env.MODE === 'test') return false;
  if (import.meta.env.DEV) return true;
  return (globalThis as { Capacitor?: { DEBUG?: boolean } }).Capacitor?.DEBUG === true;
}
