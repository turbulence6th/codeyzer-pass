// Çizim sayfasının betiği (tarayıcıda): ?spec= ile gelen JSON'a göre üç iş çizer ve bitince <body data-hazir> yazar.
//   ekran  uygulamanın ham görüntüsüne sistem çubukları: saat, simgeler, iPhone'un adası, Android telefonun kamera deliği,
//          ana ekran çubuğu (simülatördeki gibi 9:41). Sayfa ham görüntünün piksel boyundadır.
//   kare   pazarlama karesi: zemin, iki dilde başlık (kümenin en uzun başlığına göre ayrılan bant: cihazlar kareden kareye
//          zıplamaz), cihaz gövdesi ve içinde ekran.
//   marka  marka karoları: Play'in öne çıkan grafiği, Chrome Web Store'un küçük tanıtım karosu, sitenin sosyal önizlemesi.
// Yerleşim ve satır kırma Node'la ortak modüllerden (/kod/: scripts/gorsel/), ölçü tarayıcının gerçek yazı tipiyle.
import { clockText, SYSTEM_BARS } from '/kod/cihazlar.mjs';
import { brandRow, captionBlock, drawCaption, drawDevice, el, fontsReady, glow, ground, place, px, svg } from './ortak.mjs';
import { contentBox, frameMetrics, placeDevices, safeWindow } from '/kod/yerlesim.mjs';

// ── sistem çubukları ──

const ICONS = {
  ios: {
    cell: '<svg viewBox="0 0 18 12"><rect x="0" y="7.5" width="3" height="4.5" rx="1" fill="#fff"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="#fff"/><rect x="10" y="3" width="3" height="9" rx="1" fill="#fff"/><rect x="15" y="0" width="3" height="12" rx="1" fill="#fff"/></svg>',
    wifi: '<svg viewBox="0 0 16 12"><path d="M1.2 4.3a10 10 0 0 1 13.6 0M3.6 6.9a6.4 6.4 0 0 1 8.8 0M6 9.4a2.9 2.9 0 0 1 4 0" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="8" cy="11" r="1" fill="#fff"/></svg>',
    battery: '<svg viewBox="0 0 28 13"><rect x="0.6" y="0.6" width="24" height="11.8" rx="3.6" fill="none" stroke="#fff" stroke-opacity="0.4" stroke-width="1.2"/><rect x="2.6" y="2.6" width="20" height="7.8" rx="2" fill="#fff"/><path d="M26.2 4.3v4.4c.9-.3 1.5-1.2 1.5-2.2s-.6-1.9-1.5-2.2z" fill="#fff" fill-opacity="0.45"/></svg>',
    order: ['cell', 'wifi', 'battery'],
    sizes: { cell: [18, 12], wifi: [16, 12], battery: [27, 13] },
    gap: 6,
  },
  android: {
    wifi: '<svg viewBox="0 0 16 14"><path d="M8 13.4 0.3 4.2C2.4 2.4 5.1 1.4 8 1.4s5.6 1 7.7 2.8z" fill="#fff"/></svg>',
    cell: '<svg viewBox="0 0 14 14"><path d="M0.5 13.5 13.5 0.5v13z" fill="#fff"/></svg>',
    battery: '<svg viewBox="0 0 9 15"><rect x="2.8" y="0.3" width="3.4" height="1.6" rx="0.5" fill="#fff"/><rect x="0.5" y="1.5" width="8" height="13.2" rx="1.6" fill="#fff"/></svg>',
    order: ['wifi', 'cell', 'battery'],
    sizes: { wifi: [15, 13], cell: [13, 13], battery: [8, 14] },
    gap: 5,
  },
};

