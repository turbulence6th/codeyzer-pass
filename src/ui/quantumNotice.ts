import type { QuantumStatus } from '../app/quantum';
import type { DeviceView } from '../app/VaultApp';
import type { DevicePlatform } from '../core';
import { listNames, t } from '../i18n/locale';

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
 * - Eş (update-system): Codeyzer Pass sürümünü duyurmuş ve sürümü güncel, eksik olan sistemi (27 Aralık 2026): "Güncelleme
 *   gerekiyor" denmez, o cihazın kendi Ayarlar'ında gördüğü not çıkar.
 * - Bu cihaz: eşlerinden eski (outdated), çalışma ortamı desteklemiyor (update-system) ya da imzayı kaybetti (lost).
 *   Android'de web görünümü her cihazda Play'den güncellenmez (Huawei'nin kendi WebView'ı; 27 Aralık 2026): yapılamayacak bir
 *   şey istenmez. Başlık alarm dili kullanmaz: eşitleme bugünkü şifrelemeyle korunuyor, eksik olan ek koruma (23 Aralık 2026).
 */
export function quantumNotice(status: QuantumStatus, platform: DevicePlatform): QuantumNotice | undefined {
  switch (status) {
    case 'ready':
      return undefined;
    case 'lost':
      return {
        title: t('Bu cihaz kuantuma dayanıklı imzayı artık kullanamıyor'),
        detail: t('Diğer cihazlar bu cihazdaki değişiklikleri şimdilik almıyor; güncelleyince eşitleme kendiliğinden sürer.'),
        fix: platform === 'android' ? t('Sistem güncellemesi varsa yükle.') : systemFix(platform),
      };
    case 'outdated':
      return {
        title: t('Bu cihazdaki Codeyzer Pass eski'),
        detail: t('Diğer cihazların daha yeni bir koruma kullanıyor; güncelleyince bu cihaz da kullanır.'),
        fix: t("Codeyzer Pass'i güncelle."),
      };
    case 'update-system':
      return {
        title: t('Kuantuma karşı ek koruma yok'),
        detail: t('Eşitleme bugünkü şifrelemeyle korunuyor. Ek koruma ileride çıkabilecek kuantum bilgisayarlara karşıdır; bu cihaz onu henüz desteklemiyor.'),
        fix: platform === 'android' ? t('Sistem güncellemesi varsa yükle.') : systemFix(platform),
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
 * Ayarlar › Eşitleme'nin kuantum satırı bütün kasaya göre (KARMA_MUHUR.md 3.14 › gösterge; kullanıcının kararı, 26 Aralık
 * 2026: kasa en zayıf cihazı kadar korunur):
 * - self: bu cihaz desteklemiyor ya da eşlerinden eski (quantumNotice); eşlere bakılmaz.
 * - on: bu cihaz ve listedeki bütün eşler hazır. Tek cihazlı kasada satır yok (eşitleme yok).
 * - missing: bu cihaz hazır, adları verilen eşler değil (listedeki sırayla).
 * Kendi kaydı eş sayılmaz; liste yalnız güvenilen cihazlardır (çıkarılan ve kendini çıkaran yok). Anahtar çelişkisi olan eş
 * durumuna göre sayılır: hazırsa eksik değildir (eşitleme ilk doğrulanan anahtarla kuantuma karşı korunmaya devam eder,
 * çelişkinin notu Cihazlar'dadır), anahtarı hiç duyurulmamışsa durumu zaten hazır değildir. Bu cihaz bilinmiyorsa satır yok.
 */
export type QuantumOverview = { kind: 'self'; status: QuantumStatus } | { kind: 'on' } | { kind: 'missing'; names: string[] };

export function quantumOverview(devices: readonly Pick<DeviceView, 'isSelf' | 'quantum' | 'info'>[]): QuantumOverview | undefined {
  const self = devices.find((device) => device.isSelf);
  if (!self) return undefined;
  if (self.quantum !== 'ready') return { kind: 'self', status: self.quantum };
  const peers = devices.filter((device) => !device.isSelf);
  // Tek cihazlı kasada eşitleme yok: "bütün cihazlarının arasında" demek yersiz, satır çıkmaz
  if (peers.length === 0) return undefined;
  const names = peers.filter((device) => device.quantum !== 'ready').map((device) => device.info.name);
  return names.length === 0 ? { kind: 'on' } : { kind: 'missing', names };
}

/** Kuantum satırının metni; tone: açıkken sakin görünür (alarm rengi yok, ARAYUZ_KURALLARI.md 5.11). */
export interface QuantumRowNotice {
  tone: 'self' | 'on' | 'missing';
  title: string;
  detail: string;
}

export function quantumRowNotice(overview: QuantumOverview, platform: DevicePlatform): QuantumRowNotice {
  switch (overview.kind) {
    case 'self': {
      // self yalnız hazır olmayan durumda: not hep vardır
      const notice = quantumNotice(overview.status, platform)!;
      return { tone: 'self', title: notice.title, detail: `${notice.detail} ${notice.fix}` };
    }
    case 'on':
      return {
        tone: 'on',
        title: t('Kuantuma karşı ek koruma açık'),
        detail: t('Bütün cihazlarının arasındaki eşitleme, ileride çıkabilecek kuantum bilgisayarlara karşı da şifreli.'),
      };
    case 'missing':
      return {
        tone: 'missing',
        title: t('Kuantuma karşı ek koruma eksik'),
        // Tekilde adı, çoğulda sayı ve adlar: iki ayrı tam cümle (DIL_DESTEGI.md 16.5)
        detail:
          overview.names.length === 1
            ? t('{name} bunu desteklemiyor; onunla eşitleme bugünkü şifrelemeyle korunuyor. Ne yapacağın Cihazlar ekranında yazıyor.', { name: overview.names[0] })
            : t('{count} cihazın bunu desteklemiyor: {names}. Onlarla eşitleme bugünkü şifrelemeyle korunuyor. Ne yapacağın Cihazlar ekranında yazıyor.', {
                count: overview.names.length,
                names: listNames(overview.names),
              }),
      };
  }
}

/**
 * Eşin ayrıntısındaki "Kuantuma karşı korunuyor" satırı: eş hazır ve anahtar çelişkisi yok. Çelişki ya da desteklememe notu
 * varsa satır yerine o görünür.
 */
export function peerProtected(device: Pick<DeviceView, 'quantum' | 'keyConflict'>): boolean {
  return device.quantum === 'ready' && !device.keyConflict;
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
  if (platform === 'android') return t("Codeyzer Pass'in ya da sistemin güncellemesi varsa yükle.");
  return t("Codeyzer Pass'i güncelle.");
}

/** Uygulama güncel, işletim sistemi desteklemiyor (Android yukarıda). Bilgisayarda Chromium uygulamayla gelir. */
function systemFix(platform: DevicePlatform): string {
  if (platform === 'ios') return t("iOS 26'ya (iPad'de iPadOS 26'ya) güncelle.");
  return t("Codeyzer Pass'i güncelle.");
}
