# Chrome Web Store mağaza girişi

Codeyzer Pass Chrome eklentisinin Web Store sayfasının tek kaynağı bu belgedir. Web Store'un mağaza sayfası için API'si yok (API yalnız paket yükler ve yayınlar): metinler, izin gerekçeleri ve veri beyanı Developer Dashboard'a buradan elle yapıştırılır.

- **Yükleme (API):** `npm run magaza -- chrome-web-store` PROVA: öğenin durumunu okur, yerel paketin sürümüyle karşılaştırır; `--commit` paketi taslağa yükler, incelemeye göndermez (`scripts/magaza/chromeWebStore.mjs`). Mağaza sayfası, gizlilik sekmesi ve dağıtım API'de yok.
- **Mağaza sayfası ve gizlilik (tarayıcıdan):** `npm run magaza -- chrome-panel` PROVA, `--commit` yazar ve taslağı kaydeder, `--gorseller` görselleri de değiştirir (`scripts/magaza/chromePanel.mjs`; giriş bir kez `node scripts/magaza/tarayici.mjs giris <adres>`). Belgenin aşağıdaki bölümleri betiğin kaynağıdır.
- **Paket:** `npm run build && node scripts/magaza/chrome-paket.mjs` → `magaza/paket/codeyzer-pass-chrome-<sürüm>.zip` (git'e girmez). Manifestteki `key` çıkarılır: Web Store `key`'li paketi kabul etmez, kimliği kendisi verir. Betik sürümün `package.json`'la aynı olduğunu ve manifestin andığı dosyaların pakette olduğunu denetler.
- **Görseller:** `npm run build && node scripts/gorsel/gorsel.mjs chrome` (`dokumanlar/MAGAZA_GIRISI.md` 10.7 › Görseller) iki dilde üretir, çıktı çalışma klasöründedir; `node scripts/gorsel/gorsel.mjs tasi magaza --commit` `magaza/ekran-goruntuleri/chrome/`'a taşır (git'e girmez): `simge-128.png` (96 px'lik simge, her yanda 16 px saydam pay: Web Store'un kuralı), `<dil>/kucuk-tanitim.png` (440×280, zorunlu), `<dil>/ekran/` ekran görüntüleri (1280×800, 1–5: alan içi liste, kaydetme önerisi, doğrulama kodu listesi; `scripts/magaza/chrome-ekran-goruntuleri.ts`). Gerçek eklenti, gerçek Chromium (Playwright'ınki); bilgisayardaki uygulamanın yerine tarayıcı testlerinin sahte köprüsü uydurma hesaplar verir, kasaya dokunulmaz. Örnek site markasızdır, tarayıcının ad çözme kuralıyla `ornek.com` adıyla açılır; sayfa 640×400 noktada iki kat ölçekle çizilir.
- **Ad ve kısa açıklama** paketin dil dosyalarından gelir (`public/_locales/<dil>/messages.json`; kısa açıklama en çok 132 karakter). Ad düz `Codeyzer Pass`'tir, arama eki yoktur (kullanıcının kararı, 30 Kasım 2026: uygulamanın adı her yerde `Codeyzer Pass`, ek yalnız mağazanın kendi başlık alanında). Web Store'un ayrı bir başlık alanı yok: mağazadaki ad eklentinin adıdır ve Chrome'un eklenti listesinde de görünür, bu yüzden ek burada kullanılamaz. Arama için kısa ve uzun açıklama kalır. Web Store bir dilin sayfasını ancak pakette o dil varsa açar: `en` (varsayılan: başka dilde Chrome kullanan da İngilizceyi görür, uygulamanın bilinmeyen dilde İngilizceye düşmesiyle aynı; AGENTS.md 16) ve `tr`.

Kurallar:
- Görünen metinlerde kayıt "parola"dır, "şifre" sadece şifreleme için (AGENTS.md 5.9).
- Eklenti bilgisayardaki uygulamayla çalışır, kasayı tutmaz: metin bunu açıkça söyler. İnceleme eklentiyi uygulamasız kurar; uygulamanın indirme adresi yayında değilken incelemeye gönderilmez.
- Gizlilik uygulamaları sekmesindeki beyanlar sitedeki gizlilik politikasıyla (`/en/privacy/` › "Chrome extension") aynı şeyi söyler (AGENTS.md: gizlilik politikası uygulamayı birebir anlatır).

## Elle yapılanlar

- Geliştirici hesabı (bir kerelik kayıt ücreti, iki adımlı doğrulama, iletişim e-postası doğrulaması; AB'deki tacir beyanı: tacir, Google Play ve App Store'la aynı (kullanıcının kararı, 2 Aralık 2026); iletişim bilgisi AB'deki mağaza sayfasında görünür).
- Öğe: Codeyzer Pass'in yıllar önce açılmış öğesi var (v3'ün eklentisi, son sürüm 1.3.3; v3'ün sunucusu Kasım 2026'da kapandığı için çalışmıyor). Yeni öğe açılmaz (aynı geliştiricinin aynı ad ve işteki iki eklentisi spam sayılabilir), 4.0.0 onun üstüne yüklenir: yayınlanınca eski kurulumlar v4'e geçer. Yükleme taslaktır, yayındaki sürüm incelemeye gönderilip onaylanana kadar değişmez.
- API için (bir kez): servis hesabının Google Cloud projesinde Chrome Web Store API etkinleştirilir; panelin Hesap bölümüne servis hesabının e-postası eklenir (Web Store yayıncı başına tek servis hesabına izin verir; panel hesabında iki adımlı doğrulama şart). Yayıncı ve öğe kimliği aşağıdaki Ayarlar'a yazılır.
- **Kimlik:** Web Store kimliği kendisi verir (32 harf, öğenin adresinde de görünür); v4'ün geliştirme kimliği (`afilhpmo…`, manifestteki `key`) Ekim 2026'da üretildi, eski öğeninkinden farklıysa mağaza kimliği köprünün izin listesine eklenir: `desktop/src/extensionBridge.ts › EXTENSION_ORIGINS` (`chrome-extension://<kimlik>/`, bölüm 6.5); mağazadan kurulan eklenti ancak bu kimliği tanıyan masaüstü sürümüyle bağlanır.
- Mağaza sayfası (iki dil), gizlilik uygulamaları, dağıtım: aşağıdaki bölümlerden.

## Ayarlar

Biçim katıdır: her satır `- Ad: \`değer\``. `npm run magaza -- chrome-web-store` yalnız yayıncı ve öğe kimliğini okur (yayıncı kimliği: Developer Dashboard › Yayıncı › Ayarlar; öğe kimliği: öğenin Paket sekmesi ya da mağaza adresindeki 32 harf); diğerleri panele elle girilir. Kategori parola yöneticilerininki, panelde göründüğü adıyla (İngilizce panelde Make Chrome Yours › Privacy & Security). Gizlilik politikası İngilizce: Google'ın inceleme ekibi İngilizce çalışır, sayfanın dil menüsü Türkçeye geçirir. Resmi adres isteğe bağlı (codeyzer.com Search Console'da alan adı mülkü olarak doğrulanmış).

