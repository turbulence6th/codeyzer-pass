// YouTube Shorts (MAGAZA_GIRISI.md 10.7 › Tanıtım videosu › Shorts): dikey 9:16, 15–20 saniye, her biri tek bir şeyi
// anlatır. Kullanıcının kararı (19 Aralık 2026): iPhone'un TestFlight incelemesi Apple'da takıldığı için kullanıcı aramaya
// Shorts'la başlanır. Senaryo alanları ve ekranlar tanıtım videosununkiyle aynı (video-senaryo.mjs; çekim ortak), ses de.
//
// Shorts kuralları (kullanıcının Codeyzer Screen'in Shorts'u için verdikleri, Pass'te de geçerli):
//   · izleyici altyazıyı kapalı izler: ekran yazısı sesle aynı cümle, A1–A2 İngilizcesi, kısa ve sık sözcükler
//   · uygulamanın adı seste ("Codeyzer Pass"), "the app" değil
//   · "tüyo" etiketi, logo girişi ve ayrı kapanış kartı yok: kart "bitti, kaydır" der; marka (işaret, ad, adres) son içerik
//     sahnesinin boş bir yerinde, son cümleyle belirir, içerik hızlı biter ve video döngüye girer
//   · soru kancasının son hecesi kesilmesin (tail), cümle sonu inen tonla
//   · Shorts'un düğmeleri ve başlığı karenin sağını ve altını örter: içerik güvenli alanda (sayfa/video.mjs)
// "Ücretsiz" denmez (uygulamanın satılması düşünülüyor, LISANS_VE_GUVEN.md); platform sayılmaz (iPhone henüz yok). Ton
// magaza/guven.md'nin kurallarıyla: söz bizim tarafımızla ilgili, korkutma ve rakip yok.
import { VIDEO, VOICE } from './video-senaryo.mjs';

/** Dikey kare (Shorts): 1080×1920, 60 kare/sn. */
export const SHORT_FORMAT = { width: 1080, height: 1920, fps: VIDEO.fps, transition: 0.4 };

/** Pass'in müziği (video-senaryo.mjs › MUSIC), kısa videoya göre: altı ölçü, tempo finale göre ~100 vuruş/dk. */
const SHORT_MUSIC = {
  mood: { chords: ['Em9', 'Cmaj7', 'Gadd9', 'Dsus2'], drums: 'half', arp: 'updown', lp: 1450, bass: 'quarters' },
  bars: 6,
  seed: 3,
};

