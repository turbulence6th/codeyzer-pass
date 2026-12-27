/**
 * Uygulama kullanıcının önünde mi? Masaüstünde pencere menü çubuğunda gizli başlayabilir ve kapatılınca
 * gizlenir; kilit ekranı doğrulamayı (Touch ID) ancak kullanıcı uygulamayı görünce ister.
 */
export interface VisibilityService {
  isVisible(): Promise<boolean>;
  /** Uygulama görünür olunca çağrılır; dönen fonksiyon dinlemeyi bırakır. */
  onVisible(handler: () => void): () => void;
  /**
   * Uygulama gizliyken (arka planda, küçültülmüş ya da gizlenmiş pencere) eşler ona yerel ağda ulaşabilir mi: masaüstü bildirim
   * alanından eşitlemeye devam eder; telefon arka planda cevap vermez, uygulamadan çıkınca eşlerine "ayrılıyorum" der
   * (liveTracker.ts › announcesAway; POSTA_VE_BULUT.md 3.8 › Kart).
   */
  reachableWhenHidden(): boolean;
}