- Kategori: `Gizlilik ve Güvenlik`
- Diller: `en (varsayılan), tr`
- Fiyat: `ücretsiz`
- Ana sayfa adresi: `https://pass.codeyzer.com/`
- Destek adresi: `https://pass.codeyzer.com/en/support/`
- Gizlilik politikası adresi: `https://pass.codeyzer.com/en/privacy/`
- Resmi adres: `https://pass.codeyzer.com/`
- Yayıncı kimliği: `10b3609c-6393-4725-a374-8e16b75e0b5e`
- Öğe kimliği: `dbbjgbbdbfjpckknlppoalklnmkohhln`

## Türkçe (`tr`)

### Açıklama

```text
Codeyzer Pass, sunucusu olmayan bir parola yöneticisi. Bu eklenti Chrome'da, bilgisayarındaki Codeyzer Pass uygulamasının (Mac ya da Windows) kasasından doldurur. Eklenti parola saklamaz: kasa bilgisayarındaki uygulamada, şifreli durur.

GİRİŞ ALANINDA ÖNERİR
• Giriş alanına tıkla, açık sitenin hesapları alanın altında çıkar; seçtiğin hesap tek tıkla dolar.
• Araç çubuğundaki düğmeden açık sitenin hesaplarını gör, kullanıcı adını ya da parolayı kopyala.
• Önce kullanıcı adı, sonra parola isteyen girişlerde parola adımı da dolar.
• İki adımlı doğrulama kodunu sitenin kod alanına doldurur.

PAROLAYI KAYDETMEYİ ÖNERİR
• Yeni bir sitede giriş yaptığında ya da parolanı değiştirdiğinde kasaya kaydetmeyi önerir.
• Bir siteyi "bu sitede sorma" listesine ekleyebilirsin.

GÜVENLİK
• Eklenti yalnızca aynı bilgisayardaki Codeyzer Pass uygulamasıyla, Chrome'un yerel mesajlaşmasıyla konuşur; internete bağlanmaz.
• İlk bağlantıda bilgisayardaki uygulamada onay istenir; kasa kilitliyse uygulama Touch ID ya da Windows Hello ile açtırır.
• Parola yalnızca seçtiğin hesap için alınır; sayfanın içeriği hiçbir yere gönderilmez.

DİĞER CİHAZLARINLA EŞİTLENİR
• Bilgisayarındaki kasa iPhone ve Android uygulamalarıyla aynı ağda doğrudan, evden uzaktayken iCloud ya da Google Drive'daki gizli kutundan uçtan uca şifreli eşitlenir.

TOPLANACAK BİR ŞEY YOK
Hesap yok, analitik yok, reklam yok; bizim sunucumuz yok.

GEREKLİ: Codeyzer Pass'in Mac ya da Windows uygulaması. Chrome, Brave, Edge ve Opera'da çalışır.
```