export const SHORTS = {
  // 1. Sunucu yok: aranan ifade "password manager without server / offline password manager" (magaza/youtube.md etiketleri)
  'kisa-sunucusuz': {
    file: 'codeyzer-pass-kisa-sunucusuz',
    format: SHORT_FORMAT,
    music: SHORT_MUSIC,
    voice: VOICE,
    scenes: [
      {
        id: 'kanca',
        duration: 2.8,
        layout: 'telefon',
        caption: { title: 'A password manager **with no server?**' },
        phone: [{ t: 0, shot: 'tel-kasa' }],
        voice: [{ t: 0.2, text: 'A password manager with no server?', speed: 0.95, tail: 0.4, tr: 'Sunucusu olmayan bir parola yöneticisi mi?' }],
      },
      {
        id: 'cihazlar',
        duration: 4.0,
        layout: 'ikili',
        caption: { title: 'With Codeyzer Pass, your passwords stay **only on your devices.**' },
        mac: [{ t: 0, shot: 'mac-kasa' }],
        phone: [{ t: 0, shot: 'tel-kasa' }],
        voice: [
          {
            t: 0.2,
            text: 'With Codeyzer Pass, your passwords stay only on your devices.',
            say: 'With Codeyzer Pass... your passwords stay only on your devices.',
            tail: 0.45,
            tr: 'Codeyzer Pass’le parolaların yalnızca kendi cihazlarında kalır.',
          },
        ],
      },
      {
        id: 'kilit',
        duration: 3.4,
        layout: 'telefon',
        caption: { title: 'No account. **No master password.**' },
        phone: [
          { t: 0, shot: 'tel-kilit' },
          { t: 1.8, shot: 'tel-kasa' },
        ],
        taps: [{ t: 1.5, device: 'phone', target: 'kilidi-ac' }],
        voice: [{ t: 0.2, text: 'No account. No master password.', say: 'No account... No master password.', speed: 0.92, tr: 'Hesap yok. Ana parola yok.' }],
      },
      {
        id: 'esitleme',
        // Müziğin finali son kelimenin arkasında, en az 1,8 sn çınlar (video-ses.py)
        duration: 4.6,
        layout: 'ikili',
        caption: { title: 'Your phone and computer **sync with each other.**' },
        mac: [
          { t: 0, shot: 'mac-kasa-once' },
          { t: 2.0, shot: 'mac-kasa-yeni' },
        ],
        phone: [
          { t: 0, shot: 'tel-yeni' },
          { t: 1.2, shot: 'tel-yeni-kayit' },
        ],
        taps: [{ t: 0.9, device: 'phone', target: 'kaydet' }],
        marks: [{ t: 2.2, until: 4.6, device: 'mac', target: 'yeni-satir' }],
        brand: { t: 2.4, url: 'pass.codeyzer.com' },
        voice: [{ t: 0.2, text: 'Your phone and computer sync with each other.', tr: 'Telefonun ve bilgisayarın birbiriyle eşitlenir.' }],
      },
    ],
  },
  // 2. Huawei (20 Aralık 2026 için, planlı yayın): aranan ifade "huawei password manager / password manager without google".
  // Ne olduğu ilk cümlede ("password manager") ve ikincide ne yaptığı (kullanıcı: "bu codeyzer pass nedir ne yapar hiç
  // bişiy söylemiyor"; ilk taslak yalnız "Google'sız Huawei" diyordu).
  // Rakip adı yok ("Google Password Manager" denmez), HarmonyOS NEXT hakkında cihazda denenmemiş bir şey söylenmez; söz
  // AppGallery sayfasıyla aynı: Google hizmetleri gerekmez, bilgisayarla aynı Wi-Fi'de eşitlenir (magaza/appgallery.md).
  'kisa-huawei': {
    file: 'codeyzer-pass-kisa-huawei',
    // Ekranda telefonun adı görünür (kilit ekranı, son değişiklik): "Google olmadan" diyen videoda Pixel yazmasın. Çekimi
    // tanıtımınkinden ayrı: `--cikti calisma/video-huawei` ile kendi çalışma klasöründe (MAGAZA_GIRISI.md 10.7 › Shorts)
    names: { phone: 'Phone' },
    format: SHORT_FORMAT,
    music: SHORT_MUSIC,
    voice: VOICE,
    scenes: [
      {
        id: 'kanca',
        duration: 3.0,
        layout: 'telefon',
        caption: { title: 'Need a password manager **on your Huawei?**' },
        phone: [{ t: 0, shot: 'tel-kasa' }],
        voice: [{ t: 0.2, text: 'Need a password manager on your Huawei?', speed: 0.95, tail: 0.4, tr: 'Huawei’inde bir parola yöneticisi mi lazım?' }],
      },
      {
        id: 'kilit',
        duration: 4.2,
        layout: 'telefon',
        caption: { title: 'Meet Codeyzer Pass. It keeps your passwords, **no Google needed.**' },
        phone: [
          { t: 0, shot: 'tel-kilit' },
          { t: 2.0, shot: 'tel-kasa' },
        ],
        taps: [{ t: 1.7, device: 'phone', target: 'kilidi-ac' }],
        voice: [
          {
            t: 0.2,
            // Ad cümlenin başında olunca Chatterbox "K"yi "H" gibi okudu ("Hodizer Pass"): ad cümlenin içinde
            text: 'Meet Codeyzer Pass. It keeps your passwords, no Google needed.',
            say: 'Meet Codeyzer Pass... It keeps your passwords... no Google needed.',
            tail: 0.4,
            tr: 'Codeyzer Pass’le tanış. Parolalarını saklar, Google gerekmez.',
          },
        ],
      },
      {
        id: 'esitleme',
        duration: 4.4,
        layout: 'ikili',
        caption: { title: 'It syncs them with your computer **on the same Wi-Fi.**' },
        mac: [
          { t: 0, shot: 'mac-kasa-once' },
          { t: 2.0, shot: 'mac-kasa-yeni' },
        ],
        phone: [
          { t: 0, shot: 'tel-yeni' },
          { t: 1.2, shot: 'tel-yeni-kayit' },
        ],
        taps: [{ t: 0.9, device: 'phone', target: 'kaydet' }],
        marks: [{ t: 2.2, until: 4.4, device: 'mac', target: 'yeni-satir' }],
        voice: [{ t: 0.2, text: 'It syncs them with your computer on the same Wi-Fi.', tr: 'Onları aynı Wi-Fi’da bilgisayarınla eşitler.' }],
      },
      {
        id: 'appgallery',
        // Müziğin finali son kelimenin arkasında çınlar (video-ses.py)
        duration: 4.4,
        layout: 'ikili',
        caption: { title: 'Search **Codeyzer Pass** on AppGallery.' },
        mac: [{ t: 0, shot: 'mac-kasa-yeni' }],
        phone: [0, 1, 2, 3, 4].map((second) => ({ t: second, shot: `tel-kodlar-${second}`, cut: true })),
        brand: { t: 0.6, url: 'pass.codeyzer.com' },
        voice: [{ t: 0.2, text: 'Search Codeyzer Pass on AppGallery.', say: 'Search Codeyzer Pass... on AppGallery.', tr: "AppGallery'de Codeyzer Pass'i ara." }],
      },
    ],
  },
  // 3. Ana parola yok, sunucuda saklanmaz (21 Aralık 2026). Kullanıcı: "sunucuda saklamadan ana parola olmayan bir şifre
  // yöneticisiyiz biz" (Authenticator önerisini niş buldu). İlk Short'tan farkı: ilk saniyede iddia değil gösteri (kilit
  // dokununca açılır), başlık aranan ifade ("no master password"), son cümle indirileceği yeri söyler (iki Short'tan sonra
  // indirme yoktu; Shorts'ta açıklamadaki bağlantıya basılmıyor). Play 177 ülkede yayında; bilgisayarlar için adres markada.
  // "No cloud" denmez: evden uzaktayken kullanıcının kendi iCloud'u ya da Drive'ı kullanılabilir, söz "bizim sunucumuzda değil".
  'kisa-anaparola': {
    file: 'codeyzer-pass-kisa-anaparola',
    format: SHORT_FORMAT,
    music: SHORT_MUSIC,
    voice: VOICE,
    scenes: [
      {
        id: 'kanca',
        duration: 3.2,
        layout: 'telefon',
        caption: { title: 'No master password. **Just your fingerprint.**' },
        phone: [
          { t: 0, shot: 'tel-kilit' },
          { t: 1.9, shot: 'tel-kasa' },
        ],
        taps: [{ t: 1.6, device: 'phone', target: 'kilidi-ac' }],
        voice: [
          {
            t: 0.2,
            text: 'No master password. Just your fingerprint.',
            say: 'No master password... Just your fingerprint.',
            speed: 0.95,
            tr: 'Ana parola yok. Yalnızca parmak izin.',
          },
        ],
      },
      {
        id: 'cihazlar',
        duration: 3.8,
        layout: 'ikili',
        caption: { title: 'With Codeyzer Pass, your passwords live **only on your devices.**' },
        mac: [{ t: 0, shot: 'mac-kasa' }],
        phone: [{ t: 0, shot: 'tel-kasa' }],
        voice: [
          {
            t: 0.2,
            text: 'With Codeyzer Pass, your passwords live only on your devices.',
            say: 'With Codeyzer Pass... your passwords live only on your devices.',
            tail: 0.4,
            tr: 'Codeyzer Pass’le parolaların yalnızca kendi cihazlarında durur.',
          },
        ],
      },
      {
        id: 'esitleme',
        duration: 4.4,
        layout: 'ikili',
        caption: { title: 'Not on our server. Your phone and computer **sync directly.**' },
        mac: [
          { t: 0, shot: 'mac-kasa-once' },
          { t: 2.0, shot: 'mac-kasa-yeni' },
        ],
        phone: [
          { t: 0, shot: 'tel-yeni' },
          { t: 1.2, shot: 'tel-yeni-kayit' },
        ],
        taps: [{ t: 0.9, device: 'phone', target: 'kaydet' }],
        marks: [{ t: 2.2, until: 4.4, device: 'mac', target: 'yeni-satir' }],
        voice: [
          {
            t: 0.2,
            text: 'Not on our server. Your phone and computer sync directly.',
            say: 'Not on our server... Your phone and computer sync directly.',
            tr: 'Bizim sunucumuzda değil. Telefonun ve bilgisayarın doğrudan eşitlenir.',
          },
        ],
      },
      {
        id: 'play',
        // Müziğin finali son kelimenin arkasında çınlar (video-ses.py)
        duration: 4.4,
        layout: 'ikili',
        caption: { title: 'Search **Codeyzer Pass** on Google Play.' },
        mac: [{ t: 0, shot: 'mac-kasa-yeni' }],
        phone: [0, 1, 2, 3, 4].map((second) => ({ t: second, shot: `tel-kodlar-${second}`, cut: true })),
        brand: { t: 0.6, url: 'pass.codeyzer.com' },
        voice: [{ t: 0.2, text: 'Search Codeyzer Pass on Google Play.', say: 'Search Codeyzer Pass... on Google Play.', tr: "Google Play'de Codeyzer Pass'i ara." }],
      },
    ],
  },
};

