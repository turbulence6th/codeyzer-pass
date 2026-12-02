/**
 * Sitenin ziyaret ölçümü (Google Analytics 4) ve çerez onayı: satır içi betiğin tek kaynağı (TANITIM_SITESI.md 12.7).
 * Kalıp Codeyzer Screen'in sitesindekidir, onun onay kilidi dışında. Davranışı `consentScript.test.ts` sahte bir
 * tarayıcıda koşturarak kilitler (kalıp: `entryScript.ts`).
 *
 *  · Yalnız siteyi ölçer: uygulamada, eklentide ve masaüstünde analitik yoktur. Gizlilik sayfasının "Web sitesi"
 *    bölümü ve şeridin metni ikisini ayırır.
 *  · GA yalnız "Kabul et"ten sonra yüklenir (KVKK ve GDPR analitik çerezi için açık onay ister): onaydan önce Google'a
 *    hiçbir istek gitmez; betik çalışmazsa şerit de ölçüm de yoktur.
 *  · Consent Mode v2: dört tür `denied` başlar, onayla yalnız `analytics_storage` açılır, reklam türleri hiç açılmaz.
 *    Google sinyalleri ve reklam kişiselleştirmesi kapalı. Çerezler yalnız bu alan adına yazılır (`cookie_domain:
 *    'none'`): varsayılan `auto` onları `.codeyzer.com`'a yazar, ziyaretçi kimliği Screen'in sitesiyle paylaşılırdı.
 *  · Onay sayfanın altında bir şerittir, siteyi kilitlemez: seçim yapmadan da site kullanılır, kabul edilmedikçe ölçüm
 *    yoktur. Screen'deki onay kilidi (seçime kadar bulanık ve kilitli site) burada bilerek yok (Kasım 2026): gizlilik
 *    vaat eden bir parola yöneticisinin ilk izlenimi "seni ölçmek istiyoruz" duvarı olmamalı. İlk açılışta şerit odağı
 *    çalmaz ve Esc ile kapanmaz (seçim ister); "Reddet" ile "Kabul et" aynı görünümdedir. Şerit açıkken klavyeyle
 *    odaklanan öğe onun arkasında kalmaz (WCAG 2.4.11): sayfa öğeyi şeridin üstüne kaydırır.
 *  · Alt bilgideki "Çerez tercihleri" şeridi yeniden açar (odak şeride geçer, Esc seçimi değiştirmeden kapatır). Onay
 *    geri alınınca GA durdurulur, bu alan adının GA çerezleri silinir ve sayfa yenilenir (yüklenmiş kod geri alınamaz).
 */

/** Seçimin saklandığı `localStorage` anahtarı (`granted` | `denied`). Screen'le aynı ad; kökenler ayrı, çakışmaz. */
export const CONSENT_KEY = 'cz-consent';

/** GA4 ölçüm kimliğinin biçimi. */
export const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{8,12}$/;

/** gtag.js'in adresi; kimlik sonuna eklenir. Derleme denetimi statik HTML'de bu adresi taşıyan `<script src>` arar. */
export const GTAG_URL = 'https://www.googletagmanager.com/gtag/js?id=';

/**
 * `<body>` sonundaki betik: şeridi açar, seçimi kaydeder, onay varsa GA'yı yükler. ES5. Kimlik GA4 biçiminde değilse
 * derleme durur: boş ya da yanlış kimlikle betik basılmaz.
 */
