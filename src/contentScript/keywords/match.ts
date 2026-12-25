import { BOUNDED_CATEGORIES, CATEGORIES, PHRASE_CATEGORIES, type FieldKeywords, type KeywordCategory } from './types';

/** Yalnız ASCII metin (alan adları, kimlikler, sınıflar çoğunlukla böyledir): Unicode adımları gerekmez. */
const ASCII = /^[\x00-\x7f]*$/;
const ASCII_CAMEL = /([a-z0-9])([A-Z])/g;
const ASCII_TOKEN = /[a-z0-9]+/g;
/** Küçük harften ya da rakamdan sonra gelen büyük harf yeni sözcüktür: "userPassword", "kullanıcıAdı", "имяПользователя". */
const CAMEL = /(?<=[\p{Ll}\p{N}])(?=\p{Lu})/gu;
/**
 * NFD'den sonra atılan işaretler: Latin, Yunan ve Kiril harflerinin aksanları (ş → s, é → e, й → и), Arapçanın hareke ve
 * hemze işaretleri (أ → ا), İbranicenin noktaları. Başka yazılarda işaret harfin parçasıdır, kalır: Japonca ses işareti
 * (コード kod, コート kort), Tay ve Hint yazılarının ünlüleri.
 */
const ACCENTS =
  /[\u0300-\u036f\u0483-\u0489\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed\u1ab0-\u1aff\u1dc0-\u1dff\ufe20-\ufe2f]/g;
/**
 * Sözcük: Latin harfleri ve rakamlar ya da başka bir yazının harfleri (işaretleriyle). Başka yazıya bitişik Latin sözcük
 * ayrıdır ("密码Password" → 密码, password): önceden o harfler ayırıcıydı, Latin sözcük bugün de bulunmalı.
 */
const TOKEN = /[\p{Script=Latin}\p{N}]+|(?:[^\P{L}\p{Script=Latin}]\p{M}*)+/gu;

function addWords(text: string, out: string[]): void {
  let tokens: RegExpMatchArray | null;
  if (ASCII.test(text)) {
    tokens = text.replace(ASCII_CAMEL, '$1 $2').toLowerCase().match(ASCII_TOKEN);
  } else {
    // Türkçe ve Avrupa dilleri sadeleşince çoğu zaman ASCII olur: hızlı yoldan bölünür. Değilse NFC: ayrışan Korece hece
    // ve Japonca ses işareti yeniden birleşir (コード ile コート ayrı kalır)
    const folded = text.replace(CAMEL, ' ').toLowerCase().normalize('NFD').replace(ACCENTS, '').replace(/ı/g, 'i');
    tokens = ASCII.test(folded) ? folded.match(ASCII_TOKEN) : folded.normalize('NFC').match(TOKEN);
  }
  if (tokens) for (const token of tokens) out.push(token);
}

/**
 * Son bölmeler: bir taramada aynı kutunun metni birkaç kez sorulur (parola mı, kod mu, kullanıcı adı mı). Sonuç yalnız
 * metne bağlıdır, saklamak güvenlidir; az sayıda tutulur, en eskisi atılır.
 */
const recent = new Map<string, readonly string[]>();
const RECENT_LIMIT = 64;

/**
 * Metni karşılaştırılabilir sözcüklere ayırır: "userPassword" → user, password; "ŞİFRENİZ" → sifreniz; "Введите пароль"
 * → введите, пароль. Büyük/küçük harf, aksan ve noktalama fark etmez; ı → i. Bitişik yazan dillerde boşluksuz metin tek
 * sözcüktür ("请输入用户名"): o dillerin sözcükleri metin içinde aranır. Türkçe ve İngilizcede sonuç önceki bölmeyle
 * aynıdır (yalnız [a-z0-9] sayılıyordu); tek fark büyük harf öncesinde her küçük harfin sözcük ayırması ("caféLogin").
 * Dönen dizi paylaşılır, değiştirilmez.
 */
