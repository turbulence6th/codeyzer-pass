/**
 * Uygulama kullanıcının önünde mi? Masaüstünde pencere menü çubuğunda gizli başlayabilir ve kapatılınca
 * gizlenir; kilit ekranı doğrulamayı (Touch ID) ancak kullanıcı uygulamayı görünce ister.
 */
export interface VisibilityService {
  isVisible(): Promise<boolean>;
  /** Uygulama görünür olunca çağrılır; dönen fonksiyon dinlemeyi bırakır. */
  onVisible(handler: () => void): () => void;
}
