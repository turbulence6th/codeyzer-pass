// Tanıtım videosunun kare sayfası (tarayıcıda). ?plan= ile gelen JSON (scripts/gorsel/video.mjs yazar): sahneler, her
// cihazın ekran durumları (uygulamanın çekilmiş görüntüleri), dokunmalar, vurgular, başlıklar. Bütün öğeler bir kez kurulur;
// window.__ciz(t) yalnız saydamlık ve dönüşüm yazar: kare yalnız t'ye bağlıdır (aynı t, aynı kare; sırayla ya da atlayarak
// çizmek aynı sonucu verir). Zaman tutan hiçbir şey yok (setTimeout, requestAnimationFrame, CSS geçişi).
// ?kapak=1: YouTube küçük resmi (1280×720, yazısız): Play bu resmi uygulama sayfasının başlığının arka planı yapar.
// Dikey plan (Shorts, 1080×1920): aynı sahneler dikey düzenle; içerik Shorts'un düğmelerinin ve başlığının örttüğü
// alttan (SHORTS_BOTTOM) ve sağdan uzak durur; son sahnede marka bloğu (işaret, ad, adres) boş alanda belirir.
import { geometry } from '/kod/cihazlar.mjs';
import { captionBlock, drawCaption, drawDevice, el, fontsReady, ground, place, px, svg } from './ortak.mjs';

const params = new URLSearchParams(location.search);
const plan = await (await fetch(params.get('plan'))).json();
const cover = params.get('kapak') === '1';
document.documentElement.lang = 'en';

const clamp01 = (u) => Math.min(1, Math.max(0, u));
/** Yumuşak başlayıp yumuşak biten geçiş. */
const ease = (u) => {
  const v = clamp01(u);
  return v * v * (3 - 2 * v);
};
/** Hızlı başlayıp yavaşlayan geçiş (beliren öğeler). */
const easeOut = (u) => 1 - (1 - clamp01(u)) ** 3;

const PHONE = 'android-telefon';
const CAPTION = plan.captionStyle;
const CAPTION_TOP = plan.captionStyle.top;
/** Shorts'ta karenin altında başlık, kanal adı ve müzik satırı durur: içerik bu kadar yukarıda biter. */
const SHORTS_BOTTOM = 380;
/** Shorts'un sağdaki düğme sütunu (beğen, yorum, paylaş): telefonun sağ kenarı bundan içeride. */
const SHORTS_RIGHT = 90;
/** Ekran durumları arasındaki yumuşak geçiş (sn); `cut: true` durum anında değişir (geri sayım). */
const STATE_FADE = 0.28;
/** Videonun sonundaki kararma (sn). */
const END_FADE = 0.8;

// ── çizim parçaları ──

/** MacBook: kapak (ince metal kenar, siyah çerçeve, kamera), menteşe, gövde ve başparmak oyuğu, altında gölge. */
function drawLaptop(screen, parent) {
  const w = screen.width;
  const b = w * 0.026;
  const top = b * 1.25;
  const lid = { x: screen.x - b, y: screen.y - top, width: w + 2 * b, height: screen.height + top + b };
  const r = w * 0.022;
  const low = w * 0.008;
  const baseW = lid.width * 1.115;
  const baseH = w * 0.024;
  const hinge = { x: lid.x + lid.width * 0.04, y: lid.y + lid.height, width: lid.width * 0.92, height: w * 0.006 };
  const base = { x: lid.x + lid.width / 2 - baseW / 2, y: hinge.y + hinge.height * 0.3, width: baseW, height: baseH };
  place(el('div', 'golge', {}, parent), { x: base.x - baseW * 0.02, y: base.y - baseH * 0.6, width: baseW * 1.04, height: baseH * 3.2 });
  const shell = place(el('div', 'kapak', { borderRadius: `${px(r)} ${px(r)} ${px(low)} ${px(low)}`, boxShadow: `0 ${w * 0.03}px ${w * 0.09}px rgb(0 0 0 / 0.5)` }, parent), lid);
  const rim = Math.max(1, w * 0.0022);
  place(el('div', 'yuz', { borderRadius: `${px(r - rim)} ${px(r - rim)} ${px(low - rim)} ${px(low - rim)}` }, shell), { x: rim, y: rim, width: lid.width - 2 * rim, height: lid.height - 2 * rim });
  el('div', 'parlama', {}, shell);
  const glass = place(el('div', 'ekran', { borderRadius: px(w * 0.005) }, shell), { x: b, y: top, width: w, height: screen.height });
  const cam = w * 0.0035;
  place(el('div', 'mac-kamera', {}, shell), { x: lid.width / 2 - cam, y: top / 2 - cam, width: 2 * cam, height: 2 * cam });
  place(el('div', 'mentese', { borderRadius: `0 0 ${px(w * 0.004)} ${px(w * 0.004)}` }, parent), hinge);
  place(el('div', 'taban', { borderRadius: `${px(w * 0.003)} ${px(w * 0.003)} ${px(baseH * 0.9)} ${px(baseH * 0.9)} / ${px(w * 0.003)} ${px(w * 0.003)} ${px(baseH * 0.7)} ${px(baseH * 0.7)}` }, parent), base);
  place(el('div', 'oyuk', { borderRadius: `0 0 ${px(baseH * 0.35)} ${px(baseH * 0.35)}` }, parent), { x: base.x + baseW / 2 - baseW * 0.065, y: base.y, width: baseW * 0.13, height: baseH * 0.36 });
  return glass;
}

