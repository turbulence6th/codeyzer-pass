/**
 * Chrome Web Store Developer Dashboard'un mağaza sayfasını ve gizlilik sekmesini `magaza/chrome-web-store.md`'den doldurur.
 * Web Store'un API'si bunları yazamaz (chromeWebStore.mjs yalnız paket yükler): panel, kullanıcının giriş yaptığı ayrı
 * tarayıcı profilinde DevTools protokolüyle sürülür (tarayiciProfili.mjs; Codeyzer Screen'in promokit/social.py düzeni).
 * Pencere görünürdür, kullanıcı her adımı görür.
 *
 *   npm run magaza -- chrome-panel                        PROVA: paneli okur, belgeyle farkı yazar, hiçbir şeyi değiştirmez
 *   npm run magaza -- chrome-panel --commit               farkları yazar, her sayfada taslağı kaydeder
 *   npm run magaza -- chrome-panel --commit --gorseller   ayrıca görselleri değiştirir: mağaza simgesi, genel ekran
 *                                                         görüntüleri (İngilizce; hepsi silinip sırayla yüklenir), Türkçe
 *                                                         sayfanın yerelleştirilmiş ekran görüntüleri (Türkçe), küçük
 *                                                         tanıtım bloğu (İngilizce); eski afiş kaldırılır
 *   --gorseller=genel | --gorseller=yerel                 yalnız genel görseller (simge, genel ekran görüntüleri, küçük
 *                                                         tanıtım bloğu) ya da yalnız dillerin yerelleştirilmiş ekran
 *                                                         görüntüleri: diğerleri silinip yeniden yüklenmez
 * İncelemeye göndermez: o düğmeye hiç dokunulmaz.
 *
 * Giriş: Google uzaktan hata ayıklama açık tarayıcıda girişi reddeder; `node scripts/magaza/tarayici.mjs giris <adres>`
 * profili hata ayıklamasız açar, giriş yapılır, pencere kapatılır, oturum profilde kalır.
 *
 * Panelden öğrenilenler (Kasım 2026, Türkçe arayüz): sayfa adresleri `…/edit/listing` ve `…/edit/privacy`; açıklama tek
 * textarea, dil "Mevcut düzenleme dili" açılır listesinden (seçenekler "İngilizce – en (varsayılan)", "Türkçe – tr";
 * varsayılan dil paketin `default_locale`'idir);
 * açılır listeler gerçek tıklama ister, düğmeler betikle tıklanır. "Resmi kaldır" doğrudan silmez, sayfa içi onay penceresi
 * açar ("Kaldır"); silme ve yükleme sunucuya gidip gecikmeli yansır, sayı değişene kadar beklenir. Genel ekran
 * görüntüleri en çok 5: yeniler eskiler silinmeden yüklenemez. Dosya kutuları bölüm başlığıyla bulunur (sıraları değişebilir).
 * Kategori, genel ekran görüntüleri ve küçük tanıtım bloğu bütün diller için ortak; her dilin sayfasında ayrıca
 * "Yerelleştirilmiş ekran görüntüleri" var (o dilde genelin yerine geçer). İki bölümün kaldırma düğmelerinin adı aynıdır
 * ("Resmi kaldır Ekran görüntüsü 1"): düğme de bölüm başlığıyla ayrılır. Gizlilik sekmesinde uzaktan kod sorusu yok; veri türü kutularının
 * değeri 1–9, üç onay kutusununki `on`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { MagazaError, PROVA, bullets, fenced, splitSections } from './ortak.mjs';
import { alive, connect, openBrowser, port, sleep } from './tarayiciProfili.mjs';

const LISTING = 'magaza/chrome-web-store.md';
const DASHBOARD = 'https://chrome.google.com/webstore/devconsole';

// ── belge ──

export function parsePanelDoc(text) {
  const sections = splitSections(text, '## ');
  const section = (title) => sections.find((s) => s.title === title)?.body ?? '';
  const sub = (body, title) => splitSections(body, '### ').find((s) => s.title === title)?.body ?? '';
  const settings = Object.fromEntries(bullets(section('Ayarlar'), `${LISTING} › Ayarlar`));
  const privacy = section('Gizlilik uygulamaları');
  const doc = {
    publisherId: settings['Yayıncı kimliği'],
    itemId: settings['Öğe kimliği'],
    category: settings['Kategori'],
    homepage: settings['Ana sayfa adresi'],
    support: settings['Destek adresi'],
    privacyUrl: settings['Gizlilik politikası adresi'],
    descriptions: { tr: fenced(sub(section('Türkçe (`tr`)'), 'Açıklama')), en: fenced(sub(section('English (`en`)'), 'Description')) },
    singlePurpose: fenced(sub(privacy, 'Tek amaç')),
    justifications: Object.fromEntries(bullets(sub(privacy, 'İzin gerekçeleri'), `${LISTING} › İzin gerekçeleri`)),
    dataUsage: bullets(sub(privacy, 'Veri kullanımı'), `${LISTING} › Veri kullanımı`)
      .filter(([, value]) => value === 'evet')
      .map(([name]) => name),
  };
  const missing = Object.entries({ ...doc, tr: doc.descriptions.tr, en: doc.descriptions.en })
    .filter(([key, value]) => key !== 'descriptions' && (value === undefined || value === null || value === '' || (typeof value === 'object' && !Object.keys(value).length)))
    .map(([key]) => key);
  if (missing.length) throw new MagazaError(`${LISTING}: eksik ya da okunamayan alanlar: ${missing.join(', ')}`);
  return doc;
}

// ── panel ──

// Sayfaya bir kez yüklenen yardımcılar (her gezinmeden sonra yeniden)
const PAGE_HELPERS = `window.__cz = {
  vis(e) { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; },
  label(e) { return ((e.labels && e.labels[0] && e.labels[0].innerText) || e.getAttribute('aria-label') || '').split('\\n')[0].trim(); },
  field(re) { return [...document.querySelectorAll('textarea, input')].find((e) => new RegExp(re).test(this.label(e))); },
  center(e) { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; },
  button(re) { return [...document.querySelectorAll('button')].find((b) => this.vis(b) && new RegExp(re).test(b.innerText.trim())); },
  box(re) { return [...document.querySelectorAll('div')].filter((e) => { const h = e.getBoundingClientRect().height; return h > 20 && h < 80 && new RegExp(re).test((e.innerText || '').trim()); }).pop(); },
  toast() { return [...document.querySelectorAll('[role=alert], [role=status], .mat-mdc-snack-bar-label, .mdc-snackbar__label')].map((e) => e.innerText.trim()).filter(Boolean).join(' | '); },
  heads: { simge: /Mağaza simgesi|Store icon/, 'genel-ekran': /Genel ekran görüntüleri|Global screenshots/, 'yerel-ekran': /Yerelleştirilmiş ekran görüntüleri|Localized screenshots/, 'kucuk-karo': /Küçük tanıtım bloğu|Small promo tile/, afis: /Afiş tanıtım kutusu|Marquee promo tile/ },
  // Öğenin bölümü: yukarı doğru, metni tek bir bölüm başlığı içeren ilk kap
  sectionOf(e) {
    for (let p = e.parentElement; p; p = p.parentElement) {
      const found = Object.keys(this.heads).filter((k) => this.heads[k].test(p.innerText || ''));
      if (found.length === 1) return found[0];
      if (found.length > 1) return '';
    }
    return '';
  },
  // Bölümün kabı: o bölümün dosya kutusundan yukarı, başlığını içeren ilk kap
  slot(section) {
    this.tagInputs();
    let p = document.querySelector('input[data-cz="' + section + '"]');
    while (p && !this.heads[section].test(p.innerText || '')) p = p.parentElement;
    return p;
  },
  // Tek görsellik yuvada (tanıtım bloğu, afiş) görsel var mı: silinince kaldırma düğmesi kalır, resmin adresi boşalır
  hasImage(section) { return this.images(section).length > 0; },
  // Bölümdeki resimlerin adresleri (boş yuvanın resmi adressizdir)
  images(section) { const box = this.slot(section); return box ? [...box.querySelectorAll('img')].map((i) => i.getAttribute('src')).filter(Boolean) : []; },
  removers(re, section) { return [...document.querySelectorAll('[aria-label]')].filter((e) => new RegExp(re).test(e.getAttribute('aria-label')) && (!section || this.sectionOf(e) === section)); },
  tagInputs() {
    for (const input of document.querySelectorAll('input[type=file]')) { const s = this.sectionOf(input); if (s) input.dataset.cz = s; }
    return [...document.querySelectorAll('input[type=file]')].map((i) => i.dataset.cz || '?');
  },
};`;

const RE = {
  language: '– (tr|en)\\b',
  category: '^(Kategori|Category)\\b',
  homepage: "^(Ana sayfa URL'si|Homepage URL)",
  support: "^(Destek URL'si|Support URL)",
  singlePurpose: '^(Tek amaç açıklaması|Single purpose description)',
  privacyUrl: "^(Gizlilik politikası URL'si|Privacy policy URL)",
  save: '^(Taslağı kaydet|Save draft)$',
  confirm: '^(Kaldır|Remove)$',
  saved: 'kaydedildi|saved',
  screenshot: '^(Resmi kaldır Ekran görüntüsü|Remove image Screenshot)',
  tile: '^(Resmi kaldır Küçük tanıtım bloğu|Remove image Small promo tile)',
  marquee: '^(Resmi kaldır Kayan yazı tanıtım bloğu|Remove image Marquee)',
};
const justificationRe = (name) => (name === 'Ana makine izni' ? '^(Ana makine izni gerekçesi|Host permission justification)' : `^(${name} gerekçesi|${name} justification)`);
// Veri türlerinin İngilizce paneldeki karşılıkları (belge Türkçe etiketleri kullanır)
const DATA_ALIASES = { 'Kimlik doğrulama bilgileri': 'Authentication information', 'Web sitesi içeriği': 'Website content' };

class Panel {
  constructor(tab, log) {
    this.tab = tab;
    this.js = tab.js;
    this.log = log;
  }

  /**
   * Arka plandaki sekmede tarayıcı animasyonları durdurur, Material'ın açılır listesi açılmaz (Kasım 2026: kullanıcı
   * pencerede başka yere geçince aralıklı "seçenek yok"). Sekme öne alınır, sayfa odaklı sayılır.
   */
  async focus() {
    await this.tab.send('Page.bringToFront');
    await this.tab.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }

  async go(url, ready = 'document.querySelector("textarea")') {
    await this.focus();
    await this.tab.send('Page.navigate', { url });
    for (let i = 0; i < 100; i++) {
      await sleep(300);
      const state = await this.js(`location.href.includes('accounts.google.com') ? 'giris' : (${ready} ? 'hazir' : '')`).catch(() => '');
      if (state === 'giris') throw new MagazaError('panel Google girişi istiyor: `node scripts/magaza/tarayici.mjs giris <adres>` ile hata ayıklamasız açıp giriş yap, pencereyi kapat, yeniden çalıştır');
      if (state === 'hazir') break;
    }
    await this.js(PAGE_HELPERS);
  }

  async click([x, y]) {
    for (const type of ['mousePressed', 'mouseReleased']) await this.tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }

  async value(re) {
    return this.js(`(() => { const e = __cz.field(${JSON.stringify(re)}); return e ? e.value : null; })()`);
  }

  async setValue(re, value, what) {
    const current = await this.js(`(() => { const e = __cz.field(${JSON.stringify(re)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); e.focus(); e.select(); return e.value; })()`);
    if (current === null) throw new MagazaError(`panelde alan yok: ${what}`);
    await this.tab.send('Input.insertText', { text: value });
    const now = await this.value(re);
    if (now !== value) throw new MagazaError(`${what}: yazılan geri okunamadı (${now?.length ?? 0}/${value.length} karakter)`);
  }

  /** Açılır liste: tetikleyiciye ve seçeneğe gerçek tıklama (betikle tıklama listeyi açmıyor). */
  async choose(triggerRe, optionMatch, what) {
    const findOption = `(() => { const o = [...document.querySelectorAll('[role=option], mat-option')].find((e) => __cz.vis(e) && ${optionMatch}(e.innerText.trim())); return o ? __cz.center(o) : null; })()`;
    // Liste geç açılabiliyor ya da ilk tıklama boşa gidebiliyor: açılana kadar bekle, gerekirse yeniden tıkla
    await this.focus();
    for (let attempt = 0; attempt < 4; attempt++) {
      const at = await this.js(`(() => { const e = __cz.box(${JSON.stringify(triggerRe)}); return e ? __cz.center(e) : null; })()`);
      if (!at) throw new MagazaError(`panelde açılır liste yok: ${what}`);
      await sleep(300);
      if (attempt % 2 === 0) await this.click(at);
      else {
        // Klavyeyle: odakla, aşağı ok (Material'ın listesi açılır)
        await this.js(`(() => { __cz.box(${JSON.stringify(triggerRe)}).focus(); return true; })()`);
        await this.tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
        await this.tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
      }
      for (let i = 0; i < 15; i++) {
        await sleep(200);
        const option = await this.js(findOption);
        if (option) {
          await this.click(option);
          await sleep(1200);
          return;
        }
      }
      await this.tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await this.tab.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(500);
    }
    const seen = await this.js(
      `({ acik: [...document.querySelectorAll('[role=combobox]')].map((e) => e.getAttribute('aria-expanded')), gorunen: [...document.querySelectorAll('[role=option], mat-option')].filter((e) => __cz.vis(e)).map((e) => e.innerText.trim()) })`,
    );
    throw new MagazaError(`açılır listede seçenek yok: ${what} (açık: ${seen.acik.join(',')}; görünen: ${seen.gorunen.join(' / ') || 'yok'})`);
  }

  async language(code) {
    await this.choose(RE.language, `((t) => t.includes('– ${code}'))`, `dil ${code}`);
    const now = await this.js(`(__cz.box(${JSON.stringify(RE.language)})?.innerText || '')`);
    if (!now.includes(`– ${code}`)) throw new MagazaError(`dil ${code} seçilemedi`);
  }

  async category() {
    const text = await this.js(`(__cz.box(${JSON.stringify(RE.category)})?.innerText || '')`);
    return text.replace(/\b(Kategori|Category)\b\*?/g, '').trim();
  }

  async save(what) {
    await this.js(`(() => { __cz.button(${JSON.stringify(RE.save)}).click(); return true; })()`);
    for (let i = 0; i < 60; i++) {
      await sleep(300);
      if (new RegExp(RE.saved, 'i').test(await this.js('__cz.toast()'))) {
        this.log(`✓ ${what}: taslak kaydedildi`);
        await sleep(1500);
        return;
      }
    }
    throw new MagazaError(`${what}: "Taslağı kaydet"ten sonra kaydedildi bildirimi gelmedi (panelde hataya bak)`);
  }

  /**
   * Tek görsellik yuvanın görselini bir kez kaldırır, resim boşalana kadar bekler. Kaldırma düğmesi silmeden sonra da
   * sayfada kalır: düğme sayılırsa silinmiş görsel yeniden yeniden silinirdi (Kasım 2026: afiş on iki kez silindi).
   */
  async clearSlot(section, re, what) {
    if (!(await this.js(`__cz.hasImage(${JSON.stringify(section)})`))) return;
    await this.js(`(() => { __cz.removers(${JSON.stringify(re)}, ${JSON.stringify(section)})[0].click(); return true; })()`);
    let confirmed = false;
    for (let i = 0; i < 20 && !confirmed; i++) {
      await sleep(200);
      confirmed = await this.js(`(() => { const b = [...document.querySelectorAll('button')].filter((x) => __cz.vis(x) && new RegExp(${JSON.stringify(RE.confirm)}).test(x.innerText.trim())).pop(); if (!b) return false; b.click(); return true; })()`);
    }
    if (!confirmed) throw new MagazaError(`${what}: kaldırma onay penceresi açılmadı`);
    for (let i = 0; i < 50; i++) {
      if (!(await this.js(`__cz.hasImage(${JSON.stringify(section)})`))) {
        this.log(`  ✗ ${what} kaldırıldı`);
        return;
      }
      await sleep(300);
    }
    throw new MagazaError(`${what}: kaldırıldı denmesine rağmen görsel duruyor (panelde bak)`);
  }

  /** Çok görsellik bölümdeki (verilmezse sayfadaki) bütün görselleri kaldırır; her kaldırma onaylanır, sayı düşene kadar beklenir. */
  async removeAll(re, what, section) {
    const args = `${JSON.stringify(re)}, ${JSON.stringify(section ?? '')}`;
    const count = () => this.js(`__cz.removers(${args}).length`);
    for (let guard = 0; guard < 12; guard++) {
      const before = await count();
      if (!before) return;
      await this.js(`(() => { __cz.removers(${args})[0].click(); return true; })()`);
      let confirmed = false;
      for (let i = 0; i < 20 && !confirmed; i++) {
        await sleep(200);
        confirmed = await this.js(`(() => { const b = [...document.querySelectorAll('button')].filter((x) => __cz.vis(x) && new RegExp(${JSON.stringify(RE.confirm)}).test(x.innerText.trim())).pop(); if (!b) return false; b.click(); return true; })()`);
      }
      if (!confirmed) throw new MagazaError(`${what}: kaldırma onay penceresi açılmadı`);
      for (let i = 0; i < 50 && (await count()) >= before; i++) await sleep(300);
    }
    throw new MagazaError(`${what}: silinemedi`);
  }

  /** Bölümün dosya kutusuna dosya verir; countRe verilirse bölümdeki görsel sayısı artana kadar bekler. */
  async upload(tag, file, countRe) {
    const tags = await this.js('__cz.tagInputs()');
    if (!tags.includes(tag)) throw new MagazaError(`panelde dosya kutusu yok: ${tag} (bulunanlar: ${tags.join(', ')})`);
    const counter = `__cz.removers(${JSON.stringify(countRe)}, ${JSON.stringify(tag)}).length`;
    const before = countRe ? await this.js(counter) : 0;
    const { root } = await this.tab.send('DOM.getDocument', { depth: -1, pierce: true });
    const { nodeId } = await this.tab.send('DOM.querySelector', { nodeId: root.nodeId, selector: `input[data-cz="${tag}"]` });
    await this.tab.send('DOM.setFileInputFiles', { nodeId, files: [path.resolve(file)] });
    if (countRe) {
      for (let i = 0; i < 60 && (await this.js(counter)) <= before; i++) await sleep(300);
      const error = await this.js(`([...document.querySelectorAll('*')].find((e) => e.childElementCount === 0 && /^(Hata|Error):/.test(e.textContent.trim()))?.textContent.trim() || '')`);
      if (error) throw new MagazaError(`${path.basename(file)}: ${error}`);
    } else {
      await sleep(3000);
    }
    this.log(`  ↑ ${path.basename(file)}`);
  }
}

