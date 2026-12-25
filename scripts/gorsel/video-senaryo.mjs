// Tanıtım videosunun senaryosu (MAGAZA_GIRISI.md 10.7 › Tanıtım videosu): YouTube ve Play'in "Tanıtım videosu" alanı için
// ~30 saniyelik, 16:9 tek video. Kullanıcının kararı (19 Aralık 2026): Codeyzer Screen'deki gibi İngilizce seslendirme ve ekran
// yazısı, Türkçesi YouTube altyazısı; ses Screen'in Chatterbox "en-B" ayarı (iki ürün aynı sesle konuşur).
//
// Ekranlar uygulamanın kendi arayüzüdür (video-cekim.mjs: Mac ve Android telefon gerçekten eşleşir, örnek kasa). Video Play'de
// de oynar: tek video her yerde doğru kalsın diye anlatım platformdan bağımsızdır (kullanıcı, 19 Aralık 2026): uzaktan
// eşitleme "kendi bulutun" (iCloud ya da Google Drive adı geçmez), Face ID yok; platformlar yalnız kapanış kartında yazılır
// (ses saymaz). Her iddianın dayanağı Play'in
// İngilizce metni (magaza/google-play.md) ve görsellerin başlıkları (basliklar.mjs); ton magaza/guven.md'nin kurallarıyla.
//
// Zamanlar saniye, sahnenin başından. Sahne alanları:
//   layout    'ikili' (MacBook ve telefon yan yana), 'telefon' (yalnız telefon), 'kapanis' (marka kartı)
//   caption   ekran yazısı: title (`**vurgu**`), sub (` · ` ifade sınırı)
//   mac/phone ekranın durumları: [{ t, shot }] (shot: video-cekim.mjs'in çektiği ekran); bir sonrakine yumuşak geçilir
//   taps      dokunma halkası: { t, device: 'mac' | 'phone', target } (target: çekimin o ekranda ölçtüğü kutu)
//   marks     vurgu çerçevesi: { t, until, device, target } (yeni gelen kaydın satırı)
//   voice     seslendirme: { t, text, tr, say?, speed?, tail? } (tr: Türkçe altyazı; say: motora giden okunuş; speed:
//             satırın hızı; tail: son sözcükten sonra bırakılan pay, sn); satırlar üst üste binmez, ses köprüsü gerekirse kaydırır

export const VIDEO = { width: 1920, height: 1080, fps: 60, transition: 0.5 };

/** Müziğin kazancı (Screen'in videolarıyla aynı: konuşmanın 10 dB altına eşitlenmiş fonun 0,8'i). */
export const MUSIC_VOLUME = 0.8;

/**
 * Pass'in kendi müziği (Screen'in musicbed'iyle üretilir, ama Screen'in hiçbir ruh hâli değil; kullanıcı, 19 Aralık 2026:
 * "pass için daha farklı bir müzik olsun"; ilk sürüm Screen'in "bright"ıydı ve dört akorluk döngü 14 kez aynı dönüyordu).
 * Mi minör, i–VI–III–VII: serin, sakin, kendinden emin. Ses köprüsü bu ruh hâlini musicbed'e kendi adıyla ekler ve fonu
 * bölümlere ayırır: finalden geriye 4'er ölçü, sakin giriş (nefes), nakarat, bir ton yükselen son nakarat, kartta
 * final. Final son kelimenin hemen arkasındadır (ses köprüsü yerleştirir); tempo üç bölüm finale tam otursun diye ondan
 * hesaplanır (bars).
 */
export const MUSIC = {
  mood: { chords: ['Em9', 'Cmaj7', 'Gadd9', 'Dsus2'], drums: 'half', arp: 'updown', lp: 1450, bass: 'quarters' },
  bars: 12,
  seed: 3,
};

/**
 * Chatterbox ayarları: Screen'in İngilizce videolarındaki "en-B" (stories/en/genel-tanitim.toml › [voice]). Okunuş
 * sözlüğü yalnız sese gider, altyazıya değil: "Codeyzer" Screen'deki gibi "Codeizer" okunur.
 */
