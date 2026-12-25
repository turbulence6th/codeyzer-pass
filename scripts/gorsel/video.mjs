// Tanıtım videosu (MAGAZA_GIRISI.md 10.7 › Tanıtım videosu): YouTube'a yüklenir, adresi Play'in "Tanıtım videosu" alanına
// girer; küçük resmi (kapak) Play'de uygulama sayfasının başlığının arka planı olur.
//
//   node scripts/gorsel/video.mjs [adım...] [--video <ad>] [--cikti <klasör>] [--adres <url>] [--onizleme]
//     adımlar (verilmezse cek, ses, ciz, kapak; bu sırayla; Shorts'ta kapak yok):
//       cek     uygulamanın ekranları (video-cekim.mjs) ve telefonda sistem çubukları → ham/, ekran/, cekim.json
//       ses     seslendirme, müzik ve altyazı (Codeyzer Screen'in ses araçlarıyla, video-ses.py) → ses.wav, *.srt, ses.json
//       ciz     kareler (sayfa/video.html) ve kodlama, sesle birlikte → codeyzer-pass-tanitim.mp4
//       kapak   YouTube küçük resmi, yazısız (Play'in başlık alanına göre) → kapak.jpg
//       sayfa   kontak sayfası: yarım saniyede bir kare, tek PNG (kurguya hızlı bakış) → sayfa.png
//       kare    tek tek kareler, tam boy: --an 3,12.5 → kare-3.png, kare-12.5.png
//     --video     tanitim (varsayılan: 16:9 tanıtım videosu, video-senaryo.mjs) ya da bir Shorts'un ya da reklam videosunun
//                 adı (video-kisalar.mjs, ör. kisa-sunucusuz, reklam-tr); çıktısı çalışma klasörünün kendi adlı alt klasöründe,
//                 ekranlar ortak. Türkçe ekranlı video (lang: 'tr') kendi çalışma klasöründe çekilir: --cikti calisma/video-tr
//     --cikti     çalışma klasörü (varsayılan calisma/video/, git'e girmez)
//     --adres     açık bir geliştirme sunucusu (verilmezse Vite boş bir portta açılır ve kapanır)
//     --onizleme  960×540, 30 kare/sn (hızlı taslak; dosya adı -onizleme ekiyle)
//
// Senaryo video-senaryo.mjs'te, Shorts'unkiler video-kisalar.mjs'te. Bağımlılıklar: ffmpeg (Homebrew), Codeyzer Screen'in deposu ve Chatterbox ortamı
// (CZ_PROMOKIT, varsayılan ../codeyzer-screen/tools/promo; video-ses.py).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tile } from '../simge-isareti.mjs';
import { GorselError, launchBrowser, serveStatic, sleep } from './cdp.mjs';
import { DEVICES, SYSTEM_BARS } from './cihazlar.mjs';
import { createDrawer, sharp, writeJpeg, writePng } from './cizim.mjs';
import { ROOT, startApp } from './uygulama.mjs';
import { captureVideo } from './video-cekim.mjs';
import { ADS, SHORTS } from './video-kisalar.mjs';
import { MUSIC, MUSIC_VOLUME, SCENES, timeline, VIDEO, VOICE, voiceLines } from './video-senaryo.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_WORK = path.join(ROOT, 'calisma/video');
const STEPS = ['cek', 'ses', 'ciz', 'kapak', 'sayfa', 'kare'];
export const PROMOKIT = process.env.CZ_PROMOKIT ?? path.resolve(ROOT, '../codeyzer-screen/tools/promo');
/** Üretilen videolar: tanıtım videosu ve Shorts. Hepsi aynı çekimin ekranlarını kullanır. */
export const VIDEOS = {
  tanitim: { file: 'codeyzer-pass-tanitim', format: VIDEO, music: MUSIC, voice: VOICE, scenes: SCENES, cover: true },
  ...SHORTS,
  ...ADS,
};
/** YouTube küçük resmi: 1280×720, en çok 2 MB. */
const COVER = { width: 1280, height: 720, maxBytes: 2 * 1024 * 1024 };

