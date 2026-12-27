// Uygulamanın ekran görüntüleri (ham çekim): tarayıcıda uygulamanın kendi arayüzü, cihazın görünümüyle (?arayuz=),
// gerçek cihaz boyunda ve güvenli alan paylarıyla. Bir "dünya" (hedefler.mjs WORLDS) bir tarayıcıdır: kaynak cihazın sekmesi
// kasayı kurar ve örnek kayıtları uygulamanın toplu yazmasıyla yükler (VaultApp.importRecords), diğer sekmeler onun QR'ının
// değeriyle gerçekten katılır (VaultApp.joinWithCode; sekmeler geliştirme ağıyla, BroadcastChannel, eşleşir). Böylece cihaz
// listesi, eşitleme etiketleri ve güvenlik kodu gerçektir; kullanıcının kasasına dokunulmaz.
// Dil: tarayıcı o dilde açılır (--accept-lang), uygulama "Sistem dili"yle onu seçer (AGENTS.md 16). Düğmeler uygulamanın
// kataloğundaki metinle bulunur (src/i18n/en.ts): metin değişince betik de kendiliğinden uyar.
// Önceki betiklerin (scripts/magaza/android-gorselleri.mjs, sitenin urun-goruntuleri-mac.mjs) yolu; ikisi burada birleşti.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { GorselError, launchBrowser, sleep } from './cdp.mjs';
import { DEVICES } from './cihazlar.mjs';
import { shotsFor, WORLDS } from './hedefler.mjs';
import { sampleRecords } from './ornekKasa.mjs';
import { ROOT } from './uygulama.mjs';

/** Sayfaya yüklenen yardımcılar (önceki betiklerdeki __t). */
export const HELPERS = `window.__t = {
  /** Uygulamanın kendisi (VaultApp): React ağacındaki sağlayıcının değeri. */
  app() {
    const root = document.getElementById('root');
    const key = Object.keys(root).find((k) => k.startsWith('__reactContainer'));
    if (!key) throw new Error('React henüz çizmedi');
    const stack = [root[key].stateNode ? root[key].stateNode.current : root[key]];
    while (stack.length) {
      const fiber = stack.pop();
      if (!fiber) continue;
      const value = fiber.memoizedProps && fiber.memoizedProps.value;
      if (value && typeof value === 'object' && typeof value.createVault === 'function') return value;
      if (fiber.sibling) stack.push(fiber.sibling);
      if (fiber.child) stack.push(fiber.child);
    }
    throw new Error('Uygulama bulunamadı');
  },
  phase() { try { return this.app().getState().phase; } catch { return null; } },
  /** Metni tutan düğme ya da bağlantı: tam eşleşme, yoksa metni içerenlerin en dar olanı (liste satırı, kapsayıcısı değil). */
  click(text) {
    const all = [...document.querySelectorAll('button, a, [role=button], [role=tab]')].filter((e) => e.getClientRects().length);
    const el = all.find((e) => e.textContent.trim() === text) || all.filter((e) => e.textContent.includes(text)).sort((a, b) => a.textContent.length - b.textContent.length)[0];
    if (!el) throw new Error('Bulunamadı: ' + text);
    el.click();
    return true;
  },
  /** Sayfa: menüdeki adres (dilden bağımsız; uygulama HashRouter'la çalışır, src/ui/layout/MobileShell.tsx NAV_ITEMS). */
  go(route) {
    location.hash = '#' + route;
    return true;
  },
  /** Bildirimler görüntüye girmesin: düğüm silinmez (React'in düğümü), CSS ile gizlenir. */
  quiet() {
    if (!document.getElementById('sessiz')) document.head.insertAdjacentHTML('beforeend', '<style id="sessiz">.notistack-SnackbarContainer{display:none!important}*{caret-color:transparent!important}</style>');
    return true;
  },
};`;