function drawSystemBars(spec) {
  const { device, view, lang } = spec;
  const k = view.scale;
  const bars = SYSTEM_BARS[device];
  const icons = ICONS[bars.system];
  const W = view.width;
  const top = view.insets?.top ?? 0;
  const bottom = view.insets?.bottom ?? 0;
  const centerY = bars.island ? bars.island.top + bars.island.height / 2 : top / 2;
  place(el('img', 'ham'), { x: 0, y: 0, width: W * k, height: view.height * k }).src = spec.image;

  // Sol: saat; sağ: simgeler. iPhone'da adanın iki yanındaki kulakların ortasında, diğerlerinde kenardan içeride.
  const ear = bars.island ? (W / 2 - bars.island.width / 2) / 2 : null;
  const clock = el('span', `saat ${bars.system}`, { fontSize: px(bars.clock.size * k) });
  clock.textContent = clockText(lang);
  const clockWidth = clock.getBoundingClientRect().width;
  const clockX = ear !== null ? (ear + 4) * k - clockWidth / 2 : bars.clock.inset * k;
  Object.assign(clock.style, { left: px(clockX), top: px(centerY * k - (bars.clock.size * k) / 2 - 0.5 * k) });

  const row = el('div', 'simgeler', { gap: px(icons.gap * k) });
  for (const name of icons.order) svg(icons[name], icons.sizes[name][0] * k, icons.sizes[name][1] * k, row);
  const rowWidth = row.getBoundingClientRect().width;
  const rowHeight = row.getBoundingClientRect().height;
  const rowX = ear !== null ? (W - ear - 4) * k - rowWidth / 2 : (W - bars.clock.inset) * k - rowWidth;
  Object.assign(row.style, { left: px(rowX), top: px(centerY * k - rowHeight / 2) });

  if (bars.island) {
    const { width, height, top: islandTop } = bars.island;
    place(el('div', 'ada', { borderRadius: px((height / 2) * k) }), { x: (W / 2 - width / 2) * k, y: islandTop * k, width: width * k, height: height * k });
  }
  if (bars.hole) {
    const { size, top: holeTop } = bars.hole;
    place(el('div', 'delik', { borderRadius: '50%' }), { x: (W / 2 - size / 2) * k, y: holeTop * k, width: size * k, height: size * k });
  }
  if (bars.home && bottom) {
    const { width, height, bottom: gap } = bars.home;
    place(el('div', `ev ${bars.system}`, { borderRadius: px((height / 2) * k) }), {
      x: (W / 2 - width / 2) * k,
      y: (view.height - gap - height) * k,
      width: width * k,
      height: height * k,
    });
  }
}

// ── pazarlama karesi ──

function drawFrame(spec) {
  const [W, H] = spec.canvas;
  const size = frameMetrics(W, H);
  ground(W, H);
  const blocks = spec.captions.map((caption) => captionBlock(caption, size));
  const band = Math.max(...blocks.map((block) => block.height));
  const block = blocks[spec.index];
  const box = contentBox(W, H, band);
  const [placed] = placeDevices(box, [{ model: spec.model, aspect: spec.screen.width / spec.screen.height }]);
  glow(placed.body, 1.15);
  // Başlık bandın içinde dikeyde ortalı: kısa başlık uzun başlığın bandında havada kalmasın
  drawCaption(block, { x: (W - size.maxText) / 2, y: size.top + (band - block.height) / 2, width: size.maxText });
  drawDevice(placed, spec.screen.src);
  return { band, share: band / H, lines: block.titleLines.length };
}

// ── marka karoları ──

