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

  it('desteklemeyen eş: ne olduğu ve türe göre çözüm; sebep ayırt edilemezse ikisi birden', () => {
    const iphone = quantumNotice('update-device', 'ios');
    expect(iphone?.title).toBe('Bu cihazla eşitleme kuantuma karşı korunmuyor');
    expect(iphone?.detail).toBe(
      'Bu cihazla giden değişiklikler klasik şifrelemeyle korunur; ileride çıkacak kuantum bilgisayarlara karşı dayanıklı değildir.'
    );
    expect(iphone?.fix).toBe("iOS 26'ya (iPad'de iPadOS 26'ya) ve Codeyzer Pass'in son sürümüne güncelle.");
    expect(quantumNotice('update-device', 'android')?.fix).toBe("Android System WebView'i ve Codeyzer Pass'i güncelle.");
    for (const bilgisayar of ['macos', 'windows', 'linux'] as const) {
      expect(quantumNotice('update-device', bilgisayar)?.fix).toBe("Codeyzer Pass'i güncelle.");
    }
  });

  it('işletim sistemi destekliyor, uygulama eski: yalnız uygulamayı güncelle', () => {
    expect(quantumNotice('update-app', 'ios')?.fix).toBe("Codeyzer Pass'i güncelle.");
    expect(quantumNotice('update-app', 'android')?.fix).toBe("Codeyzer Pass'i güncelle.");
  });

  it('bu cihaz desteklemiyor: uygulama güncel, işletim sistemini ya da WebView\'i güncelle', () => {
    expect(quantumNotice('update-system', 'ios')?.fix).toBe("iOS 26'ya (iPad'de iPadOS 26'ya) güncelle.");
    expect(quantumNotice('update-system', 'android')?.fix).toBe("Android System WebView'i güncelle (Play Store).");
    expect(quantumNotice('update-system', 'windows')?.fix).toBe("Codeyzer Pass'i güncelle.");
    expect(quantumNotice('update-system', 'ios')?.title).toBe('Bu cihazla eşitleme kuantuma karşı korunmuyor');
  });

  it('ML-DSA\'yı artık çalıştıramayan cihaz: eşlerin değişikliklerini almadığı sade dille', () => {
    const notice = quantumNotice('lost', 'android');
    expect(notice?.title).toBe('Bu cihaz kuantuma dayanıklı imzayı artık kullanamıyor');
    expect(notice?.detail).toBe("Diğer cihazlar bu cihazdaki değişiklikleri şimdilik almıyor; güncelleyince eşitleme kendiliğinden sürer.");
    expect(notice?.fix).toBe("Android System WebView'i güncelle (Play Store).");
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
    expect(notice?.title).toBe('Sync with this device isn’t protected against quantum computers');
    expect(notice?.fix).toBe('Update Android System WebView and Codeyzer Pass.');
  });
});
