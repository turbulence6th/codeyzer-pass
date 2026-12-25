// Tanıtım videosunun ekranları (video-senaryo.mjs): uygulamanın kendi arayüzü, İngilizce, Mac ve Android telefon. Mağaza
// görsellerinin çekimiyle (cekim.mjs) aynı yol: Mac kasayı kurar ve örnek kayıtları yükler, telefon onun QR'ının değeriyle
// gerçekten katılır (VaultApp.joinWithCode), güvenlik kodu ve eşitleme gerçektir. Fark: bir ekranın birkaç durumu sırayla
// çekilir (eşleşmenin adımları, telefondan eklenen kaydın Mac'e gelişi) ve dokunulacak düğmelerin kutusu ölçülür; video
// sayfası (sayfa/video.mjs) durumlar arasında geçer, dokunma halkasını kutunun ortasına çizer.
//
// Çıktı: <out>/ham/<ekran>.png ve <out>/cekim.json: { ekran: { device, view, file, targets: { ad: { x, y, width, height } } } }
// (kutular nokta cinsinden, görünüm alanına göre).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GorselError, launchBrowser, sleep } from './cdp.mjs';
import { assertQuantum, browserLang, catalog, freshCode, openDevice, press, quiet, syncedPattern } from './cekim.mjs';
import { DEVICES } from './cihazlar.mjs';
import { sampleRecords } from './ornekKasa.mjs';
import { ROOT } from './uygulama.mjs';
import { ADS, SHORTS } from './video-kisalar.mjs';
import { neededShots, SCENES } from './video-senaryo.mjs';

/** Senaryodaki cihaz adı → çekimin cihazı (cihazlar.mjs DEVICES). */
export const DEVICE_OF = { mac: 'mac', phone: 'android-telefon' };
const DEFAULT_NAMES = { mac: 'MacBook Air', phone: 'Pixel 9' };
/** Telefondan eklenen kayıt: örnek kasadan ayrılır, sahnede telefonda yazılıp kaydedilir ve Mac'e gelir. */
export const NEW_RECORD = { serviceName: 'Spotify', url: 'spotify.com', user: 'alex@example.com', password: 'tide-Orbit-42-lantern' };
/** Kasada ayrıntısı açık duran kayıt (Mac'te geniş düzen). */
const DETAIL = 'GitHub';
/** Mac'in listesinde Slack satırının durduğu yer (nokta): yeni kayıt (Spotify) altına girer, ekranda kalır. */
const MAC_ROW_Y = 600;

/** Video çekiminin sayfa yardımcıları: kutu ölçümü ve forma yazma (React'in denetlediği alana değer verip olay gönderir). */
const VIDEO_HELPERS = `window.__v = {
  /** Metni ya da erişilebilir adı tutan düğmenin kutusu (en dar eşleşme). */
  button(text) {
    const all = [...document.querySelectorAll('button, a, [role=button]')].filter((e) => e.getClientRects().length);
    const el = all.find((e) => e.textContent.trim() === text || e.getAttribute('aria-label') === text)
      || all.filter((e) => e.textContent.includes(text)).sort((a, b) => a.textContent.length - b.textContent.length)[0];
    if (!el) throw new Error('Düğme yok: ' + text);
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  },
  /** Metni tutan liste satırı: metnin yaprak öğesinden yukarı, liste öğesine ya da genişliği yeterli kaba kadar. */
  row(text) {
    const leaf = [...document.querySelectorAll('body *')].find((e) => e.children.length === 0 && e.textContent.trim() === text && e.getClientRects().length);
    if (!leaf) throw new Error('Satır yok: ' + text);
    let node = leaf;
    while (node.parentElement && !node.matches('li, [role=listitem], [role=option], a, button, [role=button]')) node = node.parentElement;
    const r = node.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  },
  /** Metni tutan satırı kaydırılan listede görünüm alanının y noktasına getirir (satırın üst kenarı). */
  reveal(text, y) {
    const leaf = [...document.querySelectorAll('body *')].find((e) => e.children.length === 0 && e.textContent.trim() === text && e.getClientRects().length);
    if (!leaf) throw new Error('Satır yok: ' + text);
    let box = leaf.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (!box) throw new Error('Kaydırılan liste yok: ' + text);
    box.scrollTop += leaf.getBoundingClientRect().top - y;
    return true;
  },
  /** Etiketi verilen alana değer: React'in değer izleyicisi atlanmasın diye prototipin ayarlayıcısıyla. */
  fill(label, value) {
    const tag = [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === label);
    const input = tag && document.getElementById(tag.htmlFor);
    if (!input) throw new Error('Alan yok: ' + label);
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.blur();
    return true;
  },
};`;