function drawBrand(spec) {
  const [W, H] = spec.canvas;
  ground(W, H);
  if (spec.kind === 'one-cikan') {
    // Play'in öne çıkan grafiği: düzen ortadaki 16:9 pencerede (kapak kenarlardan kırpılabilir), zemin her yerde
    const win = safeWindow(W, H);
    const deviceBox = { x: win.x + win.width * 0.6, y: win.y + win.height * 0.08, width: win.width * 0.36, height: win.height * 0.84 };
    const [placed] = placeDevices(deviceBox, [{ model: spec.model, aspect: spec.screen.width / spec.screen.height }]);
    glow(placed.body, 1.6);
    const textX = win.x + win.width * 0.07;
    const size = { title: win.height * 0.095, sub: win.height * 0.036, lineGap: win.height * 0.04, maxText: win.width * 0.5 };
    const block = captionBlock(spec, size);
    const brand = win.height * 0.056;
    const gap = win.height * 0.07;
    const total = brand * 1.35 + gap + block.height;
    const y0 = win.y + (win.height - total) / 2;
    brandRow(spec, { x: textX, y: y0, size: brand });
    drawCaption(block, { x: textX, y: y0 + brand * 1.35 + gap, width: size.maxText }, 'left');
    drawDevice(placed, spec.screen.src);
  } else if (spec.kind === 'karo') {
    // Chrome Web Store küçük tanıtım karosu: logo, başlık, alt satır (yazı; cihaz bu boyda okunmaz)
    const pad = W * 0.072;
    const size = { title: H * 0.118, sub: H * 0.054, lineGap: H * 0.045, maxText: W - 2 * pad };
    const block = captionBlock(spec, size);
    const brand = H * 0.072;
    glow({ x: W * 0.55, y: H * 0.45, width: W * 0.6, height: H * 0.6 }, 1.2);
    brandRow(spec, { x: pad, y: H * 0.13, size: brand });
    drawCaption(block, { x: pad, y: H * 0.13 + brand * 1.35 + H * 0.12, width: size.maxText }, 'left');
  } else if (spec.kind === 'og') {
    // Sitenin sosyal önizlemesi (1200×630): solda marka, başlık ve hap; sağda Mac penceresi ve iPhone
    const mac = place(el('div', 'pencere', { borderRadius: px(12) }), { x: 600, y: 96, width: 780, height: 780 * (spec.mac.height / spec.mac.width) });
    const controls = el('span', 'dugmeler', { left: px(10.8), top: px(10.3), gap: px(4.3) }, mac);
    for (let i = 0; i < 3; i++) el('i', '', { width: px(6.5), height: px(6.5) }, controls);
    el('img', '', {}, mac).src = spec.mac.src;
    const phoneBox = { x: 920, y: 150, width: 236, height: 470 };
    const [placed] = placeDevices(phoneBox, [{ model: 'iphone', aspect: spec.screen.width / spec.screen.height }], { valign: 'bottom' });
    drawDevice(placed, spec.screen.src);
    const size = { title: 62, sub: 0, lineGap: 0, maxText: 520 };
    const block = captionBlock({ title: spec.title }, size);
    brandRow(spec, { x: 64, y: 60, size: 28 });
    drawCaption(block, { x: 64, y: 630 - 60 - 32 - 50 - block.height, width: 520 }, 'left');
    const pill = el('span', 'hap', { position: 'absolute', left: px(64), top: px(630 - 60 - 40), fontSize: px(19), padding: '8px 16px' });
    pill.textContent = spec.pill;
  } else {
    throw new Error(`bilinmeyen marka karosu: ${spec.kind}`);
  }
  return {};
}

// ── giriş ──

const spec = await (await fetch(new URLSearchParams(location.search).get('spec'))).json();
document.documentElement.lang = spec.lang;
const [W, H] = spec.canvas ?? [spec.view.width * spec.view.scale, spec.view.height * spec.view.scale];
Object.assign(document.body.style, { width: px(W), height: px(H) });
await fontsReady([spec.title, spec.sub, ...(spec.captions ?? []).flatMap((c) => [c.title, c.sub])].filter(Boolean).join(' ') || 'Codeyzer Pass');
const result = spec.mode === 'ekran' ? (drawSystemBars(spec), {}) : spec.mode === 'kare' ? drawFrame(spec) : drawBrand(spec);
await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((resolve) => (img.onload = img.onerror = resolve)))));
if ([...document.images].some((img) => !img.naturalWidth)) throw new Error('görüntü yüklenmedi');
window.__sonuc = result;
document.body.dataset.hazir = '1';
