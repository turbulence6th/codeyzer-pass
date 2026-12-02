/**
 * Kaydetme önerisinin tek kullanımlık işareti (inceleme bulgusu H16): kaydet.html bütün sitelere açık, sayfa onu kendi
 * çerçevesinde açabilir. Arka plan her öneri için yeni bir işaret üretir; içerik betiği öneri çerçevesini onunla açar
 * (adresin sonu, kapalı gölge kökünde: sayfa göremez), çerçeve işareti isteğiyle getirir (background/capture.ts › claim).
 * 128 bit, onaltılık.
 */
export function newSaveToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isSaveToken(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
}

/** Öneri çerçevesinin adresinin sonundaki işaret; yoksa ya da biçimi tutmuyorsa boş. */
export function saveTokenOf(hash: string): string {
  const token = hash.replace(/^#/, '');
  return isSaveToken(token) ? token : '';
}