export const VOICE = { engine: 'chatterbox', lang: 'en', exaggeration: 0.7, cfg_weight: 0.4, seed: 1, lexicon: { Codeyzer: 'Codeizer', QR: 'Q-R' } };

export const SCENES = [
  {
    id: 'giris',
    duration: 6.2,
    layout: 'ikili',
    caption: { title: 'Your passwords, **only on your devices**', sub: 'No server · No account · No master password' },
    mac: [{ t: 0, shot: 'mac-kasa' }],
    phone: [{ t: 0, shot: 'tel-kasa' }],
    voice: [
      // Kanca soru, cevabı ürün (Screen'in girişi gibi). İlk sürüm iki düz cümleydi ("A password manager with no server.");
      // Chatterbox kısa düz cümleyi aceleyle okuyor (8 kelime 1,5 sn), kullanıcı "tuhaf" buldu (19 Aralık 2026)
      { t: 0.3, text: 'Where do your passwords live?', speed: 0.9, tr: 'Parolaların nerede duruyor?' },
      { t: 2.3, text: 'With Codeyzer Pass, only on your own devices.', say: 'With Codeyzer Pass... only on your own devices.', speed: 0.9, tail: 0.45, tr: 'Codeyzer Pass’le yalnızca kendi cihazlarında.' },
    ],
  },
  {
    id: 'kilit',
    duration: 5.0,
    layout: 'telefon',
    caption: { title: '**No master password** to remember', sub: 'Your fingerprint or screen lock opens the vault' },
    phone: [
      { t: 0, shot: 'tel-kilit' },
      { t: 2.5, shot: 'tel-kasa' },
    ],
    taps: [{ t: 2.2, device: 'phone', target: 'kilidi-ac' }],
    voice: [
      {
        t: 0.3,
        text: 'No master password to remember. Your fingerprint or screen lock opens it.',
        tr: 'Hatırlaman gereken bir ana parola yok. Kasayı parmak izin ya da ekran kilidin açar.',
      },
    ],
  },
  {
    id: 'eslesme',
    duration: 6.8,
    layout: 'ikili',
    caption: { title: 'Add a device with **a QR code**', sub: 'Both screens show the same security code' },
    mac: [
      { t: 0, shot: 'mac-cihazlar' },
      { t: 1.0, shot: 'mac-qr' },
      { t: 2.6, shot: 'mac-onay' },
      { t: 5.0, shot: 'mac-cihazlar-iki' },
    ],
    phone: [
      { t: 0, shot: 'tel-baglan' },
      { t: 2.6, shot: 'tel-kod' },
      { t: 5.2, shot: 'tel-kasa' },
    ],
    taps: [
      { t: 0.7, device: 'mac', target: 'yeni-cihaz' },
      { t: 4.6, device: 'mac', target: 'onayla' },
    ],
    voice: [
      { t: 0.3, text: 'Add your phone by scanning the QR code on your computer.', tr: 'Bilgisayarındaki QR kodunu okutarak telefonunu ekle.' },
      { t: 3.6, text: 'Both screens show the same security code.', tr: 'İki ekranda da aynı güvenlik kodu görünür.' },
    ],
  },
  {
    id: 'esitleme',
    duration: 6.6,
    layout: 'ikili',
    caption: { title: 'Your devices **sync with each other**', sub: 'Device to device on the same Wi-Fi · Through your own cloud when you’re away' },
    mac: [
      { t: 0, shot: 'mac-kasa-once' },
      { t: 2.2, shot: 'mac-kasa-yeni' },
    ],
    phone: [
      { t: 0, shot: 'tel-yeni' },
      { t: 1.4, shot: 'tel-yeni-kayit' },
    ],
    taps: [{ t: 1.0, device: 'phone', target: 'kaydet' }],
    marks: [{ t: 2.4, until: 6.2, device: 'mac', target: 'yeni-satir' }],
    voice: [
      { t: 0.3, text: 'Your devices sync directly on the same Wi-Fi,', tr: 'Cihazların aynı Wi-Fi ağında doğrudan eşitlenir;' },
      // "Kendi bulutun": iPhone ile Mac'te iCloud, Android'de ve bilgisayarda Google Drive (3.9, 3.12); tek video her mağazada doğru kalsın
      { t: 2.8, text: 'or through your own cloud when you’re away.', tr: 'evden uzaktayken kendi bulutunun üzerinden.' },
    ],
  },
  {
    id: 'kodlar',
    duration: 4.8,
    layout: 'telefon',
    caption: { title: 'Two-factor codes **next to your passwords**', sub: 'Scan the site’s QR code or paste the setup key' },
    phone: [0, 1, 2, 3, 4].map((second) => ({ t: second, shot: `tel-kodlar-${second}`, cut: true })),
    voice: [{ t: 0.3, text: 'Two-factor codes live right next to your passwords.', tr: 'Doğrulama kodları parolalarının hemen yanında durur.' }],
  },
  {
    id: 'kapanis',
    // Ses köprüsü müziğin finalini son kelimenin hemen arkasına koyar; final çınlayıp kararmayla söner (en az 1,8 sn)
    duration: 6.0,
    layout: 'kapanis',
    card: { tagline: 'Your vault, only on your devices.', facts: 'No account · No analytics · Source available', platforms: 'Android · iPhone · HarmonyOS · Mac · Windows · Linux', url: 'pass.codeyzer.com' },
    // Tek akan cümle, girişteki soruya ("Where do your passwords live?") cevap. Önceki iki kısa satır ("Get Codeyzer Pass." ·
    // "On your phone and your computer.") arada durup kesik kesik bitiyordu (kullanıcı, 19 Aralık 2026); platformlar kartta
    voice: [
      {
        t: 0.3,
        text: 'Get Codeyzer Pass, and keep your passwords on your own devices.',
        speed: 0.92,
        // Son sözcüğün payı: varsayılan (0,22 sn) "devices"ın sonundaki s'yi kesiyordu (kullanıcı, 19 Aralık 2026)
        tail: 0.45,
        tr: 'Codeyzer Pass’i edin, parolaların kendi cihazlarında kalsın.',
      },
    ],
  },
];

