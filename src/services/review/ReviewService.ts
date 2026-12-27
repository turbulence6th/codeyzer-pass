/**
 * Mağazanın kendi değerlendirme penceresi (IOS_UYGULAMASI.md 8.6, ANDROID_UYGULAMASI.md 14.6): iPhone ve iPad'de App Store'un
 * (StoreKit), Android'de kurulum kaynağına göre Google Play'in (In-App Review) ya da AppGallery'nin (uygulama içi yorum)
 * penceresi. Ne zaman isteneceğine uygulama karar verir (src/app/reviewPrompt.ts); pencereyi gösterip göstermemeye mağaza
 * karar verir (kota) ve gösterilip gösterilmediğini söylemez. Kendi sorumuz, ödülü ya da hata iletisi yoktur. Masaüstünde,
 * eklentide ve web'de desteklenmez.
 */
export interface ReviewService {
  /** Bu platformda mağaza penceresi istenebilir mi (iPhone ve Android); değilse uygulama hiçbir şey saymaz. */
  isSupported(): boolean;
  /**
   * Mağazanın penceresini ister. true: istek mağazaya gitti (pencere kotaya göre çıkar ya da çıkmaz). false: bu kurulumda
   * istenemedi (elle kurulan Android, mağazası olmayan cihaz, ön planda sahne yok): sorulmuş sayılmaz. Hata atmaz.
   */
  request(): Promise<boolean>;
  /** Kurulu uygulamanın sürümü (sürüm başına bir istek); okunamazsa boş. */
  version(): Promise<string>;
}
