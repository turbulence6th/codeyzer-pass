/**
 * Codeyzer Pass'in sürüm numarası: noktalı sayılar (4.1.0). Mağazanın sürüm denetimi (DUYURU_BILDIRIMLERI.md 17) ve cihaz
 * listesinde duyurulan sürüm (KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü; KARMA_MUHUR.md 3.14 › gösterge) bunu kullanır.
 */

/** Değer sürüm numarası mı: en çok 32 karakter, noktayla ayrılmış sayılar. */
export function isAppVersion(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 32 && /^\d+(\.\d+)*$/.test(value);
}

/** Noktalı sürüm daha yeni mi (4.0.10 > 4.0.9; eksik parça 0). Okunamayan sürüm yeni sayılmaz. */
export function isNewerVersion(candidate: string, current: string): boolean {
  if (!isAppVersion(candidate) || !isAppVersion(current)) return false;
  const a = candidate.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}
