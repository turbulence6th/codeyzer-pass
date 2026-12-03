/**
 * Uygulamanın açılış argümanları (inceleme bulgusu H2). Paketli uygulama yalnız kendi argümanlarıyla açılır: girişte gizli
 * açılış, profil ve kendisine açtırılan bağlantılar. Chromium komut satırını kendisi ayrıştırır; tek tireli yazımı
 * (-remote-debugging-port), Windows'ta / ile başlayanı ve büyük harfliyi de anahtar sayar. Tanınmayan anahtarla açılan
 * uygulama; hata ayıklama portu, vekil sunucu ya da TLS anahtar günlüğü gibi Chromium anahtarlarıyla açık kasayı dışarı
 * açabilirdi: paketli uygulamada bilinmeyen her anahtar açılışı durdurur.
 *
 * Geliştirme çalıştırması (`electron .`) bu denetimin dışındadır; test ve geliştirme kipleri yalnız oradadır
 * (developmentRun).
 */

/**
 * Paketli uygulamanın tanıdığı anahtarlar: girişte gizli açılış (main.ts › HIDDEN_START_FLAG), profil ve Windows kurulumunun
 * güncellemeden sonra uygulamayı açarken verdiği `--updated` (electron-builder'ın NSIS şablonu › StartApp: bitiş sayfasının
 * "çalıştır" kutusu ve sessiz kurulumun --force-run'ı). `--updated` Chromium'un anahtarı değildir, bir şey açmaz; tanınmayınca
 * güncellemeden sonra uygulama açılır açılmaz kapanıyordu (4.0.2'ye kadar; Windows 11'de 3 Aralık 2026'da denendi).
 */
const ALLOWED_SWITCHES = [/^--gizli$/, /^--profil=[a-z0-9-]{1,16}$/i, /^--updated$/];
/** Uygulamaya açtırılan bağlantılar: Windows ve Linux'ta argüman olarak gelir (macOS'ta open-url olayıyla). */
const LINK = /^(codeyzer-pass|otpauth|otpauth-migration):/i;

/**
 * Geliştirme çalıştırması mı: uygulama Electron'un varsayılan uygulamasıyla klasörden açıldı (`electron .`). Dosya adına
 * bakan `app.isPackaged` değil: o yalnız programın adının "electron" olmamasına bakar, adı değiştirilen paketli programda
 * yanılır (inceleme bulgusu H3). Paket onlyLoadAppFromAsar sigortasıyla derlenir (package.json › build.electronFuses):
 * paketli program varsayılan uygulamayı hiç çalıştırmaz, bu değer orada hiçbir zaman true olmaz.
 */
export function developmentRun(defaultApp: boolean | undefined): boolean {
  return defaultApp === true;
}

/**
 * Paketli uygulamanın kabul etmediği argümanlar (boşsa açılış sürer). args: process.argv'nin programdan sonrası.
 * Anahtar olmayan argümanlar (Chromium'un konum argümanları) bir şey açmaz; yalnız anahtarlar denetlenir.
 */
export function launchViolations(args: readonly string[], platform: NodeJS.Platform): string[] {
  return args.filter((arg) => {
    if (LINK.test(arg) || ALLOWED_SWITCHES.some((rule) => rule.test(arg))) return false;
    // Eski macOS'ta Finder'ın verdiği süreç seri numarası
    if (platform === 'darwin' && /^-psn_\d+_\d+$/.test(arg)) return false;
    return arg.startsWith('-') || (platform === 'win32' && arg.startsWith('/'));
  });
}
