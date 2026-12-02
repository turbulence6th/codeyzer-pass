import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CONSENT_KEY, GTAG_URL, consentScript } from './consentScript';

/**
 * Çerez onayı şeridi: metin aranarak değil, sahte bir tarayıcıda koşturularak (kalıp: `entryScript.test.ts`,
 * Codeyzer Screen'in `consentScript.test.ts`'i; Screen'in onay kilidi burada yok). TANITIM_SITESI.md 12.7.
 *
 * Asıl söz: onaydan önce Google'a hiçbir istek gitmez. Betiğin istek atabileceği tek yol sayfaya `<script>` eklemektir;
 * sahte belgede `fetch`, `XMLHttpRequest`, `Image` ve `sendBeacon` yok (kullanılsa betik hata verirdi), `createElement`
 * her çağrıyı kaydeder.
 */

const GA = 'G-TEST123456';
const HOST = 'pass.codeyzer.com';
const DENIED_DEFAULTS = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
};

/** Sahte DOM öğesi: betiğin kullandığı kadarı. */
class El {
  readonly tagName: string;
  readonly attrs = new Map<string, string>();
  readonly children: El[] = [];
  parent: El | null = null;
  hidden = false;
  tabIndex = 0;
  async = false;
  src = '';
  /** Ekrandaki dikey yeri (`getBoundingClientRect`): odak testleri verir. */
  rect = { top: 0, bottom: 0 };
  readonly focusSink: { active: El | null };

  constructor(focusSink: { active: El | null }, tag: string, attrs: Record<string, string> = {}, kids: El[] = []) {
    this.focusSink = focusSink;
    this.tagName = tag.toUpperCase();
    for (const [name, value] of Object.entries(attrs)) this.attrs.set(name, value);
    for (const kid of kids) this.appendChild(kid);
  }

  appendChild(kid: El): El {
    kid.parent = this;
    this.children.push(kid);
    return kid;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, String(value));
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }

  /** Yalnız `[ad]` ve `etiket[ad]`: betik başka bir seçici kullanırsa burada patlar. */
  matches(selector: string): boolean {
    const match = /^([a-z]*)\[([\w-]+)\]$/.exec(selector);
    if (!match) throw new Error(`desteklenmeyen seçici: ${selector}`);
    return (!match[1] || this.tagName === match[1].toUpperCase()) && this.attrs.has(match[2] ?? '');
  }

  closest(selector: string): El | null {
    for (let element: El | null = this; element; element = element.parent) if (element.matches(selector)) return element;
    return null;
  }

  focus(): void {
    this.focusSink.active = this;
  }

  contains(other: El): boolean {
    for (let element: El | null = other; element; element = element.parent) if (element === this) return true;
    return false;
  }

  getBoundingClientRect(): { top: number; bottom: number } {
    return this.rect;
  }

  *walk(): Generator<El> {
    yield this;
    for (const kid of this.children) yield* kid.walk();
  }
}

interface Visit {
  /** `localStorage`'daki kayıt (`cz-consent`); yok: ilk ziyaret. */
  readonly saved?: string;
  /** Gizli sekme ya da engellenmiş site verisi: `localStorage` hata fırlatır. */
  readonly storageThrows?: boolean;
  /** Pencere DOM'da yok (bozuk sayfa). */
  readonly noBanner?: boolean;
  readonly cookie?: string;
}

