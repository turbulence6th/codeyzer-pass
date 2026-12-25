// Codeyzer Pass'in işareti (src/ui/components/Logo.tsx; simge seçeneği C): koyu karo, açık kilit, büyüyerek parlayan
// şevronlar. Uygulama simgelerini (scripts/uygulama-simgeleri.mjs) ve mağaza görsellerini (scripts/gorsel/gorsel.mjs)
// üreten betikler aynı çizimi buradan alır, simgeler birbirinden kaymaz.

export const TILE = '#12151A';
export const GROUND = '#0E1013';

/** Kilidin kemeri: kapalı (işaretin kendisi) ve açık (menü çubuğu ve bildirim alanı, kasa açıkken; seçenek B). */
export const SHACKLE = '<path d="M24 28V20.5a8 8 0 0 1 16 0V28" fill="none" stroke="#ECEEF2" stroke-width="2.8" stroke-linecap="round"/>';
/**
 * Açık kemer (20 Aralık 2026, kullanıcının seçimi: "B kur deniyim"): kemer 4 birim kalkar, sağ bacağı gövdeye girmez
 * (ucu 20,4'te, gövdenin üst kenarı 26,6'da). Sol bacak gövdede kalır; gövde ve şevronlar değişmez.
 */
export const SHACKLE_OPEN = '<path d="M24 28V16.5a8 8 0 0 1 16 0V19" fill="none" stroke="#ECEEF2" stroke-width="2.8" stroke-linecap="round"/>';

/** Karosuz işaret (64'lük kare içinde): kilit ve şevronlar. */
export const MARK = `
  ${SHACKLE}
  <rect x="17" y="28" width="30" height="24" rx="5.5" fill="#1D2127" stroke="#ECEEF2" stroke-width="2.8"/>
  <path d="M24.2 37.5l2.5 2.5-2.5 2.5" fill="none" stroke="#2E6F6A" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M29.1 36.5l3.5 3.5-3.5 3.5" fill="none" stroke="#3DB7A8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M35 35.5l4.5 4.5-4.5 4.5" fill="none" stroke="#5EEAD4" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Karo ve işaret: x, y, kenar ve köşe yarıçapı (piksel). */
export const tile = ({ x = 0, y = 0, size, radius, frame = false }) => `
  <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${radius}" fill="${TILE}"${frame ? ` stroke="#2A2F37" stroke-width="${size / 64}"` : ''}/>
  <g transform="translate(${x} ${y}) scale(${size / 64})">${MARK}</g>`;

export const svg = (size, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`);

/** Kilidi açık işaret: yalnız kemer farklı (menü çubuğu ve bildirim alanı, kasa açıkken; MASAUSTU_UYGULAMASI.md 7.4). */
export const MARK_OPEN = MARK.replace(SHACKLE, SHACKLE_OPEN);

/**
 * Karodaki açık kemer (Windows'un bildirim alanı; 24 Aralık 2026, kullanıcının seçimi): 4 birim kalkan kemer karonun üst
 * kenarına değiyordu, karoda 2 birim kalkar (sağ bacağın ucu 21'de). Karosuz işaret (menü çubuğu, Linux) SHACKLE_OPEN'da kalır.
 */
export const SHACKLE_TILE_OPEN = '<path d="M24 28V18.5a8 8 0 0 1 16 0V21" fill="none" stroke="#ECEEF2" stroke-width="2.8" stroke-linecap="round"/>';
export const MARK_TILE_OPEN = MARK.replace(SHACKLE, SHACKLE_TILE_OPEN);
