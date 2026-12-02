// İnceleme sayfası (AGENTS.md 10.7): taşımadan önce bütün görsellere tek sayfada bakmak için. Üretimin sonunda çalışma
// klasörüne inceleme.html yazılır (tarayıcıda dosyadan açılır, dışarıdan hiçbir şey yüklemez); `gorsel.mjs inceleme` yalnız
// sayfayı yeniden yazar. Plan taşıma adımının kendisidir (tasi.mjs movePlan, pairingTextPlan): sayfa `tasi --commit`'in
// yazacağı, değiştireceği ve sileceği her görseli gösterir. Her satır bir görsel: Türkçesi ve İngilizcesi yan yana, durumu
// (yeni, değişir, aynı), ölçüsü ve boyutuyla; "bugünküleri de göster" depodaki hâlini yanına koyar, "aynıları gizle" yalnız
// değişenleri bırakır. Taşımanın sileceği eski görseller ve sitenin metninde değişecek güvenlik kodu ayrıca yazılır.
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LANGS, LOCALES, SETS } from './hedefler.mjs';
import { movePlan, pairingTextPlan, TARGETS } from './tasi.mjs';

const ORDER = ['app-store', 'google-play', 'appgallery', 'chrome', 'site'];
const STORE_NAMES = { 'app-store': 'App Store', 'google-play': 'Google Play', appgallery: 'AppGallery', chrome: 'Chrome Web Store', site: 'Site' };
const PART_NAMES = { iphone: 'iPhone 6,9 inç', ipad: 'iPad 13 inç', telefon: 'telefon', 'tablet-7': '7 inç tablet', 'tablet-10': '10 inç tablet', ekran: 'ekran görüntüleri', urun: 'ürün görselleri', og: 'sosyal önizleme' };
const LANG_NAMES = { tr: 'Türkçe', en: 'İngilizce' };
/** Durumlar ve sayfadaki adları: taşıma görseli ekler, değiştirir, aynısına dokunmaz ya da eskisini siler. */
export const STATUS = { yeni: 'yeni', degisir: 'değişir', ayni: 'aynı', silinir: 'silinir' };

/**
 * Görselin çalışma klasörüne göre yolundan (magaza/<mağaza>/<dil kodu>/<küme>/<dosya>, site/urun/[<dil>/]<ad>.webp,
 * site/og/<dil>.png) bölümü, satırı ve dili. Dili olmayan görselde (Chrome'un simgesi) dil null.
 */
export function classify(logical) {
  const parts = logical.split('/');
  if (parts[0] === 'magaza') {
    const [, store, ...rest] = parts;
    const lang = Object.keys(LOCALES[store] ?? {}).find((key) => LOCALES[store][key] === rest[0]) ?? null;
    if (lang) rest.shift();
    const row = rest.pop();
    return { section: [store, ...rest].join('/'), row, lang };
  }
  if (parts[0] === 'site' && parts[1] === 'og') return { section: 'site/og', row: 'og', lang: path.parse(parts.at(-1)).name };
  const rest = parts.slice(2);
  const lang = rest.length > 1 && LANGS.includes(rest[0]) ? rest.shift() : parts[0] === 'site' ? 'tr' : null;
  return { section: parts.slice(0, 2).join('/'), row: rest.join('/'), lang };
}

/** Bölüm sırası: mağazalar ORDER'la, mağazanın içinde önce kümeler (SETS sırası), sonra simgeler ve diğerleri. */
function sectionRank(section) {
  const [store, ...rest] = section.split('/');
  const sub = rest.join('/');
  const subs = [...SETS.filter((set) => set.store === store).map((set) => set.dir), '', 'ekran', 'urun', 'og'];
  const storeIndex = ORDER.indexOf(store);
  const subIndex = subs.indexOf(sub);
  return [storeIndex < 0 ? ORDER.length : storeIndex, subIndex < 0 ? subs.length : subIndex, sub];
}

const compareRank = (a, b) => {
  const [x, y] = [sectionRank(a), sectionRank(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]);
};

