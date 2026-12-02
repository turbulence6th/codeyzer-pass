// Mağaza ve site görselleri (AGENTS.md 10.7, 12.4): Codeyzer Screen'in promokit'inin çekirdeği (cihaz çerçeveleri,
// yerleşim, satır kırma, başsız Chromium sürücüsü) Node'a taşındı; içerik uygulamanın kendi arayüzüdür.
//
//   node scripts/gorsel/gorsel.mjs [hedef...] [--dil tr,en] [--cikti <klasör>] [--adres <url>] [--cekmeden]
//     hedef: app-store, google-play, appgallery, chrome, site (verilmezse hepsi)
//     --dil       yalnız bu diller (varsayılan tr,en)
//     --cikti     çalışma klasörü (varsayılan calisma/gorseller/, git'e girmez)
//     --adres     açık bir geliştirme sunucusu (verilmezse Vite boş bir portta açılır ve kapanır)
//     --cekmeden  uygulamayı yeniden çekmez: çalışma klasöründeki ham görüntülerle yalnız çizer (başlık ve çerçeve denemesi)
//   node scripts/gorsel/gorsel.mjs inceleme [--cikti <klasör>]
//     yalnız inceleme sayfasını yeniden yazar (üretim de sonunda yazar): <çalışma klasörü>/inceleme.html (inceleme.mjs)
//   node scripts/gorsel/gorsel.mjs tasi [magaza|site|hepsi] [--cikti <klasör>] [--commit]
//     çıktıyı mağaza aracının ve sitenin klasörlerine taşır; varsayılanı PROVA (tasi.mjs)
//
// Aşamalar: çekim (cekim.mjs: uygulama tarayıcıda, cihazın görünümü ve boyuyla, örnek kasa ve gerçek QR eşleşmesi) →
// sistem çubukları (saat, ada ya da kamera deliği, ana ekran çubuğu) → pazarlama karesi (zemin, iki dilde başlık, cihaz
// çerçevesi; hedefler.mjs SETS) → kodlama (saydamsız PNG, AppGallery'de 2 MB altı JPEG, sitede kayıpsız WebP) → denetim
// (mağaza aracının kendi kuralları: ölçü, oran, sayı, alfa) → inceleme sayfası (taşımanın yazacağı her görsel, bugünküyle
// yan yana). Chrome Web Store'un ekran görüntüleri gerçek eklentiyle
// (scripts/magaza/chrome-ekran-goruntuleri.ts; önce `npm run build`).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { collectScreenshots, DEVICES as APP_STORE_DEVICES } from '../magaza/appStore.mjs';
import { collectAssets as collectAppGallery } from '../magaza/appGallery.mjs';
import { collectAssets as collectGooglePlay } from '../magaza/googlePlay.mjs';
import { MagazaError } from '../magaza/ortak.mjs';
import { MARK, TILE, svg as iconSvg, tile } from '../simge-isareti.mjs';
import { BRAND, captionFor } from './basliklar.mjs';
import { GorselError, launchBrowser } from './cdp.mjs';
import { captureWorld } from './cekim.mjs';
import { DEVICES, SYSTEM_BARS } from './cihazlar.mjs';
import { createDrawer, sharp, writeJpeg, writePng, writeWebp } from './cizim.mjs';
import { LANGS, LOCALES, SETS, shotFile, SITE_IMAGES, siteImagePath } from './hedefler.mjs';
import { STATUS, writeReview } from './inceleme.mjs';
import { move } from './tasi.mjs';
import { ROOT, startApp } from './uygulama.mjs';
import { MAX_TEXT_SHARE } from './yerlesim.mjs';

const TARGETS = ['app-store', 'google-play', 'appgallery', 'chrome', 'site'];
const WORLD_OF = { 'app-store': 'apple', 'google-play': 'play', appgallery: 'huawei', site: 'site' };
export const DEFAULT_WORK = path.join(ROOT, 'calisma/gorseller');