export function words(...texts: Array<string | null | undefined>): readonly string[] {
  const parts = texts.filter((text): text is string => Boolean(text));
  const joined = parts.join(' ');
  const known = recent.get(joined);
  if (known) return known;
  let result: string[];
  if (ASCII.test(joined)) {
    result = joined.replace(ASCII_CAMEL, '$1 $2').toLowerCase().match(ASCII_TOKEN) ?? [];
  } else {
    // Parça parça: ASCII olanlar (ad, kimlik) hızlı yoldan; parçaları boşlukla birleştirmek sonucu değiştirmez
    result = [];
    for (const part of parts) addWords(part, result);
  }
  if (recent.size >= RECENT_LIMIT) recent.delete(recent.keys().next().value as string);
  recent.set(joined, result);
  return result;
}

export interface CategoryMatcher {
  /** Sözcüklerden biri tutuyor mu. compact: sözcüklerin bitiştirilmiş hali; verilmezse gerekince kurulur. */
  test(tokens: readonly string[], compact?: string): boolean;
  /** Sadeleşmiş girişler, sıralı (testler için): "x" tam sözcük, "x*" önek, "a b" art arda sözcükler, "*x*" metin içinde. */
  entries(): string[];
}

/** Kategori başına eşleştirici. */
export type KeywordMatcher = Readonly<Record<KeywordCategory, CategoryMatcher>>;

/** Birkaç sözcüklü giriş: ilk sözcükten sonra gelmesi gerekenler; prefix: son sözcük önektir. */
interface Sequence {
  rest: readonly string[];
  prefix: boolean;
}

function pushNew<K, V>(map: Map<K, V[]>, key: K, value: V, same: (a: V, b: V) => boolean): void {
  const bucket = map.get(key);
  if (!bucket) map.set(key, [value]);
  else if (!bucket.some((other) => same(other, value))) bucket.push(value);
}

const sameSequence = (a: Sequence, b: Sequence) => a.prefix === b.prefix && a.rest.join(' ') === b.rest.join(' ');

/**
 * Bir kategorinin bütün dillerdeki sözcükleri. Tam sözcükler kümede, önekler ilk harflerine göre, birkaç sözcüklü girişler
 * ilk sözcüklerine göre durur: sözcük başına liste taranmaz, dil sayısı arttıkça maliyet büyümez.
 */
class Matcher implements CategoryMatcher {
  private readonly exact = new Set<string>();
  private readonly prefixes = new Map<string, string[]>();
  private readonly sequences = new Map<string, Sequence[]>();
  /** Metin içinde aranan girişler: ifadeler ve bitişik yazan dillerin sözcükleri. */
  private readonly infixes: string[] = [];
  /** Metin içinde sözcük sınırına bağlı aranan ifadeler (BOUNDED_CATEGORIES). */
  private readonly bounded: string[] = [];
  /** Sözcüğün ortasındaki ifadenin önündeki parça kullanıcı adı sözcüğü mü ("userloginform"; compileKeywords verir). */
  joins: (before: string) => boolean = () => false;

  add(entry: string, how: 'word' | 'text' | 'bounded'): void {
    const prefix = entry.endsWith('*');
    const tokens = words(prefix ? entry.slice(0, -1) : entry);
    if (tokens.length === 0) return;
    if (how !== 'word') {
      const infix = tokens.join('');
      const list = how === 'bounded' ? this.bounded : this.infixes;
      if (!list.includes(infix)) list.push(infix);
    } else if (tokens.length > 1) {
      pushNew(this.sequences, tokens[0], { rest: tokens.slice(1), prefix }, sameSequence);
    } else if (prefix) {
      pushNew(this.prefixes, tokens[0][0], tokens[0], (a, b) => a === b);
    } else {
      this.exact.add(tokens[0]);
    }
  }