function parseArgs(argv) {
  const out = { steps: [], work: DEFAULT_WORK, address: undefined, preview: false, at: [], video: 'tanitim' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--cikti') out.work = path.resolve(argv[++i]);
    else if (arg === '--adres') out.address = argv[++i];
    else if (arg === '--onizleme') out.preview = true;
    else if (arg === '--an') out.at = argv[++i].split(',').map(Number);
    else if (arg === '--video') out.video = argv[++i];
    else if (STEPS.includes(arg)) out.steps.push(arg);
    else throw new GorselError(`bilinmeyen argüman: ${arg} (adımlar: ${STEPS.join(', ')})`);
  }
  out.def = VIDEOS[out.video];
  if (!out.def) throw new GorselError(`bilinmeyen video: ${out.video} (videolar: ${Object.keys(VIDEOS).join(', ')})`);
  if (!out.steps.length) out.steps = out.def.cover ? ['cek', 'ses', 'ciz', 'kapak'] : ['cek', 'ses', 'ciz'];
  if (out.steps.includes('kapak') && !out.def.cover) throw new GorselError(`${out.video}: kapağı yok (Shorts'un küçük resmini YouTube kareden seçer)`);
  // Videonun kendi çıktıları (plan, ses, altyazı, video): tanıtım videosununki çalışma klasöründe, Shorts'unki alt klasörde
  out.dir = out.video === 'tanitim' ? out.work : path.join(out.work, out.video);
  return out;
}

const rel = (file) => path.relative(ROOT, file);
const outputName = (def, preview) => `${def.file}${preview ? '-onizleme' : ''}.mp4`;

// ── çekim ──

async function capture({ work, address, def }) {
  rmSync(path.join(work, 'ham'), { recursive: true, force: true });
  rmSync(path.join(work, 'ekran'), { recursive: true, force: true });
  const app = await startApp({ address });
  let shots;
  try {
    shots = await captureVideo({ app: app.url, out: work, names: def.names, lang: def.lang });
  } finally {
    await app.close();
  }
  // Telefonun ekranlarına sistem çubukları (saat, simgeler, kamera deliği, ana ekran çubuğu); Mac'inki olduğu gibi
  const browser = await launchBrowser();
  const drawer = await createDrawer({ browser, files: work });
  try {
    for (const [name, shot] of Object.entries(shots)) {
      const source = path.join(work, shot.file);
      const dest = path.join(work, 'ekran', `${name}.png`);
      if (SYSTEM_BARS[shot.device]) {
        const { view } = DEVICES[shot.device];
        const { png } = await drawer.draw({ mode: 'ekran', lang: def.lang ?? 'en', device: shot.device, view, image: drawer.url(source) }, { width: view.width * view.scale, height: view.height * view.scale, scale: 1 });
        await writePng(png, dest);
      } else {
        mkdirSync(path.dirname(dest), { recursive: true });
        writeFileSync(dest, readFileSync(source));
      }
      shot.screen = path.relative(work, dest);
    }
  } finally {
    await drawer.close();
    await browser.close();
  }
  writeFileSync(path.join(work, 'cekim.json'), JSON.stringify(shots, null, 2));
  console.log(`çekim tamam: ${Object.keys(shots).length} ekran → ${rel(path.join(work, 'ekran'))}`);
}

// ── plan: senaryo + çekim → kare sayfasının girdisi ──

/** Çekilmiş ekranın sayfadaki adresi (/dosya/ çalışma klasörü). */
const fileUrl = (file) => `/dosya/${file.split(path.sep).map(encodeURIComponent).join('/')}`;

/** Başlığın ölçüleri: yatayda tanıtım videosununki; dikeyde (Shorts) iri ve dar, Shorts'un üst köşelerinden aşağıda. */
const CAPTIONS = {
  yatay: { title: 66, sub: 30, lineGap: 16, maxText: 1560, top: 66 },
  dikey: { title: 78, sub: 40, lineGap: 18, maxText: 900, top: 150 },
};