/** İnceleme planı: taşıma planındaki her görsel bölümü, satırı, dili ve durumuyla (saf okuma; dosyalara dokunmaz). */
export function reviewPlan({ root, work }) {
  const items = [];
  for (const { from, to, prune } of Object.values(TARGETS).flat()) {
    const target = path.join(root, to);
    const plan = movePlan(path.join(work, from), target, { prune });
    const logical = (dest) => [from, ...path.relative(target, dest).split(path.sep)].join('/');
    for (const [file, dest] of plan.copy) {
      const old = existsSync(dest) ? dest : null;
      const status = !old ? 'yeni' : readFileSync(old).equals(readFileSync(file)) ? 'ayni' : 'degisir';
      items.push({ ...classify(logical(dest)), status, file, old, dest });
    }
    for (const dest of plan.remove) items.push({ ...classify(logical(dest)), status: 'silinir', file: null, old: dest, dest });
  }
  // Biçimi değişen görsel (eski betiğin JPG'si yerine PNG) yeni sayılır, eskisi silinir: karşılaştırma için eşlenir
  const base = (row) => row.replace(/\.[a-z]+$/i, '');
  for (const item of items.filter((i) => i.status === 'yeni')) {
    const gone = items.find((i) => i.status === 'silinir' && i.section === item.section && i.lang === item.lang && base(i.row) === base(item.row));
    if (gone) item.replaces = gone.old;
  }
  return { items, texts: pairingTextPlan({ root, work }) };
}

/** Durumların sayısı: { yeni, degisir, ayni, silinir }. */
export function countStatuses({ items }) {
  const counts = Object.fromEntries(Object.keys(STATUS).map((key) => [key, 0]));
  for (const item of items) counts[item.status]++;
  return counts;
}

const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sizeOf = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);
const anchor = (section) => `b-${section.replace(/[^a-z0-9]+/gi, '-')}`;

function sectionTitle(section, rows) {
  const [store, ...rest] = section.split('/');
  const sub = rest.join('/');
  const name = STORE_NAMES[store] ?? store;
  if (sub) return `${name} · ${PART_NAMES[sub] ?? sub}`;
  return `${name} · ${rows.every((row) => row.startsWith('simge')) ? 'simge' : 'simge ve tanıtım görselleri'}`;
}

