// Başlıkların satırlara kırılması: Codeyzer Screen'in promokit/text.py'sindeki kurallar (wrap, balanced_wrap). Ölçü işlevi
// dışarıdan verilir: pazarlama karesinin sayfasında tarayıcının gerçek yazı tipiyle (aynı stilde bir span'ın genişliği),
// testlerde düz bir sayımla. Bu dosya tarayıcıda da çalışır (kare sayfası /kod/metin.mjs olarak yükler): Node'a özgü bir
// şey içermez.
//
// Vurgu `**…**` ile yazılır (sitenin başlıklarındaki gibi); işaretler ölçüye girmez, satırlara bölünse de doğru kapanır
// (richLines).

/** Bağımsız ifadeleri ayırır: satır sığmazsa ÖNCE buradan kırılır, satır sonunda ayraç düşer. */
export const PHRASE_SEP = ' · ';
/** Tek başına ayraç satır başlatmaz: önceki kelimeye yapışır. */
export const GLUED = new Set(['/', '·', '—', '–', '|']);

/** Ölçülecek metin: vurgu işaretleri yazıya girmez. */
export const plain = (text) => text.replaceAll('**', '');

/** Kelimeler; tek başına ayraç önceki kelimeye yapışır. */
function words(paragraph) {
  const out = [];
  for (const word of paragraph.split(' ')) {
    if (GLUED.has(plain(word)) && out.length) out[out.length - 1] += ` ${word}`;
    else out.push(word);
  }
  return out;
}

function greedyWords(list, fits) {
  const out = [];
  let current = '';
  for (const word of list) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && !fits(candidate)) {
      out.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  out.push(current);
  return out;
}

/** n'den k elemanlı artan diziler (kırılma yerleri). */
function* combinations(n, k, start = 1, prefix = []) {
  if (prefix.length === k) {
    yield prefix;
    return;
  }
  for (let i = start; i <= n - (k - prefix.length); i++) yield* combinations(n, k, i + 1, [...prefix, i]);
}

/** Satır sonunda ifade ayracı düşer ("Hesap yok ·" → "Hesap yok"). */
const dropTrailingSep = (line) => line.replace(/ ·(\*\*)?$/, '$1');

/**
 * Kelimeler satırlara: açgözlü kırılımla AYNI satır sayısı, ama dengeli: satırların en geniş satırdan farklarının kareleri
 * toplamı en küçük olan bölünüş (eşitse daha dar olanı). Açgözlü kırılım tek kelimeyi alta bırakıyordu ("Parolaların sadece
 * senin" / "cihazlarında.", "… security" / "code"); promokit'in ölçütü (yalnız en geniş satır) üç satırda tek kelimeyi üste
 * bırakabiliyordu ("Your" / "passwords, only" / "on your devices.").
 */
function balancedWords(list, measure, maxWidth, lineCount) {
  const greedy = greedyWords(list, (line) => measure(plain(line)) <= maxWidth);
  const count = Math.min(lineCount ?? greedy.length, list.length);
  if (count < 2) return greedy;
  let best = null;
  for (const cuts of combinations(list.length, count - 1)) {
    const bounds = [0, ...cuts, list.length];
    const parts = bounds.slice(1).map((end, i) => dropTrailingSep(list.slice(bounds[i], end).join(' ')));
    const widths = parts.map((part) => measure(plain(part)));
    const widest = Math.max(...widths);
    if (widest > maxWidth) continue;
    const ragged = widths.reduce((sum, width) => sum + (widest - width) ** 2, 0);
    if (!best || ragged < best.ragged || (ragged === best.ragged && widest < best.widest)) best = { ragged, widest, parts };
  }
  return best ? best.parts : greedy;
}

/**
 * Satırlara böler: `\n` kesin kırılır; sığmayan paragraf önce " · " ifade sınırlarından, ifade yine sığmazsa kelime kelime
 * (dengeli) kırılır. Kelime kelime kırmak "… Ana parola" / "yok" gibi kopuk satırlar bırakıyordu. measure(metin) → genişlik.
 */
export function wrap(text, measure, maxWidth) {
  const fits = (line) => measure(plain(line)) <= maxWidth;
  const lines = [];
  for (const paragraph of text.split('\n')) {
    if (maxWidth == null || fits(paragraph)) {
      lines.push(paragraph);
      continue;
    }
    let current = '';
    for (const segment of paragraph.split(PHRASE_SEP)) {
      const candidate = current ? current + PHRASE_SEP + segment : segment;
      if (current && !fits(candidate)) {
        lines.push(...balancedWords(words(current), measure, maxWidth));
        current = segment;
      } else {
        current = candidate;
      }
    }
    lines.push(...balancedWords(words(current), measure, maxWidth));
  }
  return lines;
}

/**
 * Başlık: wrap'le aynı satır sayısında, bütün paragraf dengeli kırılır (promokit balanced_wrap); elle `\n` varsa wrap'in
 * kırdığı gibi kalır.
 */
export function balancedWrap(text, measure, maxWidth) {
  const greedy = wrap(text, measure, maxWidth);
  if (maxWidth == null || text.includes('\n') || greedy.length < 2) return greedy;
  return balancedWords(words(text), measure, maxWidth, greedy.length);
}

/**
 * Satırlar → parçalar: [[{ text, em }]]. Vurgu bir satırda açılıp sonrakinde kapanabilir (satıra bölünen vurgu her satırda
 * kendi parçasıyla çizilir).
 */
export function richLines(lines) {
  let em = false;
  return lines.map((line) => {
    const parts = [];
    line.split('**').forEach((piece, index) => {
      if (index > 0) em = !em;
      if (piece) parts.push({ text: piece, em });
    });
    return parts;
  });
}