export function buildPlan(shots, def = VIDEOS.tanitim) {
  const { scenes, format } = def;
  const shot = (name) => {
    const found = shots[name];
    if (!found?.screen) throw new GorselError(`${name} çekilmemiş: önce "cek" adımı`);
    return found;
  };
  const deviceOf = (name) => {
    const { view } = shot(name);
    return { view, aspect: view.width / view.height };
  };
  const { scenes: placed, duration } = timeline(scenes);
  const out = placed.map((scene) => {
    const devices = {};
    for (const device of ['mac', 'phone']) {
      const states = scene[device];
      if (!states?.length) continue;
      devices[device] = { ...deviceOf(states[0].shot), states: states.map((state) => ({ t: state.t, cut: Boolean(state.cut), src: fileUrl(shot(state.shot).screen) })) };
    }
    /** O an ekranda olan durumun ölçülen kutusu, ekranın oranıyla (0–1). */
    const box = (device, t, target) => {
      const current = [...scene[device]].reverse().find((state) => state.t <= t);
      const { view, targets } = shot(current.shot);
      const r = targets[target];
      if (!r) throw new GorselError(`${scene.id}: ${current.shot} ekranında "${target}" kutusu yok`);
      return { x: r.x / view.width, y: r.y / view.height, width: r.width / view.width, height: r.height / view.height };
    };
    const taps = (scene.taps ?? []).map(({ t, device, target }) => {
      const r = box(device, t, target);
      return { t, device, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const marks = (scene.marks ?? []).map(({ t, until, device, target }) => ({ t, until, device, ...box(device, t, target) }));
    return { id: scene.id, start: scene.start, duration: scene.duration, layout: scene.layout, caption: scene.caption, card: scene.card, brand: scene.brand, devices, taps, marks };
  });
  const vertical = format.height > format.width;
  return {
    width: format.width,
    height: format.height,
    vertical,
    captionStyle: CAPTIONS[vertical ? 'dikey' : 'yatay'],
    transition: format.transition,
    duration,
    tile: tile({ size: 64, radius: 14, frame: true }),
    scenes: out,
    cover: def.cover
      ? {
          mac: { src: fileUrl(shot('mac-kasa').screen), aspect: deviceOf('mac-kasa').aspect },
          phone: { src: fileUrl(shot('tel-kasa').screen), aspect: deviceOf('tel-kasa').aspect },
        }
      : null,
  };
}

/** Kare sayfası açık: çizici (t → JPEG tamponu). view: görünüm (kapakta 1280×720). */
export async function openPage({ work, dir = work, def = VIDEOS.tanitim, preview, coverMode = false }) {
  const shots = JSON.parse(readFileSync(path.join(work, 'cekim.json'), 'utf8'));
  mkdirSync(dir, { recursive: true });
  const planFile = path.join(dir, 'plan.json');
  writeFileSync(planFile, JSON.stringify(buildPlan(shots, def), null, 2));
  const server = await serveStatic({ '/kod/': HERE, '/yazi/': path.join(ROOT, 'node_modules/@fontsource-variable/manrope'), '/dosya/': work });
  const browser = await launchBrowser({ lang: 'en' });
  const view = coverMode ? { width: COVER.width, height: COVER.height, scale: 1 } : { width: def.format.width, height: def.format.height, scale: preview ? 0.5 : 1 };
  const page = await browser.open(`${server.url}/kod/sayfa/video.html?plan=${fileUrl(path.relative(work, planFile))}${coverMode ? '&kapak=1' : ''}`, { mobile: false, ...view });
  const started = Date.now();
  while (!(await page.run(`document.body?.dataset.hazir === '1'`))) {
    if (page.errors.length) throw new GorselError(`kare sayfası hata verdi: ${page.errors[0].split('\n')[0]}`);
    if (Date.now() - started > 60000) throw new GorselError('kare sayfası 60 sn içinde hazır olmadı');
    await sleep(100);
  }
  const close = async () => {
    await page.close();
    await browser.close();
    await server.close();
  };
  return { page, close };
}

function ffmpeg(args, { input } = {}) {
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new GorselError(`ffmpeg ${code} ile çıktı`))));
  });
  // ffmpeg erken kapanırsa boruya yazmak EPIPE verir: işlenmeyen 'error' süreci düşürürdü; sebebi çıkış kodu söyler (done)
  child.stdin?.on('error', () => undefined);
  // Bekleyen olmadan reddedilirse (kareler çizilirken hata) işlenmemiş ret süreci düşürmesin; bekleyen yine reddi alır
  done.catch(() => undefined);
  return { child, done };
}

