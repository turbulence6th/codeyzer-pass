// Uygulama simgelerinin işaretten türetilme yöntemleri (ARAYUZ_KURALLARI.md 5.7; Codeyzer Screen'in Kasım 2026'daki
// kararları). Kural: "orijinal SVG neyse ona sadık kal"; her türetme aynı geometriden mekanik bir işlemdir, yeni şekil yok.
// Saf işlevler: diske yazmaz, çizmez (çizen ve yazan scripts/uygulama-simgeleri.mjs). Testler: src/__tests__/ui/appIcons.test.ts,
// src/__tests__/desktop/macIcon.test.ts, windowsIcon.test.ts.
import { MARK, MARK_OPEN, MARK_TILE_OPEN, TILE } from './simge-isareti.mjs';

// ── Küçük boyutlar (Windows .ico, Chrome logo16 ve logo32, favicon.ico): iç işaret tek parça büyür ──

/**
 * Windows simgesinin boyutları: görev çubuğu (%100, %150, %200: 24, 36, 48), başlık çubuğu ve bildirim alanı (16, 20, 24,
 * 32), ara ölçekler (30, 40) ve büyük kullanım (64–256). Codeyzer Screen'in .ico'suyla aynı küme.
 */
export const WINDOWS_SIZES = [16, 20, 24, 30, 32, 36, 40, 48, 64, 96, 128, 256];

/**
 * Codeyzer Screen'in onaylanan büyütmesi (make-win-ico.py › SCALE; kullanıcı Kasım 2026'da görev çubuğunda onayladı).
 * Çarpan Screen'in iç logosu içindir: monitör karonun %59'u (genişlik 604/1024), Pass'in işareti %67'si (yükseklik
 * 42,7/64). Aynı çarpan Pass'in işaretini karonun kenarına dayardı (16–32 px'te karonun yüksekliğinin %85–91'i, 16 ve 20
 * px'te 0,5–0,7 px pay); işaret Screen'deki doluluğa büyür: Pass'in çarpanı Screen'inki × 0,884 (OCCUPANCY).
 */
export const SCREEN_SCALE = { 16: 1.35, 20: 1.33, 24: 1.3, 30: 1.27, 32: 1.25, 36: 1.22, 40: 1.2, 48: 1.15 };
export const OCCUPANCY = 604 / 1024 / (42.7 / 64);

/** Kilit gövdesinin dış kenarları (64'lük kare, çizgi 2,8 dahil): işaretin "çerçevesi", piksel sınırına hizalanır. */
export const BODY = { left: 15.6, top: 26.6, width: 32.8, height: 26.8 };
const CENTER = 32;

/** Boyuta göre büyütme: 16–48 px'te Screen'in doluluğu, 64 px ve üstünde 1 (ana çizim olduğu gibi). */
export function smallScale(size) {
  const screen = SCREEN_SCALE[size];
  return screen ? screen * OCCUPANCY : 1;
}

/**
 * Büyütmenin yeri (Screen'in make-win-ico.py › placement yöntemi): işaret karonun merkezi etrafında tek tip ölçeklenir;
 * ölçek, gövdenin dış genişliği tam piksel olacak kadar ayarlanır, sol ve üst dış kenar piksel sınırına kaydırılır. Kalınlık,
 * renk ve oran değişmez; ince çizgi iki soluk sütun yerine tek sütuna oturur. Dönen değer 64'lük karenin biriminde
 * `matrix(a 0 0 a tx ty)`. `middle`: işaretin dikey ortası (varsayılanı karonunki, 32).
 */
export function smallPlacement(size, factor = smallScale(size), middle = CENTER) {
  if (factor === 1) return { a: 1, tx: 0, ty: CENTER - middle };
  const unit = size / 64;
  const a = Math.round(BODY.width * unit * factor) / (BODY.width * unit);
  const left = (a * (BODY.left - CENTER) + CENTER) * unit;
  const top = (a * BODY.top + CENTER - a * middle) * unit;
  return {
    a,
    tx: CENTER * (1 - a) + (Math.round(left) - left) / unit,
    ty: CENTER - a * middle + (Math.round(top) - top) / unit,
  };
}