## English (`en`)

### Description

```text
Codeyzer Pass is a password manager without a server. This extension fills in Chrome from the vault of the Codeyzer Pass app on your computer (Mac or Windows). The extension stores no passwords: the vault stays in the app on your computer, encrypted.

SUGGESTS RIGHT IN THE LOGIN FIELD
• Click a login field and the current site's accounts appear below it; the account you pick fills in with one click.
• Use the toolbar button to see the current site's accounts and copy a username or password.
• On sign-ins that ask for the username first and the password next, the password step fills in too.
• Fills two-factor verification codes into the site's code field.

OFFERS TO SAVE PASSWORDS
• When you sign in to a new site or change your password, it offers to save it to your vault.
• You can put a site on the "don't ask on this site" list.

SECURITY
• The extension talks only to the Codeyzer Pass app on the same computer, through Chrome's native messaging; it never connects to the internet.
• The first connection asks for your approval in the app on your computer; if the vault is locked, the app unlocks it with Touch ID or Windows Hello.
• A password is fetched only for the account you pick; page contents are never sent anywhere.

SYNCS WITH YOUR OTHER DEVICES
• The vault on your computer syncs end-to-end encrypted with the iPhone and Android apps: directly on the same network, and through your hidden box in iCloud or Google Drive when you're away from home.

NOTHING TO COLLECT
No account, no analytics, no ads; we have no server.

REQUIRES: the Codeyzer Pass app for Mac or Windows. Works in Chrome, Brave, Edge and Opera.
```

## Gizlilik uygulamaları

Panelde İngilizce yazılır (inceleme İngilizce). `npm run magaza -- chrome-panel` bu bölümü okur: biçim katıdır (`###` başlıkları, tek amaç bir `text` kod bloğu, diğerleri `- Ad: \`değer\`` satırları). İzin adları panelin "<izin> gerekçesi" alanlarıdır; "Ana makine izni" içerik betiğinin bütün sitelerde çalışmasıdır (`<all_urls>`). Veri kullanımında yalnız `evet` olanlar işaretlenir, diğerleri kaldırılır; adlar panelin Türkçe etiketleridir (İngilizce panelde karşılıkları: Authentication information, Website content). Üç onay her zaman işaretlenir: veriler izin verilen kullanımlar dışında üçüncü taraflara satılmaz ya da aktarılmaz, eklentinin tek amacıyla ilgisiz bir amaçla kullanılmaz, kredi değerliliğini belirlemek ya da borç vermek için kullanılmaz. Uzaktan kod sorusu bu öğenin panelinde yok (Kasım 2026); çıkarsa cevap hayır: bütün kod pakette.

