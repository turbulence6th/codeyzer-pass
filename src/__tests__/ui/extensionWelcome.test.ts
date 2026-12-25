// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { autoPairNow, isWelcomePage, opensWelcome, tabFocused, welcomePagePath, welcomeView } from '../../ui/extensionWelcome';

const kapali = { connected: false, paired: false, unlocked: false };
const eslesmemis = { connected: true, paired: false, unlocked: false };
const kilitli = { connected: true, paired: true, unlocked: false };

describe('Eklentinin karşılama sekmesi (CHROME_EKLENTISI.md 6.6)', () => {
  it('yalnız ilk kurulumda açılır; güncellemede ve Chrome güncellenince açılmaz', () => {
    expect(opensWelcome('install')).toBe(true);
    expect(opensWelcome('update')).toBe(false);
    expect(opensWelcome('chrome_update')).toBe(false);
    expect(opensWelcome('shared_module_update')).toBe(false);
  });

  it('sayfası açılır pencerenin sayfasıdır, adresindeki işaretle tanınır', () => {
    expect(welcomePagePath).toBe('index.html?karsilama=1');
    expect(isWelcomePage('?karsilama=1')).toBe(true);
    expect(isWelcomePage('')).toBe(false);
    expect(isWelcomePage('?karsilama=0')).toBe(false);
  });

  const ilk = { welcome: true, status: eslesmemis, tries: 0, notReady: false, focused: true };

  it('eşleştirmeyi kendisi bir kez başlatır: ancak uygulama çalışıp tarayıcı onaylı değilken', () => {
    expect(autoPairNow(ilk)).toBe(true);
    // Bir kez: reddedilince ya da cevapsız kalınca yeniden açılmaz (art arda pencere kullanıcıyı onaya itmesin, 6.6)
    expect(autoPairNow({ ...ilk, tries: 1 })).toBe(false);
    // Uygulama kapalıysa beklenir: açılınca başlar
    expect(autoPairNow({ ...ilk, status: kapali })).toBe(false);
    expect(autoPairNow({ ...ilk, status: kilitli })).toBe(false);
    // Açılır pencere kendiliğinden başlatmaz: "Bağla" düğmesi
    expect(autoPairNow({ ...ilk, welcome: false })).toBe(false);
    expect(autoPairNow({ ...ilk, status: undefined })).toBe(false);
  });

  it('uygulama henüz açılıyorsa (hazır değil, ret değil) bir kez daha dener', () => {
    expect(autoPairNow({ ...ilk, tries: 1, notReady: true })).toBe(true);
    // Yalnız bir kez daha: ikinci "hazır değil"den sonra "Bağla" düğmesi
    expect(autoPairNow({ ...ilk, tries: 2, notReady: true })).toBe(false);
  });

  it('sekme önde ve odaktayken başlatır: Chrome eşitlemesiyle başka bilgisayara kurulan eklenti kimsenin önünde olmayan onay açmaz', () => {
    expect(autoPairNow({ ...ilk, focused: false })).toBe(false);
    expect(autoPairNow({ ...ilk, tries: 1, notReady: true, focused: false })).toBe(false);
    expect(tabFocused({ visibilityState: 'visible', hasFocus: () => true })).toBe(true);
    expect(tabFocused({ visibilityState: 'visible', hasFocus: () => false })).toBe(false);
    expect(tabFocused({ visibilityState: 'hidden', hasFocus: () => true })).toBe(false);
  });

  it('eşleşince kasanın listesi yerine "bağlandı" (sekmede sitenin hesapları olmaz); kasa yoksa önce o söylenir', () => {
    expect(welcomeView(kilitli)).toBe('bagli');
    expect(welcomeView({ ...kilitli, unlocked: true })).toBe('bagli');
    expect(welcomeView({ ...kilitli, noVault: true })).toBe('kasa-yok');
    expect(welcomeView(eslesmemis)).toBeUndefined();
    expect(welcomeView(kapali)).toBeUndefined();
  });
});
