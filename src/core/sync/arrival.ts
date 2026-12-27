/**
 * Geliş sırası (POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor; 25 Aralık 2026). Her kayıt sürümü bu cihazda saklandığı yazmanın
 * sırasını taşır (`StoredRecord.n`): sayaç her yazmada (kendi değişikliği ya da gelen kayıt ve cihaz listesi işlemi) bir
 * artar, hiç geri gitmez. Bir eşin bu cihazın sayaç değeri v olan bir halini taşıdığı biliniyorsa (iki kısa özet aynı, ya da
 * eşin bildirdiği özet bu cihazın v anındaki özetiydi) n ≤ v olan her sürüm ondadır. Kaydın damgası (HLC) bunu söyleyemez:
 * eşle eşitlendikten sonra gelen eski damgalı sürüm damga sınırının içinde kalır ama eşte değildir.
 *
 * Sayı yalnız bu cihazındır: mektuba, kısa özete, yedeğe ve eklentiye girmez. JavaScript'in sayıları
 * Number.MAX_SAFE_INTEGER'a kadar kesindir; okunan değer güvenli tamsayı değilse yok sayılır. Sayaç sınıra gelirse yeni
 * sürüm sırasız kalır (`UNKNOWN_ARRIVAL`): hiçbir eşte sayılmaz.
 */

/** Sırası bilinmeyen sürüm (sayaç doldu): hiçbir eşin sırası onu kapsamaz. */
export const UNKNOWN_ARRIVAL = Number.POSITIVE_INFINITY;

/** Diskten ya da depodan okunan geliş sırası: 1 ve üstü güvenli tamsayı; değilse undefined (sırası yok). */
export function arrivalOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : undefined;
}

/** Sayaç değeri (0: hiç yazılmadı): güvenli, negatif olmayan tamsayı; değilse undefined. */
export function counterOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

/** Sayacın bir sonraki değeri; sayaç doldu (güvenli tamsayının sonu) ise undefined: sürüm sırasız yazılır. */
export function nextArrival(counter: number): number | undefined {
  return counter < Number.MAX_SAFE_INTEGER ? counter + 1 : undefined;
}