/** Sahnelerin başlangıçları ve toplam süre. */
export function timeline(scenes = SCENES) {
  let start = 0;
  const placed = scenes.map((scene) => {
    const item = { ...scene, start };
    start += scene.duration;
    return item;
  });
  return { scenes: placed, duration: Math.round(start * 1000) / 1000 };
}

/** Bütün seslendirme satırları, videonun mutlak zamanıyla (ses köprüsünün girdisi). */
export function voiceLines(scenes = SCENES) {
  return timeline(scenes).scenes.flatMap((scene, index) => (scene.voice ?? []).map((line) => ({ ...line, t: Math.round((scene.start + line.t) * 1000) / 1000, scene: index })));
}

/** Çekilmesi gereken ekranlar ve her birinde ölçülecek kutular (video-cekim.mjs bunları üretir; test eksikleri yakalar). */
export function neededShots(scenes = SCENES) {
  const shots = new Map();
  const want = (shot, device) => {
    if (!shots.has(shot)) shots.set(shot, { device, targets: new Set() });
    return shots.get(shot);
  };
  for (const scene of scenes) {
    for (const device of ['mac', 'phone']) for (const { shot } of scene[device] ?? []) want(shot, device);
    // Dokunma ve vurgu, o anda ekranda olan durumun kutusunu kullanır
    for (const { t, device, target } of [...(scene.taps ?? []), ...(scene.marks ?? [])]) {
      const states = scene[device] ?? [];
      const current = [...states].reverse().find((state) => state.t <= t);
      if (!current) throw new Error(`${scene.id}: ${t} sn'de ${device} ekranı yok`);
      want(current.shot, device).targets.add(target);
    }
  }
  return shots;
}