/** Katalogdaki metin (Türkçe anahtar → o dildeki karşılığı); {ad} jetonları değerle doldurulur. */
export async function catalog(lang) {
  const { en } = await import(pathToFileURL(path.join(ROOT, 'src/i18n/en.ts')).href);
  return (key, params = {}) => {
    const text = lang === 'tr' ? key : en[key];
    if (text === undefined) throw new GorselError(`katalogda yok: ${key}`);
    return text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
  };
}

/** "N cihazda eşitlendi"nin o dildeki düzenli ifadesi (metin kaçışlı, sayı yerine \d+). */
export const syncedPattern = (t) =>
  new RegExp(
    t('{count} cihazda eşitlendi')
      .split('{count}')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\d+'),
  );

const nameOf = (name, lang) => (typeof name === 'string' ? name : name[lang]);
export const browserLang = (lang) => (lang === 'tr' ? 'tr' : 'en-US');

export async function openDevice(browser, app, device, profile) {
  const { look, view } = DEVICES[device];
  const page = await browser.open(`${app}/?profil=${profile}&arayuz=${look}`, view);
  await page.run(HELPERS);
  await page.waitFor(`__t.phase()`, { what: `${device}: uygulama açılmadı` });
  return page;
}

/**
 * Doğrulama kodu görünen ekranlar kodun 30 saniyelik süresinin başında çekilir: süresi biten kod uyarı rengiyle çizilir
 * (görselde arıza gibi duruyordu). Süre bilgisayarın saatinden: dönemin 1–14. saniyesi değilse sonrakinin başı beklenir.
 */
/**
 * Pazarlama karesinde olmayacaklar uygulamanın kendi yöntemleriyle kapatılır: eşleşmeden sonraki "kasana yeni bir cihaz
 * eklendi" uyarısı (1 Aralık 2026'da Mac karesinde görünüyordu). Her çekimden hemen önce çağrılır ve durum
 * temizlenene kadar bekler: önce katılan cihaz sonra katılanı eşitlemeyle geç öğrenir (arka plandaki sekme eşitlemeyi
 * erteler), uyarı çekimlerin başında kapatılınca sonradan geliyordu (aynı gün iPhone ve Pixel karelerinde).
 */
export async function quiet(page) {
  for (let attempt = 1; ; attempt++) {
    const clean = await page.run(`(async () => {
      const app = __t.app();
      const state = app.getState();
      const fresh = state.newDevices ?? [];
      if (fresh.length === 0) return true;
      await app.acknowledgeNewDevices(fresh);
      return false;
    })()`);
    if (clean) return;
    if (attempt === 5) throw new GorselError('yeni cihaz uyarısı kapanmadı');
    await sleep(400);
  }
}

/**
 * Tarayıcı ML-KEM-1024 ve ML-DSA-87'yi çalıştırmalı (WebCrypto'da Chromium 156 ve sonrası; KARMA_MUHUR.md 3.14): yoksa
 * cihazlar kuantuma dayanıklı anahtar duyurmaz ve Cihazlar ekranında her eşin satırına "Bu cihazla eşitleme kuantuma karşı
 * korunmuyor" girer, gerçek cihazda (iOS 26, güncel WebView, masaüstü) olmayan bir not (1 Aralık 2026: Playwright'ın Chrome
 * 145'iyle bütün Cihazlar karelerinde vardı). Çekim başlamadan denenir.
 */
export async function assertQuantum(page) {
  const { missing, agent } = await page.run(`(async () => {
    const missing = [];
    for (const [name, usages] of [['ML-KEM-1024', ['encapsulateBits', 'decapsulateBits']], ['ML-DSA-87', ['sign', 'verify']]]) {
      try {
        await crypto.subtle.generateKey({ name }, true, usages);
      } catch {
        missing.push(name);
      }
    }
    return { missing, agent: navigator.userAgent.split(' ').find((part) => part.includes('Chrome/')) || navigator.userAgent };
  })()`);
  if (missing.length)
    throw new GorselError(
      `tarayıcı (${agent}) ${missing.join(' ve ')} çalıştırmıyor: Cihazlar ekranına "kuantuma karşı korunmuyor" notu girerdi. Chromium 156 ve sonrası gerekli: npx playwright@latest install chromium-headless-shell (araç en yenisini seçer) ya da CHROME_PATH`,
    );
}

