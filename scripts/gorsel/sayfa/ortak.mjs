// Çizim sayfalarının ortak parçaları (tarayıcıda): öğe ve konum yardımcıları, yazı tipi, başlık bloğu, cihaz gövdesi, zemin
// ve parıltı, marka satırı. Pazarlama karesi (kare.mjs) ve tanıtım videosu (video.mjs) aynı çizimi kullanır; her çizici
// isteğe bağlı bir kap (parent) alır, verilmezse <body>.
import { bodyMetrics, MODELS } from '/kod/cihazlar.mjs';
import { balancedWrap, richLines, wrap } from '/kod/metin.mjs';

export const px = (value) => `${value}px`;

export function el(tag, className = '', style = {}, parent = document.body) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  Object.assign(node.style, style);
  parent.appendChild(node);
  return node;
}

export function place(node, { x, y, width, height }) {
  Object.assign(node.style, { left: px(x), top: px(y), width: px(width), height: px(height) });
  return node;
}

export function svg(markup, width, height, parent) {
  const holder = el('span', '', {}, parent);
  holder.innerHTML = markup;
  const node = holder.firstElementChild;
  node.setAttribute('width', String(width));
  node.setAttribute('height', String(height));
  holder.replaceWith(node);
  return node;
}

export async function fontsReady(sample) {
  await Promise.all([800, 700, 600].map((weight) => document.fonts.load(`${weight} 40px "Manrope Variable"`, sample)));
  await document.fonts.ready;
}

/** Aynı stilde görünmez satırın genişliği: satır kırma tarayıcının çizdiğiyle birebir ölçer. */
export function measurer(style) {
  const span = el('span', 'olcu', style);
  return (text) => {
    span.textContent = text;
    return span.getBoundingClientRect().width;
  };
}

// ── başlık ──

export function captionBlock({ title, sub }, size) {
  const titleStyle = { fontSize: px(size.title), fontWeight: '800', letterSpacing: '-0.035em' };
  const subStyle = { fontSize: px(size.sub), fontWeight: '600', letterSpacing: '-0.01em' };
  const titleLines = balancedWrap(title, measurer(titleStyle), size.maxText);
  const subLines = sub ? wrap(sub, measurer(subStyle), size.maxText) : [];
  const height = titleLines.length * size.title * 1.08 + (subLines.length ? size.lineGap + subLines.length * size.sub * 1.3 : 0);
  return { titleLines, subLines, height, titleStyle, subStyle, lineGap: size.lineGap };
}

export function drawCaption(block, area, align = 'center', parent = document.body) {
  const header = place(el('header', 'baslik', { textAlign: align }, parent), { ...area, height: block.height });
  const h1 = el('h1', '', block.titleStyle, header);
  for (const parts of richLines(block.titleLines)) {
    const line = el('span', 'satir', {}, h1);
    for (const part of parts) el('span', part.em ? 'em' : '', {}, line).textContent = part.text;
  }
  if (block.subLines.length) {
    const p = el('p', '', { ...block.subStyle, marginTop: px(block.lineGap) }, header);
    for (const text of block.subLines) el('span', 'satir', {}, p).textContent = text;
  }
  return header;
}

// ── cihaz ──

/** Gövde ve ekran (promokit devices._slab, _phone, _tablet; çizim CSS'le). */
export function drawDevice({ model, screen, body }, src, parent = document.body) {
  const spec = MODELS[model];
  const k = bodyMetrics(model, screen.width, screen.height);
  const portrait = screen.height > screen.width;
  const slab = { ...body };
  if (spec.keys) {
    if (portrait) slab.width -= k.keys;
    else {
      slab.y += k.keys;
      slab.height -= k.keys;
    }
    // Yan tuşlar (ses ve güç): gövdenin arkasından çıkıntı
    for (const [a, z] of [
      [0.17, 0.31],
      [0.35, 0.41],
    ]) {
      const key = el('div', 'tus', { borderRadius: px(Math.max(1, k.keys)) }, parent);
      if (portrait) place(key, { x: slab.x + slab.width - k.radius * 0.3, y: slab.y + slab.height * a, width: k.keys + k.radius * 0.3, height: slab.height * (z - a) });
      else place(key, { x: slab.x + slab.width * a, y: body.y, width: slab.width * (z - a), height: k.keys + k.radius * 0.3 });
    }
  }
  const u = Math.min(screen.width, screen.height);
  const shell = place(el('div', `govde ${spec.finish}`, {
    borderRadius: px(k.radius),
    boxShadow: `0 ${u * 0.04}px ${u * 0.14}px rgb(0 0 0 / 0.55), 0 ${u * 0.008}px ${u * 0.036}px rgb(0 0 0 / 0.45)`,
  }, parent), slab);
  place(el('div', 'yuz', { borderRadius: px(k.radius - k.rim) }, shell), { x: k.rim, y: k.rim, width: slab.width - 2 * k.rim, height: slab.height - 2 * k.rim });
  el('div', 'parlama', {}, shell);
  const glass = place(el('div', 'ekran', { borderRadius: px(k.screenRadius) }, shell), { x: screen.x - slab.x, y: screen.y - slab.y, width: screen.width, height: screen.height });
  // src yoksa ekran boş kalır: video sayfası kendi katmanlarını koyar
  if (src) el('img', '', {}, glass).src = src;
  if (spec.camera) {
    // Tablette ön kamera çerçevede: yatayda uzun kenarın ortası, dikeyde sağ kenar
    const r = k.camera;
    const cx = portrait ? slab.width - (slab.width - (screen.x - slab.x) - screen.width) / 2 : slab.width / 2;
    const cy = portrait ? slab.height / 2 : (screen.y - slab.y) / 2;
    place(el('div', 'kamera', {}, shell), { x: cx - r, y: cy - r, width: 2 * r, height: 2 * r });
  }
  return { shell, glass };
}

/** Cihazın arkasındaki petrol parıltı. */
export function glow({ x, y, width, height }, k = 1.5, parent = document.body) {
  const size = Math.hypot(width, height) * k;
  return place(el('div', 'parilti', {}, parent), { x: x + width / 2 - size / 2, y: y + height / 2 - size / 2, width: size, height: size });
}

export function ground(W, H, parent = document.body) {
  el('div', 'zemin', {}, parent);
  const dots = el('div', 'noktalar', {}, parent);
  const step = Math.round(Math.min(W, H) * 0.024);
  dots.style.backgroundSize = `${step}px ${step}px`;
}

// ── marka satırı ──

export function brandRow(spec, { x, y, size }, parent = document.body) {
  const row = el('div', 'marka', { left: px(x), top: px(y), fontSize: px(size), gap: px(size * 0.5) }, parent);
  const mark = svg(`<svg viewBox="15.4 10.9 33.2 42.7">${spec.mark}</svg>`, size * 1.05, size * 1.35, row);
  mark.style.flex = 'none';
  const name = el('span', '', {}, row);
  name.innerHTML = 'Codeyzer <b>Pass</b>';
  return row;
}