/**
 * 4. QR ile eşleşme (22 Aralık 2026): "hesap yok, sunucu yok"un izleyicide doğurduğu soru: cihazlar birbirini nasıl bulur?
 * Analitikten (kisa-sunucusuz, ilk gün): izlenmelerin %17'si ilk saniyeleri geçti (Screen'de %25–35), kalanlar videoyu iki
 * kez döndürdü; açılış zayıf, içerik değil. Bu yüzden açılış hareketle: ilk saniyede "Yeni cihaz"a dokunulur, QR belirir.
 * Trafiğin çoğu YouTube aramasından ("password app", "best password manager"): başlık aranan sözle başlar (magaza/youtube.md).
 * Ad cümlenin başında değil (Chatterbox "Hodizer" okudu, kisa-huawei). "Not through our server": eşleşme aynı Wi-Fi'de
 * cihazdan cihaza (mimari 8), sunucumuz yok.
 */
SHORTS['kisa-qr'] = {
  file: 'codeyzer-pass-kisa-qr',
  format: SHORT_FORMAT,
  music: SHORT_MUSIC,
  voice: VOICE,
  scenes: [
    {
      id: 'kanca',
      duration: 3.4,
      layout: 'ikili',
      caption: { title: 'No account. **So how do your devices connect?**' },
      mac: [
        { t: 0, shot: 'mac-cihazlar' },
        { t: 0.8, shot: 'mac-qr' },
      ],
      phone: [{ t: 0, shot: 'tel-baglan' }],
      taps: [{ t: 0.5, device: 'mac', target: 'yeni-cihaz' }],
      voice: [
        {
          t: 0.2,
          text: 'No account. So how do your devices connect?',
          say: 'No account... So how do your devices connect?',
          speed: 0.95,
          tail: 0.4,
          tr: 'Hesap yok. Peki cihazların nasıl bağlanır?',
        },
      ],
    },
    {
      id: 'qr',
      duration: 4.0,
      layout: 'ikili',
      caption: { title: 'Your computer shows a QR code. **Your phone scans it.**' },
      mac: [{ t: 0, shot: 'mac-qr' }],
      phone: [
        { t: 0, shot: 'tel-baglan' },
        { t: 2.4, shot: 'tel-kod' },
      ],
      voice: [
        {
          t: 0.2,
          text: 'Your computer shows a QR code. Your phone scans it.',
          say: 'Your computer shows a QR code... Your phone scans it.',
          tr: 'Bilgisayarın bir QR kodu gösterir. Telefonun onu okur.',
        },
      ],
    },
    {
      id: 'kod',
      duration: 4.4,
      layout: 'ikili',
      caption: { title: 'Both screens show the same code. **Not through our server.**' },
      mac: [
        { t: 0, shot: 'mac-onay' },
        { t: 2.9, shot: 'mac-cihazlar-iki' },
      ],
      phone: [
        { t: 0, shot: 'tel-kod' },
        { t: 3.1, shot: 'tel-kasa' },
      ],
      taps: [{ t: 2.6, device: 'mac', target: 'onayla' }],
      voice: [
        {
          t: 0.2,
          text: 'Both screens show the same code. Not through our server.',
          say: 'Both screens show the same code... Not through our server.',
          tr: 'İki ekranda da aynı kod görünür. Bizim sunucumuzdan geçmez.',
        },
      ],
    },
    {
      id: 'play',
      // Müziğin finali son kelimenin arkasında çınlar (video-ses.py)
      duration: 4.4,
      layout: 'ikili',
      caption: { title: 'Search **Codeyzer Pass** on Google Play.' },
      mac: [{ t: 0, shot: 'mac-cihazlar-iki' }],
      phone: [0, 1, 2, 3, 4].map((second) => ({ t: second, shot: `tel-kodlar-${second}`, cut: true })),
      brand: { t: 0.6, url: 'pass.codeyzer.com' },
      voice: [{ t: 0.2, text: 'Search Codeyzer Pass on Google Play.', say: 'Search Codeyzer Pass... on Google Play.', tr: "Google Play'de Codeyzer Pass'i ara." }],
    },
  ],
};