/** MacBook'un ekranı verilen genişlikte: toplam kutusu (gövde dahil) ve ekranın kutuya göre yeri. */
function laptopBox(width, aspect) {
  const height = width / aspect;
  const b = width * 0.026;
  const lidW = width + 2 * b;
  const baseW = lidW * 1.115;
  return { width: baseW, height: height + b * 1.25 + b + width * 0.0018 + width * 0.024, screen: { dx: (baseW - lidW) / 2 + b, dy: b * 1.25, width, height } };
}

/** Telefonun ekranı verilen yükseklikte: gövdenin kutusu ve ekranın ona göre yeri (cihazlar.mjs geometry). */
function phoneBox(height, aspect) {
  const width = height * aspect;
  const g = geometry(PHONE, width, height);
  return { width: g.right - g.left, height: g.bottom - g.top, screen: { dx: -g.left, dy: -g.top, width, height } };
}

function drawPhone(at, box, parent) {
  const screen = { x: at.x + box.screen.dx, y: at.y + box.screen.dy, width: box.screen.width, height: box.screen.height };
  const body = { x: at.x, y: at.y, width: box.width, height: box.height };
  return { glass: drawDevice({ model: PHONE, screen, body }, null, parent).glass, screen };
}

/** Ekranın durum katmanları: ilki hep görünür, sonrakiler zamanı gelince üstünde belirir. */
function layers(glass, states) {
  return states.map((state, index) => {
    const img = el('img', 'katman', { opacity: index === 0 ? '1' : '0' }, glass);
    img.src = state.src;
    return { ...state, img };
  });
}

/** Yumuşak ışık: kutunun ortasında, kutudan sx, sy kat büyük elips. */
function light(box, sx, sy, parent) {
  const width = box.width * sx;
  const height = box.height * sy;
  return place(el('div', 'isik', {}, parent), { x: box.x + box.width / 2 - width / 2, y: box.y + box.height / 2 - height / 2, width, height });
}

function tileMark(size, parent) {
  return svg(`<svg viewBox="0 0 64 64">${plan.tile}</svg>`, size, size, parent);
}

// ── sahneler ──

const W = cover ? 1280 : plan.width;
const H = cover ? 720 : plan.height;
Object.assign(document.body.style, { width: px(W), height: px(H) });
await fontsReady(plan.scenes.map((scene) => [scene.caption?.title, scene.caption?.sub, scene.card?.tagline, scene.card?.facts, scene.card?.platforms, scene.brand?.url].filter(Boolean).join(' ')).join(' ') + ' Codeyzer Pass');

/** Bütün sahnelerin başlık bandı aynı: cihazlar sahneden sahneye zıplamaz (pazarlama karesindeki kural). */
const blocks = plan.scenes.map((scene) => (scene.caption ? captionBlock(scene.caption, CAPTION) : null));
const band = Math.max(...blocks.filter(Boolean).map((block) => block.height));
const REGION = plan.vertical ? { top: CAPTION_TOP + band + 40, bottom: H - SHORTS_BOTTOM } : { top: CAPTION_TOP + band + 46, bottom: H - 46 };

