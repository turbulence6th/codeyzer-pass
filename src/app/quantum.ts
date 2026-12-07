import { ALGORITHMS, specOf } from '../core';
import type { AlgorithmTable, DevicePublicInfo } from '../core';

/**
 * Bir cihazla kuantuma dayanıklı eşitleme (KARMA_MUHUR.md 3.14 › gösterge): bu sürümün tablosundaki algoritmalar (bugün
 * ML-KEM-1024 ile karma mühür ve ML-DSA-87 ile karma imza). Bilgi tek yerden gelir, ağ isteği yok: eşte cihaz listesinin üye
 * görünümündeki anahtarlarından, bu cihazda kimliğin anahtarlarından.
 * - ready: tablodaki bütün algoritmalar var; gösterilecek bir şey yok.
 * - update-app: eşte bazıları var, biri eksik; anahtarlar onda aynı yerden gelir (iPhone'da CryptoKit, bilgisayarda
 *   uygulamayla gelen Chromium): uygulama eski.
 * - update-device: eşte hiçbiri yok: işletim sistemi (iPhone'da iOS 26'dan eski, Android'de güncellenmemiş WebView) mi
 *   uygulama mı eski, ayırt edilemez. Android'de bazıları olan eş de: WebView'in algoritmaları aynı sürümde getirdiği
 *   denenmedi (ML-KEM ve ML-DSA 156'da var, 152'de ML-KEM yok), sebep yine ayırt edilemez.
 * - update-system: bu cihazın çalışma ortamı tablodaki bir algoritmayı desteklemiyor; uygulama zaten güncel.
 * - lost: bu cihaz bir imza algoritmasının anahtarını duyurmuş ama artık çalıştıramıyor (WebView geri alındı): eşler bu
 *   cihazın o imzası olmayan değişikliklerini reddeder.
 */
export type QuantumStatus = 'ready' | 'update-app' | 'update-device' | 'update-system' | 'lost';

/** Eşin durumu, cihaz listesinin üye görünümündeki anahtarlarından. */
export function peerQuantum(info: DevicePublicInfo, algorithms: AlgorithmTable = ALGORITHMS): QuantumStatus {
  const present = algorithms.filter((spec) => info.algKeys?.some((entry) => entry.alg === spec.id)).length;
  if (present === algorithms.length) return 'ready';
  return present > 0 && info.platform !== 'android' ? 'update-app' : 'update-device';
}

/**
 * Bu cihazın durumu: anahtarı olan algoritmalar (çalışma ortamının çalıştırdıkları) ve listede en son duyurduğu bilgi. En
 * son duyurusunda olan bilinen bir imza algoritmasına artık sahip değilse lost.
 */
export function selfQuantum(owned: readonly string[], announced?: DevicePublicInfo, algorithms: AlgorithmTable = ALGORITHMS): QuantumStatus {
  if (algorithms.every((spec) => owned.includes(spec.id))) return 'ready';
  const lost = (announced?.algKeys ?? []).some((entry) => specOf(algorithms, entry.alg)?.kind === 'sig' && !owned.includes(entry.alg));
  return lost ? 'lost' : 'update-system';
}
