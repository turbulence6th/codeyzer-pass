import type { ExplainerPageId, PageId } from '../lib/routes';

/**
 * Sitenin bütün metinleri. Her dil bu yapının birebir aynısını doldurur (content.test.ts denetler).
 *
 * Satır içi biçim `lib/richText.ts`'tedir: **kalın**, `kod`, [etiket]({jeton}). Adres ve e-posta metne yazılmaz,
 * jetonla girer (`lib/tokens.ts`). Ürün yayında (site ilk kez lansmanla açılır, TANITIM_SITESI.md 12.2): indirme ve kaynak
 * kodu adresleri `lib/downloadLinks.json`'dan gelir ve her sayfada geçebilir; politika adresleri (`lib/policyLinks.json`)
 * yalnız gizlilik ve destek sayfalarında.
 *
 * Arama ilkeleri (TANITIM_SITESI.md 12.10): her sayfanın başlığı (`meta.title`), açıklaması ve h1'i aranan ifadeyle
 * başlar, ürünün adı başlığın sonunda ayrı bir öbektir (`… · Codeyzer Pass`); ad aranan ifadeyle birleştirilip yeni bir
 * ad gibi yazılmaz. Görünen metinde kayıt "parola"dır; "şifre yöneticisi" yalnız SSS'teki bir soruda ve ana sayfanın
 * meta açıklamasında geçer (content.test.ts kilitler).
 */
export type IconName =
  | 'sunucu'
  | 'anahtar'
  | 'kilit'
  | 'qr'
  | 'wifi'
  | 'dizustu'
  | 'telefon'
  | 'tarayici'
  | 'kalkan'
  | 'goz'
  | 'uret'
  | 'pano'
  | 'cihazlar'
  | 'saat'
  | 'parmakIzi'
  | 'yuz'
  | 'muhur'
  | 'birlestir'
  | 'kayip'
  | 'onay'
  | 'arti'
  | 'ag'
  | 'yedek'
  | 'ok';

/**
 * Platformun indirildiği yer: etiket ve `downloadLinks.json`'daki adresin jetonu (`{appStore}`). Bilgisayar düğmeleri
 * yalnız dosya türünü gösterir (`.dmg`); okuyucunun duyacağı tam ad `ariaLabel`'dadır ("Mac için .dmg dosyasını indir").
 */
export interface DownloadLink {
  label: string;
  href: string;
  ariaLabel?: string;
}

/** Platformda kuantuma dayanıklı eşitleme: var ya da gerekmiyor (eşitleme mesajı taşımıyor). */
export type QuantumStatus = 'yes' | 'na';

/** Güvenlik sayfasında bir tehdidin karşılığı: korur, kısmen korur, korumaz. */
export type Protection = 'yes' | 'partial' | 'no';

/** Ürün görselleri (`src/assets/urun/`); bileşenler adla seçer (`lib/images.ts`). */
export type ImageName =
  | 'mac-kasa'
  | 'iphone-kasa'
  | 'mac-onay-eslesme'
  | 'iphone-guvenlik-kodu'
  | 'mac-cihazlar'
  | 'iphone-kilit'
  | 'iphone-kayit'
  | 'iphone-uretici';

export interface PageMeta {
  /** Arama motoru başlığı (65 karaktere kadar): aranan ifade, sonra ` · Codeyzer Pass`. */
  title: string;
  /** Arama motoru ve paylaşım açıklaması (100–170 karakter), biçimsiz; aranan ifadeyle başlar. */
  description: string;
}

/** Sitenin başka bir sayfasına bağlantı ("Bütün sorular →"); adres `page`'den, dile göre türer. */
export interface PageLink {
  page: PageId;
  text: string;
}

/** Görsel: Mac ekranından yakın plan kesit ya da yan yana iPhone ekranları. */
export type Figure =
  | { kind: 'crop'; image: ImageName; alt: string; caption: string }
  | { kind: 'phones'; images: Array<{ image: ImageName; alt: string }>; caption: string };

