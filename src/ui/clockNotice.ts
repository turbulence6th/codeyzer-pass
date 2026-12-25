import type { DeviceView } from '../app/VaultApp';
import { MAX_CLOCK_DRIFT_MS } from '../core';
import { t } from '../i18n/locale';
import type { QuantumNotice } from './quantumNotice';

/**
 * İki cihazın saati arasında bir günden fazla fark var (inceleme bulgusu S4): damgası alıcının saatinden bir günden fazla
 * ileride olan değişiklik alınmaz, saatler uyuşana kadar bekler. Eşin saati ölçüldüyse (yerel ağ) ona göre: o kadar
 * ilerideyse bu cihaz onun değişikliklerini, o kadar gerideyse o bu cihazınkileri alamıyor. Saatler uyuşuyorsa not çıkmaz:
 * saati ileriyken yazılmış eski değişiklikler yine bekler ama yapılacak bir şey yoktur, bir gün içinde kendiliğinden gelir.
 * Ölçülmediyse (bulut yolu) eşin değişiklikleri saat yüzünden alınamadı mı (`clockRejected`). Hangi cihazın saatinin
 * yanlış olduğu bilinemez: ikisi de denetletilir. Normal kullanımda görünmez (5.11).
 */
export function clockNotice(device: Pick<DeviceView, 'isSelf' | 'clockRejected' | 'clockOffsetMs'>): QuantumNotice | undefined {
  if (device.isSelf) return undefined;
  const detail = t('İki cihazın saati arasında bir günden fazla fark var: değişiklikler saatler uyuşana kadar bekler.');
  const fix = t('İki cihazda da tarihin ve saatin otomatik ayarlandığını kontrol et; saatler düzelince eşitleme kendiliğinden sürer.');
  const offset = device.clockOffsetMs;
  const theirsWait = offset === undefined ? device.clockRejected > 0 : offset > MAX_CLOCK_DRIFT_MS;
  if (theirsWait) return { title: t('Bu cihazdan gelen değişiklikler alınamıyor'), detail, fix };
  if (offset !== undefined && offset < -MAX_CLOCK_DRIFT_MS) return { title: t('Bu cihaz değişiklikleri alamıyor'), detail, fix };
  return undefined;
}