/** Çekim: ekranın görüntüsü ve istenen kutular. measure: { hedef: sayfada çalışan ifade (kutu döndürür) }. */
async function shoot(page, { out, name, device, measure = {}, wanted, result }) {
  await quiet(page);
  await page.run(`__t.quiet()`);
  await sleep(700);
  const targets = {};
  for (const [target, expression] of Object.entries(measure)) targets[target] = await page.run(expression);
  const missing = [...(wanted.get(name)?.targets ?? [])].filter((target) => !targets[target]);
  if (missing.length) throw new GorselError(`${name}: senaryonun istediği kutu ölçülmedi: ${missing.join(', ')}`);
  const file = path.join(out, 'ham', `${name}.png`);
  writeFileSync(file, await page.screenshot({ format: 'png' }));
  result[name] = { device: DEVICE_OF[device], view: DEVICES[DEVICE_OF[device]].view, file: path.relative(out, file), targets };
  console.log(`  çekim ${name}`);
}

const button = (text) => `__v.button(${JSON.stringify(text)})`;

/** Adrese gider ve metni bekler; önceki bir yönlendirme adresi ezdiyse yeniden verir. */
async function goTo(page, route, text) {
  for (let attempt = 1; ; attempt++) {
    await page.run(`__t.go(${JSON.stringify(route)})`);
    try {
      await page.waitText(text, 5000);
      return;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

/**
 * Sekmenin saat dilimi: yerel saat sabah 9 olsun ("Son değişiklik: bugün 09:4x"; telefonun sistem çubuğu da 9:41 der).
 * Gece çekilen görüntüde "bugün 01:46" yazıyordu. Etc/GMT±N bütün saatlerdir (işaret ters: Etc/GMT-3 = UTC+3).
 */
export function morningZone(now = new Date()) {
  let offset = (9 - now.getUTCHours() + 24) % 24;
  if (offset > 14) offset -= 24;
  return offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
}

async function openAtMorning(browser, app, device, profile) {
  const page = await openDevice(browser, app, device, profile);
  await page.send('Emulation.setTimezoneOverride', { timezoneId: morningZone() });
  await page.run(VIDEO_HELPERS);
  return page;
}

/** Bütün ekranlar, İngilizce. Dönüş: cekim.json'un içeriği (ayrıca yazılır). */
export async function captureVideo({ app, out, lang = 'en', names = {} }) {
  // Cihaz adları ekranda görünür (kilit ekranı, son değişiklik): Short kendi adını verebilir (video-kisalar.mjs › names)
  const NAMES = { ...DEFAULT_NAMES, ...names };
  mkdirSync(path.join(out, 'ham'), { recursive: true });
  const t = await catalog(lang);
  // Tanıtım videosunun ve bütün Shorts'un istediği ekranlar ve kutular: çekim ortak
  const wanted = neededShots([...SCENES, ...[...Object.values(SHORTS), ...Object.values(ADS)].flatMap((video) => video.scenes)]);
  const result = {};
  const browser = await launchBrowser({ lang: browserLang(lang) });
  try {
    const mac = await openAtMorning(browser, app, 'mac', 'k');
    await assertQuantum(mac);
    await mac.run(`__t.app().createVault(${JSON.stringify(NAMES.mac)}).then(() => true)`);
    await mac.waitFor(`__t.phase() === 'unlocked'`, { what: 'Mac: kasa açılmadı' });
    const raw = JSON.parse(readFileSync(path.join(ROOT, 'site/pass.codeyzer.com/scripts/ornek-kasa.json'), 'utf8'));
    const records = sampleRecords(raw, { lang }).filter((record) => record.metadata.serviceName !== NEW_RECORD.serviceName);
    await mac.run(`__t.app().importRecords(${JSON.stringify(records)}).then(() => true)`);
    const detail = records.find((record) => record.metadata.serviceName === DETAIL);
    const detailHost = new URL(detail.metadata.url).hostname.replace(/^www\./, '');

    // Kasa kurulunca uygulama kendisi #/kasa'ya gider: liste gelmeden verilen adres o yönlendirmeyle ezilirdi
    await mac.waitText(DETAIL);
    // ── eşleşme: Mac'in Cihazlar ekranı, QR, onay; telefonun bağlanma ekranı ve güvenlik kodu ──
    await goTo(mac, '/cihazlar', t('Yeni cihaz ekle'));
    await shoot(mac, { out, name: 'mac-cihazlar', device: 'mac', measure: { 'yeni-cihaz': button(t('Yeni cihaz ekle')) }, wanted, result });
    await press(mac, t('Yeni cihaz ekle'));
    // Ekran önce hangi cihazı sorar (ARAYUZ_KURALLARI.md 5.13): QR telefon ya da tablet seçilince açılır
    await press(mac, t('Telefon ya da tablet'));
    const qr = await mac.waitFor(`__t.app().getState().pairing?.qr ?? null`, { what: 'Mac QR göstermedi' });
    await mac.waitFor(`!!document.querySelector('svg, canvas')`, { what: 'Mac: QR çizilmedi' });
    await shoot(mac, { out, name: 'mac-qr', device: 'mac', wanted, result });

    const phone = await openAtMorning(browser, app, DEVICE_OF.phone, 'c1');
    await goTo(phone, '/baglan', t('Bu cihazı kasana ekle'));
    // Önerilen ad deneme profilini taşır ("Android (c1)"): katılırken verilecek adla değişir
    await phone.run(`__v.fill(${JSON.stringify(t('Bu cihazın adı'))}, ${JSON.stringify(NAMES.phone)})`);
    await shoot(phone, { out, name: 'tel-baglan', device: 'phone', wanted, result });
    await phone.run(`void __t.app().joinWithCode(${JSON.stringify(NAMES.phone)}, ${JSON.stringify(qr)}); true`);
    await mac.waitText(t('Kodlar aynı, onayla'), 30000);
    await phone.waitFor(`/\\d{3}\\s?\\d{3}/.test(document.body.innerText)`, { timeout: 30000, what: 'telefon güvenlik kodunu göstermedi' });
    await mac.send('Page.bringToFront');
    await shoot(mac, { out, name: 'mac-onay', device: 'mac', measure: { onayla: button(t('Kodlar aynı, onayla')) }, wanted, result });
    await phone.send('Page.bringToFront');
    await shoot(phone, { out, name: 'tel-kod', device: 'phone', wanted, result });
    await press(mac, t('Kodlar aynı, onayla'));
    await phone.waitFor(`__t.phase() === 'unlocked'`, { timeout: 30000, what: 'telefon kasaya katılamadı' });
    await phone.waitText(DETAIL, 30000);
    await mac.send('Page.bringToFront');
    await mac.waitFor(`__t.app().getState().devices.length >= 2 && __t.app().getState().devices.every((d) => d.quantum === 'ready')`, {
      timeout: 30000,
      what: 'Mac iki cihazı kuantuma hazır görmedi',
    });
    await goTo(mac, '/cihazlar', NAMES.phone);
    await shoot(mac, { out, name: 'mac-cihazlar-iki', device: 'mac', wanted, result });

    // ── kasa: Mac'te ayrıntısı açık kayıt, telefonda liste ──
    const synced = syncedPattern(t).source;
    const openDetail = async () => {
      for (let attempt = 1; ; attempt++) {
        await mac.run(`__t.go(${JSON.stringify(`/kasa/${detail.id}`)})`);
        try {
          await mac.waitText(detailHost, 5000);
          break;
        } catch (error) {
          if (attempt === 3) throw error;
        }
      }
      await mac.waitFor(`new RegExp(${JSON.stringify(synced)}).test(document.body.innerText)`, { timeout: 30000, what: 'Mac: eşitlendi yazmadı' });
    };
    await openDetail();
    await freshCode();
    await shoot(mac, { out, name: 'mac-kasa', device: 'mac', wanted, result });
    await phone.send('Page.bringToFront');
    await phone.waitFor(`__t.app().getState().devices.length >= 2 && __t.app().getState().devices.every((d) => d.quantum === 'ready')`, {
      timeout: 30000,
      what: 'telefon iki cihazı kuantuma hazır görmedi',
    });
    await goTo(phone, '/kasa', DETAIL);
    await shoot(phone, { out, name: 'tel-kasa', device: 'phone', wanted, result });

    // ── kilit: telefon kilitlenir, "Unlock" düğmesi ölçülür, dokununca açılır ──
    await phone.run(`Promise.resolve(__t.app().lock()).then(() => true)`);
    await phone.waitFor(`__t.phase() === 'locked'`, { what: 'telefon kilitlenmedi' });
    await phone.waitText(t('Kasa kilitli'));
    await shoot(phone, { out, name: 'tel-kilit', device: 'phone', measure: { 'kilidi-ac': `__v.button(${JSON.stringify(t('Kilidi aç'))})` }, wanted, result });
    await phone.run(`document.querySelector('[aria-label=${JSON.stringify(t('Kilidi aç'))}]').click(); true`);
    await phone.waitFor(`__t.phase() === 'unlocked'`, { what: 'telefonun kilidi açılmadı' });

    // ── eşitleme: telefonda yeni kayıt yazılır ve kaydedilir; Mac'in listesine gelir ──
    await goTo(phone, '/kasa', DETAIL);
    // Ekleme düğmesinin yalnız erişilebilir adı var (yüzen düğme)
    await phone.waitFor(`(() => { const b = document.querySelector('[aria-label=${JSON.stringify(t('Parola ekle'))}]'); return b ? (b.click(), true) : false; })()`, { what: 'ekleme düğmesi yok' });
    await phone.waitText(t('Yeni kayıt'));
    await sleep(500);
    for (const [label, value] of [
      [t('Site ya da uygulama adı'), NEW_RECORD.serviceName],
      [t('Web adresi'), NEW_RECORD.url],
      [t('Kullanıcı adı'), NEW_RECORD.user],
      [t('Parola'), NEW_RECORD.password],
    ])
      await phone.run(`__v.fill(${JSON.stringify(label)}, ${JSON.stringify(value)})`);
    // Mac'in "önce" hali: liste, yeni kaydın geleceği yer (Slack'ten sonra) görünecek kadar kaydırılmış
    await mac.send('Page.bringToFront');
    await mac.run(`__v.reveal('Slack', ${MAC_ROW_Y})`);
    await sleep(300);
    await shoot(mac, { out, name: 'mac-kasa-once', device: 'mac', wanted, result });
    await phone.send('Page.bringToFront');
    await shoot(phone, { out, name: 'tel-yeni', device: 'phone', measure: { kaydet: button(t('Kaydet')) }, wanted, result });
    await press(phone, t('Kaydet'));
    await phone.waitText('spotify.com');
    await phone.waitFor(`new RegExp(${JSON.stringify(synced)}).test(document.body.innerText)`, { timeout: 30000, what: 'telefon: yeni kayıt eşitlenmedi' });
    await shoot(phone, { out, name: 'tel-yeni-kayit', device: 'phone', wanted, result });
    await mac.send('Page.bringToFront');
    await openDetail();
    await mac.waitText(NEW_RECORD.serviceName, 30000);
    await mac.run(`__v.reveal('Slack', ${MAC_ROW_Y})`);
    await freshCode();
    await shoot(mac, { out, name: 'mac-kasa-yeni', device: 'mac', measure: { 'yeni-satir': `__v.row(${JSON.stringify(NEW_RECORD.serviceName)})` }, wanted, result });

    // ── doğrulama kodları: telefonda saniye saniye (geri sayım ilerler) ──
    await phone.send('Page.bringToFront');
    await goTo(phone, '/kodlar', DETAIL);
    await freshCode();
    const started = Date.now();
    for (let second = 0; second < 5; second++) {
      await sleep(Math.max(0, started + second * 1000 - Date.now()));
      writeFileSync(path.join(out, 'ham', `tel-kodlar-${second}.png`), await phone.screenshot({ format: 'png' }));
      result[`tel-kodlar-${second}`] = { device: DEVICE_OF.phone, view: DEVICES[DEVICE_OF.phone].view, file: `ham/tel-kodlar-${second}.png`, targets: {} };
    }
    console.log('  çekim tel-kodlar-0…4');

    const missing = [...wanted.keys()].filter((name) => !result[name]);
    if (missing.length) throw new GorselError(`senaryonun istediği ekranlar çekilmedi: ${missing.join(', ')}`);
    for (const page of [mac, phone]) if (page.errors.length) console.warn(`  uyarı: sayfada ${page.errors.length} hata`);
    writeFileSync(path.join(out, 'cekim.json'), JSON.stringify(result, null, 2));
    return result;
  } finally {
    await browser.close();
  }
}
