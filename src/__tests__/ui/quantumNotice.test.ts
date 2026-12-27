// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { keyConflictNotice, quantumNotice } from '../../ui/quantumNotice';
import { setLanguage } from '../../i18n/locale';

// Kuantuma dayanıklı eşitlemeyi desteklemeyen cihazın notu (KARMA_MUHUR.md 3.14 › gösterge; ARAYUZ_KURALLARI.md 5.11):
// hazır cihazda hiçbir şey; değilse sade dille ne olduğu ve cihaz türüne göre ne yapılacağı, alarm dili yok.

describe('kuantuma dayanıklı eşitleme notu', () => {
  afterEach(() => setLanguage('tr'));

  it('hazır cihazda not yok', () => {
    expect(quantumNotice('ready', 'ios')).toBeUndefined();
    expect(quantumNotice('ready', 'macos')).toBeUndefined();
  });

  it('desteklemeyen eş: güncel değil, ne olduğu ve türe göre çözüm; sebep ayırt edilemezse ikisi birden', () => {
    const iphone = quantumNotice('update-device', 'ios');
    expect(iphone?.title).toBe('Güncelleme gerekiyor');
    // Uygulaması algoritma çevikliğinden önceki sürümse eşitleme hiç yapılmaz: açıklama bunu da söyler
    expect(iphone?.detail).toBe('Güncelleyene kadar bu cihazla eşitleme kuantuma karşı tam korunmaz; Codeyzer Pass sürümü çok eskiyse eşitleme durur.');
    expect(iphone?.fix).toBe("iOS 26'ya (iPad'de iPadOS 26'ya) ve Codeyzer Pass'in son sürümüne güncelle.");
    // Android: uygulama mı sistem mi eski bilinmez; WebView'i güncellemek her cihazda yapılamaz (Huawei, Play'siz; 27 Aralık 2026)
    expect(quantumNotice('update-device', 'android')?.fix).toBe("Codeyzer Pass'in ya da sistemin güncellemesi varsa yükle.");
    for (const bilgisayar of ['macos', 'windows', 'linux'] as const) {
      expect(quantumNotice('update-device', bilgisayar)?.fix).toBe("Codeyzer Pass'i güncelle.");
    }
  });

  it('işletim sistemi destekliyor, uygulama eski: yalnız uygulamayı güncelle', () => {
    expect(quantumNotice('update-app', 'ios')?.title).toBe('Güncelleme gerekiyor');
    expect(quantumNotice('update-app', 'ios')?.detail).toBe(quantumNotice('update-device', 'ios')?.detail);
    expect(quantumNotice('update-app', 'ios')?.fix).toBe("Codeyzer Pass'i güncelle.");
    expect(quantumNotice('update-app', 'android')?.fix).toBe("Codeyzer Pass'i güncelle.");
  });

  it('sürümünü duyurmuş eşte sebep sistem (27 Aralık 2026): "Güncelleme gerekiyor" yok, o cihazın kendi Ayarlar\'ındaki not', () => {
    const iphone = quantumNotice('update-system', 'ios');
    expect(iphone?.title).toBe('Kuantuma karşı ek koruma yok');
    expect(iphone?.fix).toBe("iOS 26'ya (iPad'de iPadOS 26'ya) güncelle.");
    expect(quantumNotice('update-system', 'android')?.fix).toBe('Sistem güncellemesi varsa yükle.');
    setLanguage('en');
    expect(quantumNotice('update-system', 'android')).toEqual({
      title: 'No extra protection against quantum computers',
      detail: 'Sync is protected with today’s encryption. The extra protection is against quantum computers that may come in the future; this device doesn’t support it yet.',
      fix: 'Install a system update if there is one.',
    });
  });

  it('bu cihaz eşlerinden eski (outdated): uygulamayı güncelle, eşitleme sürer', () => {
    for (const platform of ['ios', 'android', 'macos', 'windows', 'linux'] as const) {
      const notice = quantumNotice('outdated', platform);
      expect(notice?.title).toBe('Bu cihazdaki Codeyzer Pass eski');
      expect(notice?.detail).toBe('Diğer cihazların daha yeni bir koruma kullanıyor; güncelleyince bu cihaz da kullanır.');
      expect(notice?.fix).toBe("Codeyzer Pass'i güncelle.");
    }
  });

  it('bu cihaz desteklemiyor: sakin başlık, bugünkü korumanın sürdüğü ve işletim sistemini ya da WebView\'i güncellemek', () => {
    const notice = quantumNotice('update-system', 'ios');
    // Alarm dili yok: eşitleme bugünkü şifrelemeyle korunuyor, eksik olan ek koruma (ARAYUZ_KURALLARI.md 5.11)
    expect(notice?.title).toBe('Kuantuma karşı ek koruma yok');
    expect(notice?.detail).toBe(
      'Eşitleme bugünkü şifrelemeyle korunuyor. Ek koruma ileride çıkabilecek kuantum bilgisayarlara karşıdır; bu cihaz onu henüz desteklemiyor.'
    );
    expect(notice?.fix).toBe("iOS 26'ya (iPad'de iPadOS 26'ya) güncelle.");
    expect(quantumNotice('update-system', 'windows')?.fix).toBe("Codeyzer Pass'i güncelle.");
  });

  it('Android bu cihaz: yapılamayacak bir şey istenmez (WebView her cihazda Play\'den güncellenmez; Huawei, 27 Aralık 2026)', () => {
    expect(quantumNotice('update-system', 'android')?.fix).toBe('Sistem güncellemesi varsa yükle.');
    expect(quantumNotice('lost', 'android')?.fix).toBe('Sistem güncellemesi varsa yükle.');
  });

  it('ML-DSA\'yı artık çalıştıramayan cihaz: eşlerin değişikliklerini almadığı sade dille', () => {
    const notice = quantumNotice('lost', 'android');
    expect(notice?.title).toBe('Bu cihaz kuantuma dayanıklı imzayı artık kullanamıyor');
    expect(notice?.detail).toBe("Diğer cihazlar bu cihazdaki değişiklikleri şimdilik almıyor; güncelleyince eşitleme kendiliğinden sürer.");
    expect(notice?.fix).toBe('Sistem güncellemesi varsa yükle.');
  });

  it('anahtar çelişkisi: bildirenlerin adı, ne olduğu ve ne yapılacağı sade dille; çelişki yoksa not yok', () => {
    expect(keyConflictNotice(undefined)).toBeUndefined();
    const notice = keyConflictNotice({ reportedBy: ['Tablet'] });
    expect(notice?.title).toBe('Bu cihaz için başka bir anahtar bildirildi');
    expect(notice?.detail).toBe('Tablet bu cihazın kuantuma dayanıklı anahtarını farklı bildirdi. Eşitleme ilk doğrulanan anahtarla sürüyor, diğeri kullanılmıyor.');
    expect(notice?.fix).toBe('Tanımadığın ya da kaybettiğin bir cihaz listedeyse onu çıkar.');
    expect(keyConflictNotice({ reportedBy: [] })?.detail).toBe(
      'Bu cihazın kuantuma dayanıklı anahtarı farklı bildirildi. Eşitleme ilk doğrulanan anahtarla sürüyor, diğeri kullanılmıyor.'
    );
    setLanguage('en');
    expect(keyConflictNotice({ reportedBy: ['Tablet', 'x'] })?.detail).toBe(
      'Tablet, x reported a different quantum-resistant key for this device. Sync continues with the key verified first; the other one isn’t used.'
    );
  });

  it('İngilizce', () => {
    setLanguage('en');
    const notice = quantumNotice('update-device', 'android');
    expect(notice?.title).toBe('Update needed');
    expect(notice?.detail).toBe(
      'Until it’s updated, sync with this device isn’t fully protected against quantum computers; if its Codeyzer Pass version is very old, sync stops.'
    );
    expect(notice?.fix).toBe('Install any Codeyzer Pass or system update that’s available.');
    expect(quantumNotice('outdated', 'macos')?.title).toBe('Codeyzer Pass on this device is out of date');
    expect(quantumNotice('update-system', 'ios')?.title).toBe('No extra protection against quantum computers');
    expect(quantumNotice('update-system', 'android')?.fix).toBe('Install a system update if there is one.');
  });
});
