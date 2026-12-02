import { DICTIONARIES } from './passwordWords';

/**
 * Parolanın kaç denemede bulunacağının tahmini (log2). zxcvbn'in modelinin küçük bir kendi gerçeklemesi (kütüphane
 * eklenmedi: zxcvbn sözlükleriyle ~800 KB, eklentiye ve mobil pakete girerdi). Parola, saldırganın denediği parçalara
 * bölünür; her parçanın deneme sayısı:
 * - sözlük sözcüğü ve çok kullanılan parola: sözcüğün sırası; büyük harf, harf yerine rakam (p4ss) ve ters yazım
 *   çeşitleri çarpan olarak eklenir;
 * - sıra (abc, 123, 987) ve klavye dizisi (qwerty, asdf, 1qaz): başlangıç ve uzunluk;
 * - tekrar (aaaa, abcabc, Parola1!Parola1!): tekrarlanan parçanın tahmini çarpı tekrar sayısı;
 * - yıl ve tarih (1905, 01.01.1990, 29101923): bugünkü yıla uzaklık;
 * - geri kalan (kaba kuvvet): parçadaki karakter türlerinin büyüklüğü üssü uzunluk.
 * Parçaların en olası dizilişi seçilir (dinamik programlama): deneme sayısı l! × Π(parçalar) + 10000^(l-1), l parça
 * sayısı (az parçalı dizilişler önce denenir). Rastgele parolada kalıp yoktur, tahmin kaba kuvvettir: 20 karakterlik
 * üretilmiş parola ~130 bit. Sözlük küçük olduğundan bilinmeyen sözcük rastgele harf sayılır (tahmin iyimser kalır).
 */
export function estimateGuessesLog2(password: string): number {
  const chars = Array.from(password).slice(0, MAX_ANALYZED);
  if (chars.length === 0) return 0;
  const tail = Array.from(password).length - chars.length;
  // Sınırın ötesi: kaba kuvvet (pratikte çok uzun parola zaten güçlüdür; tekrar eden uzun dizinin ilk kısmı yeter)
  return mostGuessable(chars, new Map()) + (tail > 0 && distinct(chars) > 4 ? tail * Math.log2(10) : 0);
}

const MAX_ANALYZED = 100;
const LOG2_D = Math.log2(10000);
const MIN_SINGLE = Math.log2(11);
const MIN_MULTI = Math.log2(51);
const MIN_WORD = 3;
const REFERENCE_YEAR = new Date().getFullYear();
const MIN_YEAR_SPACE = 20;

interface Match {
  i: number;
  j: number;
  /** log2(deneme sayısı) */
  guesses: number;
  bruteforce?: boolean;
}