/** İki sütunlu tablo: platform ya da cihaz çifti ve durumu. */
export interface TwoColumnTable {
  head: [string, string];
  rows: Array<[string, string]>;
}

/** Her sayfada ortak kabuk: üst menü, sayfa yolu ve alt bilgi. */
export interface ChromeContent {
  nav: {
    /** Üst menünün erişilebilirlik adı. */
    label: string;
    /** Başlıktaki tek eylem: platformların listesine (indirme bağlantıları) giden "İndir". */
    download: string;
    skip: string;
    /** Dil menüsünün erişilebilirlik adı. */
    language: string;
  };
  /** Sayfaların kısa adları: başlıktaki gezinme, sayfa yolu (breadcrumb) ve alt bilgideki site haritası. */
  pages: Record<PageId, string>;
  /** Sayfa yolunun erişilebilirlik adı. */
  breadcrumb: string;
  footer: {
    tagline: string;
    /** Site haritasının erişilebilirlik adı. */
    label: string;
    /** Site haritasının sütun başlıkları. */
    product: string;
    guides: string;
    trust: string;
  };
  /**
   * Sitenin ziyaret ölçümü için çerez onayı penceresi (`components/ConsentBanner.astro`, TANITIM_SITESI.md 12.7).
   * Yalnız siteyi anlatır: metin uygulamada analitik olmadığını da söyler. Bağlantı ve adres taşımaz; gizlilik
   * sayfasına giden bağlantıyı bileşen ekler.
   */
  consent: {
    /** Pencerenin başlığı ve erişilebilirlik adı. */
    title: string;
    text: string;
    /** Gizlilik politikasının "Web sitesi" bölümüne giden bağlantının metni. */
    privacyLink: string;
    accept: string;
    decline: string;
    /** Alt bilgide pencereyi yeniden açan düğme; gizlilik sayfası bu adı anar. */
    footerLink: string;
  };
}

/**
 * Ana sayfa (TANITIM_SITESI.md 12.10): her bölüm bir soruyu kapatır. Ne bu (giriş), neden var (üç fark), güvenli mi
 * (kısa bant, ayrıntısı güvenlik sayfasında), nasıl başlanır, hangi cihazlarda, kısa SSS. Özellik listesi yoktur:
 * özelliklerin hepsi özellikler sayfasında.
 */
export interface HomeContent {
  meta: PageMeta & {
    /** Sosyal önizleme görselinin (public/og/<dil>.png) açıklaması. */
    ogImageAlt: string;
  };
  hero: {
    eyebrow: string;
    /** Sayfanın h1'i: aranan ifadeyle başlar; `**…**` vurgulanır. */
    title: string;
    lead: string;
    /** Girişteki eylem: platformların listesine (indirme bağlantıları). */
    cta: string;
    macAlt: string;
    iphoneAlt: string;
  };
  /** Neden var: üç fark, her biri ayrıntısını anlatan sayfaya bağlanabilir. */
  why: {
    title: string;
    lead: string;
    items: Array<{ icon: IconName; title: string; body: string; link?: PageLink }>;
  };
  /** Güvenli mi: kısa bant; ayrıntısı güvenlik sayfasında. */
  safety: {
    title: string;
    body: string;
    /** Uygulamanın sözü: hesap, analitik, reklam ve sunucu yok. */
    points: string[];
    securityLink: string;
    privacyLink: string;
  };
  start: {
    title: string;
    lead: string;
    steps: Array<{ title: string; body: string }>;
    pairingCaption: string;
    /** Görsel aracı bu iki satırdaki güvenlik kodunu yeni görüntüyle değiştirir (`scripts/gorsel/tasi.mjs`): tek satır kalmalı. */
    pairingMacAlt: string;
    pairingIphoneAlt: string;
  };
  platforms: {
    title: string;
    lead: string;
    /** Telefon ve tablet, bilgisayar, tarayıcı eklentisi sırasıyla; her grup başlığıyla. */
    /**
     * badge: indirme düğmesinin üstündeki güven işareti (Mac: Apple notarize'lı, Windows: dijital imzalı; 25 Aralık 2026,
     * Codeyzer Screen'deki gibi). Linux'ta yok: orada imzalı olan yalnız güncelleme listesi, paketlerin kendisi değil.
     */
    groups: Array<{ title: string; items: Array<{ icon: IconName; name: string; detail: string; links: DownloadLink[]; badge?: string }> }>;
    link: PageLink;
  };
  /** Kısa SSS: SSS sayfasındaki soruların kimlikleri (metin tek yerde). */
  faq: {
    title: string;
    ids: string[];
    link: PageLink;
  };
}