export function consentScript(gaId: string): string {
  if (!MEASUREMENT_ID_PATTERN.test(gaId)) {
    throw new Error(`Google Analytics ölçüm kimliği GA4 biçiminde değil: "${gaId}" (lib/site.ts › gaMeasurementId)`);
  }
  // `<` kaçışı: kimlik satır içi <script> içinde duruyor, hiçbir dize etiketi kapatamasın
  const id = JSON.stringify(gaId).replace(/</g, '\\u003c');
  return `(function (gaId) {
  var KEY = '${CONSENT_KEY}';
  var bar = document.querySelector('[data-consent]');
  var loaded = false;
  var opener = null;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  // Consent Mode v2: her tür reddedilmiş başlar. Bu yalnız bellekteki kuyruktur; gtag.js onaydan önce yüklenmez.
  gtag('consent', 'default', {
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied'
  });
  function get() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }
  function put(v) { try { localStorage.setItem(KEY, v); } catch (_) { /* engelliyse yalnız bu sayfa için */ } }
  function load() {
    if (loaded) return;
    loaded = true;
    gtag('consent', 'update', { analytics_storage: 'granted' });
    gtag('js', new Date());
    gtag('config', gaId, {
      allow_google_signals: false, allow_ad_personalization_signals: false, cookie_domain: 'none'
    });
    var s = document.createElement('script');
    s.async = true;
    s.src = '${GTAG_URL}' + gaId;
    document.head.appendChild(s);
  }
  // Yalnız bu alan adının GA çerezleri (_ga, _ga_<kimlik>); üst alan adındakiler (.codeyzer.com) başka sitenindir.
  function clearCookies() {
    var host = location.hostname;
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (name.indexOf('_ga') !== 0) return;
      document.cookie = name + '=; Max-Age=0; path=/';
      document.cookie = name + '=; Max-Age=0; path=/; domain=' + host;
    });
  }
  function stop() {
    window['ga-disable-' + gaId] = true;
    gtag('consent', 'update', { analytics_storage: 'denied' });
    clearCookies();
  }
  // Yalnız alt bilgiden açılınca: ilk açılıştaki şerit odağı çalmaz, ziyaretçi okumayı sürdürür.
  function focusBar() {
    bar.tabIndex = -1;
    bar.focus({ preventScroll: true });
  }
  function hide() {
    bar.hidden = true;
    if (opener) opener.focus();
    opener = null;
  }
  // Seçim başka yerde yapıldıysa: geri tuşuyla dönülen sayfa (şeridin gizlilik bağlantısıyla gidip orada seçen
  // ziyaretçi) ya da başka sekme.
  function sync() {
    var c = get();
    if (c !== 'granted' && c !== 'denied') return;
    if (bar && !bar.hidden) hide();
    if (c === 'granted') load();
    else if (loaded) stop();
  }
  function choose(v) {
    if (v !== 'granted' && v !== 'denied') return;
    put(v);
    if (bar) hide();
    if (v === 'granted') load();
    else if (loaded) {
      stop();
      location.reload();
    } else clearCookies();
  }
  var openers = document.querySelectorAll('[data-consent-open]');
  for (var i = 0; i < openers.length; i++) openers[i].hidden = false;
  var choice = get();
  if (choice === 'granted') load();
  else {
    clearCookies();
    if (choice !== 'denied' && bar) bar.hidden = false;
  }
  window.addEventListener('pageshow', function (e) { if (e.persisted) sync(); });
  window.addEventListener('storage', function (e) { if (e.key === KEY) sync(); });
  document.addEventListener('click', function (e) {
    var t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    var btn = t.closest('[data-consent-choice]');
    if (btn) {
      choose(btn.getAttribute('data-consent-choice'));
      return;
    }
    var open = t.closest('[data-consent-open]');
    if (open && bar) {
      opener = open;
      bar.hidden = false;
      focusBar();
    }
  });
  // Alt bilgiden açılan şerit Esc ile seçim değişmeden kapanır, odak düğmeye döner. İlk açılıştaki şerit kapanmaz.
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && bar && !bar.hidden && opener) hide();
  });
  // Şerit açıkken odaklanan öğe arkasında kalmasın (WCAG 2.4.11): sayfa öğe şeridin 16 px üstüne gelecek kadar kayar.
  // Sayfanın sonunda şerit alt bilginin ardındadır, örtmez (yapışkan konum, styles/global.css).
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (!bar || bar.hidden || !(t instanceof Element) || bar.contains(t)) return;
    var overlap = t.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
    if (overlap > 0) window.scrollBy({ top: overlap + 16, behavior: 'instant' });
  });
})(${id});`;
}
