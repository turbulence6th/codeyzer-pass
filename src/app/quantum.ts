import { ALGORITHMS, isNewerVersion, specOf } from '../core';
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
 * - update-system: çalışma ortamı tablodaki bir algoritmayı desteklemiyor; uygulama zaten güncel. Bu cihazda kimliğinden
 *   bilinir; eşte, Codeyzer Pass sürümünü duyurmuşsa (27 Aralık 2026) ve sürümü tablodaki her algoritmanın geldiği sürüm
 *   (since) ya da sonrasıysa. Daha eskiyse uygulama eskidir (update-app). Sürümünü duyurmamış eş önceki sürümdedir: sebep
 *   yukarıdaki gibi anahtarlarından.
 * - outdated: bu cihazdaki uygulama eşlerinden eski: bir eş en son duyurusunda bu sürümün bilmediği bir algoritmanın
 *   anahtarını verdi (DeviceRegistry.newerPeers). Eşitleme sürer, bu cihaz yeni algoritmayı güncelleyince kullanır.
 * - lost: bu cihaz bir imza algoritmasının anahtarını duyurmuş ama artık çalıştıramıyor (WebView geri alındı): eşler bu
 *   cihazın o imzası olmayan değişikliklerini reddeder.
 * Eşin durumu ready, update-app, update-device ya da update-system; bu cihazınki ready, update-system, outdated ya da lost.
 */
export type QuantumStatus = 'ready' | 'update-app' | 'update-device' | 'update-system' | 'outdated' | 'lost';

/** Eşin durumu, cihaz listesinin üye görünümündeki anahtarlarından ve duyurduğu sürümden. */
export function peerQuantum(info: DevicePublicInfo, algorithms: AlgorithmTable = ALGORITHMS): QuantumStatus {
  const present = algorithms.filter((spec) => info.algKeys?.some((entry) => entry.alg === spec.id)).length;
  if (present === algorithms.length) return 'ready';
  const { appVersion } = info;
  if (appVersion) return algorithms.some((spec) => isNewerVersion(spec.since, appVersion)) ? 'update-app' : 'update-system';
  return present > 0 && info.platform !== 'android' ? 'update-app' : 'update-device';
}

/**
 * Bu cihazın durumu: anahtarı olan algoritmalar (çalışma ortamının çalıştırdıkları), listede en son duyurduğu bilgi ve
 * eşlerinden biri bu sürümün bilmediği bir algoritmayı duyurdu mu (newer). Sıra: en son duyurusunda olan bilinen bir imza
 * algoritmasına artık sahip değilse lost (eşler değişikliklerini almıyor); değilse eşi daha yeniyse outdated; değilse
 * çalışma ortamına göre ready ya da update-system.
 */
export function selfQuantum(
  owned: readonly string[],
  announced?: DevicePublicInfo,
  algorithms: AlgorithmTable = ALGORITHMS,
  newer = false
): QuantumStatus {
  const lost = (announced?.algKeys ?? []).some((entry) => specOf(algorithms, entry.alg)?.kind === 'sig' && !owned.includes(entry.alg));
  if (lost) return 'lost';
  if (newer) return 'outdated';
  return algorithms.every((spec) => owned.includes(spec.id)) ? 'ready' : 'update-system';
}