const differ = (rep, what, now, want) => {
  const same = now === want;
  rep.push(`  ${what}: ${same ? 'aynı' : `${now === null ? 'yok' : `${String(now).length} karakter`} → ${String(want).length} karakter (değişiyor)`}`);
  return same ? 0 : 1;
};

export async function runChromePanel({ root = process.cwd(), commit = false, images = false, log = console.log } = {}) {
  // Görsellerin kapsamı: true ya da 'hepsi' ikisi, 'genel' ya da 'yerel' yalnız biri
  const scope = { genel: images === true || images === 'hepsi' || images === 'genel', yerel: images === true || images === 'hepsi' || images === 'yerel' };
  if (images && !scope.genel && !scope.yerel) throw new MagazaError(`--gorseller değeri genel ya da yerel olur (verilmezse ikisi): ${images}`);
  const doc = parsePanelDoc(fs.readFileSync(path.join(root, LISTING), 'utf8'));
  const base = `${DASHBOARD}/${doc.publisherId}/${doc.itemId}`;
  // Genel görseller İngilizce (varsayılan dil: başka dilde Chrome kullanan da onu görür); Türkçe sayfada Türkçe görüntüler
  const shots = (lang) => ['01-alan-ici', '02-kaydet', '03-kod'].map((name) => path.join(root, `magaza/ekran-goruntuleri/chrome/${lang}/ekran/${name}.png`));
  const visuals = {
    icon: path.join(root, 'magaza/ekran-goruntuleri/chrome/simge-128.png'),
    screenshots: shots('en'),
    localized: { tr: shots('tr') },
    tile: path.join(root, 'magaza/ekran-goruntuleri/chrome/en/kucuk-tanitim.png'),
  };
  if (images) {
    const wanted = [...(scope.genel ? [visuals.icon, ...visuals.screenshots, visuals.tile] : []), ...(scope.yerel ? Object.values(visuals.localized).flat() : [])];
    const absent = wanted.filter((file) => !fs.existsSync(file));
    if (absent.length) throw new MagazaError(`görseller yok: ${absent.map((file) => path.relative(root, file)).join(', ')} (görsel aracı üretir: node scripts/gorsel/gorsel.mjs chrome, sonra gorsel.mjs tasi magaza --commit)`);
  }

  const p = (await alive(port())) ? port() : await openBrowser(`${base}/edit/listing`);
  const list = await (await fetch(`http://127.0.0.1:${p}/json/list`)).json();
  if (!list.some((t) => t.type === 'page' && t.url.includes('devconsole'))) await fetch(`http://127.0.0.1:${p}/json/new?${base}/edit/listing`, { method: 'PUT' });
  await sleep(1000);
  const tab = await connect(p, 'devconsole');
  const panel = new Panel(tab, log);
  const rep = [`Chrome Web Store paneli · öğe ${doc.itemId}`];
  let changes = 0;
  try {
    // Mağaza sayfası: dil dil açıklama; kategori, adresler ve genel görseller bütün diller için ortak (varsayılan dilin
    // turunda yazılır), yerelleştirilmiş ekran görüntüleri o dilin sayfasında
    await panel.go(`${base}/edit/listing`);
    for (const code of ['en', 'tr']) {
      await panel.language(code);
      const want = doc.descriptions[code];
      const now = await panel.value('^(Açıklama|Description)');
      const before = changes;
      changes += differ(rep, `${code} açıklama`, now, want);
      if (commit && changes > before) await panel.setValue('^(Açıklama|Description)', want, `${code} açıklama`);
      const localized = visuals.localized[code] ?? [];
      const localShots = await tab.js(`__cz.removers(${JSON.stringify(RE.screenshot)}, 'yerel-ekran').length + ' düğme, ' + __cz.images('yerel-ekran').length + ' resim'`);
      rep.push(`  ${code} yerelleştirilmiş görüntüler: ${localShots}${scope.yerel ? ` → ${localized.length ? `${localized.length} (${code})` : 'yok (genel görüntüler)'}` : ''}`);
      if (commit && scope.yerel) {
        await panel.removeAll(RE.screenshot, `${code} yerelleştirilmiş ekran görüntüleri`, 'yerel-ekran');
        for (const file of localized) await panel.upload('yerel-ekran', file, RE.screenshot);
      }
      if (code === 'en') {
        const category = await panel.category();
        rep.push(`  kategori: ${category === doc.category ? 'aynı' : `${category || 'yok'} → ${doc.category} (değişiyor)`}`);
        if (category !== doc.category) {
          changes++;
          if (commit) await panel.choose(RE.category, `((t) => t === ${JSON.stringify(doc.category)})`, 'kategori');
        }
        for (const [key, what] of [['homepage', 'ana sayfa adresi'], ['support', 'destek adresi']]) {
          const nowUrl = await panel.value(RE[key]);
          rep.push(`  ${what}: ${nowUrl === doc[key] ? 'aynı' : `${nowUrl || 'boş'} → ${doc[key]} (değişiyor)`}`);
          if (nowUrl !== doc[key]) {
            changes++;
            if (commit) await panel.setValue(RE[key], doc[key], what);
          }
        }
        const globalShots = await tab.js(`__cz.removers(${JSON.stringify(RE.screenshot)}, 'genel-ekran').length + ' düğme, ' + __cz.images('genel-ekran').length + ' resim'`);
        rep.push(
          `  genel görseller: ${globalShots} ekran görüntüsü${scope.genel ? ' → simge, 3 İngilizce ekran görüntüsü ve İngilizce küçük tanıtım bloğu yeniden yüklenecek' : ' (değiştirmek için --gorseller=genel)'}`,
        );
        if (commit && scope.genel) {
          await panel.upload('simge', visuals.icon);
          await panel.removeAll(RE.screenshot, 'genel ekran görüntüleri', 'genel-ekran');
          for (const file of visuals.screenshots) await panel.upload('genel-ekran', file, RE.screenshot);
          // Tek görsellik yuva: yeni dosya eskisinin yerine geçer; zorunlu görsel olduğu için kaldırılamaz (Kasım 2026)
          await panel.upload('kucuk-karo', visuals.tile);
        }
        // Afişin görseli yok: kalmışsa (eski öğeden) kaldırılır
        const marquee = await tab.js(`__cz.hasImage('afis')`);
        if (marquee) rep.push(`  afiş: eski görsel${images ? ' kaldırılacak' : ' (kaldırmak için --gorseller)'}`);
        if (commit && images && marquee) await panel.clearSlot('afis', RE.marquee, 'afiş');
      }
      // Yalnız bu dilde değişiklik varsa ya da görseller değiştiyse
      if (commit && (changes > before || images)) await panel.save(`mağaza sayfası (${code})`);
    }

    // Gizlilik: tek amaç, izin gerekçeleri, veri kullanımı, onaylar, gizlilik politikası
    await panel.go(`${base}/edit/privacy`);
    let privacyChanges = 0;
    const set = async (re, want, what) => {
      const now = await panel.value(re);
      if (now === null) throw new MagazaError(`gizlilik sekmesinde alan yok: ${what}`);
      const diff = differ(rep, what, now, want);
      privacyChanges += diff;
      if (commit && diff) await panel.setValue(re, want, what);
    };
    await set(RE.singlePurpose, doc.singlePurpose, 'tek amaç');
    for (const [name, text] of Object.entries(doc.justifications)) await set(justificationRe(name), text, `${name} gerekçesi`);
    const boxes = await tab.js(
      `[...document.querySelectorAll('input[type=checkbox]')].filter((e) => __cz.vis(e)).map((e) => ({ value: e.value, label: __cz.label(e), checked: e.checked }))`,
    );
    const wanted = new Set(doc.dataUsage.flatMap((name) => [name, DATA_ALIASES[name]].filter(Boolean)));
    const toggle = [];
    for (const box of boxes) {
      const isData = /^[1-9]$/.test(box.value);
      const want = isData ? [...wanted].some((name) => box.label.startsWith(name)) : box.value === 'on';
      if (box.checked !== want) toggle.push(box);
      if (isData && (want || box.checked !== want)) rep.push(`  veri: ${box.label.slice(0, 40)}: ${box.checked === want ? 'aynı' : `${box.checked ? 'işaretli' : 'boş'} → ${want ? 'işaretli' : 'boş'} (değişiyor)`}`);
      if (!isData && box.checked !== want) rep.push(`  onay: ${box.label.slice(0, 50)}: işaretlenecek`);
    }
    privacyChanges += toggle.length;
    if (commit) {
      for (const box of toggle) {
        await tab.js(`(() => { const e = [...document.querySelectorAll('input[type=checkbox]')].find((x) => x.value === ${JSON.stringify(box.value)} && __cz.label(x) === ${JSON.stringify(box.label)}); e.scrollIntoView({ block: 'center' }); e.click(); return e.checked; })()`);
        await sleep(400);
      }
    }
    await set(RE.privacyUrl, doc.privacyUrl, 'gizlilik politikası adresi');
    changes += privacyChanges;
    if (commit && privacyChanges) await panel.save('gizlilik');
  } finally {
    tab.close();
  }
  if (!commit) {
    rep.push(changes ? `${changes} değişiklik yazılacak.` : 'Değişiklik yok.');
    rep.push(PROVA);
  } else rep.push(`✓ panel güncel — incelemeye GÖNDERİLMEDİ ("İnceleme için gönder" panelde senin düğmen)`);
  return rep;
}