/** Sayfayı kurar ve `<body>` sonundaki betiği koşturur. */
function visit(v: Visit = {}) {
  const sink: { active: El | null } = { active: null };
  const el = (tag: string, attrs: Record<string, string> = {}, kids: El[] = []) => new El(sink, tag, attrs, kids);

  const store = new Map<string, string>();
  if (v.saved !== undefined) store.set(CONSENT_KEY, v.saved);

  const reopen = el('button', { 'data-consent-open': '' });
  reopen.hidden = true; // statik HTML'de gizli; betik gösterir
  const privacyLink = el('a', { href: '/tr/gizlilik/#website' });
  const decline = el('button', { 'data-consent-choice': 'denied' });
  const accept = el('button', { 'data-consent-choice': 'granted' });
  const bar = el('div', { 'data-consent': '', role: 'region' }, [el('p', {}, [privacyLink]), el('div', {}, [decline, accept])]);
  bar.hidden = true; // statik HTML'de gizli
  const background = [el('a'), el('header'), el('main'), el('footer', {}, [el('nav', {}, [reopen])])];
  const head = el('head');
  const body = el('body', {}, v.noBanner ? background : [...background, bar]);
  const html = el('html', {}, [head, body]);

  const created: string[] = [];
  const docListeners = new Map<string, Array<(event: unknown) => void>>();
  const winListeners = new Map<string, Array<(event: unknown) => void>>();
  const cookieWrites: string[] = [];
  let reloads = 0;
  const scrolls: unknown[] = [];
  const g: Record<string, unknown> = {
    Element: El,
    document: {
      documentElement: html,
      head,
      body,
      querySelector: (selector: string) => {
        for (const element of html.walk()) if (element.matches(selector)) return element;
        return null;
      },
      querySelectorAll: (selector: string) => [...html.walk()].filter((element) => element.matches(selector)),
      createElement: (tag: string) => {
        created.push(tag);
        return el(tag);
      },
      addEventListener: (type: string, listener: (event: unknown) => void) => {
        docListeners.set(type, [...(docListeners.get(type) ?? []), listener]);
      },
      get cookie() {
        return v.cookie ?? '';
      },
      set cookie(value: string) {
        cookieWrites.push(value);
      },
    },
    location: {
      hostname: HOST,
      reload: () => {
        reloads++;
      },
    },
    localStorage: {
      getItem: (key: string) => {
        if (v.storageThrows) throw new Error('SecurityError');
        return store.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (v.storageThrows) throw new Error('SecurityError');
        store.set(key, value);
      },
    },
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      winListeners.set(type, [...(winListeners.get(type) ?? []), listener]);
    },
    scrollBy: (options: unknown) => {
      scrolls.push(options);
    },
  };
  g.window = g;

  const context = createContext(g);
  runInContext(consentScript(GA), context);

  const dispatch = (listeners: Map<string, Array<(event: unknown) => void>>, type: string, event: object) =>
    (listeners.get(type) ?? []).forEach((listener) => listener(event));

  return {
    html,
    bar,
    decline,
    accept,
    reopen,
    privacyLink,
    background,
    store,
    created,
    cookieWrites,
    get reloads() {
      return reloads;
    },
    scrolls,
    get active() {
      return sink.active;
    },
    anyInert: () => background.some((element) => element.hasAttribute('inert')),
    gaScripts: () => head.children.filter((script) => script.src === `${GTAG_URL}${GA}`),
    /** `dataLayer`'daki komutlar düz dizi olarak (`gtag` `arguments` nesnesi iter). */
    layer: () => Array.from((g.dataLayer ?? []) as ArrayLike<ArrayLike<unknown>>, (args) => Array.from(args)),
    disabled: () => g[`ga-disable-${GA}`] === true,
    click: (target: El) => dispatch(docListeners, 'click', { target }),
    key: (key: string) => dispatch(docListeners, 'keydown', { key }),
    fire: (type: string, event: object) => dispatch(winListeners, type, event),
    focusIn: (target: El) => dispatch(docListeners, 'focusin', { target }),
    /** Seçim başka yerde kaydedildi (başka sekme ya da başka sayfa). */
    choose: (value: string) => store.set(CONSENT_KEY, value),
  };
}

type Page = ReturnType<typeof visit>;

const consentCommands = (page: Page, kind: 'default' | 'update') =>
  page.layer().filter((command) => command[0] === 'consent' && command[1] === kind);

/** GA'ya giden hiçbir şey yok: öğe oluşturulmadı, `<head>`'e betik eklenmedi, kuyrukta yalnız varsayılan ret var. */
function expectNothingSent(page: Page) {
  expect(page.created).toEqual([]);
  expect(page.gaScripts()).toHaveLength(0);
  expect(page.layer()).toEqual([['consent', 'default', DENIED_DEFAULTS]]);
}

/** Site kilitsiz: `<html>`'e işaret konmamış (kaydırma kilidi yok), hiçbir öğe `inert` değil, şerit modal değil. */
function expectUnlocked(page: Page) {
  expect(page.html.attrs.size).toBe(0);
  expect(page.anyInert()).toBe(false);
  expect(page.bar.getAttribute('role')).toBe('region');
  expect(page.bar.getAttribute('aria-modal')).toBe(null);
}

describe('onaydan önce Google’a hiçbir istek gitmez', () => {
  it('ilk ziyaret: şerit açık, hiçbir betik eklenmez; Consent Mode v2’nin dört türü reddedilmiş başlar', () => {
    const page = visit();
    expect(page.bar.hidden).toBe(false);
    expectNothingSent(page);
  });

  it('“Reddet”: kayıt `denied`, şerit kapanır, yine hiçbir şey gitmez', () => {
    const page = visit();
    page.click(page.decline);
    expect(page.store.get(CONSENT_KEY)).toBe('denied');
    expect(page.bar.hidden).toBe(true);
    expectNothingSent(page);
    expect(page.reloads).toBe(0);
  });

  it('kayıtlı ret: şerit kapalı, hiçbir şey gitmez', () => {
    const page = visit({ saved: 'denied' });
    expect(page.bar.hidden).toBe(true);
    expectNothingSent(page);
  });

  // Gizli sekme ya da engellenmiş site verisi: seçim hatırlanamaz, şerit her sayfada yeniden çıkar.
  it('depolama engelliyse şerit açılır, onay gelene kadar hiçbir şey gitmez', () => {
    const page = visit({ storageThrows: true });
    expect(page.bar.hidden).toBe(false);
    expectNothingSent(page);
  });

  it('tanınmayan kayıt seçim sayılmaz: şerit açılır, hiçbir şey gitmez', () => {
    const page = visit({ saved: 'eski-deger' });
    expect(page.bar.hidden).toBe(false);
    expectNothingSent(page);
  });
});