/** Özellikler sayfası: konulara bölünmüş; hangi platformda ne olduğu tabloyla. */
export interface FeatureGroup {
  /** Bölümün çapası; iki dilde aynı. */
  id: string;
  icon: IconName;
  title: string;
  lead: string;
  items: Array<{ icon: IconName; title: string; body: string }>;
  /** Platforma göre durum. */
  table?: TwoColumnTable;
  figure?: Figure;
  /** Konuyu baştan sona anlatan sayfa. */
  link?: PageLink;
}

export interface FeaturesContent {
  meta: PageMeta;
  h1: string;
  lead: string;
  groups: FeatureGroup[];
}

export interface FaqItem {
  /** Sorunun kimliği: iki dilde aynı, ana sayfa ve `llms.txt` buna bağlanır. */
  id: string;
  q: string;
  a: string;
}

/** SSS sayfası: bütün sorular, gruplu; `FAQPage` yapılandırılmış verisi de buradan. */
export interface FaqContent {
  meta: PageMeta;
  h1: string;
  lead: string;
  groups: Array<{ id: string; title: string; items: FaqItem[] }>;
}

export interface ExplainerSection {
  /** Bölümün çapası; iki dilde aynı. */
  id: string;
  title: string;
  body?: string[];
  items?: string[];
  /** `items` sıralı adımlar mı. */
  ordered?: boolean;
  table?: TwoColumnTable;
  note?: string;
  figure?: Figure;
}

/**
 * Açıklayıcı sayfa (Screen'deki `Explainer`): tek bir aramayı karşılar, o soruyu baştan sona cevaplar. Her cümle
 * uygulamanın bugünkü davranışına dayanır (README, `dokumanlar/`); olmayan "henüz yok" diye yazılır.
 */
export interface ExplainerContent {
  meta: PageMeta;
  /** h1'in üstündeki küçük etiket. */
  tag: string;
  h1: string;
  lead: string;
  sections: ExplainerSection[];
  related: { title: string; pages: PageId[] };
}

/** Düzyazı sayfalarının (gizlilik, destek) bloğu. */
export type ProseBlock =
  | { kind: 'p'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'table'; head: [string, string]; rows: Array<[string, string]> };

export interface ProseSection {
  /** Bölümün çapası; iki dilde aynıdır (bağlantılar `#google` gibi buna gider). */
  id: string;
  heading: string;
  blocks: ProseBlock[];
}

export interface PrivacyContent {
  meta: PageMeta;
  h1: string;
  /** "Son güncelleme" etiketi; tarihin kendisi `SITE.privacyUpdated`'dan gelir. */
  updatedLabel: string;
  /** Kutulu giriş: uygulamanın ve geliştiricinin adı burada geçer (AppGallery 7.1). */
  lead: string;
  sections: ProseSection[];
}

export interface SupportContent {
  meta: PageMeta;
  h1: string;
  lead: string;
  contact: {
    title: string;
    note: string;
  };
  sections: ProseSection[];
}

