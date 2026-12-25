// Uygulama simgeleri tek işaretten (src/ui/components/Logo.tsx; simge seçeneği C: koyu karo, açık kilit, büyüyerek
// parlayan şevronlar) üretilir; türetme yöntemleri scripts/simge-turetme.mjs'te (ARAYUZ_KURALLARI.md 5.7):
//   iPhone   ios/App/App/AppIcon.icon/  Icon Composer belgesi (Xcode derler: Assets.car, iOS 17–18 için eski görseller ve
//            App Store'un 1024 px'i); koyu görünümde karo kendi rengi, renklendirilmişte tek renkli katman
//            ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732*.png  açılış ekranı ve gizlilik kapağı
//   Mac      desktop/mac/icon.icon/  Icon Composer belgesi (paketin simgesi: electron-builder actool'la Assets.car derler);
//            iPhone'unkiyle aynı, koyu ve renklendirilmiş görünümüyle
//            desktop/assets/trayTemplate.png, trayTemplate@2x.png  menü çubuğu: 16 × 16 nokta şablon görsel, karosuz işaret;
//            trayAcikTemplate.png, @2x  kasa açıkken kilidi açık işaret, 16 × 20 nokta (Windows: windows/tray-acik.ico)
//            trayBeyaz.png, traySiyah.png, trayAcikBeyaz.png, trayAcikSiyah.png, @2x  Linux'un koyu ve açık paneli: kare,
//            iki hâl tek yerleşimle
//            desktop/mac/icon.icns  eski biçim: macOS 13–15'in yedeği (paketin afterPack'i actool'un eksik yedeğinin
//            yerine koyar), Linux paketinin simgeleri ve DMG'nin cilt simgesi; macOS ızgarası, 1024 içinde 824 px ve gölge
//   Windows  desktop/windows/icon.ico  16–256 px, 12 boyut; 16–48 px'te iç işaret büyür ve piksel sınırına hizalanır
//   Android  android/app/src/main/res/mipmap-*/ic_launcher_foreground.png  uyarlanabilir simgenin ön katmanı (zemin rengi
//            values/ic_launcher_background.xml); ic_launcher_monochrome.png temalı simgenin tek renkli katmanı (Android
//            13+); ic_launcher(_round).png eski başlatıcılar için; drawable*/splash.png
//   Chrome   public/logo16|32|48|128.png  yuvarlak köşeli karo, köşeler saydam; 16 ve 32 px'te Windows'unki gibi iç işaret büyür
//   Web      public/favicon.ico  16, 32 ve 48 px (ICO içinde PNG); 16 ve 32 px Chrome'unkiyle aynı
// sharp tanıtım sitesinin paketinden alınır (bir kez: npm --prefix site/pass.codeyzer.com install).
// Kullanım: node scripts/uygulama-simgeleri.mjs (işaret ya da yöntem değişince; çıktı aynı girdiyle bayt bayt aynıdır)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUND, MARK, TILE, svg, tile } from './simge-isareti.mjs';
import {
  TINTED_LAYER,
  WINDOWS_SIZES,
  icoContainer,
  iconComposerDocument,
  monochromePixels,
  linuxTraySvg,
  tileIconSvg,
  trayCanvas,
  traySvg,
} from './simge-turetme.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(path.join(ROOT, 'site/pass.codeyzer.com/package.json'))('sharp');

const png = (size, body) => sharp(svg(size, body)).png().toBuffer();
/** Tek renkli katman: işaretin karo üstündeki çiziminden, beyaz ve alfa (simge-turetme.mjs › monochromeAlpha). */
async function monochrome(size, mark) {
  const colored = await sharp(svg(size, `<rect width="${size}" height="${size}" fill="${TILE}"/>${mark}`)).ensureAlpha().raw().toBuffer();
  return sharp(monochromePixels(colored), { raw: { width: size, height: size, channels: 4 } }).png().toBuffer();
}
/** Icon Composer belgesini klasöre yazar (önce siler: belgede olmayan dosya kalmasın). */
async function writeIconDocument(folder, platform) {
  rmSync(folder, { recursive: true, force: true });
  const files = { ...iconComposerDocument(platform), [`Assets/${TINTED_LAYER}`]: await monochrome(1024, `<g transform="scale(16)">${MARK}</g>`) };
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), content);
  }
}

// iPhone: Icon Composer belgesi (IOS_UYGULAMASI.md 8.1). Önceki tek 1024 px görselin (Assets.xcassets › AppIcon.appiconset)
// yerine; aynı adlı ikinci bir simge seti kalmasın diye o set silinir
const ios = path.join(ROOT, 'ios/App/App/Assets.xcassets');
await writeIconDocument(path.join(ROOT, 'ios/App/App/AppIcon.icon'), 'iOS');
rmSync(path.join(ios, 'AppIcon.appiconset'), { recursive: true, force: true });

