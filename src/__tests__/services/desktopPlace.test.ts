import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n/locale';
import { desktopPlace } from '../../services/desktopLink/desktopPlace';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0';

afterEach(() => {
  setLanguage('tr');
});

/** Yer adı ek almış sözcük olarak cümleye yerleştirilmez: her yer için tam cümle, o anki dilde (AGENTS.md 16.5). */
describe('eklentinin metinlerinde masaüstü uygulamasının yeri', () => {
  it("Mac'te Mac'in cümlesi, Windows'ta ve Linux'ta bilgisayarınki", () => {
    expect(desktopPlace(MAC).mac).toBe(true);
    expect(desktopPlace(WINDOWS).mac).toBe(false);
    expect(desktopPlace(MAC).t("Mac'te onay bekleniyor…", 'Bilgisayarda onay bekleniyor…')).toBe("Mac'te onay bekleniyor…");
    expect(desktopPlace(WINDOWS).t("Mac'te onay bekleniyor…", 'Bilgisayarda onay bekleniyor…')).toBe('Bilgisayarda onay bekleniyor…');
  });

  it('o anki dilde, değerleriyle', () => {
    setLanguage('en');
    expect(desktopPlace(MAC).t("Mac'te {method} bekleniyor…", 'Bilgisayarda {method} bekleniyor…', { method: 'Touch ID' })).toBe(
      'Waiting for Touch ID on your Mac…',
    );
    expect(desktopPlace(WINDOWS).t("Mac'te uygulamayı aç; menü çubuğunda çalışır.", 'Bilgisayarda uygulamayı aç; bildirim alanında çalışır.')).toBe(
      'Open the app on your computer; it runs in the notification area.',
    );
  });
});
