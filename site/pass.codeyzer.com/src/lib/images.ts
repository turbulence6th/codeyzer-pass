import type { ImageMetadata } from 'astro';
import iphoneGuvenlikKodu from '../assets/urun/iphone-guvenlik-kodu.webp';
import iphoneKasa from '../assets/urun/iphone-kasa.webp';
import iphoneKayit from '../assets/urun/iphone-kayit.webp';
import iphoneKilit from '../assets/urun/iphone-kilit.webp';
import iphoneUretici from '../assets/urun/iphone-uretici.webp';
import macCihazlar from '../assets/urun/mac-cihazlar.webp';
import macKasa from '../assets/urun/mac-kasa.webp';
import macOnayEslesme from '../assets/urun/mac-onay-eslesme.webp';
import enIphoneGuvenlikKodu from '../assets/urun/en/iphone-guvenlik-kodu.webp';
import enIphoneKasa from '../assets/urun/en/iphone-kasa.webp';
import enIphoneKayit from '../assets/urun/en/iphone-kayit.webp';
import enIphoneUretici from '../assets/urun/en/iphone-uretici.webp';
import enMacCihazlar from '../assets/urun/en/mac-cihazlar.webp';
import enMacKasa from '../assets/urun/en/mac-kasa.webp';
import enMacOnayEslesme from '../assets/urun/en/mac-onay-eslesme.webp';
import type { ImageName } from '../content/types';
import type { Locale } from './routes';

/**
 * Ürün görselleri (TANITIM_SITESI.md 12.4): metinler görseli adıyla seçer (`Figure.image`), bileşen sayfanın diliyle
 * buradan alır (`imageFor`). Adlar dosya adlarıdır; görsel aracı (`scripts/gorsel/`) aynı adlarla yeniden üretir: Türkçesi
 * kökte, İngilizcesi `en/` altında (arayüz o dilde, eşleşmenin güvenlik kodu da o çekiminki: alt metin onu söyler).
 */
export const IMAGES: Record<ImageName, ImageMetadata> = {
  'mac-kasa': macKasa,
  'iphone-kasa': iphoneKasa,
  'mac-onay-eslesme': macOnayEslesme,
  'iphone-guvenlik-kodu': iphoneGuvenlikKodu,
  'mac-cihazlar': macCihazlar,
  'iphone-kilit': iphoneKilit,
  'iphone-kayit': iphoneKayit,
  'iphone-uretici': iphoneUretici,
};

/** İngilizce görüntüler; olmayan (simülatördeki kilit ekranı) Türkçesiyle gösterilir. */
const EN_IMAGES: Partial<Record<ImageName, ImageMetadata>> = {
  'mac-kasa': enMacKasa,
  'iphone-kasa': enIphoneKasa,
  'mac-onay-eslesme': enMacOnayEslesme,
  'iphone-guvenlik-kodu': enIphoneGuvenlikKodu,
  'mac-cihazlar': enMacCihazlar,
  'iphone-kayit': enIphoneKayit,
  'iphone-uretici': enIphoneUretici,
};

/** Sayfanın dilindeki görsel. */
export function imageFor(name: ImageName, locale: Locale): ImageMetadata {
  return (locale === 'en' ? EN_IMAGES[name] : undefined) ?? IMAGES[name];
}