// Açılış ekranı: uygulamanın zemininde, ana ekrandaki simgenin küçüğü (çerçeveli: zeminle karışmasın)
const splash = await sharp(svg(2732, `<rect width="2732" height="2732" fill="${GROUND}"/>${tile({ x: 1216, y: 1216, size: 300, radius: 66, frame: true })}`))
  .flatten({ background: GROUND })
  .png()
  .toBuffer();
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  writeFileSync(path.join(ios, 'Splash.imageset', name), splash);
}

// Mac, eski biçim (.icns): Apple'ın ızgarası, 1024 içinde 824 px yuvarlak kare, altında yumuşak gölge
const mac = `
  <defs><filter id="g" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="14"/><feOffset dy="10"/>
    <feComponentTransfer><feFuncA type="linear" slope="0.35"/></feComponentTransfer>
    <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter></defs>
  <g filter="url(#g)">${tile({ x: 100, y: 100, size: 824, radius: 185 })}</g>`;
const iconset = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-simge-'));
const set = path.join(iconset, 'icon.iconset');
execFileSync('mkdir', [set]);
for (const size of [16, 32, 128, 256, 512]) {
  writeFileSync(path.join(set, `icon_${size}x${size}.png`), await sharp(svg(1024, mac)).resize(size, size).png().toBuffer());
  writeFileSync(path.join(set, `icon_${size}x${size}@2x.png`), await sharp(svg(1024, mac)).resize(size * 2, size * 2).png().toBuffer());
}
execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(ROOT, 'desktop/mac/icon.icns')]);
rmSync(iconset, { recursive: true, force: true });

// Mac, Icon Composer belgesi: eski biçimi macOS 26 ve sonrası küçük boyutta gri kutuya küçültüyordu (MASAUSTU_UYGULAMASI.md 7.7)
await writeIconDocument(path.join(ROOT, 'desktop/mac/icon.icon'), 'macOS');

// Mac, menü çubuğu (MASAUSTU_UYGULAMASI.md 7.4): şablon görsel, karosuz işaret; siyah ve alfa, macOS açık ve koyu menü
// çubuğunda kendisi boyar. Alfa Android'in tek renkli katmanının türetmesi (şevronların merdiveni), yerleşim küçük boyut
// yöntemiyle (simge-turetme.mjs › trayPlacement). Dosya adındaki "Template" Electron'a şablon olduğunu da söyler.
// Kasa açıkken kilidi açık işaret (trayAcikTemplate; 20 Aralık 2026, seçenek B): kapalının yerleşimi aynen, yalnız kemer
// kalkık; tuval altta ve üstte 2'şer nokta uzun (16 × 20), macOS ortaladığı için gövde iki hâlde aynı yerde (21 Aralık 2026).
for (const [scale, name, open] of [[1, 'trayTemplate.png', false], [2, 'trayTemplate@2x.png', false], [1, 'trayAcikTemplate.png', true], [2, 'trayAcikTemplate@2x.png', true]]) {
  const { width, height } = trayCanvas(scale, { open });
  const colored = await sharp(Buffer.from(traySvg(scale, { open }))).ensureAlpha().raw().toBuffer();
  writeFileSync(path.join(ROOT, 'desktop/assets', name), await sharp(monochromePixels(colored, 0), { raw: { width, height, channels: 4 } }).png().toBuffer());
}
// Linux'un tepsisi (MASAUSTU_UYGULAMASI.md 7.4; 20 Aralık 2026, kullanıcı: "Ubuntu trayi zaten mac gibi olacaktı"): Mac'inkiyle
// aynı tek renkli işaret; Linux şablon görsel bilmez: koyu panelde beyaz (trayBeyaz), açık panelde siyah (traySiyah). Panel
// simgeyi kare kutuya sığdırır: tuval kare, iki hâl tek yerleşimle (simge-turetme.mjs › linuxTrayPlacement; 21 Aralık 2026)
for (const [scale, suffix] of [[1, ''], [2, '@2x']]) {
  const { width, height } = trayCanvas(scale);
  for (const open of [false, true]) {
    const colored = await sharp(Buffer.from(linuxTraySvg(scale, { open }))).ensureAlpha().raw().toBuffer();
    for (const [ink, color] of [['Beyaz', 255], ['Siyah', 0]]) {
      const name = `tray${open ? 'Acik' : ''}${ink}${suffix}.png`;
      writeFileSync(path.join(ROOT, 'desktop/assets', name), await sharp(monochromePixels(colored, color), { raw: { width, height, channels: 4 } }).png().toBuffer());
    }
  }
}