export async function freshCode(period = 30) {
  const second = (Date.now() / 1000) % period;
  if (second < 1 || second > 14) await sleep(((period - second + 1) % period) * 1000);
}

/** Metni tutan düğmeye basar; düğme henüz çizilmediyse (sayfa geçişi) belirene kadar yeniden dener. */
export const press = (page, text) => page.waitFor(`(() => { try { return __t.click(${JSON.stringify(text)}); } catch { return false; } })()`, { what: `düğme yok: ${text}` });

/** Ekran görüntüsü: karede olmayacaklar kapalı, bildirimler gizli, çizim otursun diye kısa bekleme. clip: nokta cinsinden kesit. */
async function shoot(page, file, clip) {
  await quiet(page);
  await page.run(`__t.quiet()`);
  await sleep(700);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, await page.screenshot({ format: 'png', clip }));
  console.log(`  çekim ${path.relative(ROOT, file)}`);
}

/**
 * Bir dünyanın bütün ekranları, bir dilde: out/<cihaz>/<ekran>.png. Dönüş: { kod } (eşleşmenin güvenlik kodu, sitenin
 * metinleri için).
 */
export async function captureWorld({ world: worldName, lang, app, out }) {
  const world = WORLDS[worldName];
  const t = await catalog(lang);
  const wanted = shotsFor(worldName);
  const info = {};
  const browser = await launchBrowser({ lang: browserLang(lang) });
  try {
    console.log(`dünya ${worldName} (${lang})`);
    const source = await openDevice(browser, app, world.source.device, 'k');
    await assertQuantum(source);
    await source.run(`__t.app().createVault(${JSON.stringify(nameOf(world.source.name, lang))}).then(() => true)`);
    await source.waitFor(`__t.phase() === 'unlocked'`, { what: 'kaynak cihazda kasa açılmadı' });
    const raw = JSON.parse(readFileSync(path.join(ROOT, 'site/pass.codeyzer.com/scripts/ornek-kasa.json'), 'utf8'));
    const records = sampleRecords(raw, { lang });
    await source.run(`__t.app().importRecords(${JSON.stringify(records)}).then(() => true)`);
    await source.waitText(world.detail);
    // Ayrıntısı açılan kayıt: kimliği (adresi #/kasa/<kimlik>), adı ve ayrıntının başlığının altındaki alan adı
    const record = records.find((entry) => entry.metadata.serviceName === world.detail);
    const detail = { id: record.id, name: world.detail, host: new URL(record.metadata.url).hostname.replace(/^www\./, '') };

    // Eşleşme: kaynak QR'ı gösterir (Cihazlar › Yeni cihaz ekle), değeri katılan sekmeye verilir; onay kaynakta
    const joined = {};
    for (const [index, { device, name }] of world.join.entries()) {
      await source.run(`__t.go('/cihazlar')`);
      await source.waitText(t('Yeni cihaz ekle'));
      await press(source, t('Yeni cihaz ekle'));
      // Ekran önce hangi cihazı sorar (ARAYUZ_KURALLARI.md 5.13): QR telefon ya da tablet seçilince açılır
      await press(source, t('Telefon ya da tablet'));
      const qr = await source.waitFor(`__t.app().getState().pairing?.qr ?? null`, { what: 'kaynak cihaz QR göstermedi' });
      // Katılan cihaz "Diğer cihazımdan bağlan" ekranında: QR okununca güvenlik kodunu orada gösterir
      const page = await openDevice(browser, app, device, `c${index + 1}`);
      await page.run(`__t.go('/baglan')`);
      await sleep(300);
      await page.run(`void __t.app().joinWithCode(${JSON.stringify(nameOf(name, lang))}, ${JSON.stringify(qr)}); true`);
      await source.waitText(t('Kodlar aynı, onayla'), 30000);
      // Güvenlik kodu ekrandaki gibi üçer hane ("649 883"; sitenin alt metni de öyle yazar)
      const code = String(await source.run(`__t.app().getState().pairing?.code ?? ''`));
      info.kod = /^\d{6}$/.test(code) ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
      if (wanted[device]?.includes('guvenlik-kodu')) await shoot(page, path.join(out, device, 'guvenlik-kodu.png'));
      if (wanted[world.source.device]?.includes('mac-onay-eslesme')) {
        // Sitedeki yakın plan: onay penceresinden kare, alt kenarı pencerenin dibindeki uyarının hemen üstünde. Ortadan kesilen
        // kare uyarının üst yarısını içine alıyordu (İngilizcede kod cümlesi iki satır olunca; 27 Aralık 2026): sitedeki küçük
        // görselde okunmayan yarım satır kalırdı
        const { width, height } = DEVICES[world.source.device].view;
        const side = Math.min(780, width, height);
        const hint = JSON.stringify(t('Kodlar farklıysa reddet: QR kodunu başka biri görmüş olabilir.'));
        const hintTop = await source.run(`(() => { const p = [...document.querySelectorAll('p')].find((e) => e.textContent.trim() === ${hint}); return p ? p.getBoundingClientRect().top : null; })()`);
        if (hintTop == null) throw new GorselError('eşleşme onayında uyarı satırı bulunamadı');
        const y = Math.max(0, Math.min(height - side, hintTop - 2 - side));
        await shoot(source, path.join(out, world.source.device, 'mac-onay-eslesme.png'), { x: (width - side) / 2, y, width: side, height: side });
      }
      await press(source, t('Kodlar aynı, onayla'));
      await page.waitFor(`__t.phase() === 'unlocked'`, { timeout: 30000, what: `${device} kasaya katılamadı` });
      await page.waitText(world.detail, 30000);
      joined[device] = page;
    }

    // Çekilen sekme öne alınır (arka plandaki sekme çizimi erteler); düşen adımın o anki ekranı HATA-… olarak kalır. Cihaz
    // önce dünyadaki bütün cihazları görmeli (sonra katılanı eşitlemeyle öğrenir): yeni cihaz uyarısı ondan sonra kapatılır
    const total = 1 + world.join.length;
    const takeAll = async (page, device, shots) => {
      await page.send('Page.bringToFront');
      // Hepsi kuantuma hazır görünmeli: kuantum notu gerçek cihazlarda yok (assertQuantum)
      await page.waitFor(`(() => { const devices = __t.app().getState().devices; return devices.length >= ${total} && devices.every((d) => d.quantum === 'ready'); })()`, {
        timeout: 30000,
        what: `${device}: dünyadaki ${total} cihazı kuantuma hazır görmedi`,
      });
      await quiet(page);
      for (const shot of shots) {
        if (shot === 'guvenlik-kodu' || shot === 'mac-onay-eslesme') continue;
        try {
          await take({ page, device, shot, t, detail, file: path.join(out, device, `${shot}.png`) });
        } catch (error) {
          const file = path.join(out, `HATA-${device}-${shot}.png`);
          writeFileSync(file, await page.screenshot());
          throw new GorselError(`${error.message} (o anki ekran: ${path.relative(ROOT, file)})`);
        }
      }
    };
    for (const [device, page] of [[world.source.device, source], ...Object.entries(joined)]) await takeAll(page, device, wanted[device] ?? []);
    // 7–8 inç tablet: aynı sekme küçük tablet boyunda yeniden çizilir (aynı cihaz, Play'in 7 inç bölmesi)
    if (wanted['android-tablet-8'] && joined['android-tablet']) {
      const page = joined['android-tablet'];
      await page.view(DEVICES['android-tablet-8'].view);
      await takeAll(page, 'android-tablet-8', wanted['android-tablet-8']);
    }
    for (const page of [source, ...Object.values(joined)]) if (page.errors.length) console.warn(`  uyarı: sayfada ${page.errors.length} hata`);
    return info;
  } finally {
    await browser.close();
  }
}