// ── kareler ve kodlama ──

async function draw({ work, dir, def, preview }) {
  if (spawnSync('ffmpeg', ['-version']).status !== 0) throw new GorselError('ffmpeg yok: brew install ffmpeg');
  const fps = preview ? 30 : def.format.fps;
  const { duration } = timeline(def.scenes);
  const frames = Math.round(duration * fps);
  const silent = path.join(dir, `goruntu${preview ? '-onizleme' : ''}.mp4`);
  const { page, close } = await openPage({ work, dir, def, preview });
  // Kareler JPEG olarak boruyla ffmpeg'e; renk BT.709 diye işaretlenir (ekran görüntüsü sRGB, video oynatıcıları 709 bekler)
  const encoder = ffmpeg(
    ['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-vf', 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', preview ? 'veryfast' : 'slow', '-crf', preview ? '23' : '16', '-movflags', '+faststart', silent],
    { input: true },
  );
  const started = Date.now();
  try {
    for (let k = 0; k < frames; k++) {
      await page.run(`__ciz(${(k / fps).toFixed(5)})`);
      const jpeg = await page.screenshot({ format: 'jpeg', quality: preview ? 85 : 95 });
      // ffmpeg kapanırsa 'drain' hiç gelmez: çıkışı da beklenir (hata koduyla biterse reddedilir)
      if (!encoder.child.stdin.write(jpeg)) await Promise.race([new Promise((resolve) => encoder.child.stdin.once('drain', resolve)), encoder.done]);
      if (k % (fps * 5) === 0) process.stdout.write(`  kare ${k}/${frames}\r`);
    }
    encoder.child.stdin.end();
    await encoder.done;
  } finally {
    // Kareler yarıda kaldıysa ffmpeg girdinin sonunu bekleyip asılı kalmasın
    if (!encoder.child.stdin.writableEnded) encoder.child.stdin.destroy();
    await close();
  }
  console.log(`  ${frames} kare, ${Math.round((Date.now() - started) / 1000)} sn`);
  const audio = path.join(dir, 'ses.wav');
  const out = path.join(dir, outputName(def, preview));
  if (existsSync(audio)) {
    await ffmpeg(['-i', silent, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out]).done;
    rmSync(silent);
  } else {
    console.warn('  uyarı: ses.wav yok ("ses" adımı): video sessiz');
    rmSync(out, { force: true });
    writeFileSync(out, readFileSync(silent));
    rmSync(silent);
  }
  console.log(`video: ${rel(out)}`);
}

async function contactSheet({ work, dir, def }) {
  const { duration } = timeline(def.scenes);
  const { page, close } = await openPage({ work, dir, def, preview: true });
  const tw = def.format.width / 4;
  const th = def.format.height / 4;
  const tiles = [];
  try {
    for (let t = 0; t < duration; t += 0.5) {
      await page.run(`__ciz(${t})`);
      tiles.push(await sharp(await page.screenshot({ format: 'png' })).resize(tw, th).png().toBuffer());
    }
  } finally {
    await close();
  }
  const cols = def.format.height > def.format.width ? 10 : 6;
  const rows = Math.ceil(tiles.length / cols);
  const out = path.join(dir, 'sayfa.png');
  await sharp({ create: { width: cols * (tw + 4), height: rows * (th + 4), channels: 3, background: '#000' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * (tw + 4) + 2, top: Math.floor(i / cols) * (th + 4) + 2 })))
    .png()
    .toFile(out);
  console.log(`kontak sayfası: ${rel(out)} (${tiles.length} kare, yarım saniyede bir)`);
}

