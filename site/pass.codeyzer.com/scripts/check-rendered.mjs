// Derlenmiş siteyi (dist/) yayından önce denetler: site haritasındaki her sayfa, arama motoru etiketleri, bağlantılar,
// görüntüler, ziyaret ölçümünün onayı, kök yönlendirmesi ve sayfa olmayan statik dosyalar (security.txt).
// Kasım 2026'dan beri arama kapıları da (TANITIM_SITESI.md 12.10): başlık aranan ifadeyle başlar ve ` · Codeyzer Pass`
// ile biter (en çok 65 karakter, tekil), açıklama 100–170 karakter ve tekil, tam bir dolu h1, ham içerik işareti yok,
// ad düz "Codeyzer Pass", "şifre yöneticisi" görünen metinde yalnız SSS'te, yapılandırılmış veri (ana sayfada site ve
// ürün, SSS'de FAQPage, alt sayfalarda görünen sayfa yoluyla aynı BreadcrumbList), başlıkta gezinme ve alt bilgide
// bütün sayfaların site haritası, iki dilde aynı sayfalar, llms.txt ve llms-full.txt'nin bağlantıları.
// Dışarıya giden bağlantılar: indirme ve kaynak kodu adresleri (`src/lib/downloadLinks.json`) her sayfada; politika
// adresleri (`src/lib/policyLinks.json`) yalnız gizlilik ve destek sayfalarında; e-posta yalnız destek adresine. Site
// ilk kez lansmanla açılır (TANITIM_SITESI.md 12.2).
// Kullanım: astro build'den sonra `node scripts/check-rendered.mjs` (npm run build bunu kendisi çalıştırır).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const SITE_URL = 'https://pass.codeyzer.com';
const SUPPORT_EMAIL = 'support@codeyzer.com';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const POLICY_LINKS = new Set(Object.values(JSON.parse(readFileSync(path.join(ROOT, 'src/lib/policyLinks.json'), 'utf8'))));
const DOWNLOAD_LINKS = new Set(Object.values(JSON.parse(readFileSync(path.join(ROOT, 'src/lib/downloadLinks.json'), 'utf8'))));
// Dışarıya bağlantı verebilen sayfalar: gizlilik ve destek (TANITIM_SITESI.md 12.2); güvenlik sayfası dahil diğerleri veremez
const EXTERNAL_LINK_PAGES = new Set(['/tr/gizlilik/', '/en/privacy/', '/tr/destek/', '/en/support/']);
// Her sayfadan bağlanması gereken sayfalar (alt bilgi): gizlilik (Google'ın izin ekranı) ve güvenlik (AGENTS.md 15.3)
const REQUIRED_LINKS = {
  gizlilik: { tr: '/tr/gizlilik/', en: '/en/privacy/' },
  güvenlik: { tr: '/tr/guvenlik/', en: '/en/security/' },
};
const problems = [];
const fail = (where, message) => problems.push(`${where}: ${message}`);

/*
 * Arama ilkeleri (TANITIM_SITESI.md 12.10): başlık aranan ifadeyle başlar, ürünün adı sonda ayrı bir öbektir ve düz
 * "Codeyzer Pass"tır (mağazaların başlık alanındaki arama eki sitede ad olarak geçmez; DIL_DESTEGI.md 16.8).
 */
const BRAND = 'Codeyzer Pass';
const TITLE_SUFFIX = ` · ${BRAND}`;
const TITLE_MAX = 65;

/** Sayfa adları (`src/lib/routes.ts` › SLUG): `.mjs` TS içe aktaramaz, metinden okunur; okunamazsa kapı kırmızı. */
const ROUTES_SOURCE = readFileSync(path.join(ROOT, 'src/lib/routes.ts'), 'utf8');
const SLUGS = Object.fromEntries(
  [...ROUTES_SOURCE.matchAll(/^\s+(\w+): \{ tr: '([^']*)', en: '([^']*)' \},$/gm)].map(([, page, tr, en]) => [page, { tr, en }]),
);
const NAV_PAGES = [.../NAV_PAGES = \[([^\]]*)\]/.exec(ROUTES_SOURCE)?.[1].matchAll(/'([^']+)'/g) ?? []].map(([, page]) => page);
if (!SLUGS.home || !SLUGS.faq || NAV_PAGES.length === 0) fail('src/lib/routes.ts', 'SLUG ya da NAV_PAGES okunamadı');
const pagePath = (page, locale) => (SLUGS[page]?.[locale] ? `/${locale}/${SLUGS[page][locale]}/` : `/${locale}/`);

