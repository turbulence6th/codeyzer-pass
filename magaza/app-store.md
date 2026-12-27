# App Store (iOS) mağaza girişi

Codeyzer Pass'in App Store sayfasının tek kaynağı bu belgedir. `npm run magaza -- app-store` belgeyi okur, App Store Connect'teki halle karşılaştırır ve farkı yazar; hiçbir şey göndermez (prova). `--commit` ile yazar. İncelemeye göndermez.

Biçim katıdır, araç ayrıştırır (biçim bozulursa durur): `## Ayarlar`, dil bölümleri (`## Türkçe (`tr`)`), `## İnceleme notları`, `## Yaş derecelendirmesi`. Dil bölümünde her alan bir `###` başlığıdır ve altında tek bir `text` kod bloğu durur; başlıktaki parantez (sınır) bilgi içindir. Belgede olmayan alana dokunulmaz. Başka `##` bölümleri (bunun gibi açıklamalar) okunmaz.

Kurallar (testler denetler: `scripts/magaza/appStore.test.mjs`):
- Metinlerde Android, HarmonyOS ya da başka bir mobil platformun adı geçmez (App Store Yönergeleri 2.3.10); anahtar kelimelerde başka uygulamaların adı geçmez (2.3.7).
- Görünen metinlerde kayıt "parola"dır, "şifre" sadece şifreleme için kullanılır (AGENTS.md 5.9). Tek istisna Türkçe addaki "Şifre Yöneticisi"dir (Google Play'deki gibi, 21 Aralık 2026): insanlar çoğunlukla "şifre yöneticisi" diye arar.
- Ad dil başına bir arama eki taşır (kullanıcı kararı, 23 Kasım 2026; Google Play'deki gibi): `Codeyzer Pass Şifre Yöneticisi`, `Codeyzer Pass Password Manager` (ikisi de tam 30 karakter; 21 Aralık 2026'da Play'e hizalandı, önce `Codeyzer Pass: Parola Kasası` ve `Codeyzer Pass: Password Vault`). Cihazdaki ad `Codeyzer Pass` kalır; ad ve alt başlıkta geçen sözcük anahtar kelimelere yazılmaz.
- Metinler Google Play'deki girişle aynı şeyi söyler (`magaza/google-play.md`; alt başlık ve tanıtım metni Play'in kısa açıklamasının karşılığı): güven bloğu ve "Bilmen gerekenler". İki fark: Android'e özgü satırlar App Store'da iPhone'unkilerdir, "erken erişim" ve ileride ücretli olacak özellikler satırı App Store'da yazılmaz (Yönergeler 2.2 beta ve deneme sürümünü kabul etmez; 21 Aralık 2026'daki 5.6 reddinde "sonra açılacak özellik" izlenimi verebilirdi).
- Anahtar kelimeler en çok 100 bayttır (Türkçe harf 2 bayt), virgülle ayrılır, virgülün yanında boşluk bırakılmaz. Ad ve alt başlıktaki sözcükler tekrar edilmez, App Store onları zaten arar.
- "Yenilikler" ilk sürümde yazılamaz (Apple reddeder). Sonraki sürümlerde dil bölümüne `### Yenilikler (4000)` eklenir.
- Adresler yayında olmalı: inceleme destek ve gizlilik sayfalarını açar. Prova ulaşılamayan adresi uyarır.

Ekran görüntüleri `magaza/ekran-goruntuleri/app-store/<dil>/<iphone|ipad>/` altındadır (git'e girmez); dosya adlarının sırası mağazadaki sıradır (`01-…`, `02-…`). Kabul edilen ölçüleri ve grubu App Store Connect'in görsel kataloğu belirler; prova hangi gruba gideceğini yazar, uymayan görseli sebebiyle reddeder. Bir ölçü birden çok gruba uyarsa `## Ayarlar`'a `- iPhone grubu: \`…\`` ya da `- iPad grubu: \`…\`` eklenir. Klasörü olmayan cihazın görsellerine dokunulmaz. Uygulama iPad'i de desteklediği için (Xcode: `TARGETED_DEVICE_FAMILY = "1,2"`) inceleme iki cihaz için de görsel ister. Görselleri `node scripts/gorsel/gorsel.mjs app-store` iki dilde üretir (pazarlama karesi: iPhone 1320×2868, iPad 2752×2064); çıktı çalışma klasöründedir, `node scripts/gorsel/gorsel.mjs tasi magaza --commit` buraya taşır (`dokumanlar/MAGAZA_GIRISI.md` 10.7).

Sürüm numarası Xcode projesindeki `MARKETING_VERSION`'dan gelir (`--surum` ile değiştirilebilir).

## Elle yapılanlar

API'de olmayan ya da kararı sende olan işler:
- Uygulama kaydını açmak: App Store Connect › Apps › "+" › New App: iOS, ad "Codeyzer Pass", birincil dil, paket kimliği `com.codeyzer.pass`, SKU (ör. `codeyzer-pass`).
- App Privacy: "Data Not Collected" (`dokumanlar/LISANS_VE_GUVEN.md`: hesap, analitik ve çökme raporu yok). Yeni sürüm denetimi GitHub'dan yalnız bir sürüm dosyası indirir, kimlik göndermez; push yok (`dokumanlar/DUYURU_BILDIRIMLERI.md` 17.6): etiket değişmez. Mağaza değerlendirmesi (`dokumanlar/IOS_UYGULAMASI.md` 8.6, 25 Aralık 2026) StoreKit'in kendi penceresidir; puan ve yorum doğrudan Apple'a gider, uygulama görmez: etiket değişmez.
- Fiyat ve bulunabilirlik, içerik hakları beyanı.
- AB Dijital Hizmetler Yasası (DSA): tacir beyanı verildi (2 Aralık 2026, Google Play'deki gibi); Apple doğrular, adres, telefon ve e-posta AB'deki App Store sayfasında görünür. 16 Aralık 2026'da hâlâ "In Review"daydı (27 ülke ya da bölge, onaylanana kadar uygulama AB'de yayımlanamaz): Contact Us'tan soruldu, Apple Media Services Finance Support kaydı aldı (Case-ID: 24173411; takipte bu satır ve aynı konu satırı kullanılır, yanıt gecikebilir). 17 Aralık 2026'da onaylandı (kullanıcı iletti); TestFlight gönderimi o gün yine 422 verdi (bölüm 13 › iOS). "Paid Apps Agreement" ve tüzel kişi bilgisi yalnız ücretli uygulama ya da uygulama içi satın alma için; şimdilik gerekmez. Business'ta (17 Aralık 2026): Free Apps Agreement Active (18 Kasım 2026'dan); Paid Apps Agreement 7 Aralık 2026'dan "Pending User Info", banka hesabı ve ABD vergi formu eksik (ücretsiz uygulamaya gerekmez).
- İçerik hakları: üçüncü taraf içerik gösteriyor (site simgeleri), hakları var (`USES_THIRD_PARTY_CONTENT`, 2 Aralık 2026; API alanı yazmadı, App Store Connect'ten girildi).
- Derlemenin yüklenmesi ve incelemeye gönderme (bu araç henüz yapmıyor). Şifreleme beyanı `Info.plist`'te (`ITSAppUsesNonExemptEncryption = NO`, `dokumanlar/IOS_UYGULAMASI.md` 8.4).
- İnceleme iletişim bilgisi depoya girmez (depo açılacak, bölüm 15). `npm run magaza -- iletisim app-store …` bu bilgisayara yazar, araç oradan gönderir; ya da App Store Connect'te bir kez elle girilir.

## Ayarlar

`Birincil dil`: çevirisi olmayan ülkelerde gösterilen dil, İngilizce (kullanıcının kararı, 2 Aralık 2026; kayıt Türkçe açılmıştı). Araç dilin metinlerini kurduktan sonra uygulamaya yazar (2 Aralık 2026'da yazıldı). `Yayınlama`: `MANUAL` onaydan sonra yayına sen alırsın; `AFTER_APPROVAL` onaylanınca kendiliğinden yayınlanır. Kategori kimlikleri App Store Connect'inkilerdir.

- Paket kimliği: `com.codeyzer.pass`
- Birincil dil: `en-US`
- Birincil kategori: `PRODUCTIVITY`
- İkinci kategori: `UTILITIES`
- Telif: `2026 Codeyzer`
- Yayınlama: `MANUAL`
- iPad grubu: `IPAD_13_PROFILE`

iPad grubu: 2048×2732 ölçüsünü hem 13 inç (`IPAD_13_PROFILE`) hem 12,9 inç grubu kabul ediyor, araç birini seçemezdi (Apple'ın kataloğu, Kasım 2026). 2064×2752 (iPad Pro 13 inç M4 ve sonrası) sadece 13 inç grubuna gider. iPhone'da 1320×2868 (6,9 inç) tek gruba gider, ayar gerekmez.

## Türkçe (`tr`)

### Ad (30)

```text
Codeyzer Pass Şifre Yöneticisi
```

### Alt başlık (30)

```text
Parolalar ve doğrulama kodları
```

### Tanıtım metni (170)

```text
Parolaların, doğrulama kodların ve geçiş anahtarların tek yerde, yalnızca senin cihazlarında. Hesap yok, ana parola yok, sunucu yok.
```

### Açıklama (4000)

```text
Codeyzer Pass, sunucusu olmayan bir parola yöneticisi. Kasan bizim bir sunucumuzda değil, yalnızca kendi cihazlarında durur: bizde olmayan bir şey bizden çalınamaz. Hesap açmazsın, e-posta vermezsin, hatırlaman gereken bir ana parola da yoktur: kasayı Face ID, Touch ID ya da cihazının parolası açar.

SÖYLEDİKLERİMİZE İNANMAK ZORUNDA DEĞİLSİN
• Kaynak kodu GitHub’da açık: uygulamanın ne yaptığını herkes inceleyebilir.
• Neye karşı koruduğu ve neye karşı korumadığı güvenlik sayfasında: pass.codeyzer.com/tr/guvenlik/

SAFARİ’DE VE UYGULAMALARDA DOLDURUR
• Giriş alanına dokun, klavyenin üstündeki önerilerden hesabını seç; parola Face ID’den sonra doldurulur.
• Doğrulama kodlarını da doldurur (iOS 18 ve sonrası).
• Geçiş anahtarı (passkey) oluşturur ve onunla giriş yapar.

İKİ ADIMLI DOĞRULAMA KODLARI
• Sitenin QR kodunu okut ya da kurulum anahtarını yapıştır; kod, hesabın parolasıyla aynı kayıtta durur.
• Google Authenticator’daki kodlarını “Hesapları aktar” QR’larıyla tek seferde taşı.
• Chrome, Brave ya da Edge’deki parolalarını, tarayıcının dışa aktardığı dosyayla tek seferde taşı. Dosya yalnız cihazında okunur; kasandaki kayıtlar değişmez.

BİLGİSAYARINLA EŞİTLENİR
• Bilgisayarındaki (Mac, Windows ya da Linux) Codeyzer Pass’in gösterdiği QR kodunu okut; iki ekranda aynı güvenlik kodunu gördüğünde onayla.
• Aynı Wi-Fi’dayken cihazların birbirini bulur ve doğrudan eşitlenir, internet bile gerekmez.
• Evden uzaktayken değişiklikler Mac’inle aranda kendi iCloud’undaki gizli bir kutudan geçer; Windows ya da Linux bilgisayarın için istersen Ayarlar’dan kendi Google Drive’ını bağla, değişiklikler Drive’ındaki gizli uygulama klasöründen geçer. Her mesaj alıcı cihaza mühürlenir; Apple, Google ve biz içini göremeyiz.
• Chrome eklentisi de bilgisayarındaki kasadan doldurur.

GÜVENLİK
• Her cihaz kasasını kendi anahtarıyla şifreler (AES-256-GCM). Anahtar, Anahtar Zinciri’nde durur; Face ID ya da cihaz parolası olmadan uygulamanın kendisine bile verilmez.
• Kuantum bilgisayarlara karşı dayanıklı eşitleme: her mesaj alıcının açık anahtarlarına, klasik ECDH P-256 ile kuantuma dayanıklı ML-KEM-1024 (NIST FIPS 203) birlikte mühürlenir; bugün kopyalanan bir mesaj ileride de korunur (iOS 26 ve sonrası). Gönderen, iki cihazın kalıcı anahtarlarıyla ve kuantuma dayanıklı ML-DSA-87 (NIST FIPS 204) imzasıyla doğrulanır.
• Kayıtlar diske her zaman şifreli yazılır; açık hali yalnızca kasa açıkken bellekte durur.
• Kopyaladığın parola bu cihazın panosunda kalır, diğer Apple cihazlarına geçmez ve seçtiğin sürenin sonunda silinir.

YEDEK
• Kasanın tamamını, seçtiğin parolayla şifrelenmiş tek bir dosya olarak Dosyalar’a ya da bir USB belleğe kaydet.

TOPLANACAK BİR ŞEY YOK
Hesap yok, analitik yok, reklam yok; Codeyzer Pass senden veri toplamaz. Kayıtlarındaki sitelerin simgeleri aracı bir servisten değil, doğrudan sitelerin kendisinden alınır.

BİLMEN GEREKENLER
• Başka bir parola yöneticisinden içe aktarma yok; tarayıcının parola dosyası (Chrome, Brave, Edge) ve Google Authenticator kodları taşınır. Dosyadaki notlar da kayıtların notuna aktarılır.
• Uygulama Türkçe ve İngilizce.
• Kasanın bizde kopyası yok: tek cihaz kullanıyorsan şifreli yedek al.
• Uygulama bağımsız bir güvenlik denetiminden geçmedi; kaynak kodu incelemeye açık.
```

### Anahtar kelimeler (100 bayt)

```text
parola,kasa,2fa,otp,totp,authenticator,passkey,geçiş anahtarı,otomatik doldurma,eşitleme,yedek
```

### Destek adresi

```text
https://pass.codeyzer.com/tr/destek/
```

### Pazarlama adresi

```text
https://pass.codeyzer.com/tr/
```

### Gizlilik politikası adresi

```text
https://pass.codeyzer.com/tr/gizlilik/
```

### Yenilikler (4000)

```text
• Tarayıcıdaki parolalarını aktar: Safari’nin, Parolalar uygulamasının ya da Chrome’un dışa aktardığı dosyayı seçmen yeter.
• Aynı hesabı kullanan siteler (Apple’ın bağlı siteler listesi) birbirinin hesabını önerir; Safari’deki ve uygulamalardaki öneriler de buna göre.
• Sildiğin kayıtlar 30 gün Son silinenler’de durur, Ayarlar’dan geri getirebilirsin.
• Daha sade ekranlar: her ekranda tek ana düğme, seyrek kullanılanlar ⋯ menüsünde; Ayarlar kısaldı, yedek ve aktarma kendi sayfasında.
• Kasa ekranında tek seferde tek ipucu: otomatik doldurmayı aç, ikinci cihaz ekle ya da yedek al.
• Parola üretici PIN de üretir ve son seçeneklerini hatırlar. Zayıf ya da başka hesapta da kullanılan parolada “Sitede değiştir” sitenin parola değiştirme sayfasını açar.
• Kaydı düzenlerken başka cihazdan gelen değişiklik kaybolmaz: kaydedince yalnız değiştirdiğin alanlar yazılır.
• Cihazlar ekranı her cihazın durumunu sade söyler: “Eşitlendi”, “Değişiklikler yolda” ya da karşı cihazın kasası kilitliyse “Ulaştı · kasası açılınca güncellenecek”.
• Değişiklikler aynı ağdaki cihazlarına beklemeden gider. Uygulamadan çıktığında diğer cihazların bunu hemen görür.
• Evden uzaktayken iCloud’dan giden değişiklik, karşı cihazın kasası kilitliyken de “Ulaştı” olarak görünür.
• Bir cihazın ayrıntısında hangi Codeyzer Pass sürümünü kullandığı yazar. Kuantuma karşı ek koruma eksikse not neyin eksik olduğunu ve ne yapacağını daha açık söyler.
• Yeni cihaz eklerken bağlantı yarım kalırsa yeni cihaz bunu söyler; “Yeniden bağlan”la düzeltirsin.
• 4.0.6’daki cihazlarınla eşitleme sürer.
```

## English (`en-US`)

### Ad (30)

```text
Codeyzer Pass Password Manager
```

### Alt başlık (30)

```text
Passwords and 2FA codes
```

### Tanıtım metni (170)

```text
Your passwords, 2FA codes and passkeys in one place, only on your devices. No account, no master password, no server.
```

### Açıklama (4000)

```text
Codeyzer Pass is a password manager without a server. Your vault lives only on your own devices, not on a server of ours: what we never hold can’t be stolen from us. There’s no account to create, no email to give and no master password to remember: Face ID, Touch ID or your device passcode opens the vault.

SO YOU DON’T HAVE TO TAKE OUR WORD FOR IT
• The source code is public on GitHub: anyone can check what the app does.
• What it protects against, and what it doesn’t, is on our security page: pass.codeyzer.com/en/security/

FILLS IN SAFARI AND APPS
• Tap a login field and pick your account from the suggestions above the keyboard; the password is filled after Face ID.
• Fills verification codes too (iOS 18 and later).
• Creates passkeys and signs in with them.

TWO-FACTOR CODES
• Scan the site’s QR code or paste the setup key; the code lives in the same entry as the account’s password.
• Move all your codes from Google Authenticator in one go with its “Transfer accounts” QR codes.
• Move your passwords from Chrome, Brave or Edge in one go with the file your browser exports; it’s read only on your device.

SYNCS WITH YOUR COMPUTER
• Scan the QR code shown by Codeyzer Pass on your computer (Mac, Windows or Linux), then confirm when both screens show the same security code.
• On the same Wi-Fi your devices find each other and sync directly; you don’t even need the internet.
• Away from home, changes between you and your Mac pass through a hidden box in your own iCloud; for a Windows or Linux computer you can connect your own Google Drive in Settings, and changes pass through the hidden app folder in your Drive. Every message is sealed to the receiving device; neither Apple, Google nor we can read it.
• The Chrome extension fills from the vault on your computer too.

SECURITY
• Each device encrypts its vault with its own key (AES-256-GCM). The key stays in the keychain and isn’t handed out without Face ID or your device passcode, not even to the app itself.
• Sync built to withstand quantum computers: every message is sealed to the recipient’s public keys with classic ECDH P-256 together with quantum-resistant ML-KEM-1024 (NIST FIPS 203), so a message copied today stays protected later (iOS 26 and later). The sender is authenticated with both devices’ long-term keys and a quantum-resistant ML-DSA-87 (NIST FIPS 204) signature.
• Entries are always written to disk encrypted; the decrypted data exists only in memory while the vault is open.
• A copied password stays on this device’s clipboard, doesn’t move to your other Apple devices and is cleared after the time you choose.

BACKUP
• Save the whole vault as a single file, encrypted with a password you choose, to Files or a USB drive.

NOTHING TO COLLECT
No account, no analytics, no ads; Codeyzer Pass collects no data from you. The icons of the websites in your entries come straight from the websites themselves, not from a third-party service.

GOOD TO KNOW
• There’s no import from other password managers; a browser’s passwords file (Chrome, Brave, Edge) and Google Authenticator codes can be moved. Notes in the file come along to your items.
• The app is in English and Turkish; it follows your device’s language, and you can change it in Settings.
• We have no copy of your vault: if you use a single device, keep an encrypted backup.
• The app hasn’t had an independent security audit; its source code is open for review.
```

### Anahtar kelimeler (100 bayt)

```text
privacy,vault,otp,totp,authenticator,passkey,autofill,security,encrypted,offline,login,generator
```

### Destek adresi

```text
https://pass.codeyzer.com/en/support/
```

### Pazarlama adresi

```text
https://pass.codeyzer.com/en/
```

### Gizlilik politikası adresi

```text
https://pass.codeyzer.com/en/privacy/
```

### Yenilikler (4000)

```text
• Import your browser’s passwords: just pick the file Safari, the Passwords app or Chrome exported.
• Sites that share the same account (Apple’s list of associated sites) suggest each other’s accounts, in Safari and in apps.
• Items you delete stay in Recently deleted for 30 days; you can bring them back from Settings.
• Simpler screens: one main button per screen, less-used actions in the ⋯ menu; Settings is shorter, with backup and import on their own page.
• One hint at a time on the vault screen: turn on autofill, add a second device or make a backup.
• The password generator also makes PINs and remembers your last options. For a weak or reused password, “Change on site” opens the site’s change-password page.
• A change arriving from another device while you edit an item is no longer lost: saving writes only the fields you changed.
• The Devices screen tells each device’s status plainly: “Synced”, “Changes on the way” or, if the other device’s vault is locked, “Arrived · updated when its vault is unlocked”.
• Changes reach your devices on the same network without waiting. When you leave the app, your other devices see it right away.
• When you’re away from home, a change sent through iCloud shows as “Arrived” even while the other device’s vault is locked.
• A device’s details show which version of Codeyzer Pass it runs. If the extra protection against quantum computers is incomplete, the note says more clearly what’s missing and what to do.
• If adding a new device is left halfway, the new device tells you; “Connect again” fixes it.
• Sync with your devices on 4.0.6 keeps working.
```

## İnceleme notları

App Review ekibi için, İngilizce (4000 karakter).

```text
Codeyzer Pass is a password manager without a server and without accounts. No sign-in and no demo account are needed: the vault is created on the device.

The interface is in English and Turkish; it follows the device language (Settings › Language in the app changes it). To try it:
1. Tap "Create new vault", enter any device name and tap "Create vault". Face ID or the device passcode protects the vault.
2. Tap "+" to add an item with a website, a username and a password.
3. AutoFill: Settings › General › AutoFill & Passwords › turn on Codeyzer Pass. Then tap a login field in Safari and pick the account above the keyboard.
4. "Codes" in the tab bar lists two-factor codes. In an item's form, "Two-step verification" adds one from a QR code or a setup key.

Permissions:
- Camera: only to scan QR codes (pairing the user's own devices, two-factor setup codes).
- Local network: the app finds the user's own paired devices (Codeyzer Pass on their computer) on the same Wi-Fi with Bonjour and syncs with them directly.
- iCloud (CloudKit, the user's private database): end-to-end encrypted sync messages between the user's own devices when they are not on the same network. Only the receiving device can open them.

Syncing needs a second device: Codeyzer Pass on a computer (Mac, Windows or Linux; downloads at https://pass.codeyzer.com/en/), which shows the pairing QR code; every other feature works on a single iPhone or iPad. Every feature is visible in the app's interface; nothing is switched on remotely or after review. In the app's Settings › Sync, the optional "Sync from anywhere with Google Drive" switch connects the user's own Google Drive (the hidden app data folder only) as a sync mailbox for their non-Apple devices; it is not an account sign-in and no other feature needs it.

The app collects no data, has no analytics or ads and does not talk to any server of ours. To show website icons, it downloads each icon from the saved website itself. To check for a new version, it downloads a small version file from GitHub; "Update" opens the app's App Store page.
```

## Yaş derecelendirmesi

Alan adları Apple'ın `AgeRatingDeclaration` kaynağınınkidir (Kasım 2026). Codeyzer Pass'te bunların hiçbiri yok: reklam, sohbet, kullanıcıların paylaştığı içerik, sınırsız web erişimi (gömülü tarayıcı), konum paylaşımı, flört içeriği yok. Apple yeni soru ekleyince boş kalan alan beyanı eksik bırakır, App Store Connect gönderimi genel bir hatayla reddedebilir: `datingAndRelationships`, `sharedLocation` ve `socialMediaAgeRestricted` 2 Aralık 2026'da boş bulunup yazıldı.

- advertising: `false`
- ageAssurance: `false`
- alcoholTobaccoOrDrugUseOrReferences: `NONE`
- contests: `NONE`
- datingAndRelationships: `false`
- gambling: `false`
- gamblingSimulated: `NONE`
- gunsOrOtherWeapons: `NONE`
- healthOrWellnessTopics: `false`
- horrorOrFearThemes: `NONE`
- lootBox: `false`
- matureOrSuggestiveThemes: `NONE`
- medicalOrTreatmentInformation: `NONE`
- messagingAndChat: `false`
- parentalControls: `false`
- profanityOrCrudeHumor: `NONE`
- sharedLocation: `false`
- sexualContentGraphicAndNudity: `NONE`
- sexualContentOrNudity: `NONE`
- socialMedia: `false`
- socialMediaAgeRestricted: `false`
- unrestrictedWebAccess: `false`
- userGeneratedContent: `false`
- violenceCartoonOrFantasy: `NONE`
- violenceRealistic: `NONE`
- violenceRealisticProlongedGraphicOrSadistic: `NONE`

## TestFlight

Açık test: dış grup "Açık test", herkese açık bağlantıyla (2 Aralık 2026). Bu bölümü mağaza aracı okumaz; metinler App Store Connect › TestFlight › Test bilgileri'nde ve derlemenin "Ne denenmeli" alanındadır (ilk kez API ile yazıldı). Beta App Review'un inceleme notu yukarıdaki "İnceleme notları"dır, iletişim bilgisi App Store'un inceleme bilgisiyle aynıdır. Geri bildirim e-postası support@codeyzer.com; pazarlama adresi `https://pass.codeyzer.com/en/` (Türkçesi `/tr/`), gizlilik `https://pass.codeyzer.com/en/privacy/` (Türkçesi `/tr/gizlilik/`).

### Beta açıklaması: English (`en-US`)

```text
Codeyzer Pass is a password manager without a server and without accounts. Your vault stays only on your own devices: they sync directly on the same Wi-Fi, and through your own iCloud when they are apart. There is no master password: Face ID or your device passcode unlocks the vault. This open test covers iPhone and iPad.
```

### Beta açıklaması: Türkçe (`tr`)

```text
Codeyzer Pass sunucusuz ve hesapsız bir parola yöneticisi. Kasan yalnız kendi cihazlarında durur: cihazların aynı Wi-Fi'da doğrudan, birbirinden uzaktayken kendi iCloud'un üzerinden eşitlenir. Ana parola yoktur; kasayı Face ID ya da cihazının parolası açar. Bu açık test iPhone ve iPad içindir.
```

### Ne denenmeli: English (`en-US`)

```text
First open test of Codeyzer Pass 4.0.6. Please try:
- Creating a vault and adding items (website, username, password).
- AutoFill in Safari and other apps: Settings › General › AutoFill & Passwords › Codeyzer Pass.
- Two-step verification codes: in an item, add one by scanning a QR code or pasting a setup key.
- If you have Codeyzer Pass on another device, pairing and syncing on the same Wi-Fi.
Send feedback with a TestFlight screenshot or to support@codeyzer.com.
```

### Ne denenmeli: Türkçe (`tr`)

```text
Codeyzer Pass 4.0.6'nın ilk açık testi. Şunları denemeni isteriz:
- Kasa oluşturmak ve kayıt eklemek (site, kullanıcı adı, parola).
- Safari'de ve uygulamalarda otomatik doldurma: Ayarlar › Genel › Otomatik Doldurma ve Parolalar › Codeyzer Pass.
- Doğrulama kodları: bir kayıtta QR kod okutarak ya da kurulum anahtarını yapıştırarak ekle.
- Başka bir cihazında da Codeyzer Pass varsa aynı Wi-Fi'da eşleştirme ve eşitleme.
Geri bildirimi TestFlight'tan ekran görüntüsüyle ya da support@codeyzer.com'a gönderebilirsin.
```
