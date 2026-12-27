// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { endToEndAuth, endToEndMode, FAKE_DRIVE_ARG, fakeDriveInRenderer, fakeDriveOrigin } from '../../../desktop/src/endToEnd';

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

/**
 * Sahte Google Drive (scripts/uctan-uca/sahte-drive.mjs, TEST_STRATEJISI.md 9.6): Drive'ın isteklerini kullanıcının
 * hesabı yerine deneme ortamındaki sunucuya yönelten adres. Yalnız uçtan uca test kipinde okunur: kip kapalıyken (paketli
 * uygulama, normal geliştirme çalıştırması) ortam değişkeni yok sayılır, Drive gerçek Google'a gider.
 */
describe('sahte Google Drive adresi (CZ_SAHTE_DRIVE)', () => {
  it('test kipi kapalıyken ortam değişkeni yok sayılır', () => {
    expect(fakeDriveOrigin(false, { CZ_SAHTE_DRIVE: 'http://cz-abc-drive:8080' })).toBeUndefined();
    expect(fakeDriveOrigin(false, { CZ_SAHTE_DRIVE: 'çöp' })).toBeUndefined();
  });

  it('test kipinde değişken yoksa ya da boşsa sahte Drive yok', () => {
    expect(fakeDriveOrigin(true, {})).toBeUndefined();
    expect(fakeDriveOrigin(true, { CZ_SAHTE_DRIVE: '' })).toBeUndefined();
  });

  it('test kipinde verilen adresin kökü kullanılır', () => {
    expect(fakeDriveOrigin(true, { CZ_SAHTE_DRIVE: 'http://cz-abc-drive:8080' })?.href).toBe('http://cz-abc-drive:8080/');
    expect(fakeDriveOrigin(true, { CZ_SAHTE_DRIVE: 'http://127.0.0.1:9000/' })?.href).toBe('http://127.0.0.1:9000/');
  });

  it.each(['çöp', 'ftp://cz-abc-drive', 'http://cz-abc-drive:8080/yol', 'http://kim:parola@cz-abc-drive', 'http://cz-abc-drive/?q=1'])(
    'test kipinde geçersiz adres açılışı durdurur (%s): yanlış yere istek gitmesin',
    (value) => {
      expect(() => fakeDriveOrigin(true, { CZ_SAHTE_DRIVE: value })).toThrow(/CZ_SAHTE_DRIVE/);
    }
  );

  it('arayüz sahte Drive’ı yalnız ana sürecin eklediği argümandan bilir', () => {
    expect(fakeDriveInRenderer(['electron', `${FAKE_DRIVE_ARG}`])).toBe(true);
    expect(fakeDriveInRenderer(['electron', '--uctan-uca'])).toBe(false);
  });
});