/** Sayfa: plan (reviewPlan), work (sayfanın klasörü; adresler ona göre), meta (dosya → { width, height, bytes, v }). */
export function renderReview(plan, { root, work, meta = {}, now = new Date() }) {
  const href = (file) => {
    const info = meta[file];
    return `${path.relative(work, file).split(path.sep).map(encodeURIComponent).join('/')}${info?.v ? `?v=${info.v}` : ''}`;
  };
  const details = (file) => {
    const info = meta[file];
    return info ? `${info.width}×${info.height} · ${sizeOf(info.bytes)}` : '';
  };
  const image = (file, cls, label) =>
    `<a class="${cls}" href="${esc(href(file))}" target="_blank"><span class="etiket">${esc(label)}</span><img src="${esc(href(file))}" alt="" loading="lazy" decoding="async"></a>`;
  const card = (item, wide) => {
    const before = item.status === 'degisir' ? item.old : item.replaces;
    const old = before ? image(before, 'eski', item.replaces ? `bugün (${path.extname(before).slice(1)}, silinecek)` : 'bugün') : '';
    const caption = [item.lang && (LANG_NAMES[item.lang] ?? item.lang), details(item.file)].filter(Boolean).join(' · ');
    return `<figure class="kart ${item.status}${wide ? ' genis' : ''}" title="${esc(path.relative(root, item.dest))}"><div class="gorseller">${old}${image(item.file, 'yeni-gorsel', before ? 'yeni çekim' : '')}</div><figcaption><b class="rozet ${item.status}">${STATUS[item.status]}</b>${esc(caption)}</figcaption></figure>`;
  };

  const kept = plan.items.filter((item) => item.status !== 'silinir');
  const removed = plan.items.filter((item) => item.status === 'silinir');
  const sections = [...new Set(kept.map((item) => item.section))].sort(compareRank);
  const counts = countStatuses(plan);
  const body = sections.map((section) => {
    const inSection = kept.filter((item) => item.section === section);
    const rows = [...new Set(inSection.map((item) => item.row))].sort();
    const html = rows.map((row) => {
      const items = inSection.filter((item) => item.row === row);
      const unlocalized = items.find((item) => item.lang === null);
      const cells = unlocalized
        ? card(unlocalized, true)
        : LANGS.map((lang) => {
            const item = items.find((i) => i.lang === lang);
            return item ? card(item, false) : `<div class="bos">${esc(LANG_NAMES[lang] ?? lang)}: bu dilde yok</div>`;
          }).join('');
      const same = items.every((item) => item.status === 'ayni');
      return `<div class="satir${same ? ' hepsi-ayni' : ''}"><h3>${esc(row.replace(/\.[a-z]+$/i, ''))}</h3>${cells}</div>`;
    });
    return `<section id="${anchor(section)}"><h2>${esc(sectionTitle(section, rows))} <small>${inSection.length} görsel</small></h2>${html.join('')}</section>`;
  });
  if (removed.length)
    body.push(
      `<section id="silinecek"><h2>Taşımanın sileceği eski görseller <small>${removed.length}</small></h2><div class="silinecekler">${removed
        .map((item) => `<figure class="kart silinir"><div class="gorseller">${image(item.old, 'eski-hep', '')}</div><figcaption><b class="rozet silinir">${STATUS.silinir}</b>${esc(path.relative(root, item.old))}</figcaption></figure>`)
        .join('')}</div></section>`,
    );
  if (plan.texts.length)
    body.push(
      `<section id="metin"><h2>Sitenin metninde değişecekler</h2><ul>${plan.texts
        .map((text) => `<li><code>${esc(path.relative(root, text.file))}</code>: eşleşme görsellerinin alt metnindeki güvenlik kodu <b>${esc(text.code)}</b> olur</li>`)
        .join('')}</ul></section>`,
    );
  if (!plan.items.length) body.push('<p class="bos">Çalışma klasöründe görsel yok: önce <code>node scripts/gorsel/gorsel.mjs</code>.</p>');

  const summary = Object.entries(counts)
    .filter(([, n]) => n)
    .map(([key, n]) => `<b class="rozet ${key}">${n} ${STATUS[key]}</b>`)
    .join(' ');
  const nav = sections.map((section) => `<a href="#${anchor(section)}">${esc(sectionTitle(section, kept.filter((i) => i.section === section).map((i) => i.row)))}</a>`);
  if (removed.length) nav.push('<a href="#silinecek">Silinecekler</a>');
  if (plan.texts.length) nav.push('<a href="#metin">Sitenin metni</a>');
  const when = now.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Görsel incelemesi</title>
<style>${STYLE}</style>
</head>
<body>
<header>
<h1>Görsel incelemesi</h1>
<p class="ozet">${summary || 'Görsel yok'} <span class="zaman">· ${esc(when)}</span></p>
<p class="ozet">Beğendiysen yerine taşı: <code>node scripts/gorsel/gorsel.mjs tasi</code> (prova), sonra aynısı <code>--commit</code> ile.</p>
<div class="denetim"><label><input type="checkbox" id="eskiler"> Bugünküleri de göster</label><label><input type="checkbox" id="ayni-gizli"> Aynı olanları gizle</label></div>
<nav>${nav.join('')}</nav>
</header>
<main>
${body.join('\n')}
</main>
<script>
for (const id of ['eskiler', 'ayni-gizli']) {
  const box = document.getElementById(id);
  const apply = () => document.body.classList.toggle(id, box.checked);
  box.addEventListener('change', apply);
  apply();
}
</script>
</body>
</html>
`;
}

const STYLE = `
:root { color-scheme: light dark; --zemin: #f3f5f5; --kart: #fff; --yazi: #17201f; --soluk: #5b6968; --cizgi: #dce3e2; --petrol: #0b7a75; --yeni: #0b7a75; --degisir: #9a5800; --ayni: #687574; --silinir: #b3261e; --dama: #e8eded; }
@media (prefers-color-scheme: dark) { :root { --zemin: #0f1514; --kart: #172120; --yazi: #e6eeed; --soluk: #9aa9a7; --cizgi: #283534; --petrol: #4fc3bb; --yeni: #4fc3bb; --degisir: #f0a54a; --ayni: #8a9997; --silinir: #f2867d; --dama: #1e2928; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--zemin); color: var(--yazi); font: 15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
header { position: sticky; top: 0; z-index: 2; background: color-mix(in srgb, var(--zemin) 94%, transparent); backdrop-filter: blur(8px); border-bottom: 1px solid var(--cizgi); padding: 14px 24px 10px; }
h1 { font-size: 20px; margin: 0 0 4px; }
.ozet { margin: 2px 0; color: var(--soluk); }
.zaman { white-space: nowrap; }
.denetim { display: flex; flex-wrap: wrap; gap: 6px 20px; margin-top: 8px; }
.denetim label { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; }
nav { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 8px; font-size: 13px; }
nav a, a { color: var(--petrol); text-decoration: none; }
main { padding: 4px 24px 64px; max-width: 1640px; margin: 0 auto; }
section { margin-top: 28px; }
h2 { font-size: 17px; margin: 0 0 6px; scroll-margin-top: 170px; }
h2 small { font-weight: 400; color: var(--soluk); font-size: 13px; margin-left: 6px; }
.satir { display: grid; grid-template-columns: 8.5rem repeat(2, minmax(0, 1fr)); gap: 12px; align-items: start; padding: 12px 0; border-top: 1px solid var(--cizgi); }
.satir h3 { font-size: 13px; font-weight: 600; margin: 4px 0 0; color: var(--soluk); overflow-wrap: anywhere; }
.kart { margin: 0; background: var(--kart); border: 1px solid var(--cizgi); border-radius: 10px; padding: 10px; min-width: 0; }
.kart.genis { grid-column: 2 / -1; }
.gorseller { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 10px; align-items: start; }
.gorseller a { display: block; min-width: 0; }
.gorseller img { display: block; max-width: 100%; max-height: 480px; width: auto; height: auto; border-radius: 4px; background: repeating-conic-gradient(var(--dama) 0 25%, transparent 0 50%) 0 0 / 16px 16px; }
.etiket { display: none; font-size: 12px; color: var(--soluk); margin-bottom: 4px; }
.etiket:empty { display: none !important; }
.eski { display: none; }
body.eskiler .eski, body.eskiler .etiket { display: block; }
body.ayni-gizli .satir.hepsi-ayni { display: none; }
figcaption { margin-top: 8px; font-size: 12.5px; color: var(--soluk); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.rozet { display: inline-block; font-weight: 600; font-size: 11.5px; padding: 0 7px; border-radius: 999px; border: 1px solid currentColor; margin-right: 6px; }
.rozet.yeni { color: var(--yeni); } .rozet.degisir { color: var(--degisir); } .rozet.ayni { color: var(--ayni); } .rozet.silinir { color: var(--silinir); }
.kart.degisir { border-color: color-mix(in srgb, var(--degisir) 45%, var(--cizgi)); }
.kart.silinir { border-color: color-mix(in srgb, var(--silinir) 45%, var(--cizgi)); }
.silinecekler { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.silinecekler img { max-height: 260px; }
.bos { color: var(--soluk); font-size: 13px; padding: 10px; border: 1px dashed var(--cizgi); border-radius: 10px; }
code { font: 12.5px ui-monospace, SFMono-Regular, Menlo, monospace; }
@media (max-width: 760px) { header { position: static; padding: 12px 16px; } main { padding: 4px 16px 48px; } .satir { grid-template-columns: minmax(0, 1fr); } .kart.genis { grid-column: auto; } }
`;

/** Sayfayı çalışma klasörüne yazar (inceleme.html). sharp: ölçüleri okumak için (cizim.mjs). Dönüş dosya ve sayılar. */
export async function writeReview({ root, work, sharp }) {
  const plan = reviewPlan({ root, work });
  const meta = {};
  for (const file of plan.items.flatMap((item) => [item.file, item.old]).filter(Boolean)) {
    if (meta[file]) continue;
    const { width, height } = await sharp(file).metadata();
    const { size, mtimeMs } = statSync(file);
    meta[file] = { width, height, bytes: size, v: Math.round(mtimeMs) };
  }
  const file = path.join(work, 'inceleme.html');
  writeFileSync(file, renderReview(plan, { root, work, meta }));
  return { file, counts: countStatuses(plan) };
}
