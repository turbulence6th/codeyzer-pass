import type { QuantumStatus } from '../app/quantum';
import type { DevicePlatform } from '../core';
import { t } from '../i18n/locale';
import type { RuntimeUpdate } from '../services/deviceInfo/DeviceInfoService';

export interface QuantumNotice {
  /** Ne olduğu (cihazın satırında ve Ayarlar'da). */
  title: string;
  /** Kısa açıklama (cihazın ayrıntısında ve Ayarlar'da). */
  detail: string;
  /** Ne yapılacağı, cihazın türüne göre. */
  fix: string;
}

/**
 * Kuantuma dayanıklı eşitlemenin notu (KARMA_MUHUR.md 3.14 › gösterge): hazır cihazda hiçbir şey (korumalar normal
 * kullanımda görünmez, ARAYUZ_KURALLARI.md 5.11). Değilse sade dille ne olduğu ve cihazın türüne göre ne yapılacağı; sebep
 * ayırt edilemiyorsa (eski uygulama mı eski işletim sistemi mi) ikisi birden. Eskiyen eşin başlığı "Güncelleme gerekiyor"
 * der (listede kendi cihaza konan "Bu cihaz" etiketiyle karışmasın): kart başlıkla ne yapılacağını gösterir (DevicesScreen), ayrıntı ve Ayarlar açıklamayı da.
 * - Eş (update-app, update-device): anahtarlarının bir kısmını ya da hiçbirini duyurmamış. Uygulaması algoritma
 *   çevikliğinden (Aralık 2026) önceki sürümse eşitleme hiç yapılmaz: açıklama bunu da söyler.
 * - Bu cihaz: eşlerinden eski (outdated), çalışma ortamı desteklemiyor (update-system) ya da imzayı kaybetti (lost).
 *   runtime: bu cihazın web görünümü nereden güncellenir; system ise (Play'siz, üreticinin web görünümü) yapılamayacak bir
 *   şey istenmez. Başlık alarm dili kullanmaz: eşitleme bugünkü şifrelemeyle korunuyor, eksik olan ek koruma (23 Aralık 2026).
 */
export function quantumNotice(status: QuantumStatus, platform: DevicePlatform, runtime?: RuntimeUpdate): QuantumNotice | undefined {
  switch (status) {
    case 'ready':
      return undefined;
    case 'lost':
      return {
        title: t('Bu cihaz kuantuma dayanıklı imzayı artık kullanamıyor'),
        detail: t('Diğer cihazlar bu cihazdaki değişiklikleri şimdilik almıyor; güncelleyince eşitleme kendiliğinden sürer.'),
        fix: runtime === 'system' && platform === 'android' ? t('Sistem güncellemelerini yükle.') : systemFix(platform),
      };
    case 'outdated':
      return {
        title: t('Bu cihazdaki Codeyzer Pass eski'),
        detail: t('Diğer cihazların daha yeni bir koruma kullanıyor; güncelleyince bu cihaz da kullanır.'),
        fix: t("Codeyzer Pass'i güncelle."),
      };
    case 'update-system':
      return {
        title: t('Kuantuma karşı ek koruma bu cihazda yok'),
        detail: t('Eşitleme bugünkü şifrelemeyle korunuyor. Ek koruma ileride çıkabilecek kuantum bilgisayarlara karşıdır; bu cihaz onu henüz desteklemiyor.'),
        fix:
          runtime === 'system' && platform === 'android'
            ? t('Yapman gereken bir şey yok; destek sistem güncellemesiyle gelirse kendiliğinden açılır.')
            : systemFix(platform),
      };
    case 'update-app':
      return {
        title: t('Güncelleme gerekiyor'),
        detail: t('Güncelleyene kadar bu cihazla eşitleme kuantuma karşı tam korunmaz; Codeyzer Pass sürümü çok eskiyse eşitleme durur.'),
        fix: t("Codeyzer Pass'i güncelle."),
      };
    case 'update-device':
      return {
        title: t('Güncelleme gerekiyor'),
        detail: t('Güncelleyene kadar bu cihazla eşitleme kuantuma karşı tam korunmaz; Codeyzer Pass sürümü çok eskiyse eşitleme durur.'),
        fix: deviceFix(platform),
      };
  }
}

/**
 * Bu cihaz için başka bir kuantuma dayanıklı anahtar bildirildi (KARMA_MUHUR.md 3.14 › çelişki): sabitleme değişmedi,
 * eşitleme ilk doğrulanan anahtarla sürüyor. Saldırı yokken olmaz; ne olduğu ve ne yapılacağı sade dille (5.11).
 */
export function keyConflictNotice(conflict: { reportedBy: string[] } | undefined): QuantumNotice | undefined {
  if (!conflict) return undefined;
  const reporters = conflict.reportedBy.join(', ');
  return {
    title: t('Bu cihaz için başka bir anahtar bildirildi'),
    detail: reporters
      ? t('{devices} bu cihazın kuantuma dayanıklı anahtarını farklı bildirdi. Eşitleme ilk doğrulanan anahtarla sürüyor, diğeri kullanılmıyor.', { devices: reporters })
      : t('Bu cihazın kuantuma dayanıklı anahtarı farklı bildirildi. Eşitleme ilk doğrulanan anahtarla sürüyor, diğeri kullanılmıyor.'),
    fix: t('Tanımadığın ya da kaybettiğin bir cihaz listedeyse onu çıkar.'),
  };
}

/** İşletim sistemi (ya da WebView) mi uygulama mı eski, bilinmiyor: ikisi birden. Bilgisayarda Chromium uygulamayla gelir. */
function deviceFix(platform: DevicePlatform): string {
  if (platform === 'ios') return t("iOS 26'ya (iPad'de iPadOS 26'ya) ve Codeyzer Pass'in son sürümüne güncelle.");
  if (platform === 'android') return t("Android System WebView'i ve Codeyzer Pass'i güncelle.");
  return t("Codeyzer Pass'i güncelle.");
}

/** Uygulama güncel, işletim sistemi (ya da WebView) desteklemiyor. Bilgisayarda Chromium uygulamayla gelir. */
function systemFix(platform: DevicePlatform): string {
  if (platform === 'ios') return t("iOS 26'ya (iPad'de iPadOS 26'ya) güncelle.");
  if (platform === 'android') return t("Android System WebView'i güncelle (Play Store).");
  return t("Codeyzer Pass'i güncelle.");
}