/**
 * Reklam videoları (magaza/google-ads.md): Google Ads uygulama kampanyası, önce yalnız Türkiye (kullanıcı, 21 Aralık 2026).
 * Seslendirme yok: Türkçe yapay ses daha önce yetersiz bulundu (kullanıcı: "türkçe sesi kötüydü"), İngilizce ses Türk
 * izleyiciye uymaz. Yalnız müzik ve iri Türkçe yazı; ekranlar Türkçe (`lang: 'tr'`, kendi çalışma klasöründe çekilir:
 * `--cikti calisma/video-tr`). Ses olmadığı için sahneler okumaya göre biraz uzun; söz kisa-anaparola'yla aynı.
 */
export const ADS = {
  'reklam-tr': {
    file: 'codeyzer-pass-reklam-tr',
    lang: 'tr',
    format: SHORT_FORMAT,
    music: SHORT_MUSIC,
    voice: VOICE,
    scenes: [
      {
        id: 'kanca',
        duration: 3.4,
        layout: 'telefon',
        caption: { title: 'Ana parola yok. **Parmak izinle açılır.**' },
        phone: [
          { t: 0, shot: 'tel-kilit' },
          { t: 1.9, shot: 'tel-kasa' },
        ],
        taps: [{ t: 1.6, device: 'phone', target: 'kilidi-ac' }],
      },
      {
        id: 'cihazlar',
        duration: 3.6,
        layout: 'ikili',
        caption: { title: 'Parolaların **yalnızca kendi cihazlarında.**' },
        mac: [{ t: 0, shot: 'mac-kasa' }],
        phone: [{ t: 0, shot: 'tel-kasa' }],
      },
      {
        id: 'esitleme',
        duration: 4.6,
        layout: 'ikili',
        caption: { title: 'Bizim sunucumuzda değil. Telefonun ve bilgisayarın **doğrudan eşitlenir.**' },
        mac: [
          { t: 0, shot: 'mac-kasa-once' },
          { t: 2.0, shot: 'mac-kasa-yeni' },
        ],
        phone: [
          { t: 0, shot: 'tel-yeni' },
          { t: 1.2, shot: 'tel-yeni-kayit' },
        ],
        taps: [{ t: 0.9, device: 'phone', target: 'kaydet' }],
        marks: [{ t: 2.2, until: 4.6, device: 'mac', target: 'yeni-satir' }],
      },
      {
        id: 'play',
        duration: 4.4,
        layout: 'ikili',
        caption: { title: "Google Play'de **Codeyzer Pass**'i ara." },
        mac: [{ t: 0, shot: 'mac-kasa-yeni' }],
        phone: [0, 1, 2, 3, 4].map((second) => ({ t: second, shot: `tel-kodlar-${second}`, cut: true })),
        brand: { t: 0.6, url: 'pass.codeyzer.com' },
      },
    ],
  },
};