/** Marka bloğu (Shorts'un son sahnesi): işaret, "Codeyzer Pass", adres; kutunun içinde sola yaslı, dikeyde ortada. */
function drawBrand(spec, box, parent) {
  const block = place(el('div', 'marka', {}, parent), box);
  const mark = el('div', '', { marginBottom: px(26) }, block);
  tileMark(104, mark);
  const name = el('div', 'ad', { fontSize: px(64), lineHeight: '1.05' }, block);
  name.innerHTML = 'Codeyzer <b>Pass</b>';
  const url = el('div', 'adres', { fontSize: px(30), marginTop: px(26), padding: `${px(12)} ${px(28)}` }, block);
  url.textContent = spec.url;
  return [mark, name, url];
}

function buildScene(scene, index) {
  const root = el('div', 'sahne', { opacity: '0', display: 'none' });
  const camera = el('div', 'oynak', {}, root);
  const parts = { root, camera, states: {}, taps: [], marks: [], caption: null, card: [], brand: [] };
  const screens = {};
  const region = { x: 0, y: REGION.top, width: W, height: REGION.bottom - REGION.top };

  if (scene.layout === 'ikili' && plan.vertical) {
    // Dikey: MacBook üstte, telefon önünde sağ altta Mac'in ekranının boş sağ alt köşesine biner (yeni gelen satır solda
    // kalır); telefonun solunda, Mac'in altında marka bloğunun yeri
    const mac = laptopBox(850, scene.devices.mac.aspect);
    const macAt = { x: (W - mac.width) / 2, y: region.y };
    const macScreen = { x: macAt.x + mac.screen.dx, y: macAt.y + mac.screen.dy, width: mac.screen.width, height: mac.screen.height };
    const phoneTop = macScreen.y + macScreen.height * 0.58;
    const phone = phoneBox(1, scene.devices.phone.aspect);
    const scale = (REGION.bottom - phoneTop) / phone.height;
    const sized = phoneBox(scale, scene.devices.phone.aspect);
    const phoneAt = { x: W - SHORTS_RIGHT - sized.width, y: phoneTop };
    light({ x: macAt.x, y: macAt.y, width: mac.width, height: REGION.bottom - macAt.y }, 1.3, 1.25, camera);
    parts.states.mac = layers(drawLaptop(macScreen, camera), scene.devices.mac.states);
    screens.mac = macScreen;
    const drawn = drawPhone(phoneAt, sized, camera);
    parts.states.phone = layers(drawn.glass, scene.devices.phone.states);
    screens.phone = drawn.screen;
    if (scene.brand) {
      const left = macAt.x + 30;
      const top = macAt.y + mac.height + 20;
      parts.brand = drawBrand(scene.brand, { x: left, y: top, width: phoneAt.x - 30 - left, height: REGION.bottom - top }, camera);
    }
    parts.origin = `${W / 2}px ${(region.y + REGION.bottom) / 2}px`;
  } else if (scene.layout === 'ikili') {
    const mac = laptopBox(980, scene.devices.mac.aspect);
    const phone = phoneBox(680, scene.devices.phone.aspect);
    const gap = 56;
    const x0 = (W - (mac.width + gap + phone.width)) / 2;
    const y0 = region.y + (region.height - mac.height) / 2;
    const bottom = y0 + mac.height;
    light({ x: x0, y: y0, width: mac.width + gap + phone.width, height: mac.height }, 1.5, 1.7, camera);
    const macScreen = { x: x0 + mac.screen.dx, y: y0 + mac.screen.dy, width: mac.screen.width, height: mac.screen.height };
    parts.states.mac = layers(drawLaptop(macScreen, camera), scene.devices.mac.states);
    screens.mac = macScreen;
    const drawn = drawPhone({ x: x0 + mac.width + gap, y: bottom - phone.height }, phone, camera);
    parts.states.phone = layers(drawn.glass, scene.devices.phone.states);
    screens.phone = drawn.screen;
    parts.origin = `${W / 2}px ${y0 + mac.height / 2}px`;
  } else if (scene.layout === 'telefon') {
    // Dikeyde telefon iri: ekranı bölgeden uzun, alt kenarı karenin dışına taşar (orayı Shorts'un yazıları örtüyor;
    // uygulamanın düğmeleri ekranın ortasında kalır)
    const phone = phoneBox(plan.vertical ? H - REGION.top - 120 : region.height - 20, scene.devices.phone.aspect);
    const at = { x: (W - phone.width) / 2, y: plan.vertical ? region.y + 10 : region.y + (region.height - phone.height) / 2 };
    light({ x: at.x, y: at.y, width: phone.width, height: phone.height }, 4, 1.5, camera);
    const drawn = drawPhone(at, phone, camera);
    parts.states.phone = layers(drawn.glass, scene.devices.phone.states);
    screens.phone = drawn.screen;
    parts.origin = `${W / 2}px ${at.y + phone.height / 2}px`;
  } else if (scene.layout === 'kapanis') {
    light({ x: 0, y: 0, width: W, height: H }, 1.1, 1.3, camera);
    const card = el('div', 'kart', { gap: px(0) }, camera);
    const tile = el('div', '', { marginBottom: px(40) }, card);
    tileMark(156, tile);
    const name = el('div', 'ad', { fontSize: px(96), lineHeight: '1.05' }, card);
    name.innerHTML = 'Codeyzer <b>Pass</b>';
    const tagline = el('div', 'slogan', { fontSize: px(46), marginTop: px(26) }, card);
    tagline.textContent = scene.card.tagline;
    const facts = el('div', 'gercekler', { fontSize: px(28), marginTop: px(22) }, card);
    facts.textContent = scene.card.facts;
    const platforms = el('div', 'platformlar', { fontSize: px(30), marginTop: px(40) }, card);
    platforms.textContent = scene.card.platforms;
    const url = el('div', 'adres', { fontSize: px(30), marginTop: px(30), padding: `${px(12)} ${px(30)}` }, card);
    url.textContent = scene.card.url;
    parts.card = [tile, name, tagline, facts, platforms, url];
    parts.origin = `${W / 2}px ${H / 2}px`;
  } else {
    throw new Error(`bilinmeyen sahne düzeni: ${scene.layout}`);
  }
  camera.style.transformOrigin = parts.origin;

  for (const tap of scene.taps ?? []) {
    const screen = screens[tap.device];
    const k = screen.width / scene.devices[tap.device].view.width;
    const size = Math.max(52, 70 * k);
    const node = place(el('div', 'halka', { opacity: '0' }, camera), {
      x: screen.x + tap.x * screen.width - size / 2,
      y: screen.y + tap.y * screen.height - size / 2,
      width: size,
      height: size,
    });
    parts.taps.push({ ...tap, node });
  }
  for (const mark of scene.marks ?? []) {
    const screen = screens[mark.device];
    const k = screen.width / scene.devices[mark.device].view.width;
    const pad = 5 * k;
    const node = place(el('div', 'cerceve', { opacity: '0', borderRadius: px(14 * k) }, camera), {
      x: screen.x + mark.x * screen.width - pad,
      y: screen.y + mark.y * screen.height - pad,
      width: mark.width * screen.width + 2 * pad,
      height: mark.height * screen.height + 2 * pad,
    });
    parts.marks.push({ ...mark, node });
  }
  if (blocks[index]) {
    const block = blocks[index];
    parts.caption = drawCaption(block, { x: (W - CAPTION.maxText) / 2, y: CAPTION_TOP + (band - block.height) / 2, width: CAPTION.maxText }, 'center', root);
  }
  return parts;
}

