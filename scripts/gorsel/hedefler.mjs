// Hedefler: hangi mağaza ve site görseli, hangi ölçüde, hangi cihazın hangi ekranından üretilir. Klasör düzeni mağaza
// aracının okuduğu düzenin aynısıdır (magaza/ekran-goruntuleri/, dokumanlar/MAGAZA_GIRISI.md 10.7): çalışma klasöründeki
// çıktı taşıma adımıyla (tasi.mjs) olduğu gibi oraya kopyalanır. Ölçüler mağazaların kurallarından; test onları mağaza
// aracının kendi denetimlerinden geçirir (hedefler.test.mjs).

export const LANGS = ['tr', 'en'];

/** Mağaza klasörlerinin dil kodları: magaza/*.md'nin dil bölümleri (test belgelerle karşılaştırır). */
export const LOCALES = {
  'app-store': { tr: 'tr', en: 'en-US' },
  'google-play': { tr: 'tr-TR', en: 'en-US' },
  appgallery: { tr: 'tr-TR', en: 'en-US' },
  chrome: { tr: 'tr', en: 'en' },
};

/**
 * Çekim dünyaları: kaynak cihaz kasayı kurar ve örnek kayıtları yükler, diğerleri onun QR'ıyla gerçekten katılır (cihaz
 * listesi ve "N cihazda eşitlendi" gerçektir). Her mağaza kendi dünyasını görür: App Store görüntülerinde Android cihaz
 * yoktur ve ayrıntısı açılan kayıt (detail) Android uygulamasına bağlı değildir (bağlı uygulama ayrıntıda "Android" diye
 * yazar; App Store Yönergeleri 2.3.10); AppGallery'de Google'ın telefonu ve Chrome eklentili Mac yoktur (telefon bir
 * Android tabletle eşleşir).
 */
export const WORLDS = {
  apple: {
    source: { device: 'mac', name: 'MacBook Air' },
    join: [
      { device: 'iphone', name: 'iPhone' },
      { device: 'ipad', name: 'iPad' },
    ],
    detail: 'Dropbox',
  },
  play: {
    source: { device: 'mac', name: 'MacBook Air' },
    join: [
      { device: 'android-telefon', name: 'Pixel 9' },
      { device: 'android-tablet', name: 'Pixel Tablet' },
    ],
    detail: 'GitHub',
  },
  huawei: {
    source: { device: 'android-tablet', name: { tr: 'Tablet', en: 'Tablet' } },
    join: [{ device: 'android-telefon', name: { tr: 'Telefon', en: 'Phone' } }],
    detail: 'GitHub',
  },
  site: {
    source: { device: 'mac', name: 'MacBook Air' },
    join: [{ device: 'iphone-site', name: 'iPhone' }],
    detail: 'GitHub',
  },
};

const PHONE_SHOTS = ['kasa', 'kayit', 'kodlar', 'uretici', 'cihazlar'];
const TABLET_SHOTS = ['kasa', 'kodlar', 'uretici', 'cihazlar'];

/**
 * Pazarlama kareleri (cihaz çerçevesi ve iki dilde başlık): mağaza, klasör (mağaza aracının adı), cihaz (cihazlar.mjs
 * DEVICES), dünya, tuval (piksel), biçim ve sıralı ekranlar. Ölçüler: App Store iPhone 6,9 inç 1320×2868, iPad 13 inç
 * 2752×2064 (yatay; app-store.md'nin iPad grubu); Play telefon 9:16, tabletler 16:9 (1080–7680 px); AppGallery 9:16, JPEG,
 * en çok 2 MB (1,9 MB'a sıkıştırılır).
 */
export const SETS = [
  { store: 'app-store', dir: 'iphone', device: 'iphone', world: 'apple', canvas: [1320, 2868], format: 'png', shots: PHONE_SHOTS },
  { store: 'app-store', dir: 'ipad', device: 'ipad', world: 'apple', canvas: [2752, 2064], format: 'png', shots: TABLET_SHOTS },
  { store: 'google-play', dir: 'telefon', device: 'android-telefon', world: 'play', canvas: [1080, 1920], format: 'png', shots: PHONE_SHOTS },
  { store: 'google-play', dir: 'tablet-7', device: 'android-tablet-8', world: 'play', canvas: [2560, 1440], format: 'png', shots: TABLET_SHOTS },
  { store: 'google-play', dir: 'tablet-10', device: 'android-tablet', world: 'play', canvas: [2560, 1440], format: 'png', shots: TABLET_SHOTS },
  { store: 'appgallery', dir: 'ekran', device: 'android-telefon', world: 'huawei', canvas: [1080, 1920], format: 'jpg', maxBytes: 1900 * 1024, shots: PHONE_SHOTS },
];

/** Bir dünyada çekilmesi gereken ekranlar: cihaz → ekranlar (kümelerden ve sitenin görsellerinden). */
export function shotsFor(world) {
  const out = {};
  for (const set of SETS.filter((s) => s.world === world)) out[set.device] = [...new Set([...(out[set.device] ?? []), ...set.shots])];
  if (world === 'site') for (const { device, shot } of Object.values(SITE_IMAGES)) (out[device] ??= []).push(shot);
  return out;
}

/** Çıktı dosyasının adı: sıra ve ekran (`01-kasa.png`); dosya adının sırası mağazadaki sıradır. */
export const shotFile = (index, shot, format) => `${String(index + 1).padStart(2, '0')}-${shot}.${format}`;

/**
 * Sitenin görselleri (site/pass.codeyzer.com/src/assets/urun/, kayıpsız WebP): Türkçesi bugünkü adlarla, İngilizcesi en/
 * altında aynı adla. Kaynak: site dünyasında cihazın ekranı. iPhone'un kilit ekranı (iphone-kilit) burada yok: tarayıcıda
 * biyometri olmadığı için düğme "Kilidi aç" çıkar, sitedeki "Face ID ile aç" simülatörden gelir (TANITIM_SITESI 12.4).
 */
export const SITE_IMAGES = {
  'mac-kasa': { device: 'mac', shot: 'mac-kasa' },
  'mac-cihazlar': { device: 'mac', shot: 'mac-cihazlar' },
  'mac-onay-eslesme': { device: 'mac', shot: 'mac-onay-eslesme' },
  'iphone-kasa': { device: 'iphone-site', shot: 'kasa' },
  'iphone-kayit': { device: 'iphone-site', shot: 'kayit' },
  'iphone-uretici': { device: 'iphone-site', shot: 'uretici' },
  'iphone-guvenlik-kodu': { device: 'iphone-site', shot: 'guvenlik-kodu' },
};

/** Sitedeki görselin dile göre yolu: Türkçesi kökte, diğer diller kendi klasöründe. */
export const siteImagePath = (name, lang) => (lang === 'tr' ? `${name}.webp` : `${lang}/${name}.webp`);