// Screen'deki onay kilidi burada bilerek yok (TANITIM_SITESI.md 12.7): seçim yapmadan da site kullanılır, kabul
// edilmedikçe ölçüm yoktur. Bu testler kilidin geri gelmesini yakalar.
describe('şerit siteyi kilitlemez', () => {
  it.each([undefined, 'eski-deger'])('ilk ziyaret (kayıt: %s): şerit açık, site kilitsiz, odak çalınmaz', (saved) => {
    const page = visit({ saved });
    expect(page.bar.hidden).toBe(false);
    expectUnlocked(page);
    expect(page.active).toBe(null);
  });

  it('ilk açılıştaki şerit Esc ile kapanmaz: seçim ister', () => {
    const page = visit();
    page.key('Escape');
    expect(page.bar.hidden).toBe(false);
    expectUnlocked(page);
  });
});

describe('şerit odağı örtmez (WCAG 2.4.11)', () => {
  /** Şerit ekranın altında (600–760), odaklanan öğe (`main`) verilen yerde. */
  function focusAt(page: Page, top: number, bottom: number) {
    page.bar.rect = { top: 600, bottom: 760 };
    const target = page.background[2]!;
    target.rect = { top, bottom };
    page.focusIn(target);
  }

  it('şeridin arkasına düşen öğeye odaklanınca sayfa onu şeridin 16 px üstüne kaydırır', () => {
    const page = visit();
    focusAt(page, 640, 670);
    expect(page.scrolls).toEqual([{ top: 86, behavior: 'instant' }]);
  });

  it('şeridin üstünde kalan öğe için kaydırmaz', () => {
    const page = visit();
    focusAt(page, 500, 560);
    expect(page.scrolls).toEqual([]);
  });

  it('şeridin kendi düğmeleri için ve şerit kapalıyken kaydırmaz', () => {
    const page = visit();
    page.bar.rect = { top: 600, bottom: 760 };
    page.accept.rect = { top: 700, bottom: 744 };
    page.focusIn(page.accept);
    expect(page.scrolls).toEqual([]);

    const closed = visit({ saved: 'denied' });
    focusAt(closed, 640, 670);
    expect(closed.scrolls).toEqual([]);
  });
});

describe('onay', () => {
  it('“Kabul et”: şerit kapanır, gtag.js bir kez eklenir; yalnız analitik açılır, reklam türleri hiç açılmaz', () => {
    const page = visit();
    page.click(page.accept);
    expect(page.store.get(CONSENT_KEY)).toBe('granted');
    expect(page.bar.hidden).toBe(true);
    expect(page.created).toEqual(['script']);
    expect(page.gaScripts()).toHaveLength(1);
    expect(page.gaScripts()[0]?.async).toBe(true);

    const commands = page.layer();
    expect(commands[0]).toEqual(['consent', 'default', DENIED_DEFAULTS]);
    expect(consentCommands(page, 'update')).toEqual([['consent', 'update', { analytics_storage: 'granted' }]]);
    expect(commands.find((command) => command[0] === 'config')).toEqual([
      'config',
      GA,
      { allow_google_signals: false, allow_ad_personalization_signals: false, cookie_domain: 'none' },
    ]);
    // Varsayılan ret, onaydan ve yapılandırmadan önce kuyrukta
    expect(commands.findIndex((command) => command[1] === 'update')).toBeGreaterThan(0);
    expect(commands.findIndex((command) => command[0] === 'config')).toBeGreaterThan(1);
  });

  it('kayıtlı onay: GA hemen yüklenir, şerit kapalı', () => {
    const page = visit({ saved: 'granted' });
    expect(page.gaScripts()).toHaveLength(1);
    expect(page.bar.hidden).toBe(true);
  });

  it('onay yeniden verilirse betik ikinci kez eklenmez', () => {
    const page = visit({ saved: 'granted' });
    page.click(page.reopen);
    page.click(page.accept);
    expect(page.gaScripts()).toHaveLength(1);
    expect(page.created).toEqual(['script']);
  });
});