/** Bir sahnenin t anındaki hali; sahnenin dışındaysa gizli. */
function updateScene(scene, parts, index, t) {
  const T = plan.transition;
  const next = plan.scenes[index + 1];
  const local = t - scene.start;
  const visible = t >= scene.start && (!next || t < next.start + T);
  if (!visible) {
    parts.root.style.display = 'none';
    return;
  }
  const fadeIn = index === 0 ? 1 : ease(local / T);
  // Son sahne videonun son anlarında karanlığa söner (müzik ve ses de sönüyor; kart aniden kesilmesin)
  const fadeOut = next ? 1 - ease((t - next.start) / T) : 1 - ease((t - (plan.duration - END_FADE)) / END_FADE);
  parts.root.style.display = '';
  parts.root.style.opacity = String(Math.min(fadeIn, fadeOut));

  // Kamera: sahne boyunca hafif yaklaşma; sahneye girerken aşağıdan çok az yükselme
  const zoom = 1 + 0.035 * ease(local / scene.duration);
  const rise = (1 - easeOut(local / 0.8)) * (index === 0 ? 0 : 18);
  parts.camera.style.transform = `translateY(${rise}px) scale(${zoom})`;

  if (parts.caption) {
    const [title, sub] = parts.caption.children;
    // Shorts'un ilk karesi kancadır: ilk sahnenin başlığı baştan yerinde
    const delay = index === 0 ? (plan.vertical ? -1 : 0.25) : 0.12;
    const a = easeOut((local - delay) / 0.55);
    title.style.opacity = String(a);
    title.style.transform = `translateY(${(1 - a) * 22}px)`;
    if (sub) {
      const b = easeOut((local - delay - 0.2) / 0.55);
      sub.style.opacity = String(b);
      sub.style.transform = `translateY(${(1 - b) * 16}px)`;
    }
  }

  for (const device of Object.keys(parts.states)) {
    for (const [i, state] of parts.states[device].entries()) {
      if (i === 0) continue;
      const a = state.cut ? (local >= state.t ? 1 : 0) : ease((local - state.t) / STATE_FADE);
      state.img.style.opacity = String(a);
    }
  }

  // Dokunma: parmak yaklaşırken halka belirir, basınca küçülür, bırakınca dalga gibi genişleyip söner
  for (const tap of parts.taps) {
    const u = local - tap.t;
    let opacity = 0;
    let scale = 1;
    if (u >= -0.3 && u < 0) {
      const a = easeOut((u + 0.3) / 0.3);
      opacity = 0.95 * a;
      scale = 1.25 - 0.25 * a;
    } else if (u >= 0 && u < 0.14) {
      opacity = 0.95;
      scale = 1 - 0.18 * easeOut(u / 0.14);
    } else if (u >= 0.14 && u < 0.65) {
      const v = (u - 0.14) / 0.51;
      opacity = 0.95 * (1 - ease(v));
      scale = 0.82 + 0.7 * easeOut(v);
    }
    tap.node.style.opacity = String(opacity);
    tap.node.style.transform = `scale(${scale})`;
  }

  for (const mark of parts.marks) {
    const a = ease((local - mark.t) / 0.35) * (1 - ease((local - mark.until) / 0.4));
    mark.node.style.opacity = String(a);
    mark.node.style.transform = `scale(${1.05 - 0.05 * easeOut((local - mark.t) / 0.45)})`;
  }

  for (const [i, node] of parts.brand.entries()) {
    const a = easeOut((local - scene.brand.t - i * 0.12) / 0.55);
    node.style.opacity = String(a);
    node.style.transform = `translateY(${(1 - a) * 18}px)`;
  }

  for (const [i, node] of parts.card.entries()) {
    const a = easeOut((local - 0.15 - i * 0.13) / 0.6);
    node.style.opacity = String(a);
    node.style.transform = `translateY(${(1 - a) * 20}px)${i === 0 ? ` scale(${0.9 + 0.1 * a})` : ''}`;
  }
}