/**
 * Güvenlik sayfası (AGENTS.md 15.3, TANITIM_SITESI.md 12.8). Her cümle uygulamanın bugünkü davranışına dayanır
 * (dayanakları ve ton kuralları `magaza/guven.md`'de): korunamayanlar da yazılır, yapılmamış olan gelecek zamanla yazılır
 * (kaynak kodu lansmanla açık depoya bağlıdır, TANITIM_SITESI.md 12.2); bağımsız denetim sözü verilmez (kullanıcının kararı, 30 Kasım 2026). Kullanılan algoritmalar ve kuantuma dayanıklı eşitlemenin platform tablosu
 * Kasım 2026'ya kadar ana sayfadaydı; ana sayfa yalınlaşınca buraya, "Teknik ayrıntılar" bölümüne taşındı.
 */
export interface SecurityContent {
  meta: PageMeta;
  h1: string;
  /** "Son güncelleme" etiketi; tarihin kendisi `SITE.securityUpdated`'dan gelir. */
  updatedLabel: string;
  /** Kutulu giriş: sunucusuz olmanın anlamı ve sayfanın ilkesi. */
  lead: string;
  /** Bölümlere giden içindekiler listesinin başlığı. */
  toc: string;
  /** Sade dille nasıl çalışır. */
  how: ProseSection;
  /** Parolayı koruyan katmanlar, her biri neye karşı olduğuyla. */
  layers: {
    id: string;
    heading: string;
    lead: string;
    items: Array<{ icon: IconName; title: string; against: string; body: string }>;
    /** Algoritmaların ayrıntısına (aşağıdaki teknik bölüm) giden cümle. */
    more: string;
  };
  /** Teknik ayrıntılar: kullanılan yapı taşları ve kuantuma dayanıklı eşitlemenin platform tablosu. */
  tech: {
    id: string;
    heading: string;
    lead: string;
    items: Array<{ icon: IconName; title: string; body: string }>;
    /**
     * Kuantuma dayanıklı eşitleme (karma mühür, AGENTS.md 3.14): platforma göre değiştiği için tablo. Sürümler
     * uygulamanın gerçek alt sınırlarıdır (Chromium 156, iOS 26 CryptoKit); değişirse burası da güncellenir.
     */
    quantum: {
      id: string;
      title: string;
      body: string;
      platforms: Array<{ icon: IconName; name: string; status: QuantumStatus; statusLabel: string; detail: string }>;
      /** Kapsamın sınırları: eski cihazlarla bugünkü mühür, cihazdaki kasa, imzalar. */
      note: string;
    };
  };
  /** Kim neyi görebilir: biz, Apple, Google, aynı ağdaki biri, kayıtlardaki siteler. */
  visibility: ProseSection;
  /** Neye karşı korur, neye karşı korumaz (mimari bölüm 9, inceleme bulguları). */
  threats: {
    id: string;
    heading: string;
    lead: string;
    /** Sütun başlıkları: tehdit, durum, açıklama. */
    head: [string, string, string];
    /** Durumların etiketi. */
    labels: Record<Protection, string>;
    /** Korur, kısmen ve korumaz sırasıyla. */
    rows: Array<{ status: Protection; threat: string; detail: string }>;
  };
  /** Şu olursa ne olur. */
  scenarios: {
    id: string;
    heading: string;
    items: Array<{ icon: IconName; question: string; answer: string }>;
  };
  /** Nasıl doğrulanır: kaynak kodu, ağ trafiği, açık bildirme. */
  verify: ProseSection;
}

export type ExplainerContents = Record<ExplainerPageId, ExplainerContent>;

export interface SiteContent extends ExplainerContents {
  chrome: ChromeContent;
  home: HomeContent;
  features: FeaturesContent;
  faq: FaqContent;
  security: SecurityContent;
  privacy: PrivacyContent;
  support: SupportContent;
}

/** Sayfanın başlığı (h1): ana sayfada giriş başlığı, diğerlerinde `h1`. */
export function headingOf(content: SiteContent, page: PageId): string {
  return page === 'home' ? content.home.hero.title : content[page].h1;
}