/**
 * Karodaki yerleşim: kapalı ve kilidi açık işaret (bildirim alanı, kasa açıkken) aynı yerleşimle, `smallPlacement` aynen.
 * Kullanıcının isteği (21 Aralık 2026): "alttaki karo falan büyümesin kemeri çıksın sadece"; gövde ve şevronlar iki hâlde
 * piksel piksel aynı, yalnız kemer kalkar: karoda 2 birim (24 Aralık 2026; 4 birimde 16 px'te üst kenara değiyordu, MARK_TILE_OPEN).
 * Önceden açık işaret kendi ortasına göre yerleşip 16 px'te gövdesi bir piksel daralıyordu; hâl değişince gövde oynuyordu.
 */
export function tilePlacement(size) {
  return smallPlacement(size);
}

/**
 * Köşeleri yuvarlak karonun (yarıçap kenarın dörtte biri) bir boyutu, içinde yerleştirilmiş işaret: Windows simgesi, Chrome'un
 * `logo16` ve `logo32`'si, `favicon.ico`'nun 16 ve 32 px'i (hepsi aynı karo; 30 Kasım 2026, kullanıcının onayı). 64 px ve üstü
 * ana çizimdir (`tile()` ile aynı geometri).
 */
export function tileIconSvg(size, { open = false } = {}) {
  const { a, tx, ty } = tilePlacement(size);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="16" fill="${TILE}"/>
  <g transform="matrix(${+a.toFixed(6)} 0 0 ${+a.toFixed(6)} ${+tx.toFixed(4)} ${+ty.toFixed(4)})">${open ? MARK_TILE_OPEN : MARK}</g>
</svg>`;
}

/** ICO kabı: her boyut 32 bitlik PNG girdisi (Windows Vista'dan beri geçerli), boyuta göre artan; 256 px kayıtta 0 yazılır. */
export function icoContainer(images) {
  const sorted = [...images].sort((x, y) => x.size - y.size);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sorted.length, 4);
  let offset = 6 + 16 * sorted.length;
  const entries = sorted.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size % 256, 0);
    entry.writeUInt8(size % 256, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...sorted.map(({ png }) => png)]);
}

// ── Mac ve iPhone: Icon Composer belgesi ──

/** Rengin Icon Composer'daki yazımı (sRGB, 0–1, beş basamak). */
export const iconComposerColor = (hex) =>
  `srgb:${[1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(5)).join(',')},1.00000`;

/** Renklendirilmiş görünümün katmanı: Android'in tek renkli katmanıyla aynı türetme (1024 px, beyaz, alfa; üretici yazar). */
export const TINTED_LAYER = 'isaret-tek-renk.png';

/**
 * Uygulama simgesi, Icon Composer biçiminde: Mac (`desktop/mac/icon.icon`; electron-builder actool'la Assets.car derler) ve
 * iPhone (`ios/App/App/AppIcon.icon`; Xcode derler). İki belge aynıdır, yalnız platformları ayrı. Tasarım aynen taşınır:
 * zemin karonun düz rengi, tek katman 1024'lük tuvalde işaret (karonun içindeki yeri ve oranı aynı: 64'lük kare tuvalin
 * kendisi). Cam efekti, parlama ve gölge kapalı (düz görünüş, bugünkü simge gibi). Biçimin alanları Xcode'un şablonundan ve
 * Icon Composer'ın tanıdığı anahtarlardan (`groups`, `supported-platforms`; `*-specializations` ve görünüm adları `dark`,
 * `tinted`).
 *
 * İki görünüm ayrıca tanımlanır (30 Kasım 2026, kullanıcının kararı: önce iPhone'da, sonra Mac'te; `ictool` ile ölçüldü):
 * koyu görünümde karo kendi rengini korur (`fill-specializations` › `dark`: sistem aksi halde karoyu #161618'e
 * koyulaştırıyor); renklendirilmiş görünümün katmanı tek renkli işarettir (`image-name-specializations` › `tinted`:
 * Android'in tek renkli katmanıyla aynı türetme, şevronlar 0,41 · 0,70 · 0,90, gövde 0,07; sistemin kendi yorumunda gövde
 * 0,14, son şevron 0,86 çıkıyordu).
 */
export function iconComposerDocument(platform = 'macOS') {
  const layer = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <g transform="scale(16)">${MARK}
  </g>
</svg>
`;
  const fill = { solid: iconComposerColor(TILE) };
  const doc = {
    'fill-specializations': [{ value: fill }, { appearance: 'dark', value: fill }],
    groups: [
      {
        layers: [{ glass: false, 'image-name-specializations': [{ value: 'isaret.svg' }, { appearance: 'tinted', value: TINTED_LAYER }], name: 'isaret' }],
        shadow: { kind: 'neutral', opacity: 0 },
        specular: false,
        translucency: { enabled: false, value: 0 },
      },
    ],
    'supported-platforms': { squares: [platform] },
  };
  return { 'icon.json': `${JSON.stringify(doc, null, 2)}\n`, 'Assets/isaret.svg': layer };
}

