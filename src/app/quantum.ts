import type { DevicePublicInfo } from '../core';

/**
 * Bir cihazla kuantuma dayanıklı eşitleme (KARMA_MUHUR.md 3.14 › gösterge): karma mühür (ML-KEM-1024) ve karma imza
 * (ML-DSA-87). Bilgi tek yerden gelir, ağ isteği yok: eşte cihaz listesindeki kendi duyurusundan, bu cihazda çalışma
 * ortamından.
 * - ready: ikisi de var; gösterilecek bir şey yok.
 * - update-app: eş ML-KEM'i duyurmuş, ML-DSA'yı duyurmamış ve ikisi onda aynı yerden gelir: iPhone'da CryptoKit (ikisi de
 *   iOS 26), bilgisayarda uygulamayla gelen Chromium. Uygulama eski.
 * - update-device: eş hiçbirini duyurmamış: işletim sistemi (iPhone'da iOS 26'dan eski, Android'de güncellenmemiş
 *   WebView) mi uygulama mı eski, ayırt edilemez. Android'de yalnız ML-KEM'i duyurmuş eş de: WebView'in ikisini aynı
 *   sürümde getirdiği denenmedi (ikisi de 156'da var, 152'de ML-KEM yok), sebep yine ayırt edilemez.
 * - update-system: bu cihazın çalışma ortamı desteklemiyor; uygulama zaten güncel.
 * - lost: bu cihaz ML-DSA anahtarını duyurmuş ama artık çalıştıramıyor (WebView geri alındı): eşler bu cihazın ML-DSA
 *   imzasız değişikliklerini reddeder.
 */
export type QuantumStatus = 'ready' | 'update-app' | 'update-device' | 'update-system' | 'lost';

/** Eşin durumu, cihaz listesindeki duyurusundan (DevicePublicInfo'daki anahtarlar). */
export function peerQuantum(info: DevicePublicInfo): QuantumStatus {
  const kem = info.kemPublicKey !== undefined;
  const dsa = info.dsaPublicKey !== undefined;
  if (kem && dsa) return 'ready';
  return kem && info.platform !== 'android' ? 'update-app' : 'update-device';
}

/** Bu cihazın durumu: çalışma ortamının çalıştırdıkları ve listede en son duyurduğu bilgi. */
export function selfQuantum(runtime: { kem: boolean; dsa: boolean }, announced?: DevicePublicInfo): QuantumStatus {
  if (runtime.kem && runtime.dsa) return 'ready';
  if (!runtime.dsa && announced?.dsaPublicKey !== undefined) return 'lost';
  return 'update-system';
}
