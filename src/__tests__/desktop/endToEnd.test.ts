// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { endToEndAuth, endToEndMode } from '../../../desktop/src/endToEnd';

/**
 * Uçtan uca test kipi (scripts/uctan-uca, TEST_STRATEJISI.md 9.6): sistemin doğrulama penceresi (Windows Hello, polkit,
 * Touch ID) test elle dokunmadan koşsun diye kendiliğinden onaylanır. Yalnız geliştirme çalıştırmasında (`electron .`,
 * process.defaultApp; inceleme bulgusu H3) ve uctan-uca- profilinde: paketli uygulama bayrağı yok sayar, gerçek profiller
 * bu kiple açılmaz.
 */
describe('uçtan uca test kipi', () => {
  it('geliştirme çalıştırmasında bayrak ve uctan-uca- profiliyle açılır', () => {
    expect(endToEndMode(['electron', '.', '--uctan-uca', '--profil=uctan-uca-mac'], true, 'uctan-uca-mac')).toBe(true);
  });

  it('bayrak yoksa kapalıdır', () => {
    expect(endToEndMode(['electron', '.', '--profil=uctan-uca-mac'], true, 'uctan-uca-mac')).toBe(false);
  });

  it('geliştirme çalıştırması değilse (paketli uygulama, adı "electron" yapılmış olsa da) bayrak yok sayılır', () => {
    expect(endToEndMode(['Codeyzer Pass', '--uctan-uca', '--profil=uctan-uca-mac'], false, 'uctan-uca-mac')).toBe(false);
    expect(endToEndMode(['electron', '--uctan-uca'], false, undefined)).toBe(false);
  });

  it.each([undefined, 'deneme', 'uctan-uc', 'b-uctan-uca-x'])('profil uctan-uca- ile başlamıyorsa açılmaz (%s): gerçek kasa bu kiple açılmasın', (profile) => {
    expect(() => endToEndMode(['electron', '.', '--uctan-uca'], true, profile)).toThrow(/uctan-uca-/);
  });

  it('test doğrulaması her zaman onaylar, kurulu sayılır, anahtarı sisteme bağlamaz', async () => {
    const auth = endToEndAuth();
    await expect(auth.verify('Kasanın kilidini aç')).resolves.toBeUndefined();
    await expect(auth.readiness()).resolves.toEqual({ ready: true });
    expect(auth.binding).toBeUndefined();
  });
});