// ── kapak ──

/**
 * YouTube küçük resmi, yazısız (Codeyzer Screen'in kapak-play.py'si gibi): Play bu resmi büyütüp sağa yaslar, solunu
 * başlık, altını düğmeler için karartır. Cihazlar sağda ve dikeyde ortada; telefon kahraman (Play'deki uygulama Android'in),
 * Mac arkasında solda. Zemin koyu, cihazların arkasında petrol ışık.
 */
function drawCover() {
  el('div', 'kapak-zemin');
  const mac = laptopBox(600, plan.cover.mac.aspect);
  const phone = phoneBox(500, plan.cover.phone.aspect);
  const phoneAt = { x: W * 0.955 - phone.width, y: H * 0.5 - phone.height / 2 + 20 };
  const macAt = { x: phoneAt.x - mac.width + phone.width * 0.42, y: phoneAt.y + phone.height - mac.height - 6 };
  const macScreen = { x: macAt.x + mac.screen.dx, y: macAt.y + mac.screen.dy, width: mac.screen.width, height: mac.screen.height };
  layers(drawLaptop(macScreen, document.body), [{ src: plan.cover.mac.src }]);
  const drawn = drawPhone(phoneAt, phone, document.body);
  layers(drawn.glass, [{ src: plan.cover.phone.src }]);
}

// ── giriş ──

if (cover) {
  drawCover();
} else {
  ground(W, H);
  const built = plan.scenes.map((scene, index) => buildScene(scene, index));
  window.__ciz = (t) => {
    for (const [index, scene] of plan.scenes.entries()) updateScene(scene, built[index], index, t);
    return true;
  };
  window.__ciz(0);
}
await Promise.all([...document.images].map((img) => img.decode()));
if ([...document.images].some((img) => !img.naturalWidth)) throw new Error('görüntü yüklenmedi');
document.body.dataset.hazir = '1';
