// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { backgroundNotice } from '../../ui/backgroundNotice';
import { setLanguage } from '../../i18n/locale';

// Ayarlar › İzinler › Arka planda eşitleme (Android; ARAYUZ_KURALLARI.md 5.8, ANDROID_UYGULAMASI.md 14.2): varsayılan pil
// optimizasyonu bir sorun değil, bilgidir; satır dokununca açılacak sayfanın kendi adlarıyla ne seçileceğini söyler.

describe('arka planda eşitleme notu', () => {
  afterEach(() => setLanguage('tr'));

  it('açıksa ya da bilinmiyorsa not yok', () => {
    expect(backgroundNotice({ status: 'granted', opens: 'appBattery' })).toBeUndefined();
    expect(backgroundNotice({ status: 'unknown' })).toBeUndefined();
  });

  it('varsayılan pil optimizasyonu: sistemin adıyla "Optimize edilmiş", eşitlemenin gecikebileceği ve açılan sayfada ne seçileceği', () => {
    const pil = backgroundNotice({ status: 'restricted', tone: 'info', opens: 'appBattery' });
    expect(pil?.label).toBe('Optimize edilmiş');
    expect(pil?.hint).toBe(
      'Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup açılan pil sayfasında "Kısıtlanmamış"ı seç; sayfada "Arka planda kullanıma izin ver" varsa önce anahtarına değil yazısına dokun.'
    );
    expect(backgroundNotice({ status: 'restricted', tone: 'info', opens: 'batterySaver' })?.hint).toBe(
      'Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup açılan Pil tasarrufu sayfasında "Kısıtlama yok"u seç.'
    );
    expect(backgroundNotice({ status: 'restricted', tone: 'info', opens: 'appLaunch' })?.hint).toBe(
      "Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup açılan Uygulama başlatma listesinde Codeyzer Pass'in anahtarını kapat; açılan pencerede Otomatik başlatma, İkincil başlatma ve Arka planda çalıştır açık kalsın."
    );
    // Satırın ölçtüğü ayarın listesi (Huawei'de ilk sayfa): seçim yapılınca satır güncellenir; Huawei'de "İzin ver" optimizasyona izin verir, istenen "İzin verme"
    expect(backgroundNotice({ status: 'restricted', tone: 'info', opens: 'batteryOptimization' })?.hint).toBe(
      'Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup açılan Pil optimizasyonu listesinde üstten "Tüm uygulamalar"ı seç, Codeyzer Pass\'e dokun ve optimizasyonu kapatan seçeneği seç ("İzin verme" ya da "Optimize etme").'
    );
    const bilgi = 'Uygulama kapalıyken eşitleme gecikebilir. Hızlanması için dokunup uygulama bilgisinde pil ayarından "Kısıtlanmamış"ı seç.';
    expect(backgroundNotice({ status: 'restricted', tone: 'info', opens: 'appDetails' })?.hint).toBe(bilgi);
    // Eski yerel katman sayfayı bildirmez: uygulama bilgisi açılır
    expect(backgroundNotice({ status: 'restricted', tone: 'info' })?.hint).toBe(bilgi);
  });

  it('arka plan etkinliği kısıtlanmış: uyarı ve açılan sayfada kısıtlamanın nasıl kalkacağı; durum "Kapalı"', () => {
    const pil = backgroundNotice({ status: 'denied', opens: 'appBattery' });
    expect(pil?.label).toBe('Kapalı');
    expect(pil?.hint).toBe(
      'Arka plan etkinliği kısıtlanmış: uygulama kapalıyken eşitlenmez. Dokunup açılan pil sayfasında "Kısıtlanmamış"ı ya da "Optimize edilmiş"i seç; sayfada "Arka planda kullanıma izin ver" varsa onu aç.'
    );
    expect(backgroundNotice({ status: 'denied', opens: 'batterySaver' })?.hint).toBe(
      'Arka plan etkinliği kısıtlanmış: uygulama kapalıyken eşitlenmez. Dokunup açılan Pil tasarrufu sayfasında "Kısıtlama yok"u seç.'
    );
    const bilgi = 'Arka plan etkinliği kısıtlanmış: uygulama kapalıyken eşitlenmez. Dokunup uygulama bilgisinde pil ayarından kısıtlamayı kaldır.';
    expect(backgroundNotice({ status: 'denied', opens: 'appDetails' })?.hint).toBe(bilgi);
    expect(backgroundNotice({ status: 'denied' })?.hint).toBe(bilgi);
  });

  it('İngilizcesi sistemin İngilizce adlarıyla', () => {
    setLanguage('en');
    const pil = backgroundNotice({ status: 'restricted', tone: 'info', opens: 'appBattery' });
    expect(pil?.label).toBe('Optimized');
    expect(pil?.hint).toContain('"Unrestricted"');
    expect(pil?.hint).toContain('"Allow background usage"');
    expect(backgroundNotice({ status: 'restricted', tone: 'info', opens: 'batterySaver' })?.hint).toContain('"No restrictions"');
    expect(backgroundNotice({ status: 'restricted', tone: 'info', opens: 'appLaunch' })?.hint).toContain('App launch');
    const liste = backgroundNotice({ status: 'restricted', tone: 'info', opens: 'batteryOptimization' })?.hint;
    expect(liste).toContain('Battery optimization');
    expect(liste).toContain('"All apps"');
    // Huawei'nin "İzin ver"i optimizasyona izin verir (yavaş durum): yönerge optimizasyonu kapatanı söyler
    expect(liste).not.toMatch(/"Allow"/);
  });
});
