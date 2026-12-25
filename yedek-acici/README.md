English · [Türkçe](#türkçe)

# Codeyzer Pass backup opener

A single HTML page that opens a Codeyzer Pass encrypted backup file (`codeyzer-pass-yedek-….json`) without the app. It shows your items on screen: title, address, username, password (hidden until you show it), the verification code's setup key and the current code, and the item's note (hidden until you show it). Even without the app, your passwords stay with you.

## Usage

1. Save the opener next to your backup: when Codeyzer Pass saves a backup it offers **Save opener too**; Settings › Backup › **Save the backup opener** saves the same file. [`yedek-acici.html`](yedek-acici.html) in this repository is the same file. Open the saved `yedek-acici.html` in your browser (double-click it); no internet connection is needed.
2. Choose the backup file, type the backup's password and press "Open backup".
3. Open an item to see its fields; the password and the setup key appear when you choose "Show". "Close" releases what was opened.

The page is in Turkish and English and opens in your browser's language (switch it at the top right). An up-to-date Chrome, Edge, Firefox or Safari is enough.

## Security

- **Display only:** there is no export. Items are shown on screen only; the opener writes nothing to a file, the clipboard or the browser's storage (localStorage, IndexedDB, cookies), has no download or copy button, and items don't appear on a printed page. An item's password and code enter the page only when the item is opened, and leave when it's closed.
- **No network:** the page is a single file, loads no external resources (fonts, scripts, styles) and sends no requests anywhere. Its Content Security Policy (`default-src 'none'`) enforces this in the browser too. To check, look at the Network tab in your browser's developer tools, or turn off your internet connection and open it.
- **WebCrypto only:** PBKDF2-SHA-256, AES-256-GCM and HMAC for verification codes; no third-party library.
- **Readable:** the code isn't minified; the page's source shows what it does. Values always enter the page as plain text.

The backup file format: [YEDEK_VE_KURTARMA.md](../dokumanlar/YEDEK_VE_KURTARMA.md) 3.13. The format is documented; you can write an opener in another language too.

## Development

- When you change the script or the styles, refresh the hashes in the Content Security Policy: `node yedek-acici/csp.mjs` (if they aren't refreshed, the browser won't run the script).
- Tests: `npx vitest run src/__tests__/yedek-acici` (backups made by the app and produced independently of it, no network, no writing out, and the policy) and in a real browser `npm run test:tarayici` (the page opened from a file and from a server, network requests, the download folder and storage, printing, screenshots).
- The app copies this file into its package unchanged at build time (`scripts/yedek-acici/paket.mjs`; `paket.test.mjs` checks that the copy is byte-for-byte identical), and users save it from the app next to their backup. The opener isn't published on the website: the website can go away, but an installed app can't be taken back.

## License

This folder is MIT-licensed ([LICENSE](LICENSE)); the license text is also written in the page itself. The Codeyzer Pass app's code is FSL-1.1-ALv2; the opener takes no code from it and was written independently from the backup's documented format. The names "Codeyzer" and "Codeyzer Pass" aren't covered by the license as trademarks ([TRADEMARKS.md](../TRADEMARKS.md)).

---

## Türkçe

[English](#codeyzer-pass-backup-opener) · Türkçe

**Codeyzer Pass yedek açıcı**

Codeyzer Pass'in şifreli yedek dosyasını (`codeyzer-pass-yedek-….json`) uygulama olmadan açan tek bir HTML sayfası. Kayıtları ekranda gösterir: başlık, adres, kullanıcı adı, parola (gizlenir, gösterilir), doğrulama kodunun kurulum anahtarı, o anki kod ve kaydın notu (gizlenir, gösterilir). Uygulama olmasa da parolaların sende kalır.

### Kullanım

1. Açıcıyı yedeğinin yanına kaydet: Codeyzer Pass yedeği kaydedince **Açıcıyı da kaydet**'i önerir; Ayarlar › Yedekleme › **Yedek açıcıyı kaydet** de aynı dosyayı kaydeder. Depodaki [`yedek-acici.html`](yedek-acici.html) aynı dosyadır. Kaydettiğin `yedek-acici.html`'i tarayıcıda aç (çift tıkla); internet gerekmez.
2. Yedek dosyasını seç, yedeğin parolasını yaz, "Yedeği aç"a bas.
3. Bir kaydı açınca alanları görünür; parola ve kurulum anahtarı "Göster" denince açılır. "Kapat" açılan içeriği bırakır.

Arayüz Türkçe ve İngilizcedir, tarayıcının diline göre açılır (sağ üstten değişir). Güncel Chrome, Edge, Firefox ya da Safari yeter.

### Güvenlik

- **Yalnız görüntüler:** dışa aktarma yoktur. Kayıtlar yalnız ekranda gösterilir; açıcı dosyaya, panoya ya da tarayıcının deposuna (localStorage, IndexedDB, çerez) bir şey yazmaz, indirme ve kopyalama düğmesi yoktur, yazdırılan sayfaya kayıtlar girmez. Bir kaydın parolası ve kodu ancak kayıt açılınca sayfaya girer, kapanınca çıkar.
- **Ağa bağlanmaz:** sayfa tek dosyadır, dış kaynak (yazı tipi, betik, stil) yüklemez ve hiçbir yere istek atmaz. İçerik güvenliği politikası (`default-src 'none'`) bunu tarayıcıya da dayatır. Sınamak için tarayıcının geliştirici araçlarındaki Ağ sekmesine bak ya da internet bağlantını kapatıp aç.
- **Yalnız WebCrypto:** PBKDF2-SHA-256, AES-256-GCM ve doğrulama kodları için HMAC; üçüncü taraf kütüphane yok.
- **Okunabilir:** kod küçültülmemiştir; sayfanın kaynağı ne yaptığını gösterir. Değerler sayfaya hep düz metin olarak girer.

Yedek dosyasının biçimi: [YEDEK_VE_KURTARMA.md](../dokumanlar/YEDEK_VE_KURTARMA.md) 3.13. Biçim belgelidir; açıcıyı başka bir dilde de yazabilirsin.

### Geliştirme

- Betiği ya da stili değiştirince içerik güvenliği politikasındaki özetleri yenile: `node yedek-acici/csp.mjs` (yenilenmezse tarayıcı betiği çalıştırmaz).
- Testler: `npx vitest run src/__tests__/yedek-acici` (uygulamanın aldığı ve uygulamadan bağımsız üretilen yedekler, ağsızlık, dışarı yazmama ve politika) ve gerçek tarayıcıda `npm run test:tarayici` (dosyadan ve sunucudan açılan sayfa, ağ istekleri, indirme klasörü ve depolar, yazdırma, ekran görüntüleri).
- Uygulama bu dosyayı derlemede paketine olduğu gibi kopyalar (`scripts/yedek-acici/paket.mjs`; kopyanın bayt bayt aynı olduğunu `paket.test.mjs` sınar), kullanıcı onu uygulamadan yedeğin yanına kaydeder. Açıcı tanıtım sitesinde yayımlanmaz: site kapanabilir, yüklü uygulama silinemez.

### Lisans

Bu klasör MIT lisanslıdır ([LICENSE](LICENSE)); lisans metni sayfanın kendisinde de yazılıdır. Codeyzer Pass uygulamasının kodu FSL-1.1-ALv2'dir; açıcı ondan kod almaz, yedeğin belgeli biçiminden bağımsız yazılmıştır. "Codeyzer" ve "Codeyzer Pass" adları marka olarak lisansa dahil değildir ([TRADEMARKS.md](../TRADEMARKS.md)).