function parseArgs(argv) {
  const out = { targets: [], langs: LANGS, work: DEFAULT_WORK, address: undefined, capture: true, commit: false, command: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dil') out.langs = argv[++i].split(',').map((lang) => lang.trim());
    else if (arg === '--cikti') out.work = path.resolve(argv[++i]);
    else if (arg === '--adres') out.address = argv[++i];
    else if (arg === '--cekmeden') out.capture = false;
    else if (arg === '--commit') out.commit = true;
    else if (arg === 'tasi' && !out.command) out.command = 'tasi';
    else if (arg === 'inceleme' && !out.command) out.command = 'inceleme';
    else if (out.command === 'tasi') out.what = arg;
    else if (TARGETS.includes(arg)) out.targets.push(arg);
    else throw new GorselError(`bilinmeyen argüman: ${arg} (hedefler: ${TARGETS.join(', ')}; tasi, inceleme)`);
  }
  for (const lang of out.langs) if (!LANGS.includes(lang)) throw new GorselError(`bilinmeyen dil: ${lang} (${LANGS.join(', ')})`);
  if (!out.targets.length) out.targets = TARGETS;
  return out;
}

const rel = (file) => path.relative(ROOT, file);
const pngFiles = (dir) => (existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith('.png')).sort() : []);

