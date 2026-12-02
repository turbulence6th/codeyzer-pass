/**
 * Kataloğa bağlı olmayan metin işlevleri (AGENTS.md 16.2). Ayrı dosya: çekirdeğin hataları (`UserError`) bunları kullanır,
 * kataloğu ise ancak çeviren taraf (arayüz) yükler.
 */

/** Metindeki `{ad}` yerine değer; değeri verilmeyen jeton olduğu gibi kalır (kaybolmaz, görülür). */
export type I18nParams = Readonly<Record<string, string | number>>;

export function interpolate(text: string, params?: I18nParams): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match));
}

/** Dışarıdan (köprü, eklenti) gelen değerler: yalnız metin ve sayı alanları alınır. */
export function cleanParams(value: unknown): I18nParams | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const entries = Object.entries(value).filter(([, item]) => typeof item === 'string' || typeof item === 'number');
  return entries.length > 0 ? (Object.fromEntries(entries) as I18nParams) : undefined;
}

/**
 * Bağlam işaretini kırpar: aynı Türkçe metin iki yerde farklı çevrilecekse anahtarın sonuna bitişik `·` ve bağlam yazılır
 * (`'Aç·kilit'`); Türkçede bu kısım gösterilmez. Boşluklu ` · ` metnin kendisidir (görsel ayıraç: "Mac · 2 dk önce"),
 * kırpılmaz. Codeyzer Screen'de ilk sürüm ikisini ayırmıyordu ve Türkçe metinler yarıda kesiliyordu. Düzenli ifadenin
 * geriye bakışı (`(?<! )`) yerine döngü: o zamanki hedef iOS 16.0'ın web görünümü onu tanımıyordu (bugün en düşük iOS 17).
 */
export function stripContext(id: string): string {
  for (let at = id.indexOf('·'); at > 0; at = id.indexOf('·', at + 1)) {
    if (id[at - 1] !== ' ' && id[at + 1] !== ' ') return id.slice(0, at);
  }
  return id;
}