  test(tokens: readonly string[], compact?: string): boolean {
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (this.exact.has(token)) return true;
      const prefixes = this.prefixes.get(token[0]);
      if (prefixes?.some((prefix) => token.startsWith(prefix))) return true;
      const sequences = this.sequences.get(token);
      if (sequences?.some((sequence) => follows(tokens, index + 1, sequence))) return true;
    }
    if (this.infixes.length === 0 && this.bounded.length === 0) return false;
    const text = compact ?? tokens.join('');
    if (this.infixes.some((infix) => text.includes(infix))) return true;
    return this.bounded.length > 0 && this.bounded.some((infix) => atBoundary(text, infix, tokens, this.joins));
  }

  entries(): string[] {
    const list = [...this.exact];
    for (const infix of this.bounded) if (!this.infixes.includes(infix)) list.push(`*${infix}*`);
    for (const bucket of this.prefixes.values()) for (const prefix of bucket) list.push(`${prefix}*`);
    for (const [first, bucket] of this.sequences) {
      for (const { rest, prefix } of bucket) list.push(`${[first, ...rest].join(' ')}${prefix ? '*' : ''}`);
    }
    for (const infix of this.infixes) list.push(`*${infix}*`);
    return list.sort();
  }
}

/** Sözcüğün ortasında da aranan ifadenin en kısa uzunluğu: login, giris, signin, oturum ("auth" değil). */
const STRONG_INFIX = 5;

/**
 * İfade birleşik metinde bir sözcüğün başında ya da sonunda geçiyor mu; dört harf ve kısası sözcüğün tamamı olmalı
 * (BOUNDED_CATEGORIES). Beş harf ve uzunu sözcüğün ortasında da tutar, önündeki parça kullanıcı adı sözcüğüyse
 * (joins): bitişik yazılmış "userloginform", "kullanicigirisi", "uyegirisformu" (23 Aralık 2026 incelemesi);
 * "designinspiration", "bloginfo" değil. Birleşik metin sözcüklerin bitiştirilmiş halidir: sınırlar sözcük
 * uzunluklarından bulunur.
 */
function atBoundary(text: string, infix: string, tokens: readonly string[], joins: (before: string) => boolean): boolean {
  let index = text.indexOf(infix);
  if (index === -1) return false;
  const starts: number[] = [0];
  for (const token of tokens) starts.push(starts[starts.length - 1] + token.length);
  const bounds = new Set<number>(starts);
  const whole = infix.length <= 4;
  for (; index !== -1; index = text.indexOf(infix, index + 1)) {
    const start = bounds.has(index);
    const end = bounds.has(index + infix.length);
    if (whole ? start && end : start || end) return true;
    if (infix.length >= STRONG_INFIX && !start) {
      // İfadenin içinde başladığı sözcüğün başı
      let tokenStart = 0;
      for (const bound of starts) if (bound < index) tokenStart = bound;
      if (joins(text.slice(tokenStart, index))) return true;
    }
  }
  return false;
}

/** Birkaç sözcüklü girişin kalanı start'tan başlayarak art arda geliyor mu. */
function follows(tokens: readonly string[], start: number, { rest, prefix }: Sequence): boolean {
  if (start + rest.length > tokens.length) return false;
  return rest.every((expected, offset) => {
    const token = tokens[start + offset];
    return prefix && offset === rest.length - 1 ? token.startsWith(expected) : token === expected;
  });
}

/**
 * Verilen dillerin sözcüklerinden kategori başına eşleştirici kurar (saf: testler kendi dillerini verir). Sözcükler sayfadaki
 * metinle aynı yoldan sadeleşir (words). İfade kategorileri ve bitişik yazan dillerin sözcükleri metnin birleşik halinde
 * aranır (formun ipuçları sözcük sınırında: BOUNDED_CATEGORIES); diğerleri tam sözcük, önek ("*") ya da art arda sözcüklerdir. Boş dil hiçbir şey eklemez.
 */
export function compileKeywords(languages: Iterable<FieldKeywords>): KeywordMatcher {
  const matchers = {} as Record<KeywordCategory, Matcher>;
  for (const category of CATEGORIES) matchers[category] = new Matcher();
  for (const language of languages) {
    for (const category of CATEGORIES) {
      const how = language.continuous ? 'text' : BOUNDED_CATEGORIES.has(category) ? 'bounded' : PHRASE_CATEGORIES.has(category) ? 'text' : 'word';
      for (const entry of language[category]) matchers[category].add(entry, how);
    }
  }
  for (const category of BOUNDED_CATEGORIES) matchers[category].joins = (before) => matchers.username.test([before]);
  return matchers;
}