const FOLD: Record<string, string> = { ı: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' };

/** Küçük harf, Türkçe harfler katlanmış; karakter sayısı değişmez (İ → i). */
function foldChar(char: string): string {
  const lower = char.toLocaleLowerCase('tr');
  const single = Array.from(lower).length === 1 ? lower : char.toLowerCase();
  return FOLD[single] ?? (Array.from(single).length === 1 ? single : char);
}

const isUpper = (char: string) => char !== char.toLocaleLowerCase('tr') && char === char.toLocaleUpperCase('tr');
const isLower = (char: string) => char !== char.toLocaleUpperCase('tr') && char === char.toLocaleLowerCase('tr');
const distinct = (chars: string[]) => new Set(chars).size;

let dictionary: Map<string, number> | undefined;
let longestWord = 0;

/** Sözcük → sırası (birden çok listedeyse en küçüğü). */
function words(): Map<string, number> {
  if (dictionary) return dictionary;
  dictionary = new Map();
  for (const list of DICTIONARIES) {
    list.forEach((word, index) => {
      const rank = index + 1;
      if (word.length < MIN_WORD) return;
      longestWord = Math.max(longestWord, word.length);
      if (((dictionary as Map<string, number>).get(word) ?? Infinity) > rank) (dictionary as Map<string, number>).set(word, rank);
    });
  }
  return dictionary;
}

/** Harf yerine yazılanlar: ikinci seçenek ayrı bir okuma olarak denenir (1 → i ya da l). */
const LEET: Record<string, [string, string?]> = {
  '4': ['a'],
  '@': ['a'],
  '8': ['b'],
  '(': ['c'],
  '3': ['e'],
  '6': ['g'],
  '9': ['g'],
  '1': ['i', 'l'],
  '!': ['i', 'l'],
  '|': ['i', 'l'],
  '0': ['o'],
  '5': ['s'],
  $: ['s'],
  '7': ['t'],
  '+': ['t'],
  '2': ['z'],
};

function log2Binomial(n: number, k: number): number {
  let result = 0;
  for (let i = 1; i <= k; i++) result += Math.log2(n - k + i) - Math.log2(i);
  return result;
}

/** log2(Σ_{i=1}^{min(a,b)} C(a+b, i)); a ya da b sıfırsa 1 (iki seçenek). */
function log2Variations(a: number, b: number): number {
  if (a === 0 || b === 0) return 1;
  let sum = 0;
  for (let i = 1; i <= Math.min(a, b); i++) sum += 2 ** log2Binomial(a + b, i);
  return Math.log2(sum);
}

/** Büyük harf çeşitleri: hepsi küçük 1; yalnız ilk, yalnız son ya da hepsi büyük 2; karışık daha çok. */
function upperVariations(classes: number[]): number {
  const upper = classes.filter((bit) => bit === UPPER).length;
  const lower = classes.filter((bit) => bit === LOWER).length;
  if (upper === 0) return 0;
  if (lower === 0 || (upper === 1 && (classes[0] === UPPER || classes[classes.length - 1] === UPPER))) return 1;
  return log2Variations(upper, lower);
}

function dictionaryMatches(folded: string[], classes: number[]): Match[] {
  const dict = words();
  const matches: Match[] = [];
  const leetReadings = [0, 1]
    .map((option) => folded.map((char) => LEET[char]?.[option] ?? LEET[char]?.[0] ?? char))
    .filter((reading, index, all) => reading.some((char, at) => char !== folded[at]) && (index === 0 || reading.join('') !== all[0].join('')));
  const n = folded.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + MIN_WORD - 1; j < Math.min(n, i + longestWord); j++) {
      const plain = folded.slice(i, j + 1);
      const caps = upperVariations(classes.slice(i, j + 1));
      const word = plain.join('');
      const rank = dict.get(word);
      if (rank !== undefined) matches.push({ i, j, guesses: Math.log2(rank) + caps });
      const reversed = dict.get([...plain].reverse().join(''));
      if (reversed !== undefined && word.length > MIN_WORD) matches.push({ i, j, guesses: Math.log2(reversed) + caps + 1 });
      for (const reading of leetReadings) {
        const leet = reading.slice(i, j + 1);
        const leetRank = dict.get(leet.join(''));
        if (leetRank === undefined || leet.every((char, at) => char === plain[at])) continue;
        matches.push({ i, j, guesses: Math.log2(leetRank) + caps + leetVariations(plain, leet) });
      }
    }
  }
  return matches;
}

/** Harf yerine yazılan her karakter için: kaçı yerine yazılmış, kaçı harfin kendisi. */
function leetVariations(plain: string[], leet: string[]): number {
  const pairs = new Map<string, string>();
  plain.forEach((char, at) => {
    if (char !== leet[at]) pairs.set(char, leet[at]);
  });
  let total = 0;
  for (const [sub, letter] of pairs) {
    const subbed = plain.filter((char) => char === sub).length;
    const unsubbed = plain.filter((char) => char === letter).length;
    total += log2Variations(subbed, unsubbed);
  }
  return total;
}

/** abc, 123, 9876, acegi: aynı adımla (en çok 5) ilerleyen harfler ya da rakamlar. */
function sequenceMatches(chars: string[]): Match[] {
  const matches: Match[] = [];
  const codes = chars.map((char) => char.codePointAt(0) ?? 0);
  const kind = (char: string) => (/[a-z]/.test(char) ? 'lower' : /[A-Z]/.test(char) ? 'upper' : /[0-9]/.test(char) ? 'digit' : undefined);
  let i = 0;
  while (i < chars.length - 1) {
    const delta = codes[i + 1] - codes[i];
    let j = i + 1;
    const type = kind(chars[i]);
    if (type && kind(chars[j]) === type && delta !== 0 && Math.abs(delta) <= 5) {
      while (j + 1 < chars.length && codes[j + 1] - codes[j] === delta && kind(chars[j + 1]) === type) j++;
      if (j - i >= 2 || Math.abs(delta) === 1) {
        const first = chars[i];
        const base = 'aAzZ019'.includes(first) ? 4 : type === 'digit' ? 10 : 26;
        matches.push({ i, j, guesses: Math.log2(base * (j - i + 1) * (delta > 0 ? 1 : 2)) });
      }
      i = j;
    } else {
      i++;
    }
  }
  return matches;
}