// ── Android: temalı simgenin tek renkli katmanı ──

const linear = (channel) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** CIELAB açıklığı (L*, 0–100; sRGB, D65). */
export function lightness(r, g, b) {
  const y = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** İşaretin en açık rengi (kilit): tek renkli katmanda tam opak. */
export const MARK_LIGHTEST = '#ECEEF2';
const TILE_L = lightness(...hexRgb(TILE));
const LIGHTEST_L = lightness(...hexRgb(MARK_LIGHTEST));

/**
 * Tek renkli katmanın opaklığı: renkli ön katmanın karo üstündeki açıklığı, karo 0 ve kilit 1 olacak biçimde. Android
 * temalı simgede katmanı yalnız alfasıyla kullanır, rengini kendisi verir. Böylece şevronların büyüyerek parlaması
 * (koyu petrol → açık nane) opaklık merdivenine döner (0,41 · 0,70 · 0,90), kilidin gövdesi neredeyse boştur (0,07):
 * renkli simgede karodan ancak bu kadar açıktır. Codeyzer Screen'in tek renkli katmanında okların opaklıkları (0,42 ve
 * 0,72) aynen kalmıştı; Pass'in şevronlarında opaklık değil renk var, merdiven renklerin açıklığından gelir.
 */
export function monochromeAlpha(r, g, b) {
  return Math.min(1, Math.max(0, (lightness(r, g, b) - TILE_L) / (LIGHTEST_L - TILE_L)));
}

/**
 * Renkli piksellerden (karo üstünde, RGBA) tek renkli katman: alfası monochromeAlpha, rengi `ink` (beyaz: Android ve Icon
 * Composer'ın renklendirilmiş katmanı; siyah: macOS'un şablon görseli, sistem yalnız alfayı kullanır).
 */
export function monochromePixels(rgba, ink = 255) {
  const out = Buffer.alloc(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    out[i] = out[i + 1] = out[i + 2] = ink;
    out[i + 3] = Math.round(255 * monochromeAlpha(rgba[i], rgba[i + 1], rgba[i + 2]));
  }
  return out;
}

// ── macOS menü çubuğu: şablon görsel (karosuz işaret, tek renk) ──

/**
 * Menü çubuğu simgesinin tuvali, nokta: 16 × 16 (1x 16, 2x 32 px), Ekim 2026'da elle çizilen iki şevronlu simgeyle aynı
 * boy. 18 noktada işaret yarım piksel kayık kalıyor ve kilidin çizgisi 1x'te 1,11 px'e çıkıp yanındaki sütuna taşıyor; en
 * soluk şevron iki boyda da aynı (ölçüm: MASAUSTU_UYGULAMASI.md 7.4).
 */
export const TRAY_POINTS = 16;
/** İşaretin gerçek dikey sınırı (çizgi dahil, 64'lük karede): kilidin kemerinin üstü ve gövdenin altı. */
export const MARK_EXTENT = { top: 11.1, bottom: 53.4 };
/** Kilidi açık işaretin dikey sınırı: kemer 4 birim kalkık (simge-isareti.mjs › SHACKLE_OPEN). */
export const MARK_OPEN_EXTENT = { top: 7.1, bottom: 53.4 };
/**
 * Kilidi açık menü çubuğu simgesinin tuvali, nokta (Mac): kapalının yerleşimi aynen, tuval altta ve üstte 2'şer nokta
 * uzun (16 × 20). Kapalı işaret 16 noktalık tuvali dolduruyor, kalkan kemer ona sığmaz; macOS simgeyi menü çubuğunda dikeyde
 * ortaladığı için gövde iki hâlde aynı yerde durur, yalnız kemer kalkar (21 Aralık 2026).
 */
export const TRAY_OPEN_PAD = 2;

/**
 * Menü çubuğu simgesinin yerleşimi (ARAYUZ_KURALLARI.md 5.7; küçük boyut yöntemi): karosuz işaret tuvalin yüksekliğine
 * sığacak en büyük ölçekte, ölçek kilit gövdesinin dış genişliği 1x'te tam piksel olacak kadar (12 px; kilidin çizgisi 1,02 px,
 * tek piksel sütunu), gövdenin sol ve üst dış kenarı piksel sınırında, işaret yatayda tam ortada. 2x tam iki katıdır (aynı
 * hizalar, aynı çizim). Geometri değişmez: tek tip ölçek ve öteleme. Dönen değer piksel biriminde `matrix(k 0 0 k tx ty)`.
 * Kilidi açık hâl (Mac) aynı yerleşimi uzun tuvalde kullanır: yalnız `TRAY_OPEN_PAD` kadar aşağı ötelenir.
 */
export function trayPlacement(scale = 1, { open = false } = {}) {
  const placement = smallMarkPlacement(TRAY_POINTS, TRAY_POINTS, scale, MARK_EXTENT);
  return open ? { ...placement, ty: placement.ty + TRAY_OPEN_PAD * scale } : placement;
}

/** Menü çubuğu simgesinin tuvali, piksel (Mac): kapalı 16 × 16, kilidi açık 16 × 20 nokta. */
export function trayCanvas(scale = 1, { open = false } = {}) {
  return { width: TRAY_POINTS * scale, height: (TRAY_POINTS + (open ? 2 * TRAY_OPEN_PAD : 0)) * scale };
}

/**
 * Linux'un tepsi simgesinin yerleşimi: kare tuval (16 × 16 nokta) ve iki hâl için tek yerleşim, kilidi açık işaretin
 * sınırına göre (gövde 1x'te 11 px). Linux'un paneli simgeyi kare kutuya sığdırır: Mac'teki uzun tuval orada küçülürdü.
 * Kapalı işaret de bu yerleşimle çizilir, böylece hâl değişince gövde oynamaz, yalnız kemer kalkar (21 Aralık 2026).
 */
export function linuxTrayPlacement(scale = 1) {
  return smallMarkPlacement(TRAY_POINTS, TRAY_POINTS, scale, MARK_OPEN_EXTENT);
}

/**
 * Küçük boyut yöntemi, karosuz işaret (menü çubuğu): `size` piksellik tuvalde işaret `live`
 * piksellik yüksekliğe sığacak en büyük ölçekte, kilit gövdesinin dış genişliği tam piksel, gövdenin sol ve üst dış kenarı
 * piksel sınırında, işaret yatayda tam ortada; `scale` hizalanmış çizimi tümden büyütür (menü çubuğunun 2x'i).
 */
function smallMarkPlacement(size, live, scale, extent = MARK_EXTENT) {
  const fit = live / (extent.bottom - extent.top);
  const k = Math.floor(BODY.width * fit) / BODY.width;
  let tx = size / 2 - CENTER * k;
  let ty = size / 2 - ((extent.top + extent.bottom) / 2) * k;
  const left = BODY.left * k + tx;
  const top = BODY.top * k + ty;
  tx += Math.round(left) - left;
  ty += Math.round(top) - top;
  return { k: k * scale, tx: tx * scale, ty: ty * scale };
}

/** Karosuz işaretin küçük boyut çizimi, karonun renginde zeminle: alfası bundan türer (monochromePixels). */
function smallMarkSvg({ width, height }, { k, tx, ty }, mark = MARK) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${TILE}"/>
  <g transform="matrix(${+k.toFixed(6)} 0 0 ${+k.toFixed(6)} ${+tx.toFixed(4)} ${+ty.toFixed(4)})">${mark}</g>
</svg>`;
}

/** Menü çubuğu simgesinin çizimi (Mac), karonun renginde zeminle: alfası bundan türer (monochromePixels, siyah). */
export function traySvg(scale = 1, { open = false } = {}) {
  return smallMarkSvg(trayCanvas(scale, { open }), trayPlacement(scale, { open }), open ? MARK_OPEN : MARK);
}

/** Linux'un tepsi simgesinin çizimi: kare tuval, iki hâl aynı yerleşimle (linuxTrayPlacement). */
export function linuxTraySvg(scale = 1, { open = false } = {}) {
  return smallMarkSvg(trayCanvas(scale), linuxTrayPlacement(scale), open ? MARK_OPEN : MARK);
}
