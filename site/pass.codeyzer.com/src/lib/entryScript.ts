import { DEFAULT_LOCALE, type Locale } from './routes';

/**
 * Dil tercihinin `localStorage` anahtarı: tek kaynak. Yazan (`prefSaverScript`, dil menüsünde seçilince) ile okuyan
 * (`entryScript`, kökte) aynı adı kullanmak zorunda: bir harf farkı tercihi sessizce unutturur. Codeyzer Screen'le aynı
 * ad (kökenler ayrı, çakışmaz).
 */
export const LANG_PREF_KEY = 'cz-lang';

/**
 * Kökün (`/`) satır içi betiği. Seçim sırası: kayıtlı tercih → tarayıcının dilleri → varsayılan (İngilizce). Tercih
 * yalnızca dil menüsünde seçilince kaydedilir: ilk girişte tespit, sonra senin seçimin. Sorgu ve parça taşınır,
 * `location.replace` geri tuşunu girişte takmaz. ES5 yazılı (eski tarayıcı da yönlensin). `entryScript.test.ts` sınar.
 */
export function entryScript(targets: Readonly<Record<Locale, string>>, defaultLocale: Locale = DEFAULT_LOCALE): string {
  // `<` kaçışı: veri satır içi <script> içinde duruyor, hiçbir dize etiketi kapatamasın
  const data = JSON.stringify({ t: targets, d: defaultLocale }).replace(/</g, '\\u003c');
  return `(function (D) {
  var T = D.t;
  function has(k) { return k != null && Object.prototype.hasOwnProperty.call(T, k); }
  var lang = null;
  try { lang = localStorage.getItem('${LANG_PREF_KEY}'); } catch (e) {}
  if (!has(lang)) {
    lang = null;
    var tags = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < tags.length && !lang; i++) {
      var base = String(tags[i]).toLowerCase().split(/[-_;]/)[0];
      if (has(base)) lang = base;
    }
  }
  if (!has(lang)) lang = D.d;
  location.replace(T[lang] + location.search + location.hash);
})(${data});`;
}

/**
 * Tercihi yazan betik (her sayfada, `layouts/Base.astro`): dil menüsündeki bir dil (`data-lang`) seçilince kaydeder.
 * Sayfa ziyaretiyle değil yalnız tıklamayla yazılır: yoksa bir kez İngilizce sayfaya giden Türk ziyaretçi kalıcı olarak
 * İngilizceye sabitlenirdi. Depolama engelliyse bağlantı yine çalışır.
 */
export function prefSaverScript(): string {
  return `document.addEventListener('click', function (e) {
  var el = e.target instanceof Element ? e.target.closest('[data-lang]') : null;
  if (!el) return;
  try { localStorage.setItem('${LANG_PREF_KEY}', el.getAttribute('data-lang')); } catch (_) {}
});`;
}
