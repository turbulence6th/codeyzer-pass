import type { PermissionItem } from '../app/permissions';
import { t } from '../i18n/locale';

export interface BackgroundNotice {
  /** Satırın sağındaki durum: varsayılan pil optimizasyonu sistemin kendi adıyla ("Optimize edilmiş"). */
  label: string;
  hint: string;
}

/**
 * Ayarlar › İzinler › Arka planda eşitleme, açılacak sayfası bilinen platformda (Android; ARAYUZ_KURALLARI.md 5.8,
 * ANDROID_UYGULAMASI.md 14.2). Varsayılan pil optimizasyonu (tone: info) bir uyarı değil: eşitleme yalnız gecikebilir,
 * metin hızlandırmanın yolunu açılan sayfanın kendi adlarıyla söyler. Arka plan etkinliği kısıtlanmışsa (denied) iş hiç
 * çalışmaz: uyarı ve kısıtlamanın kalktığı yer. Adlar sistemlerin kendi metinleri: AOSP'nin pil sayfası ("Kısıtlanmamış",
 * Android 14'ten beri "Arka planda kullanıma izin ver"in altında), MIUI ve HyperOS'un Pil tasarrufu ("Kısıtlama yok"),
 * EMUI ve HarmonyOS'un Uygulama başlatma'sı (kapatılan anahtar elle yönetim penceresini açar), Android'in Pil optimizasyonu
 * listesi (satırın ölçtüğü ayar; optimizasyonu kapatan seçenek Huawei'de "İzin verme", AOSP'de "Optimize etme": Huawei'nin "İzin ver"i optimizasyona izin verir). Sayfayı bildirmeyen eski
 * yerel katmanda uygulama bilgisi açılır.
 */
export function backgroundNotice(item: Pick<PermissionItem, 'status' | 'tone' | 'opens'>): BackgroundNotice | undefined {
  if (item.status === 'restricted' && item.tone === 'info') {
    return { label: t('Optimize edilmiş'), hint: optimizedHint(item.opens) };
  }
  if (item.status === 'denied') return { label: t('Kapalı'), hint: restrictedHint(item.opens) };
  return undefined;
}

function optimizedHint(opens: PermissionItem['opens']): string {
  switch (opens) {
    case 'appBattery':
      return t(
        'Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup açılan pil sayfasında "Kısıtlanmamış"ı seç; sayfada "Arka planda kullanıma izin ver" varsa önce anahtarına değil yazısına dokun.'
      );
    case 'batterySaver':
      return t('Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup açılan Pil tasarrufu sayfasında "Kısıtlama yok"u seç.');
    case 'appLaunch':
      return t(
        "Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup açılan Uygulama başlatma listesinde Codeyzer Pass'in anahtarını kapat; açılan pencerede Otomatik başlatma, İkincil başlatma ve Arka planda çalıştır açık kalsın."
      );
    case 'batteryOptimization':
      return t(
        'Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup açılan Pil optimizasyonu listesinde üstten "Tüm uygulamalar"ı seç, Codeyzer Pass\'e dokun ve optimizasyonu kapatan seçeneği seç ("İzin verme" ya da "Optimize etme").'
      );
    default:
      return t('Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup uygulama bilgisinde pil ayarından "Kısıtlanmamış"ı seç.');
  }
}

function restrictedHint(opens: PermissionItem['opens']): string {
  switch (opens) {
    case 'appBattery':
      return t(
        'Arka plan etkinliği kısıtlanmış: uygulama kapalıyken eşitlenmez. Dokunup açılan pil sayfasında "Kısıtlanmamış"ı ya da "Optimize edilmiş"i seç; sayfada "Arka planda kullanıma izin ver" varsa onu aç.'
      );
    case 'batterySaver':
      return t('Arka plan etkinliği kısıtlanmış: uygulama kapalıyken eşitlenmez. Dokunup açılan Pil tasarrufu sayfasında "Kısıtlama yok"u seç.');
    default:
      return t('Arka plan etkinliği kısıtlanmış: uygulama kapalıyken eşitlenmez. Dokunup uygulama bilgisinde pil ayarından kısıtlamayı kaldır.');
  }
}
