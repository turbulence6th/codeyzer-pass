/**
 * Sistemin yazı boyutu (ARAYUZ_KURALLARI.md 5.6): varsayılan boyutta 1, büyütülünce 1'den büyük. iPhone'da Dynamic Type
 * (Ayarlar › Ekran ve Parlaklık › Metin Boyutu; erişilebilirlik boyutları dahil), Android'de yazı tipi boyutu. Değeri
 * sınırlamak arayüzün işidir (`src/ui/theme/textScale.ts › rootTextScale`). Masaüstünde, eklentide ve web'de hep 1.
 */
export interface TextScaleService {
  current(): Promise<number>;
  /** Kullanıcı sistemin yazı boyutunu değiştirince; dönen işlev aboneliği bırakır. */
  subscribe(listener: (scale: number) => void): () => void;
}