/** Klavye satırları ve sütunları (ABD ve Türkçe Q klavyesi, katlanmış harflerle). */
const KEYBOARD_ROWS = [
  '`1234567890-=',
  '~!@#$%^&*()_+',
  'qwertyuiop[]\\',
  "asdfghjkl;'",
  'zxcvbnm,./',
  'qwertyuiopgu',
  'asdfghjklsi,',
  'zxcvbnmoc.',
  '1qaz',
  '2wsx',
  '3edc',
  '4rfv',
  '5tgb',
  '6yhn',
  '7ujm',
  '8ik,',
  '9ol.',
  '0p;/',
  'zaq1',
  'xsw2',
  'cde3',
  'vfr4',
];
/** Başlangıç tuşu sayısı × ortalama komşu sayısı (zxcvbn: 94 × 4.6). */
const LOG2_KEYBOARD_STEP = Math.log2(94 * 4.6);

function keyboardMatches(folded: string[]): Match[] {
  const matches: Match[] = [];
  const n = folded.length;
  for (const row of KEYBOARD_ROWS) {
    let i = 0;
    while (i < n - 1) {
      const start = row.indexOf(folded[i]);
      const next = row.indexOf(folded[i + 1]);
      const step = next - start;
      if (start < 0 || next < 0 || Math.abs(step) !== 1) {
        i++;
        continue;
      }
      let j = i + 1;
      while (j + 1 < n && row.indexOf(folded[j + 1]) - row.indexOf(folded[j]) === step && row.indexOf(folded[j + 1]) >= 0) j++;
      if (j - i >= 2) matches.push({ i, j, guesses: LOG2_KEYBOARD_STEP + Math.log2(j - i) });
      i = j;
    }
  }
  return matches;
}

/** aaaa, abcabc, Parola1!Parola1!: tekrarlanan parçanın tahmini çarpı tekrar sayısı. */
function repeatMatches(chars: string[], memo: Map<string, number>): Match[] {
  const matches: Match[] = [];
  const n = chars.length;
  for (let i = 0; i < n - 1; i++) {
    for (let size = 1; size <= Math.floor((n - i) / 2); size++) {
      let count = 1;
      while (i + (count + 1) * size <= n && same(chars, i, i + count * size, size)) count++;
      if (count < 2) continue;
      // Yalnız en uzun tekrar: önceki konumdan başlayan aynı tekrarın devamı sayılmaz
      if (i >= size && same(chars, i - size, i, size)) continue;
      const unit = chars.slice(i, i + size);
      matches.push({ i, j: i + count * size - 1, guesses: mostGuessable(unit, memo) + Math.log2(count) });
    }
  }
  return matches;
}

function same(chars: string[], a: number, b: number, size: number): boolean {
  for (let k = 0; k < size; k++) if (chars[a + k] !== chars[b + k]) return false;
  return true;
}

const yearSpace = (year: number) => Math.log2(Math.max(Math.abs(year - REFERENCE_YEAR), MIN_YEAR_SPACE));

function asYear(digits: string): number | undefined {
  const value = Number(digits);
  if (digits.length === 4) return value >= 1900 && value <= 2099 ? value : undefined;
  if (digits.length === 2) return value > 50 ? 1900 + value : 2000 + value;
  return undefined;
}

const isDayMonth = (a: number, b: number) => (a >= 1 && a <= 31 && b >= 1 && b <= 12) || (b >= 1 && b <= 31 && a >= 1 && a <= 12);

/** Yıl (1905), tarih (01.01.1990, 15/07/2016, 29101923, 291023). */
function dateMatches(chars: string[]): Match[] {
  const matches: Match[] = [];
  const n = chars.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 3; j < Math.min(n, i + 10); j++) {
      const token = chars.slice(i, j + 1).join('');
      if (/^\d{4}$/.test(token)) {
        const year = asYear(token);
        if (year !== undefined) matches.push({ i, j, guesses: yearSpace(year) });
      }
      const separated = /^(\d{1,4})([\s/\\_.-])(\d{1,2})\2(\d{1,4})$/.exec(token);
      if (separated) {
        const [, a, , b, c] = separated;
        const year = dateYear(a, b, c);
        if (year !== undefined) matches.push({ i, j, guesses: Math.log2(365 * 4) + yearSpace(year) });
        continue;
      }
      if (/^\d{4,8}$/.test(token)) {
        const year = undividedDateYear(token);
        if (year !== undefined) matches.push({ i, j, guesses: Math.log2(365) + yearSpace(year) });
      }
    }
  }
  return matches;
}

/** Gün-ay-yıl ya da yıl-ay-gün; tarih değilse undefined. */
function dateYear(a: string, b: string, c: string): number | undefined {
  const last = (c.length === 2 || c.length === 4) && a.length <= 2 ? asYear(c) : undefined;
  if (last !== undefined && isDayMonth(Number(a), Number(b))) return last;
  const first = a.length === 4 && c.length <= 2 ? asYear(a) : undefined;
  if (first !== undefined && isDayMonth(Number(b), Number(c))) return first;
  return undefined;
}

