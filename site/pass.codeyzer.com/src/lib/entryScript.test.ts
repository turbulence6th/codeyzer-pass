import { describe, expect, it, vi } from 'vitest';
import { LANG_PREF_KEY, entryScript, prefSaverScript } from './entryScript';

const TARGETS = { tr: '/tr/', en: '/en/' };

/** Kökün betiğini sahte tarayıcıda koşturur; gidilen adresi döndürür. */
function enter({
  saved = null as string | null,
  languages = [] as string[],
  storageThrows = false,
  search = '',
  hash = '',
}): string {
  let to = '';
  const localStorage = {
    getItem: (key: string) => {
      if (storageThrows) throw new Error('engelli');
      return key === LANG_PREF_KEY ? saved : null;
    },
  };
  const navigator = { languages, language: languages[0] ?? '' };
  const location = { search, hash, replace: (url: string) => (to = url) };
  new Function('localStorage', 'navigator', 'location', entryScript(TARGETS))(localStorage, navigator, location);
  return to;
}

describe('kökün yönlendirmesi', () => {
  it('önce dil menüsünde kaydedilen tercih', () => {
    expect(enter({ saved: 'en', languages: ['tr-TR'] })).toBe('/en/');
    expect(enter({ saved: 'tr', languages: ['en-US'] })).toBe('/tr/');
  });

  it('tercih yoksa ya da tanınmıyorsa tarayıcının dilleri sırayla', () => {
    expect(enter({ languages: ['tr-TR', 'en'] })).toBe('/tr/');
    expect(enter({ saved: 'xx', languages: ['de-DE', 'en-GB'] })).toBe('/en/');
  });

  it('desteklenmeyen dil ve boş liste İngilizceye düşer', () => {
    expect(enter({ languages: ['de-DE'] })).toBe('/en/');
    expect(enter({ languages: [] })).toBe('/en/');
  });

  it('depolama engelliyse tarayıcının diline bakar', () => {
    expect(enter({ storageThrows: true, languages: ['tr'] })).toBe('/tr/');
  });

  it('sorgu ve parça taşınır', () => {
    expect(enter({ languages: ['tr'], search: '?utm_source=x', hash: '#faq' })).toBe('/tr/?utm_source=x#faq');
  });
});

describe('dil tercihini yazan betik', () => {
  function click(target: unknown) {
    let handler: ((event: { target: unknown }) => void) | undefined;
    const setItem = vi.fn();
    const document = { addEventListener: (_type: string, fn: typeof handler) => (handler = fn) };
    class Element {}
    new Function('document', 'localStorage', 'Element', prefSaverScript())(document, { setItem }, Element);
    const element = Object.assign(new Element(), target as object);
    handler?.({ target: element });
    return setItem;
  }

  it('menüde bir dil seçilince kaydeder', () => {
    const option = { getAttribute: () => 'en' };
    const setItem = click({ closest: () => option });
    expect(setItem).toHaveBeenCalledWith(LANG_PREF_KEY, 'en');
  });

  it('başka bir yere tıklanınca yazmaz', () => {
    const setItem = click({ closest: () => null });
    expect(setItem).not.toHaveBeenCalled();
  });
});