/** Görünen metin: betikler, stiller ve etiketler sökülür, en sık varlıklar çözülür. */
const visibleText = (html) =>
  (/<body\b[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? '')
    .replace(/<script\b[\s\S]*?<\/script>/g, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
const jsonLdOf = (html) =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, body]) => JSON.parse(body));

// Ziyaret ölçümünün kimliği sitenin kendi kaynağından (kopya kimlik yok); boşsa ölçüm yok (TANITIM_SITESI.md 12.7)
const SITE_SOURCE = readFileSync(path.join(ROOT, 'src/lib/site.ts'), 'utf8');
const GA_ID = /gaMeasurementId:\s*'([^']*)'/.exec(SITE_SOURCE)?.[1];
if (GA_ID === undefined) fail('src/lib/site.ts', 'gaMeasurementId okunamadı');
const MEASURED = Boolean(GA_ID);

// Sayfa olmayan statik dosyalar (`public/`, site.ts › STATIC_FILES; TANITIM_SITESI.md 12.9): metinler onlara da bağlanır
const STATIC_FILES = new Set(
  [.../export const STATIC_FILES = \{([\s\S]*?)\}/.exec(SITE_SOURCE)?.[1].matchAll(/'([^']+)'/g) ?? []].map(([, file]) => file),
);
if (STATIC_FILES.size === 0) fail('src/lib/site.ts', 'STATIC_FILES okunamadı');

const read = (relative) => readFileSync(path.join(DIST, relative), 'utf8');
const pageFile = (urlPath) => path.join(urlPath, 'index.html');
const exists = (urlPath) => existsSync(path.join(DIST, decodeURIComponent(urlPath.split(/[?#]/)[0])));
const attributes = (html, tag) =>
  [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'gi'))].map(([, attrs]) =>
    Object.fromEntries([...attrs.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value.replace(/&amp;/g, '&')])),
  );
const meta = (html, property) =>
  attributes(html, 'meta').find((attrs) => attrs.property === property || attrs.name === property)?.content;
const idsOf = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
const tagsOf = (html, tag) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'gi'))].map(([whole]) => whole);
const hasAttr = (tag, name) => new RegExp(`\\s${name}(?:=(?:""|''))?(?=[\\s/>])`).test(tag);

/*
 * Ziyaret ölçümü (TANITIM_SITESI.md 12.7, src/lib/consentScript.ts): Google Analytics yalnız onaydan sonra yüklenir,
 * statik HTML'de hiçbir sayfada gtag betiği olmaz (betik çalışmazsa ölçüm de yok). Kimlik varken ölçülen her sayfada:
 * varsayılan gizli tek şerit alt bilgiden sonra (yapışkan şerit sayfanın sonunda alt bilgiyi örtmez), alt bilgide
 * gizli "Çerez tercihleri" düğmesi, şeritten sonra kimlikli onay betiği; <head>'de onay betiği yok (şerit siteyi
 * kilitlemez, Screen'in onay kilidi burada yok). Kök ve 404 ölçülmez. Kimlik boşken hiçbir sayfada şerit, düğme, onay
 * betiği ya da Google adresi yok.
 */