### Tek amaç

```text
Codeyzer Pass is a password manager. The extension fills and saves login credentials on websites, using the vault in the Codeyzer Pass desktop app on the same computer.
```

### İzin gerekçeleri

- activeTab: `Shows the accounts of the site in the current tab and fills its login form when the user opens the extension.`
- alarms: `Wakes the background service worker so that a login held for the "save password" offer is deleted after two minutes.`
- nativeMessaging: `The extension keeps no vault; it talks to the Codeyzer Pass desktop app on the same computer through native messaging. This is its only connection.`
- storage: `Stores the key that pairs the extension with the desktop app and the user's "don't ask on this site" list; keeps a just-entered login in memory (session storage) for at most two minutes to offer saving it.`
- favicon: `Takes the icon of a site being saved from Chrome's own favicon cache, so the extension never requests anything from websites.`
- webNavigation: `Finds the frames of the current tab, so a login form inside a frame from another domain is matched to the right site.`
- privacy: `Optional, requested only when the user presses the button for it: turns off Chrome's own password saving and form autofill, so two password managers don't compete.`
- Ana makine izni: `The content script finds login fields on the websites the user visits, fills them when the user picks an account and offers to save new passwords. Page contents are never sent anywhere.`

### Veri kullanımı

İşaretlenenler yalnız aynı bilgisayardaki Codeyzer Pass uygulamasına gider (kullanıcı adı ve parola doldurmak ve kaydetmek için, giriş formlarının alanları alanı bulmak için); geliştiriciye ya da başka birine ulaşmaz.

- Kimlik doğrulama bilgileri: `evet`
- Web sitesi içeriği: `evet`

## Dağıtım

- Görünürlük: Herkese açık (yayına alınırken). Taslakta değişmez.
- Bölgeler: bütün bölgeler.

## Test talimatları

Panelde öğenin "Test instructions" bölümü, inceleyici için, İngilizce. Kullanıcı adı ve parola alanları boş kalır (hesap yok); metin "Additional instructions"a girer (3 Aralık 2026'da ilk gönderimde boş bulundu). Eklenti Linux'ta henüz çalışmadığı için (site: "Chrome eklentisi Mac'te ve Windows'ta ... çalışır; Linux'ta henüz yok") inceleme Mac'e ya da Windows'a yönlendirilir; Linux eklentiyle çalışınca bu satır güncellenir.

```text
No account or test credentials are needed: Codeyzer Pass is a password manager without a server or accounts. The extension stores no passwords; it fills and saves logins with the vault of the Codeyzer Pass desktop app on the same computer, which it reaches only through Chrome's native messaging.

Please test on macOS or Windows: the extension doesn't work with the Linux version of the desktop app yet.

1. Install the desktop app from https://pass.codeyzer.com/ (or https://github.com/turbulence6th/codeyzer-pass/releases/latest): macOS 13 or later on Apple silicon (DMG) or Windows 10 or 11 x64 (installer, asks for administrator approval).
2. Open the app, choose "Create new vault", enter any device name and choose "Create vault". The vault is unlocked with the system's own verification: Touch ID or the Mac password, or Windows Hello.
3. Add an item with "New item": a website (for example https://github.com/login), a username and a password.
4. Click the Codeyzer Pass icon in Chrome's toolbar and choose "Pair with the desktop app" ("Pair with the Mac app" on a Mac). The desktop app opens a window that shows the same code as the popup; approve it there. This is needed once per browser.
5. Open the item's login page and click into the username field: a Codeyzer Pass icon appears at the right of the field. Click it and pick the account to fill the form. The toolbar popup also lists the site's accounts, fills them, and copies passwords and two-factor codes.
6. Sign in on a site with a username and password that aren't in the vault: the extension offers to save them into the desktop app's vault.

Without the desktop app, the popup says "The desktop app isn't running" and offers "Download the app". The extension makes no network requests of its own and never sends page contents anywhere.
```
