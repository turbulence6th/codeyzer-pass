import { describe, expect, it } from 'vitest';
import { EXPLAINER_PAGES, LOCALES, PAGES, type Locale, type PageId } from '../lib/routes';
import { plainText, richShape } from '../lib/richText';
import downloadLinks from '../lib/downloadLinks.json';
import { SITE } from '../lib/site';
import { DOWNLOAD_TOKENS, POLICY_TOKENS, TOKEN_NAMES, fillTokens } from '../lib/tokens';
import { RAW_CONTENT, getContent } from './index';
import { headingOf, type SiteContent } from './types';

/**
 * Dile bağlı olmayan alanlar iki dilde aynı değeri taşır: simge, kimlik, durum, blok türü, görsel, hedef sayfa, ana
 * sayfanın SSS kimlikleri ve rehberlerin ilgili sayfaları. Geri kalan her dize metindir.
 */
const LITERAL_KEYS = new Set(['icon', 'id', 'status', 'kind', 'image', 'page', 'ids', 'pages']);

function shape(value: unknown, key = ''): unknown {
  if (Array.isArray(value)) return value.map((item) => shape(item, LITERAL_KEYS.has(key) ? key : ''));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, shape(child, childKey)]));
  }
  if (typeof value === 'string') return LITERAL_KEYS.has(key) ? value : 'metin';
  return typeof value;
}

function texts(value: unknown, path = ''): Array<[string, string]> {
  if (typeof value === 'string') return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((item, index) => texts(item, `${path}[${index}]`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) => texts(child, path ? `${path}.${key}` : key));
  }
  return [];
}

/** `[etiket](adres)` bağlantılarının adresleri (jeton olarak yazılmış halleriyle). */
const linkTargets = (text: string) => [...text.matchAll(/\]\(([^)\s]*)\)/g)].map(([, href]) => href);

/**
 * Ton kuralları (`magaza/guven.md` › Ton kuralları): güven abartıyla değil doğrulukla kazanılır. Lisans FSL olduğu için
 * "açık kaynak" denmez (AGENTS.md 15.1), denetim yapılmadı ve sözü de verilmez ("denetlendi" yazılmaz), kesinlik ve "askerî
 * düzey" gibi pazarlama kalıpları yoktur.
 */
const HYPE =
  /açık kaynak|open[ -]source|%\s?100|100\s?%|hacklenemez|kırılamaz|unhackable|unbreakable|askeri düzey|askerî düzey|military[ -]grade|banka düzeyi|bank[ -]level|denetlendi|denetlenmiş|audited|sıfır risk|zero risk|en güvenli|most secure/i;

/** Ürünün adı her yerde düz "Codeyzer Pass" (DIL_DESTEGI.md 16.8): mağazaların başlık alanındaki arama eki sitede ad olarak geçmez. */
const BRAND = 'Codeyzer Pass';
const TITLE_SUFFIX = ` · ${BRAND}`;
const STORE_STYLE_NAME = /Codeyzer Pass\s*[:–—-]\s*\S|Codeyzer Pass (?:Parola Kasası|Password Vault)/i;

/**
 * "Şifre" (TANITIM_SITESI.md 12.10, ARAYUZ_KURALLARI.md 5.9): görünen metinde kayıt "parola"dır, "şifre" yalnız şifreleme
 * için. İstisnalar aramayı karşılar (kullanıcının kararı, 20 Aralık 2026: "arama için şifre keywordü kullanabiliriz"):
 * sayfaların başlığı (`meta.title`; sekmede ve arama sonucunda görünür, sayfada değil), ana sayfanın açıklaması ve SSS'teki
 * "Şifre yöneticisi ile parola yöneticisi aynı şey mi?" sorusu. Diğer sayfaların açıklaması rehberlerin "ilgili sayfalar"
 * kartlarında görünür, orada "parola" kalır. Şifreleme anlamındaki biçimler serbest.
 */