function checkConsent(where, html, { measured }) {
  if (/<script\b[^>]*\bsrc=["'][^"']*googletagmanager/i.test(html)) {
    fail(where, 'Google Analytics statik yükleniyor (yalnız onaydan sonra yüklenmeli)');
  }
  // Betik gövdelerine bakılır: CSS satır içine alınırsa onun seçicileri karışmasın
  const scriptsOf = (part) => [...part.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(([, body]) => body);
  const head = /<head>([\s\S]*?)<\/head>/.exec(html)?.[1] ?? '';
  const banners = tagsOf(html, 'div').filter((tag) => hasAttr(tag, 'data-consent'));
  const openers = tagsOf(html, 'button').filter((tag) => hasAttr(tag, 'data-consent-open'));
  const consentScripts = scriptsOf(html).filter((body) => body.includes("'cz-consent'") && body.includes('googletagmanager'));
  const consentInHead = scriptsOf(head).some((body) => body.includes("'cz-consent'"));
  const googleMentions = html.split('googletagmanager').length - 1;
  if (!measured) {
    if (banners.length || openers.length || consentScripts.length || consentInHead || googleMentions) {
      fail(where, 'ölçülmeyen sayfada onay şeridi, düğmesi ya da Google Analytics');
    }
    return;
  }
  if (banners.length !== 1 || !hasAttr(banners[0], 'hidden')) fail(where, 'onay şeridi yok, birden çok ya da varsayılan görünür');
  else if (html.indexOf(banners[0]) < html.lastIndexOf('</footer>')) fail(where, 'onay şeridi alt bilgiden önce (yapışkan şerit sayfanın sonunda durmalı)');
  if (openers.length !== 1 || !hasAttr(openers[0], 'hidden')) fail(where, 'alt bilgide "Çerez tercihleri" düğmesi yok ya da varsayılan görünür');
  if (consentScripts.length !== 1 || !consentScripts[0].includes(JSON.stringify(GA_ID))) fail(where, 'onay betiği ya da ölçüm kimliği yok');
  else if (banners.length && html.indexOf(consentScripts[0]) < html.indexOf(banners[0])) fail(where, 'onay betiği şeritten önce');
  if (googleMentions !== 1) fail(where, `Google Analytics adresi onay betiğinin dışında da geçiyor (${googleMentions})`);
  if (consentInHead) fail(where, "<head>'de onay betiği var (şerit siteyi kilitlemez)");
}

for (const file of ['index.html', '404.html', 'sitemap.xml', 'robots.txt', 'favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'llms.txt', 'llms-full.txt']) {
  if (!existsSync(path.join(DIST, file))) fail(file, 'yok');
}
// Astro `public/`'i (noktalı .well-known klasörü dahil) çıktıya olduğu gibi kopyalar: kopyalamazsa burada yakalanır
for (const file of STATIC_FILES) if (!exists(file)) fail(file, "derlemede yok (public/'ten kopyalanmadı)");

// Sayfalar site haritasından: her <url> bir sayfa ve onun dil eşleri
const sitemap = read('sitemap.xml');
const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, body]) => ({
  loc: /<loc>([^<]+)<\/loc>/.exec(body)?.[1] ?? '',
  alternates: [...body.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map(([, lang, href]) => ({ lang, href })),
}));
const pages = new Map(entries.map((entry) => [entry.loc.slice(SITE_URL.length), entry]));
if (pages.size === 0) fail('sitemap.xml', 'sayfa yok');

// Derlenmiş her sayfa site haritasında (unutulan sayfa olmasın)
const builtPages = [];
const walk = (dir) => {
  for (const item of readdirSync(path.join(DIST, dir), { withFileTypes: true })) {
    const child = path.join(dir, item.name);
    if (item.isDirectory() && !item.name.startsWith('_')) walk(child);
    else if (item.name === 'index.html' && dir !== '') builtPages.push(`/${dir.split(path.sep).join('/')}/`);
  }
};
walk('');
for (const built of builtPages) if (!pages.has(built)) fail(built, 'site haritasında yok');

const htmlOf = new Map([...pages.keys()].filter((urlPath) => exists(pageFile(urlPath))).map((urlPath) => [urlPath, read(pageFile(urlPath))]));
const titles = new Map();
const descriptions = new Map();

// İki dilde aynı sayfalar: her dilde aynı sayıda sayfa, her sayfanın bütün dillerde eşi var
const localesInMap = [...new Set([...pages.keys()].map((urlPath) => urlPath.split('/')[1]))];
const perLocale = localesInMap.map((locale) => [...pages.keys()].filter((urlPath) => urlPath.startsWith(`/${locale}/`)).length);
if (new Set(perLocale).size !== 1) fail('sitemap.xml', `dillerin sayfa sayıları farklı: ${localesInMap.map((l, i) => `${l} ${perLocale[i]}`).join(', ')}`);
for (const [urlPath, entry] of pages) {
  const langs = entry.alternates.filter((alt) => alt.lang !== 'x-default').map((alt) => alt.lang).sort();
  if (langs.join() !== [...localesInMap].sort().join()) fail(urlPath, `dil eşleri eksik: ${langs.join(', ')}`);
}
if (Object.keys(SLUGS).length * localesInMap.length !== pages.size) {
  fail('sitemap.xml', `${pages.size} sayfa, beklenen ${Object.keys(SLUGS).length * localesInMap.length} (routes.ts › SLUG × dil)`);
}

for (const [urlPath, entry] of pages) {
  const where = urlPath;
  const html = htmlOf.get(urlPath);
  if (!html) {
    fail(where, 'sayfa derlenmemiş');
    continue;
  }
  const locale = urlPath.split('/')[1];
  const externalAllowed = EXTERNAL_LINK_PAGES.has(urlPath);

  if (!html.includes(`<html lang="${locale}"`)) fail(where, 'html lang yanlış');
  const links = attributes(html, 'link');
  const canonical = links.find((attrs) => attrs.rel === 'canonical')?.href;
  if (canonical !== entry.loc) fail(where, `kanonik adres ${canonical}`);
  if (!entry.alternates.some((alt) => alt.lang === 'x-default')) fail(where, 'site haritasında x-default yok');
  for (const alt of entry.alternates) {
    if (!links.some((attrs) => attrs.rel === 'alternate' && attrs.hreflang === alt.lang && attrs.href === alt.href)) {
      fail(where, `hreflang ${alt.lang} sayfada yok`);
    }
    if (alt.lang !== 'x-default' && !pages.has(alt.href.slice(SITE_URL.length))) fail(where, `dil eşi derlenmemiş: ${alt.href}`);
  }
  for (const property of ['og:title', 'og:description', 'og:url', 'og:image', 'og:image:alt', 'og:locale']) {
    if (!meta(html, property)) fail(where, `${property} eksik`);
  }
  const ogImage = meta(html, 'og:image') ?? '';
  if (!ogImage.startsWith(SITE_URL) || !exists(ogImage.slice(SITE_URL.length))) fail(where, `og:image bulunamadı: ${ogImage}`);
  if (html.includes('localhost')) fail(where, 'localhost adresi kalmış');

  // Arama başlıkları (TANITIM_SITESI.md 12.10): aranan ifade önce, ad sonda ayrı öbek; kesilmeyecek uzunlukta, tekil
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  if (!title.endsWith(TITLE_SUFFIX) || title.startsWith(BRAND) || title.length > TITLE_MAX) {
    fail(where, `başlık aranan ifadeyle başlamalı, "${TITLE_SUFFIX}" ile bitmeli, ${TITLE_MAX} karakteri geçmemeli: "${title}"`);
  }
  titles.set(title, [...(titles.get(title) ?? []), urlPath]);
  const description = meta(html, 'description') ?? '';
  if (description.length < 100 || description.length > 170) fail(where, `açıklama ${description.length} karakter (100–170)`);
  descriptions.set(description, [...(descriptions.get(description) ?? []), urlPath]);
  if (meta(html, 'og:site_name') !== BRAND) fail(where, `og:site_name "${meta(html, 'og:site_name')}", "${BRAND}" olmalı`);

  // Her sayfada tam bir dolu h1; aranan ifadeyle başlar, ürünün adıyla değil
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map(([, inner]) => inner.replace(/<[^>]+>/g, '').trim());
  if (h1s.length !== 1 || !h1s[0]) fail(where, `tam bir dolu h1 olmalı (${h1s.length})`);
  else if (h1s[0].startsWith(BRAND)) fail(where, `h1 ürünün adıyla başlıyor: "${h1s[0]}"`);

  // Ham içerik işareti sayfaya sızmasın (Screen'deki kapı): çözülmemiş jeton, bağlantı ya da kalın işareti. İçerik
  // testi görmez (iki dilde de aynı bozuk olur), yalnız çıktı denetimi yakalar.
  const text = visibleText(html);
  for (const [pattern, label] of [
    [/\{[A-Za-z]\w*\}/, 'çözülmemiş jeton'],
    [/\]\(/, 'ham bağlantı işareti'],
    [/\*\*/, 'ham kalın işareti'],
  ]) {
    if (pattern.test(text)) fail(where, `sayfada ${label}: "${text.match(new RegExp(`.{0,30}${pattern.source}.{0,30}`))?.[0]}"`);
  }
  // Ad: mağazaların başlık alanındaki arama ekiyle birleşik ad sitede yok
  if (/Codeyzer Pass\s*:\s*(?:Parola|Password)|Codeyzer Pass (?:Parola Kasası|Password Vault)/i.test(text)) {
    fail(where, 'ürünün adı arama ekiyle birleşik ("Codeyzer Pass: …")');
  }
  // "şifre yöneticisi" görünen metinde yalnız SSS'teki soruda (ana sayfanın meta açıklaması görünmez; 12.10)
  if (/şifre yönetici/i.test(text) && urlPath !== pagePath('faq', 'tr')) fail(where, 'görünen metinde "şifre yöneticisi"');

  // Yapılandırılmış veri: ana sayfada site ve ürün, SSS'de soru-cevap ve sayfa yolu, diğer alt sayfalarda sayfa yolu
  let lds = [];
  try {
    lds = jsonLdOf(html);
  } catch (error) {
    fail(where, `JSON-LD okunamadı: ${error.message}`);
  }
  const types = lds.map((ld) => ld['@type']).sort().join(',');
  const isHome = urlPath === pagePath('home', locale);
  const isFaq = urlPath === pagePath('faq', locale);
  if (isHome) {
    if (types !== 'SoftwareApplication,WebSite') fail(where, `ana sayfanın JSON-LD türleri: ${types}`);
    for (const ld of lds) if (ld.name !== BRAND) fail(where, `JSON-LD ${ld['@type']} adı "${ld.name}"`);
    const app = lds.find((ld) => ld['@type'] === 'SoftwareApplication');
    if (app && 'offers' in app) fail(where, 'JSON-LD offers var (fiyat belli değil)');
    if (app && !(Array.isArray(app.downloadUrl) && app.downloadUrl.length && app.downloadUrl.every((url) => DOWNLOAD_LINKS.has(url))))
      fail(where, 'JSON-LD downloadUrl yok ya da downloadLinks.json dışında');
  } else {
    if (types !== (isFaq ? 'BreadcrumbList,FAQPage' : 'BreadcrumbList')) fail(where, `JSON-LD türleri: ${types}`);
    const crumbs = lds.find((ld) => ld['@type'] === 'BreadcrumbList')?.itemListElement ?? [];
    if (crumbs.length !== 2 || crumbs[0]?.item !== `${SITE_URL}/${locale}/` || crumbs[1]?.item !== entry.loc) {
      fail(where, `JSON-LD sayfa yolu: ${crumbs.map((crumb) => crumb.item).join(' › ')}`);
    }
    if (!/<nav class="breadcrumbs"/.test(html)) fail(where, 'görünen sayfa yolu yok (JSON-LD görünmeyeni anlatmaz)');
  }
  if (isFaq) {
    const questions = lds.find((ld) => ld['@type'] === 'FAQPage')?.mainEntity ?? [];
    const onPage = (html.match(/<details\b[^>]*\bdata-faq\b/g) ?? []).length;
    if (questions.length === 0 || questions.length !== onPage) fail(where, `FAQPage ${questions.length} soru, sayfada ${onPage}`);
    for (const question of questions) if (!text.includes(question.name)) fail(where, `FAQPage sorusu sayfada yok: ${question.name}`);
  }

  // Başlıkta sayfa gezinmesi (Özellikler · Güvenlik · SSS), alt bilgide bütün sayfaların site haritası, ikisi de bu dilde
  const siteNav = /<nav class="site-nav"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';
  const navHrefs = attributes(siteNav, 'a').map((attrs) => attrs.href);
  if (navHrefs.join() !== NAV_PAGES.map((page) => pagePath(page, locale)).join()) fail(where, `başlıktaki gezinme: ${navHrefs.join(', ')}`);
  const footerMap = /<nav class="footer-map"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? '';
  const mapHrefs = new Set(attributes(footerMap, 'a').map((attrs) => attrs.href));
  for (const page of Object.keys(SLUGS)) {
    if (!mapHrefs.has(pagePath(page, locale))) fail(where, `alt bilgideki site haritasında ${pagePath(page, locale)} yok`);
  }

  // Dil menüsü: her dil bir kez, tek "şu anki dil" (bu sayfanın dili), diğerleri bu sayfanın o dildeki eşine gider
  const menu = /<details\b[^>]*data-lang-menu[^>]*>([\s\S]*?)<\/details>/.exec(html)?.[1];
  if (!menu) fail(where, 'dil menüsü yok');
  else {
    const options = [...menu.matchAll(/data-lang-opt="([^"]+)"/g)].map(([, lang]) => lang).sort();
    const languages = entry.alternates.filter((alt) => alt.lang !== 'x-default').map((alt) => alt.lang).sort();
    if (options.join() !== languages.join()) fail(where, `dil menüsünün dilleri: ${options.join(', ')}`);
    const current = [...menu.matchAll(/aria-current="true"[^>]*data-lang-opt="([^"]+)"/g)].map(([, lang]) => lang);
    if (current.length !== 1 || current[0] !== locale) fail(where, `dil menüsünde şu anki dil: ${current.join(', ')}`);
    for (const option of attributes(menu, 'a')) {
      const expected = entry.alternates.find((alt) => alt.lang === option['data-lang'])?.href.slice(SITE_URL.length);
      if (option.href !== expected) fail(where, `dil menüsü ${option['data-lang']} → ${option.href}, beklenen ${expected}`);
    }
  }

  // Gizlilik politikası (Google: ana sayfa gizlilik politikasına bağlanmalı) ve güvenlik sayfası her sayfadan bağlanır
  const hrefs = attributes(html, 'a').map((attrs) => attrs.href);
  for (const [name, target] of Object.entries(REQUIRED_LINKS)) {
    if (!hrefs.includes(target[locale])) fail(where, `${name} bağlantısı yok`);
  }

  // Bağlantılar: sayfa içi çapa, sitenin sayfaları (ve onlardaki çapalar), destek e-postası; dışarıya indirme ve
  // kaynak kodu adresleri her sayfada, politika adresleri yalnız gizlilik ve destek sayfasında
  const ids = idsOf(html);
  for (const href of hrefs) {
    if (!href) fail(where, "href'siz bağlantı");
    else if (href.startsWith('#')) {
      if (!ids.has(href.slice(1))) fail(where, `çapa hedefi yok: ${href}`);
    } else if (href.startsWith('/')) {
      const [target, hash] = href.split('#');
      // Statik dosya (security.txt): varlığı yukarıda denetlendi
      if (STATIC_FILES.has(target)) continue;
      if (target !== '/' && !pages.has(target)) fail(where, `sitede olmayan sayfa: ${href}`);
      else if (hash && !idsOf(htmlOf.get(target) ?? '').has(hash)) fail(where, `çapa hedefi yok: ${href}`);
    } else if (href.startsWith('mailto:')) {
      if (!href.startsWith(`mailto:${SUPPORT_EMAIL}`)) fail(where, `izin verilmeyen e-posta: ${href}`);
    } else if (DOWNLOAD_LINKS.has(href)) {
      // İndirme ve kaynak kodu: her sayfada
    } else if (!externalAllowed || !POLICY_LINKS.has(href)) fail(where, `izin verilmeyen bağlantı: ${href}`);
  }

  // Görüntüler: açıklamalı ve her boyutu derlenmiş
  for (const img of attributes(html, 'img')) {
    if (!img.alt?.trim()) fail(where, `alt metni yok: ${img.src}`);
    if (!img.width || !img.height) fail(where, `boyutsuz görüntü (yerleşim kayar): ${img.src}`);
  }
  const sources = [...attributes(html, 'img'), ...attributes(html, 'source')].flatMap((attrs) => [
    ...(attrs.src ? [attrs.src] : []),
    ...(attrs.srcset ?? '').split(',').map((candidate) => candidate.trim().split(/\s+/)[0]).filter(Boolean),
  ]);
  for (const source of sources) if (!exists(source)) fail(where, `görüntü dosyası yok: ${source}`);

  // Ziyaret ölçümü: onaysız yükleme yok, şerit siteyi kilitlemez
  checkConsent(where, html, { measured: MEASURED });
}

// Başlık ve açıklama sitede tekil: iki sayfa aynı aramada birbirinin yerine geçmesin
for (const [value, where] of titles) if (where.length > 1) fail(where.join(', '), `aynı başlık: "${value}"`);
for (const [value, where] of descriptions) if (where.length > 1) fail(where.join(', '), `aynı açıklama: "${value.slice(0, 60)}…"`);

// Kök: tarayıcı diline göre yönlendirir, betik yoksa iki dilin bağlantısı görünür. Başlığı ve h1'i varsayılan dilin
// (İngilizce) ana sayfasının aranan ifadesi: yalnız "Codeyzer Pass" aranan şeyi söylemiyordu (Screen'deki karar).
const root = read('index.html');
for (const locale of new Set([...pages.keys()].map((urlPath) => urlPath.split('/')[1]))) {
  if (!root.includes(`/${locale}/`)) fail('/', `${locale} hedefi yok`);
}
if (!root.includes('location.replace')) fail('/', 'yönlendirme betiği yok');
const rootTitle = /<title>([^<]*)<\/title>/.exec(root)?.[1];
const englishHomeTitle = /<title>([^<]*)<\/title>/.exec(htmlOf.get(pagePath('home', 'en')) ?? '')?.[1];
if (!rootTitle || rootTitle !== englishHomeTitle) fail('/', `kökün başlığı İngilizce ana sayfanınki olmalı: "${rootTitle}"`);
if ((root.match(/<h1\b[^>]*>[^<]+<\/h1>/g) ?? []).length !== 1) fail('/', 'tam bir dolu h1 olmalı');
// Sitenin adı (WebSite) kökte de: adresi kökün kendisi, adı düz "Codeyzer Pass"
const rootSite = jsonLdOf(root).find((ld) => ld['@type'] === 'WebSite');
if (rootSite?.name !== BRAND || rootSite?.url !== `${SITE_URL}/`) fail('/', `WebSite verisi: ${JSON.stringify(rootSite)}`);
for (const locale of localesInMap) {
  const site = jsonLdOf(htmlOf.get(pagePath('home', locale)) ?? '').find((ld) => ld['@type'] === 'WebSite');
  if (site?.url !== `${SITE_URL}/`) fail(pagePath('home', locale), `WebSite adresi kök olmalı: ${site?.url}`);
}

/*
 * llms.txt ve llms-full.txt (src/lib/llms.ts, TANITIM_SITESI.md 12.10): yapay zekâ asistanları için site özeti. Bağlantılar
 * mutlak ve sitenin derlenmiş sayfalarına ya da statik dosyalarına gider, dışarıya yalnız indirme ve kaynak kodu
 * adreslerine (`downloadLinks.json`); e-posta yalnız destek; çözülmemiş jeton yok.
 */
for (const file of ['llms.txt', 'llms-full.txt']) {
  if (!existsSync(path.join(DIST, file))) continue;
  const body = read(file);
  if (!body.startsWith(`# ${BRAND}`)) fail(file, `"# ${BRAND}" ile başlamıyor`);
  if (/\{[A-Za-z]\w*\}/.test(body)) fail(file, 'çözülmemiş jeton');
  if (/Codeyzer Pass\s*:\s*(?:Parola|Password)/i.test(body)) fail(file, 'ürünün adı arama ekiyle birleşik');
  for (const [, href] of body.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (href.startsWith(`mailto:${SUPPORT_EMAIL}`) || DOWNLOAD_LINKS.has(href)) continue;
    if (!href.startsWith(`${SITE_URL}/`)) {
      fail(file, `izin verilmeyen bağlantı: ${href}`);
      continue;
    }
    const target = href.slice(SITE_URL.length).split('#')[0];
    if (target !== '/' && !pages.has(target) && !STATIC_FILES.has(target) && !exists(target)) fail(file, `derlenmemiş adres: ${href}`);
  }
}
const llmsIndex = existsSync(path.join(DIST, 'llms.txt')) ? read('llms.txt') : '';
for (const urlPath of pages.keys()) if (!llmsIndex.includes(`](${SITE_URL}${urlPath})`)) fail('llms.txt', `${urlPath} listede yok`);
if (!read('robots.txt').includes(`Sitemap: ${SITE_URL}/sitemap.xml`)) fail('robots.txt', 'site haritası yok');

// Kök hemen yönlendirir, 404 kabuksuzdur: ikisi de ölçülmez
checkConsent('/', root, { measured: false });
checkConsent('404.html', read('404.html'), { measured: false });

/*
 * Yedek açıcı (YEDEK_VE_KURTARMA.md 3.13) Kasım 2026'dan beri sitede yayımlanmaz: uygulama onu yedeğin yanına kaydeder.
 * public/'e yeniden konulursa derleme durur.
 */
if (exists('/yedek-acici.html')) fail('/yedek-acici.html', 'yedek açıcı sitede yayımlanmaz (uygulama onu yedeğin yanına kaydeder)');

/*
 * security.txt (RFC 9116): iletişim destek adresi, süresi geçmemiş (60 günden az kaldıysa uyarı), kanonik adresi kendisi,
 * politika sitenin güvenlik sayfaları. Alanların ayrıntısı içerik testinde (src/content/security-txt.test.ts).
 */
const SECURITY_TXT = '/.well-known/security.txt';
let securityTxtDays;
if (STATIC_FILES.has(SECURITY_TXT) && exists(SECURITY_TXT)) {
  const fields = read(SECURITY_TXT.slice(1))
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.startsWith('#'))
    .map((line) => [line.slice(0, line.indexOf(':')).toLowerCase(), line.slice(line.indexOf(':') + 1).trim()]);
  const values = (name) => fields.filter(([field]) => field === name).map(([, value]) => value);
  if (values('contact').join() !== `mailto:${SUPPORT_EMAIL}`) fail(SECURITY_TXT, `iletişim: ${values('contact').join(', ')}`);
  const expires = Date.parse(values('expires')[0] ?? '');
  securityTxtDays = Math.floor((expires - Date.now()) / 86_400_000);
  if (values('expires').length !== 1 || Number.isNaN(expires)) fail(SECURITY_TXT, 'Expires yok ya da okunamadı');
  else if (expires <= Date.now()) fail(SECURITY_TXT, `süresi dolmuş (Expires ${values('expires')[0]}): bir yıl ileri al`);
  if (values('canonical').join() !== `${SITE_URL}${SECURITY_TXT}`) fail(SECURITY_TXT, `kanonik adres: ${values('canonical').join(', ')}`);
  const policies = values('policy');
  const securityPages = Object.values(REQUIRED_LINKS.güvenlik);
  if (policies.length === 0 || policies.some((url) => !securityPages.includes(url.slice(SITE_URL.length)) || !pages.has(url.slice(SITE_URL.length)))) {
    fail(SECURITY_TXT, `politika güvenlik sayfası olmalı: ${policies.join(', ')}`);
  }
}

if (problems.length) {
  console.error(`Derlenmiş sitede ${problems.length} sorun:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
if (!MEASURED) {
  console.warn(
    'Uyarı: ölçüm kimliği boş (src/lib/site.ts › gaMeasurementId): onay penceresi ve Google Analytics derlenmedi, ' +
      'gizlilik sayfası ise ölçümü anlatıyor. Yayımlamadan önce kimliği yaz (TANITIM_SITESI.md 12.7).',
  );
}
if (securityTxtDays !== undefined && securityTxtDays < 60) {
  console.warn(`Uyarı: security.txt'in süresi ${securityTxtDays} gün sonra doluyor: Expires'ı bir yıl ileri al (TANITIM_SITESI.md 12.9).`);
}
console.log(
  `Derlenmiş site denetlendi: ${[...pages.keys()].join(', ')}, kök, site haritası, statik dosyalar (${[...STATIC_FILES].join(', ')}); ` +
    `ziyaret ölçümü ${MEASURED ? `açık (${GA_ID}, yalnız onayla)` : 'kapalı'}.`,
);