async function stills({ work, dir, def, at }) {
  if (!at.length) throw new GorselError('kare adımı --an ister (ör. --an 3,12.5)');
  const { page, close } = await openPage({ work, dir, def, preview: false });
  try {
    for (const t of at) {
      await page.run(`__ciz(${t})`);
      const out = path.join(dir, `kare-${t}.png`);
      writeFileSync(out, await page.screenshot({ format: 'png' }));
      console.log(`kare: ${rel(out)}`);
    }
  } finally {
    await close();
  }
}

async function drawCover({ work, def }) {
  const { page, close } = await openPage({ work, def, preview: false, coverMode: true });
  try {
    const png = await page.screenshot({ format: 'png' });
    const out = path.join(work, 'kapak.jpg');
    await writeJpeg(png, out, COVER.maxBytes);
    console.log(`kapak: ${rel(out)} (${COVER.width}×${COVER.height})`);
  } finally {
    await close();
  }
}

// ── ses: seslendirme, müzik, altyazı (video-ses.py, Screen'in promokit'iyle) ──

async function sound({ dir, def }) {
  const { scenes, duration } = timeline(def.scenes);
  // Müziğin finali: kapanış kartının başı, kart yoksa (Shorts) son kelimenin arkası (video-ses.py)
  const ending = scenes.find((scene) => scene.layout === 'kapanis')?.start ?? null;
  mkdirSync(dir, { recursive: true });
  const job = { promokit: PROMOKIT, out: dir, duration, ending, voice: def.voice, music: def.music, music_volume: MUSIC_VOLUME, lines: voiceLines(def.scenes) };
  if (!existsSync(path.join(PROMOKIT, 'promokit/voice.py'))) throw new GorselError(`Codeyzer Screen'in ses aracı yok: ${PROMOKIT} (CZ_PROMOKIT)`);
  // CZ_SES_SSH=kullanıcı@makine: Chatterbox o makinenin ekran kartında (video-ses-uzak.py), gerisi burada
  const bridge = process.env.CZ_SES_SSH ? [path.join(HERE, 'video-ses-uzak.py')] : [];
  const run = spawnSync('python3', [...bridge, path.join(HERE, 'video-ses.py')], { input: JSON.stringify(job), encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });
  if (run.status !== 0) throw new GorselError('ses köprüsü hata verdi (yukarıda)');
  const report = JSON.parse(run.stdout);
  for (const warning of report.warnings) console.warn(`  uyarı: ${warning}`);
  for (const line of report.lines) console.log(`  ${line.t.toFixed(2)}–${(line.t + line.dur).toFixed(2)} sn  ${line.text}`);
  console.log(`ses: ${rel(path.join(dir, 'ses.wav'))}, altyazı: ${report.subs.map((file) => rel(file)).join(', ')}`);
}

// ── giriş ──

async function main() {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(args.work, { recursive: true });
  const started = Date.now();
  for (const step of args.steps) {
    console.log(`── ${step}`);
    if (step === 'cek') await capture(args);
    else if (step === 'ses') await sound(args);
    else if (step === 'ciz') await draw(args);
    else if (step === 'kapak') await drawCover(args);
    else if (step === 'sayfa') await contactSheet(args);
    else if (step === 'kare') await stills(args);
  }
  console.log(`VİDEO TAMAM (${Math.round((Date.now() - started) / 1000)} sn): ${rel(args.dir)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`✗ ${error instanceof GorselError ? error.message : error.stack}`);
    process.exit(1);
  });
}