const ENCRYPTION_FORMS = new Set([
  'şifreli',
  'şifreleme',
  'şifrelemeye',
  'şifrelemesi',
  'şifrelemesiyle',
  'şifrelenmiş',
  'şifrelenmemiş',
  'şifrelenir',
  'şifreler', // fiil: "kendi anahtarıyla şifreler"
  'şifresiz',
]);
const MANAGER_TERM = /şifre yönetici/i;

/** Arama için "şifre"ye izin verilen alanlar: sayfaların başlığı ve ana sayfanın açıklaması (sayfanın gövdesinde görünmezler). */
const SEARCH_META_PATH = /^(\w+\.meta\.title|home\.meta\.description)$/;

function allowedManagerPaths(content: SiteContent): Set<string> {
  const paths = new Set<string>();
  content.faq.groups.forEach((group, g) =>
    group.items.forEach((item, i) => {
      if (item.id === 'names') for (const key of ['q', 'a']) paths.add(`faq.groups[${g}].items[${i}].${key}`);
    }),
  );
  return paths;
}

const developer = (locale: Locale) => SITE.developerNameLocal[locale] ?? SITE.developerName;

describe('site içeriği', () => {
  it('bilgisayar düğmeleri: GitHub’ın en son sürümündeki sabit adlı kurulum dosyaları (12.2; adlar scripts/yayin/sabit-adlar.mjs)', () => {
    const latest = 'https://github.com/turbulence6th/codeyzer-pass/releases/latest/download/';
    expect({
      mac: downloadLinks.desktopMac,
      windows: downloadLinks.desktopWindows,
      deb: downloadLinks.desktopLinuxDeb,
      rpm: downloadLinks.desktopLinuxRpm,
    }).toEqual({
      mac: `${latest}Codeyzer-Pass-arm64.dmg`,
      windows: `${latest}Codeyzer-Pass-Setup.exe`,
      deb: `${latest}codeyzer-pass_amd64.deb`,
      rpm: `${latest}codeyzer-pass.x86_64.rpm`,
    });
  });

  it('iki dil aynı yapıda: aynı alanlar, aynı sayıda öğe, aynı simgeler, kimlikler, görseller ve bağlantılı sayfalar', () => {
    expect(shape(RAW_CONTENT.en)).toEqual(shape(RAW_CONTENT.tr));
  });

  it('iki dilde biçim aynı: aynı yerde kalın, kod ve aynı bağlantılar', () => {
    const tr = texts(RAW_CONTENT.tr);
    const en = new Map(texts(RAW_CONTENT.en));
    for (const [path, text] of tr) expect(richShape(en.get(path) ?? ''), path).toEqual(richShape(text));
  });

  it('Türkçe: "şifre" yalnız şifreleme anlamında; kayıt anlamında yalnız başlıklarda, ana sayfanın açıklamasında ve SSS sorusunda (arama için)', () => {
    const allowed = allowedManagerPaths(RAW_CONTENT.tr);
    const managerPaths: string[] = [];
    for (const [path, text] of texts(RAW_CONTENT.tr)) {
      if (SEARCH_META_PATH.test(path)) continue;
      for (const match of text.matchAll(/şifre\p{L}*/giu)) {
        const word = match[0].toLocaleLowerCase('tr');
        const rest = text.slice((match.index ?? 0) + match[0].length);
        if (ENCRYPTION_FORMS.has(word)) continue;
        if (word === 'şifre' && rest.startsWith(' çözme')) continue;
        if (word === 'şifre' && MANAGER_TERM.test(`şifre${rest.slice(0, 11)}`)) {
          managerPaths.push(path);
          expect(allowed.has(path), `${path}: "şifre yöneticisi" yalnız izin verilen yerde`).toBe(true);
          continue;
        }
        throw new Error(`${path}: kayıt anlamında "${match[0]}"; görünen metinde "parola" yazılır (ARAYUZ_KURALLARI.md 5.9)`);
      }
    }
    // SSS sorusu yerinde kalmalı: yasak listesi tek başına doğru cümlenin durduğunu garanti etmez
    expect(new Set(managerPaths)).toEqual(allowed);
    // Ana sayfanın başlığı Türkçede aranan ifadeyi taşır
    expect(RAW_CONTENT.tr.home.meta.title).toMatch(/şifre yöneticisi/i);
  });

  for (const locale of LOCALES) {
    const content = RAW_CONTENT[locale];

    describe(locale, () => {
      it('fiyat belli değil: satın alma çağrısı yok (ürün yayında, indirme var; 12.2)', () => {
        for (const [path, text] of texts(content)) {
          expect(text, path).not.toMatch(/satın al|\bbuy\b/i);
        }
      });

      it('adres metne yazılmaz: bağlantılar yalnızca jetonla; politika adresleri yalnızca gizlilik ve destek sayfasında', () => {
        for (const [path, text] of texts(content)) {
          expect(text, path).not.toMatch(/https?:\/\/|<a\b|mailto:/i);
          for (const href of linkTargets(text)) {
            const token = /^\{(\w+)\}$/.exec(href)?.[1];
            expect(token && TOKEN_NAMES.includes(token), `${path}: ${href}`).toBe(true);
            if (token && POLICY_TOKENS.includes(token)) expect(path, href).toMatch(/^(privacy|support)\./);
          }
        }
      });

      it('bütün jetonlar dolar (bilinmeyen jeton derlemeyi durdurur)', () => {
        for (const [path, text] of texts(content)) expect(() => fillTokens(text, locale), path).not.toThrow();
      });

      it('kalın işaretleri (**) ve kod işaretleri (`) eşli', () => {
        for (const [path, text] of texts(content)) {
          expect((text.match(/\*\*/g) ?? []).length % 2, path).toBe(0);
          expect((text.match(/`/g) ?? []).length % 2, path).toBe(0);
        }
      });

      it('boş metin yok, kesme işareti tipografik (’)', () => {
        for (const [path, text] of texts(content)) {
          expect(text.trim(), path).not.toBe('');
          expect(text, path).not.toContain("'");
        }
      });

      it('ton: abartı, "açık kaynak" ve yapılmamış denetim iddiası yok', () => {
        for (const [path, text] of texts(content)) expect(text, path).not.toMatch(HYPE);
      });

      it('ürünün adı düz "Codeyzer Pass": mağazalardaki arama ekiyle birleşik ad yok', () => {
        for (const [path, text] of texts(content)) expect(text, path).not.toMatch(STORE_STYLE_NAME);
      });

      it('her sayfanın başlığı aranan ifadeyle başlar, ad sonda ayrı öbek; kesilmeyecek uzunlukta, tekil', () => {
        const titles = PAGES.map((page) => content[page].meta.title);
        for (const title of titles) {
          expect(title.length, title).toBeLessThanOrEqual(65);
          expect(title.endsWith(TITLE_SUFFIX), title).toBe(true);
          const phrase = title.slice(0, -TITLE_SUFFIX.length);
          expect(phrase.trim().length, title).toBeGreaterThan(5);
          expect(phrase, title).not.toContain(BRAND);
        }
        expect(new Set(titles).size).toBe(titles.length);
      });

      it('her sayfanın açıklaması 100–170 karakter, biçimsiz ve tekil', () => {
        const descriptions = PAGES.map((page) => content[page].meta.description);
        for (const description of descriptions) {
          expect(description.length, description).toBeGreaterThanOrEqual(100);
          expect(description.length, description).toBeLessThanOrEqual(170);
          expect(plainText(description)).toBe(description);
          expect(description, description).not.toMatch(/\{\w+\}/);
        }
        expect(new Set(descriptions).size).toBe(descriptions.length);
      });

      it('her sayfanın h1’i aranan ifadeyle başlar, ürünün adıyla değil', () => {
        for (const page of PAGES) {
          const heading = plainText(headingOf(content, page));
          expect(heading.trim(), page).not.toBe('');
          expect(heading.startsWith(BRAND), `${page}: ${heading}`).toBe(false);
        }
      });

      it('rehber sayfaları: başlık, açıklama ve h1 aynı aramayı karşılar; en az üç bölüm; ilgili sayfalar geçerli', () => {
        for (const page of EXPLAINER_PAGES) {
          const explainer = content[page];
          expect(explainer.sections.length, page).toBeGreaterThanOrEqual(3);
          const ids = explainer.sections.map((section) => section.id);
          expect(new Set(ids).size, page).toBe(ids.length);
          for (const target of explainer.related.pages) {
            expect(PAGES as readonly string[], `${page} → ${target}`).toContain(target);
            expect(target, page).not.toBe(page);
          }
          // Aranan ifadenin ilk iki sözcüğü başlıkta da h1'de de geçer (biri yeniden yazılırsa öbürü kaymasın)
          const head = explainer.meta.title.split(/[ ,:·]+/).slice(0, 2).join(' ').toLocaleLowerCase(locale);
          expect(explainer.h1.toLocaleLowerCase(locale), `${page}: ${head}`).toContain(head);
        }
      });

      it('her rehber sayfasına ana sayfadan, özelliklerden ya da SSS’ten bağlanılır', () => {
        const linked = new Set<PageId>([
          ...content.home.why.items.flatMap((item) => (item.link ? [item.link.page] : [])),
          ...content.features.groups.flatMap((group) => (group.link ? [group.link.page] : [])),
        ]);
        const faqLinks = content.faq.groups.flatMap((group) => group.items.flatMap((item) => linkTargets(item.a)));
        for (const page of EXPLAINER_PAGES) {
          expect(linked.has(page) || faqLinks.includes(`{${page}Path}`), page).toBe(true);
        }
      });

      it('ana sayfa: tek özellik listesi bile yok, her bölüm bir soruyu kapatır; her platformun indirildiği yer var', () => {
        expect(Object.keys(content.home)).toEqual(['meta', 'hero', 'why', 'safety', 'start', 'platforms', 'faq']);
        expect(content.home.why.items).toHaveLength(3);
        const downloads = DOWNLOAD_TOKENS.map((token) => `{${token}}`);
        const items = content.home.platforms.groups.flatMap((group) => group.items);
        for (const item of items) {
          expect(item.links.length, item.name).toBeGreaterThan(0);
          for (const link of item.links) expect(downloads, `${item.name}: ${link.href}`).toContain(link.href);
        }
        // Üç grup: telefon ve tablet (2), bilgisayar (3), tarayıcı eklentisi (1); bu bölüm GitHub'ın adını anmaz (12.2)
        expect(content.home.platforms.groups.map((group) => group.items.length)).toEqual([2, 3, 1]);
        expect(JSON.stringify(content.home.platforms)).not.toContain('GitHub');
        // Bilgisayar düğmeleri en son kurulum dosyasını doğrudan indirir (sürüm sayfasını açmaz); Linux'ta deb ve rpm yan yana
        const computers = content.home.platforms.groups[1]?.items.map((item) => item.links.map((link) => link.href));
        expect(computers).toEqual([['{desktopMac}'], ['{desktopWindows}'], ['{desktopLinuxDeb}', '{desktopLinuxRpm}']]);
        expect(JSON.stringify(content.home.platforms)).not.toContain('{desktopReleases}');
        // Düğmede yalnız dosya türü (iki dilde aynı), okuyucu için tam ad aria-label'da; öteki düğmelerde aria-label yok
        const computerLinks = content.home.platforms.groups[1]?.items.flatMap((item) => item.links) ?? [];
        expect(computerLinks.map((link) => link.label)).toEqual(['.dmg', '.exe', '.deb', '.rpm']);
        expect(computerLinks.map((link) => link.ariaLabel)).toEqual(
          locale === 'tr'
            ? ['Mac için .dmg dosyasını indir', 'Windows için .exe dosyasını indir', 'Linux için .deb dosyasını indir', 'Linux için .rpm dosyasını indir']
            : ['Download the .dmg for Mac', 'Download the .exe for Windows', 'Download the .deb for Linux', 'Download the .rpm for Linux'],
        );
        for (const group of [content.home.platforms.groups[0], content.home.platforms.groups[2]]) {
          for (const link of group?.items.flatMap((item) => item.links) ?? []) expect(link.ariaLabel, link.label).toBeUndefined();
        }
      });

      it('SSS: soru kimlikleri tekil; ana sayfanın kısa SSS’sindeki sorular SSS sayfasında', () => {
        const ids = content.faq.groups.flatMap((group) => group.items.map((item) => item.id));
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of content.home.faq.ids) expect(ids, id).toContain(id);
        const groups = content.faq.groups.map((group) => group.id);
        expect(new Set(groups).size).toBe(groups.length);
      });

      it('özellikler: konular sabit sırada, çapalar tekil, bağlantılar var olan sayfalara', () => {
        expect(content.features.groups.map((group) => group.id)).toEqual([
          'vault',
          'autofill',
          'codes',
          'passkeys',
          'backup',
          'privacy',
          'everyday',
        ]);
        for (const group of content.features.groups) {
          if (group.link) expect(PAGES as readonly string[], group.id).toContain(group.link.page);
        }
      });

      it('gizlilik: uygulamanın ve geliştiricinin adı girişte ve iletişimde (AppGallery 7.1)', () => {
        const filled = getContent(locale).privacy;
        expect(filled.lead).toContain('Codeyzer Pass');
        expect(filled.lead).toContain(developer(locale));
        const contact = filled.sections.find((section) => section.id === 'contact');
        expect(JSON.stringify(contact)).toContain(developer(locale));
        expect(JSON.stringify(contact)).toContain(SITE.supportEmail);
      });

      it('güvenlik: korunamayanlar da yazılı; tablo korur, kısmen ve korumaz sırasıyla', () => {
        const order = ['yes', 'partial', 'no'];
        const statuses = content.security.threats.rows.map((row) => row.status);
        for (const status of order) expect(statuses, status).toContain(status);
        expect(statuses).toEqual([...statuses].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
      });

      it('güvenlik: bölümler tekil çapalarla; teknik ayrıntılar ve kuantum tablosu burada, adres listesi gizlilik politikasında', () => {
        const { how, layers, tech, visibility, threats, scenarios, verify } = content.security;
        const ids = [how, layers, tech, visibility, threats, scenarios, verify].map((section) => section.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(tech.quantum.id).toBe('quantum');
        const links = texts(content.security).flatMap(([, text]) => linkTargets(text));
        for (const token of ['{securityTechPath}', '{quantumPath}', '{connectionsPath}', '{securityMailto}']) {
          expect(links).toContain(token);
        }
      });

      it('güvenlik: lisansın adı ve sürümlerin Apache 2.0’a geçişi yazılı (AGENTS.md 15.1)', () => {
        const verify = JSON.stringify(content.security.verify);
        expect(verify).toContain('FSL-1.1-ALv2');
        expect(verify).toContain('Apache 2.0');
      });

      it('ana sayfa ve SSS güvenlik sayfasına bağlanır', () => {
        expect(content.home.safety.securityLink.trim()).not.toBe('');
        const faq = content.faq.groups.flatMap((group) => group.items.flatMap((item) => linkTargets(item.a)));
        expect(faq).toContain('{securityPath}');
        expect(faq).toContain('{quantumPath}');
      });

      it('gizlilik: Google kullanıcı verisinin açıklaması ve Sınırlı Kullanım beyanı (Google marka doğrulaması)', () => {
        const google = content.privacy.sections.find((section) => section.id === 'google');
        const text = JSON.stringify(google);
        expect(text).toContain('`drive.appdata`');
        expect(text).toContain('({googleUserDataPolicy})');
        expect(text).toContain('({googleConnections})');
      });
    });
  }
});