/**
 * Tek ekran: menüden sayfası açılır, içeriği belirince çekilir. detail: { id, name, host } ayrıntısı açılan kayıt (geniş
 * düzende listenin yanında, telefonda kayıt ekranı) doğrudan adresiyle açılır (#/kasa/<kimlik>): geniş düzen #/kasa'yı
 * kendiliğinden ilk kayda götürüyor, önce listeye gidip sonra kayda geçmek bu yönlendirmeyle yarışıyordu. Ayrıntı, alan adı
 * (başlığın altında; listede yok) ve "N cihazda eşitlendi" görününce çekilir.
 */
async function take({ page, device, shot, t, detail, file }) {
  const { view, compact } = DEVICES[device];
  const wide = view.width >= 960;
  const waitSynced = () =>
    page.waitFor(`new RegExp(${JSON.stringify(syncedPattern(t).source)}).test(document.body.innerText)`, {
      timeout: 30000,
      what: `${device}: "${t('{count} cihazda eşitlendi', { count: 'N' })}" görünmedi`,
    });
  // Geniş düzenin ilk kayda yönlendirmesi önceki bir #/kasa'dan gecikmeli gelebilir: kayıt görünmezse adres yeniden verilir
  const openDetail = async () => {
    for (let attempt = 1; ; attempt++) {
      await page.run(`__t.go(${JSON.stringify(`/kasa/${detail.id}`)})`);
      try {
        await page.waitText(detail.host, 5000);
        break;
      } catch (error) {
        if (attempt === 3) throw error;
      }
    }
    await waitSynced();
  };
  switch (shot) {
    case 'kasa':
    case 'mac-kasa':
      if (wide && !compact) await openDetail();
      else {
        await page.run(`__t.go('/kasa')`);
        await page.waitText(detail.name);
        if (wide) await waitSynced();
      }
      await freshCode();
      await sleep(800);
      return shoot(page, file);
    case 'kayit':
      await openDetail();
      await freshCode();
      await sleep(500);
      await shoot(page, file);
      return page.run(`__t.go('/kasa'); true`);
    case 'kodlar':
      await page.run(`__t.go('/kodlar')`);
      await page.waitText(detail.name);
      await freshCode();
      return shoot(page, file);
    case 'uretici':
      await page.run(`__t.go('/uretici')`);
      await sleep(500);
      return shoot(page, file);
    case 'cihazlar':
    case 'mac-cihazlar': {
      await page.run(`__t.go('/cihazlar')`);
      await page.waitText(t('Yeni cihaz ekle'));
      await sleep(500);
      if (shot === 'cihazlar') return shoot(page, file);
      // Sitedeki yakın plan: sayfanın sütunu, başlıktan uyarıya kadar (içeriğin kutusu ve kenar payı)
      const clip = await page.run(`(() => {
        const add = [...document.querySelectorAll('button, a')].find((b) => b.textContent.trim() === ${JSON.stringify(t('Yeni cihaz ekle'))});
        let column = add;
        while (column.parentElement && !column.querySelector('h1')) column = column.parentElement;
        const boxes = [...column.children].map((child) => child.getBoundingClientRect()).filter((r) => r.width && r.height);
        const x0 = Math.min(...boxes.map((r) => r.left)), y0 = Math.min(...boxes.map((r) => r.top));
        const x1 = Math.max(...boxes.map((r) => r.right)), y1 = Math.max(...boxes.map((r) => r.bottom));
        return { x: x0 - 20, y: y0 - 20, width: x1 - x0 + 40, height: y1 - y0 + 40 };
      })()`);
      return shoot(page, file, clip);
    }
    default:
      throw new GorselError(`bilinmeyen ekran: ${shot}`);
  }
}