/** Klasördeki eski görseller silinir: başlık ya da sıra değişince eski ad kalıp mağazaya gitmesin. */
function freshDir(dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

// ── çekim ve sistem çubukları ──

async function capture({ worlds, langs, work, address }) {
  const app = await startApp({ address });
  try {
    for (const world of worlds) {
      for (const lang of langs) {
        const out = path.join(work, 'ham', world, lang);
        freshDir(out);
        const info = await captureWorld({ world, lang, app: app.url, out });
        writeFileSync(path.join(out, 'bilgi.json'), JSON.stringify(info, null, 2));
      }
    }
  } finally {
    await app.close();
  }
}

/** Ham görüntüye sistem çubukları: ekran/<dünya>/<dil>/<cihaz>/<ekran>.png (Mac'te çubuk yok: olduğu gibi). */
async function systemBars({ drawer, worlds, langs, work }) {
  for (const world of worlds) {
    for (const lang of langs) {
      const from = path.join(work, 'ham', world, lang);
      if (!existsSync(from)) throw new GorselError(`${rel(from)} yok: önce --cekmeden olmadan çalıştır`);
      const to = path.join(work, 'ekran', world, lang);
      freshDir(to);
      for (const device of readdirSync(from).filter((name) => DEVICES[name])) {
        for (const file of pngFiles(path.join(from, device))) {
          const source = path.join(from, device, file);
          const dest = path.join(to, device, file);
          if (!SYSTEM_BARS[device]) {
            mkdirSync(path.dirname(dest), { recursive: true });
            copyFileSync(source, dest);
            continue;
          }
          const { view } = DEVICES[device];
          const { png } = await drawer.draw({ mode: 'ekran', lang, device, view, image: drawer.url(source) }, { width: view.width * view.scale, height: view.height * view.scale, scale: 1 });
          await writePng(png, dest);
        }
      }
    }
  }
}

// ── pazarlama kareleri ──

const screenOf = async (drawer, file) => {
  if (!existsSync(file)) throw new GorselError(`${rel(file)} yok (çekimde bu ekran üretilmedi)`);
  const { width, height } = await sharp(file).metadata();
  return { src: drawer.url(file), width, height };
};

async function frames({ drawer, store, langs, work }) {
  for (const set of SETS.filter((s) => s.store === store)) {
    for (const lang of langs) {
      const locale = LOCALES[store][lang];
      const dir = path.join(work, 'magaza', store, locale, set.dir);
      freshDir(dir);
      const captions = set.shots.map((shot) => captionFor(store, shot, lang));
      for (const [index, shot] of set.shots.entries()) {
        const screen = await screenOf(drawer, path.join(work, 'ekran', set.world, lang, set.device, `${shot}.png`));
        const [W, H] = set.canvas;
        const { png, result } = await drawer.draw({ mode: 'kare', lang, canvas: set.canvas, model: DEVICES[set.device].model, screen, captions, index }, { width: W, height: H, scale: 1 });
        // Play ve AppGallery: yazı görselin %20'sini geçmez (bant kümenin en uzun başlığına göre ayrılır)
        if (store !== 'app-store' && result.share > MAX_TEXT_SHARE)
          throw new GorselError(`${store}/${set.dir}: başlık bandı karenin %${Math.round(result.share * 100)}'i (sınır %${MAX_TEXT_SHARE * 100}); başlığı kısalt (scripts/gorsel/basliklar.mjs)`);
        const file = path.join(dir, shotFile(index, shot, set.format));
        if (set.format === 'jpg') await writeJpeg(png, file, set.maxBytes);
        else await writePng(png, file);
        console.log(`  kare ${rel(file)}`);
      }
    }
  }
}

/**
 * Uygulamanın simgesi (scripts/simge-isareti.mjs): kırpmasız tam kare, köşeleri opak (mağaza maskesini kendisi uygular;
 * Play: "köşeyi yuvarlama"; maskesi bizimkinden az yuvarlaksa saydam köşe zemini sızdırırdı). Play 32 bit PNG ister: alfa
 * kanalı eklenir, hepsi opaktır, piksel değişmez (Codeyzer Screen'in mağaza simgesi gibi; ARAYUZ_KURALLARI.md 5.7).
 */
async function storeIcon(file, size = 512) {
  mkdirSync(path.dirname(file), { recursive: true });
  await sharp(iconSvg(size, tile({ size, radius: 0 }))).flatten({ background: TILE }).ensureAlpha().png().toFile(file);
  console.log(`  simge ${rel(file)}`);
}

async function featureGraphic({ drawer, langs, work }) {
  for (const lang of langs) {
    const screen = await screenOf(drawer, path.join(work, 'ekran', 'play', lang, 'android-telefon', 'kasa.png'));
    const { png } = await drawer.draw({ mode: 'marka', kind: 'one-cikan', lang, canvas: [1024, 500], mark: MARK, model: 'android-telefon', screen, ...BRAND[lang] }, { width: 1024, height: 500, scale: 2 });
    const file = path.join(work, 'magaza/google-play', LOCALES['google-play'][lang], 'one-cikan-grafik.png');
    await writePng(png, file, { width: 1024, height: 500 });
    console.log(`  öne çıkan grafik ${rel(file)}`);
  }
}

// ── Chrome Web Store ──

async function chrome({ drawer, langs, work }) {
  const out = path.join(work, 'magaza/chrome');
  mkdirSync(out, { recursive: true });
  // 128 px mağaza simgesi: 96 px'lik simge ve her yanda 16 px saydam pay (Web Store'un kuralı)
  await sharp(iconSvg(128, tile({ x: 16, y: 16, size: 96, radius: 24 }))).png().toFile(path.join(out, 'simge-128.png'));
  console.log(`  simge ${rel(path.join(out, 'simge-128.png'))}`);
  for (const lang of langs) {
    const locale = LOCALES.chrome[lang];
    const { png } = await drawer.draw({ mode: 'marka', kind: 'karo', lang, canvas: [440, 280], mark: MARK, title: BRAND[lang].title, sub: BRAND[lang].short }, { width: 440, height: 280, scale: 2 });
    const file = path.join(out, locale, 'kucuk-tanitim.png');
    await writePng(png, file, { width: 440, height: 280 });
    console.log(`  karo ${rel(file)}`);
    if (!existsSync(path.join(ROOT, 'dist/manifest.json'))) throw new GorselError('dist/ yok: Chrome ekran görüntüleri derlenmiş eklentiyle alınır, önce `npm run build`');
    const shots = path.join(out, locale, 'ekran');
    freshDir(shots);
    execFileSync(process.execPath, ['--no-warnings', path.join(ROOT, 'scripts/magaza/chrome-ekran-goruntuleri.ts'), '--dil', locale, '--cikti', shots], { stdio: 'inherit', cwd: ROOT });
  }
}

// ── site ──

async function site({ drawer, langs, work }) {
  const out = path.join(work, 'site');
  const infoFile = path.join(out, 'bilgi.json');
  const info = existsSync(infoFile) ? JSON.parse(readFileSync(infoFile, 'utf8')) : { kod: {} };
  for (const lang of langs) {
    const ekran = path.join(work, 'ekran', 'site', lang);
    // Dilin eski çıktısı silinir: taşıma yalnız bu turda üretileni yazsın (sitede simülatörden gelen görsel ezilmesin)
    const langDir = path.dirname(path.join(out, 'urun', siteImagePath('x', lang)));
    if (existsSync(langDir)) for (const name of readdirSync(langDir).filter((file) => file.endsWith('.webp'))) rmSync(path.join(langDir, name));
    for (const [name, { device, shot }] of Object.entries(SITE_IMAGES)) {
      const source = path.join(ekran, device, `${shot}.png`);
      if (!existsSync(source)) continue;
      const file = path.join(out, 'urun', siteImagePath(name, lang));
      await writeWebp(readFileSync(source), file);
      console.log(`  site ${rel(file)}`);
    }
    // Chrome eklentisinin görüntüsü: Web Store'unkiyle aynı çekim (gerçek eklenti, örnek site)
    const extension = path.join(work, 'magaza/chrome', LOCALES.chrome[lang], 'ekran/01-alan-ici.png');
    if (existsSync(extension)) {
      const file = path.join(out, 'urun', siteImagePath('chrome-alan-ici', lang));
      await writeWebp(readFileSync(extension), file);
      console.log(`  site ${rel(file)}`);
    }
    // Sosyal önizleme (1200×630): sitenin başlığı ve bu dildeki ürün görüntüleri
    const { [lang]: content } = await import(pathToFileURL(path.join(ROOT, `site/pass.codeyzer.com/src/content/${lang}.ts`)).href);
    const mac = await screenOf(drawer, path.join(ekran, 'mac', 'mac-kasa.png'));
    const screen = await screenOf(drawer, path.join(ekran, 'iphone-site', 'kasa.png'));
    const { png } = await drawer.draw({ mode: 'marka', kind: 'og', lang, canvas: [1200, 630], mark: MARK, title: content.home.hero.title, pill: content.home.hero.eyebrow, mac, screen }, { width: 1200, height: 630, scale: 2 });
    const og = path.join(out, 'og', `${lang}.png`);
    await writePng(png, og, { width: 1200, height: 630 });
    console.log(`  og ${rel(og)}`);
    // Eşleşme görsellerindeki güvenlik kodu: taşıma sitenin alt metnine yazar (tasi.mjs)
    const capture = path.join(work, 'ham', 'site', lang, 'bilgi.json');
    if (existsSync(capture)) (info.kod ??= {})[lang] = JSON.parse(readFileSync(capture, 'utf8')).kod;
  }
  writeFileSync(infoFile, JSON.stringify(info, null, 2));
}

// ── denetim: mağaza aracının kendi kuralları ──

function verify({ targets, work }) {
  const report = [];
  const check = (label, run) => {
    try {
      report.push(`  ${label}: ${run()}`);
    } catch (error) {
      if (!(error instanceof MagazaError)) throw error;
      throw new GorselError(`${label}: mağaza aracı reddediyor: ${error.message}`);
    }
  };
  // Mağazanın bütün dilleri (belgelerde ikisi de var): yalnız bir dil çizilse de klasörde öbürü kalmış olabilir
  const locales = (store) => LANGS.map((lang) => LOCALES[store][lang]);
  if (targets.includes('google-play'))
    check('Google Play', () => {
      const assets = collectGooglePlay(path.join(work, 'magaza/google-play'), locales('google-play'));
      return Object.entries(assets).map(([lang, kinds]) => `${lang} ${Object.entries(kinds).map(([kind, v]) => `${kind} ${Array.isArray(v) ? v.length : 1}`).join(', ')}`).join(' · ');
    });
  if (targets.includes('appgallery'))
    check('AppGallery', () => {
      const assets = collectAppGallery(path.join(work, 'magaza/appgallery'), locales('appgallery'));
      return Object.entries(assets)
        .map(([lang, a]) => {
          const images = a.screens?.images ?? [];
          const screens = images.length ? `${images.length} ekran (en büyüğü ${Math.round(Math.max(...images.map((i) => i.size)) / 1024)} KB)` : 'ekran yok';
          return `${lang} ${[a.icon ? 'simge' : '', screens].filter(Boolean).join(', ')}`;
        })
        .join(' · ');
    });
  if (targets.includes('app-store'))
    check('App Store', () => {
      const shots = collectScreenshots(path.join(work, 'magaza/app-store'), locales('app-store'));
      return Object.entries(shots)
        .map(([lang, devices]) =>
          Object.entries(devices)
            .map(([device, images]) => {
              const bad = images.find((i) => i.alpha || i.format !== 'png');
              if (bad) throw new MagazaError(`${bad.file}: alfa kanallı ya da PNG değil`);
              const sizes = [...new Set(images.map((i) => `${i.width}×${i.height}`))].join(', ');
              return `${lang} ${APP_STORE_DEVICES[device].label} ${images.length} (${sizes})`;
            })
            .join(', '),
        )
        .join(' · ');
    });
  return report;
}

// ── inceleme sayfası ──

async function review(work) {
  const { file, counts } = await writeReview({ root: ROOT, work, sharp });
  const summary = Object.entries(counts)
    .filter(([, n]) => n)
    .map(([key, n]) => `${n} ${STATUS[key]}`)
    .join(', ');
  console.log(`inceleme sayfası: ${rel(file)} (${summary || 'görsel yok'}); açmak için: open ${rel(file)}`);
}

// ── giriş ──

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === 'tasi') {
    for (const line of move({ root: ROOT, work: args.work, what: args.what ?? 'hepsi', commit: args.commit })) console.log(line);
    return;
  }
  if (args.command === 'inceleme') return review(args.work);
  const started = Date.now();
  const worlds = [...new Set(args.targets.map((target) => WORLD_OF[target]).filter(Boolean))];
  console.log(`hedefler: ${args.targets.join(', ')} · diller: ${args.langs.join(', ')} · çalışma klasörü: ${rel(args.work)}`);
  if (args.capture && worlds.length) await capture({ worlds, langs: args.langs, work: args.work, address: args.address });
  const browser = await launchBrowser();
  const drawer = await createDrawer({ browser, files: args.work });
  try {
    if (worlds.length) await systemBars({ drawer, worlds, langs: args.langs, work: args.work });
    for (const store of ['app-store', 'google-play', 'appgallery'].filter((target) => args.targets.includes(target))) {
      await frames({ drawer, store, langs: args.langs, work: args.work });
      // Simge varsayılan dilde (İngilizce; kullanıcının kararı, 2 Aralık 2026): Play ve AppGallery kendi simgesi olmayan dile onu gösterir
      if (store !== 'app-store') await storeIcon(path.join(args.work, 'magaza', store, LOCALES[store].en, 'simge.png'));
      if (store === 'google-play') await featureGraphic({ drawer, langs: args.langs, work: args.work });
    }
    if (args.targets.includes('chrome')) await chrome({ drawer, langs: args.langs, work: args.work });
    if (args.targets.includes('site')) await site({ drawer, langs: args.langs, work: args.work });
  } finally {
    await drawer.close();
    await browser.close();
  }
  const report = verify({ targets: args.targets, work: args.work });
  if (report.length) console.log(['mağaza aracının denetimi:', ...report].join('\n'));
  console.log(`GÖRSELLER TAMAM (${Math.round((Date.now() - started) / 1000)} sn): ${rel(args.work)}`);
  await review(args.work);
  console.log('beğenirsen taşımak için: node scripts/gorsel/gorsel.mjs tasi (prova), sonra --commit');
}

main().catch((error) => {
  console.error(error instanceof GorselError || error instanceof MagazaError ? `HATA: ${error.message}` : error);
  process.exit(1);
});
