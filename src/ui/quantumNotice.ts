import type { QuantumStatus } from '../app/quantum';
import type { DevicePlatform } from '../core';
import { t } from '../i18n/locale';

export interface QuantumNotice {
  /** Ne olduğu (cihazın satırında ve Ayarlar'da). */
  title: string;
  /** Kısa açıklama (cihazın ayrıntısında ve Ayarlar'da). */
  detail: string;
  /** Ne yapılacağı, cihazın türüne göre. */
  fix: string;
}

/**
 * Kuantuma dayanıklı eşitlemeyi desteklemeyen cihazın notu (KARMA_MUHUR.md 3.14 › gösterge): hazır cihazda hiçbir şey
 * (korumalar normal kullanımda görünmez, ARAYUZ_KURALLARI.md 5.11). Değilse sade dille ne olduğu ve cihazın türüne göre
 * ne yapılacağı; sebep ayırt edilemiyorsa (eski uygulama mı eski işletim sistemi mi) ikisi birden.
 */
export function quantumNotice(status: QuantumStatus, platform: DevicePlatform): QuantumNotice | undefined {
  if (status === 'ready') return undefined;
  if (status === 'lost') {
    return {
      title: t('Bu cihaz kuantuma dayanıklı imzayı artık kullanamıyor'),
      detail: t('Diğer cihazlar bu cihazdaki değişiklikleri şimdilik almıyor; güncelleyince eşitleme kendiliğinden sürer.'),
      fix: systemFix(platform),
    };
  }
  return {
    title: t('Bu cihazla eşitleme kuantuma karşı korunmuyor'),
    detail: t('Bu cihazla giden değişiklikler klasik şifrelemeyle korunur; ileride çıkacak kuantum bilgisayarlara karşı dayanıklı değildir.'),
    fix: status === 'update-app' ? t("Codeyzer Pass'i güncelle.") : status === 'update-system' ? systemFix(platform) : deviceFix(platform),
  };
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