// Android: uyarlanabilir simge (minSdk 26). Ön katman 108 dp, sistem ortadaki 72 dp'yi şekle kırpar: 64'lük işaret oraya
// iOS'taki oranla yerleşir. Tek renkli katman aynı çizimin karo üstündeki açıklığıdır (simge-turetme.mjs › monochromeAlpha).
// Eski başlatıcılar için yuvarlak köşeli ve yuvarlak karo.
const android = path.join(ROOT, 'android/app/src/main/res');
for (const [density, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const folder = path.join(android, `mipmap-${density}`);
  const layer = Math.round(108 * scale);
  const unit = (72 * scale) / 64;
  const offset = (layer - 64 * unit) / 2;
  const mark = `<g transform="translate(${offset} ${offset}) scale(${unit})">${MARK}</g>`;
  writeFileSync(path.join(folder, 'ic_launcher_foreground.png'), await png(layer, mark));
  writeFileSync(path.join(folder, 'ic_launcher_monochrome.png'), await monochrome(layer, mark));
  const legacy = Math.round(48 * scale);
  writeFileSync(path.join(folder, 'ic_launcher.png'), await png(legacy, tile({ size: legacy, radius: legacy * 0.22 })));
  writeFileSync(path.join(folder, 'ic_launcher_round.png'), await png(legacy, tile({ size: legacy, radius: legacy / 2 })));
}
// Açılış ekranı: iPhone'daki gibi zeminde çerçeveli küçük karo; kare görsel ekrana sığdırılır (FIT_CENTER)
const androidSplash = await sharp(svg(1280, `<rect width="1280" height="1280" fill="${GROUND}"/>${tile({ x: 570, y: 570, size: 140, radius: 31, frame: true })}`))
  .flatten({ background: GROUND })
  .png()
  .toBuffer();
for (const folder of ['drawable', ...['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].map((density) => `drawable-land-${density}`)]) {
  writeFileSync(path.join(android, folder, 'splash.png'), androidSplash);
}

// Yuvarlak köşeli karo: 16 ve 32 px'te iç işaret büyür ve piksel sınırına oturur (Windows'unkiyle aynı yöntem; 30 Kasım 2026,
// kullanıcının onayı), 48 ve 128 px ana çizim. Chrome'un araç çubuğu 1x'te 16, 2x'te 32 px'i çizer (manifest › action).
const tileIcon = (size) => (size === 16 || size === 32 ? sharp(Buffer.from(tileIconSvg(size))).png().toBuffer() : png(size, tile({ size, radius: size / 4 })));
// Chrome eklentisi (Web Store'un 128 px'i ayrı: scripts/gorsel)
for (const size of [16, 32, 48, 128]) {
  writeFileSync(path.join(ROOT, `public/logo${size}.png`), await tileIcon(size));
}

// Sekme simgesi (geliştirme sunucusu ve SVG okumayan tarayıcılar): yuvarlak köşeli karo
const favicon = await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await tileIcon(size) })));
writeFileSync(path.join(ROOT, 'public/favicon.ico'), icoContainer(favicon));
// Windows: uygulama, görev çubuğu, bildirim alanı ve kurulum simgesi; küçük boyutlar hedef boyutta çizilir (büyük çizim küçültülmez)
const windows = await Promise.all(WINDOWS_SIZES.map(async (size) => ({ size, png: await sharp(Buffer.from(tileIconSvg(size))).png().toBuffer() })));
writeFileSync(path.join(ROOT, 'desktop/windows/icon.ico'), icoContainer(windows));
// Kasa açıkken bildirim alanı (Windows): kilidi açık işaret, aynı karo ve küçük boyut yöntemi
const windowsOpen = await Promise.all(WINDOWS_SIZES.map(async (size) => ({ size, png: await sharp(Buffer.from(tileIconSvg(size, { open: true }))).png().toBuffer() })));
writeFileSync(path.join(ROOT, 'desktop/windows/tray-acik.ico'), icoContainer(windowsOpen));
console.log('simgeler: iPhone (AppIcon.icon, açılış), Mac (icon.icon, icon.icns, menü çubuğu, kilidi açık hâli), Windows (icon.ico, tray-acik.ico), Linux tepsisi (trayBeyaz, traySiyah, kilidi açık hâlleri), Android (uyarlanabilir ve tek renkli simge, açılış), Chrome (logo16–128), favicon.ico');
