import { getPlatformType, PlatformType } from '../utils/platformUtil';

/**
 * Telefonun web görünümünün içerik güvenliği politikası (inceleme bulgusu G10), masaüstündekiyle aynı
 * (desktop/src/main.ts › CSP): arayüzdeki bir açık dışarıdan betik yükleyemesin, satır içi betik çalıştıramasın, yerel
 * eklentilere ulaşmak için yabancı kod getiremesin. Masaüstü politikayı başlıkla verir, Chrome eklentisinin kendisininki
 * var. iOS'ta kaynaklar capacitor://localhost'tan gelir: 'self' WebKit'te onu da kapsar, yine de açıkça yazılır.
 */
export const MOBILE_CSP = [
  "default-src 'self' capacitor://localhost",
  "script-src 'self' capacitor://localhost",
  "style-src 'self' capacitor://localhost 'unsafe-inline'",
  "img-src 'self' capacitor://localhost data:",
  "font-src 'self' capacitor://localhost",
  "connect-src 'self' capacitor://localhost",
  "media-src 'self' capacitor://localhost blob:",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

/**
 * Politikayı telefonda açılışta, arayüzün ilk satırında ekler. index.html'e konmaz: Capacitor eski Android web
 * görünümünde köprüsünü sayfaya satır içi betik olarak ekler (addDocumentStartJavaScript yoksa), sabit bir politika
 * köprüyü durdururdu. Eklendiği andan sonraki her betik, parça ve istek politikaya tabidir; açılışta güvenilmeyen içerik
 * yoktur. Masaüstünde, eklentide ve web'de bir şey yapmaz.
 */
export function applyMobileContentSecurity(platform: PlatformType = getPlatformType(), doc: Document = document): void {
  if (platform !== PlatformType.IOS && platform !== PlatformType.ANDROID) return;
  const meta = doc.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = MOBILE_CSP;
  doc.head.prepend(meta);
}
