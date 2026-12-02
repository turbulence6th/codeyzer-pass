export interface StorageService {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  /**
   * Karşılaştırarak yazma: depodaki değer hâlâ `expected` ise `value`'yu yazar (null: siler) ve true döner; arada başka
   * biri yazdıysa dokunmaz, false döner. Aynı dosyaya yerel kodun da yazdığı platformlarda vardır (iPhone: otomatik
   * doldurma uzantısı, iCloud bildirimi ve arka plan yenilemesi; Android: arka plan işi): okuma ile yazma arasında
   * onların yazdığı ezilmez. Olmayan platformda depoyu yalnız bu sayfa yazar.
   */
  replaceItem?(key: string, value: string | null, expected: string | null): Promise<boolean>;
}