describe('onayı geri çekmek', () => {
  it('“Çerez tercihleri” betikle görünür (betik yoksa değiştirilecek bir şey de yok)', () => {
    expect(visit({ saved: 'denied' }).reopen.hidden).toBe(false);
  });

  it('“Çerez tercihleri” şeridi açar, odak şeride geçer; Esc seçimi değiştirmeden kapatır', () => {
    const page = visit({ saved: 'denied' });
    page.click(page.reopen);
    expect(page.bar.hidden).toBe(false);
    expectUnlocked(page);
    expect(page.active).toBe(page.bar);
    page.key('Escape');
    expect(page.bar.hidden).toBe(true);
    expect(page.active).toBe(page.reopen);
    expect(page.store.get(CONSENT_KEY)).toBe('denied');
  });

  it('onay geri alınınca GA durdurulur, yalnız bu alan adının GA çerezleri silinir ve sayfa yenilenir', () => {
    const page = visit({ saved: 'granted', cookie: '_ga=GA1.2.1; _ga_ABC=GS1.2; other=1' });
    page.click(page.reopen);
    page.click(page.decline);
    expect(page.store.get(CONSENT_KEY)).toBe('denied');
    expect(page.disabled()).toBe(true);
    expect(consentCommands(page, 'update').at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }]);
    for (const name of ['_ga', '_ga_ABC']) {
      expect(page.cookieWrites).toContain(`${name}=; Max-Age=0; path=/`);
      expect(page.cookieWrites).toContain(`${name}=; Max-Age=0; path=/; domain=${HOST}`);
    }
    expect(page.cookieWrites.some((write) => write.startsWith('other='))).toBe(false);
    // Üst alan adındaki çerez (.codeyzer.com) Screen'in sitesinindir: ona dokunulmaz
    expect(page.cookieWrites.some((write) => /domain=\.?codeyzer\.com/.test(write))).toBe(false);
    expect(page.reloads).toBe(1);
    expect(page.active).toBe(page.reopen);
  });

  it('onaysız her açılışta kalmış GA çerezleri silinir; onay varken silinmez', () => {
    expect(visit({ saved: 'denied', cookie: '_ga=GA1.2.1' }).cookieWrites).toContain('_ga=; Max-Age=0; path=/');
    expect(visit({ cookie: '_ga=GA1.2.1' }).cookieWrites).toContain('_ga=; Max-Age=0; path=/');
    expect(visit({ saved: 'granted', cookie: '_ga=GA1.2.1' }).cookieWrites).toEqual([]);
  });
});

describe('seçim başka sayfada ya da sekmede', () => {
  // Şeridin "Gizlilik politikası" bağlantısıyla gidip orada seçen ziyaretçi geri tuşuna basınca sayfa önbellekten
  // (bfcache) şerit açık haliyle geri gelir.
  it('geri tuşu: seçim başka sayfada yapıldıysa şerit kapanır', () => {
    const page = visit();
    page.choose('denied');
    page.fire('pageshow', { persisted: true });
    expect(page.bar.hidden).toBe(true);
    expectNothingSent(page);
  });

  it('geri tuşu, seçim hâlâ yok: şerit açık kalır', () => {
    const page = visit();
    page.fire('pageshow', { persisted: true });
    expect(page.bar.hidden).toBe(false);
  });

  it('başka sekmede onay: şerit kapanır ve GA yüklenir', () => {
    const page = visit();
    page.choose('granted');
    page.fire('storage', { key: CONSENT_KEY });
    expect(page.bar.hidden).toBe(true);
    expect(page.gaScripts()).toHaveLength(1);
  });

  it('başka sekmede geri çekme: GA bu sekmede de durur, çerezler silinir, sekme yenilenmez', () => {
    const page = visit({ saved: 'granted', cookie: '_ga=GA1.2.1' });
    page.choose('denied');
    page.fire('storage', { key: CONSENT_KEY });
    expect(page.disabled()).toBe(true);
    expect(page.cookieWrites).toContain('_ga=; Max-Age=0; path=/');
    expect(page.reloads).toBe(0);
  });
});

describe('ölçüm kimliği ve bozuk sayfa', () => {
  it.each(['', 'UA-12345-1', 'G-', 'g-abc12345', 'G-ABC12345</script>'])('GA4 biçiminde olmayan kimlik betiği durdurur: "%s"', (id) => {
    expect(() => consentScript(id)).toThrow(/GA4 biçiminde değil/);
  });

  it('şerit DOM’da yoksa betik hata vermez, onaysız hiçbir şey gitmez', () => {
    const page = visit({ noBanner: true });
    expectNothingSent(page);
    expect(page.anyInert()).toBe(false);
  });
});