function undividedDateYear(token: string): number | undefined {
  for (let k = 1; k < token.length - 1; k++) {
    for (let m = k + 1; m < token.length; m++) {
      const year = dateYear(token.slice(0, k), token.slice(k, m), token.slice(m));
      if (year !== undefined) return year;
    }
  }
  return undefined;
}

/** Karakter türleri (bit) ve büyüklükleri: rakam, küçük harf, büyük harf, ASCII işaret ve boşluk, diğerleri. */
const LOWER = 2;
const UPPER = 4;
const CLASS_SIZES: ReadonlyArray<[number, number]> = [
  [1, 10],
  [LOWER, 26],
  [UPPER, 26],
  [8, 33],
  [16, 100],
];

function charClass(char: string): number {
  if (/[0-9]/.test(char)) return 1;
  if (isLower(char)) return LOWER;
  if (isUpper(char)) return UPPER;
  if (/^[\x20-\x7e]$/.test(char)) return 8;
  return 16;
}

/** Kaba kuvvet: parçadaki karakter türlerinin büyüklüğü üssü uzunluk. */
function bruteforce(i: number, j: number, classes: number): Match {
  const size = CLASS_SIZES.reduce((sum, [bit, count]) => sum + (classes & bit ? count : 0), 0);
  const length = j - i + 1;
  return { i, j, guesses: Math.max(length * Math.log2(size), length === 1 ? MIN_SINGLE : MIN_MULTI), bruteforce: true };
}

const log2Factorial = (l: number) => {
  let result = 0;
  for (let k = 2; k <= l; k++) result += Math.log2(k);
  return result;
};

/** log2(2^a + 2^b) */
const log2Sum = (a: number, b: number) => Math.max(a, b) + Math.log2(1 + 2 ** -Math.abs(a - b));

/** Parçaların en olası dizilişinin deneme sayısı (log2); zxcvbn'in most_guessable_match_sequence'ı. */
function mostGuessable(chars: string[], memo: Map<string, number>): number {
  const key = chars.join('');
  const cached = memo.get(key);
  if (cached !== undefined) return cached;
  const n = chars.length;
  const folded = chars.map(foldChar);
  const classes = chars.map(charClass);
  const found = [...dictionaryMatches(folded, classes), ...sequenceMatches(chars), ...keyboardMatches(folded), ...dateMatches(chars)];
  // Tekrar araması kendini çağırır: sonsuz döngü olmasın diye önce yer tutucu
  memo.set(key, n * Math.log2(95));
  found.push(...repeatMatches(chars, memo));
  const byEnd: Match[][] = Array.from({ length: n }, () => []);
  for (const match of found) {
    // Parolanın tamamı değilse her parça en az birkaç deneme sayılır (tek karakterlik ve kısa parçalar)
    const floor = match.j - match.i + 1 === n ? 0 : match.j === match.i ? MIN_SINGLE : MIN_MULTI;
    byEnd[match.j].push({ ...match, guesses: Math.max(match.guesses, floor) });
  }

  // best[k]: k'de biten dizilişler, parça sayısına göre: { pi: log2 Π, g: log2 toplam, last }
  const best: Array<Map<number, { pi: number; g: number; last: Match }>> = Array.from({ length: n }, () => new Map());
  const update = (match: Match, l: number, previousPi: number) => {
    const pi = previousPi + match.guesses;
    let g = log2Factorial(l) + pi;
    if (l > 1) g = log2Sum(g, (l - 1) * LOG2_D);
    const slot = best[match.j];
    for (const [other, entry] of slot) if (other <= l && entry.g <= g) return;
    slot.set(l, { pi, g, last: match });
  };
  for (let k = 0; k < n; k++) {
    for (const match of byEnd[k]) {
      if (match.i === 0) update(match, 1, 0);
      else for (const [l, entry] of best[match.i - 1]) update(match, l + 1, entry.pi);
    }
    let mask = 0;
    for (let i = k; i >= 0; i--) {
      mask |= classes[i];
      const match = bruteforce(i, k, mask);
      if (i === 0) update(match, 1, 0);
      // İki kaba kuvvet parçası art arda gelmez: tek parça daha olasıdır
      else for (const [l, entry] of best[i - 1]) if (!entry.last.bruteforce) update(match, l + 1, entry.pi);
    }
  }
  let result = Infinity;
  for (const entry of best[n - 1].values()) result = Math.min(result, entry.g);
  memo.set(key, result);
  return result;
}
