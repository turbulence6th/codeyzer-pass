# AppGallery (Huawei) mağaza girişi

Codeyzer Pass'in AppGallery sayfasının tek kaynağı bu belgedir. `npm run magaza -- appgallery` AppGallery Connect'i okur, belgeyle karşılaştırır ve farkı yazar; hiçbir şey göndermez (prova). `--commit` ile yazar. AppGallery'de Play'deki gibi taslak yoktur: her yazma uygulamanın yayınlanmamış sürüm bilgisine hemen gider. İncelemeye göndermez. Yazılanlar: 23 Kasım 2026 ilk kayda (sonra silindi); 2 Aralık 2026 yeni kayda (`120092289`) iki dilde metinler, simge, ekran görüntüleri ve gizlilik adresi.

Biçim katıdır, araç ayrıştırır (biçim bozulursa durur): `## Ayarlar` ve dil bölümleri (`## Türkçe (`tr-TR`)`). Dil bölümünde her alan bir `###` başlığıdır ve altında tek bir `text` kod bloğu durur; başlıktaki parantez (sınır) bilgi içindir. İsteğe bağlı alan: `### Yenilikler (500)`. Belgede olmayan alana dokunulmaz. Başka `##` bölümleri (bunun gibi açıklamalar) okunmaz.

Kurallar (testler denetler: `scripts/magaza/appGallery.test.mjs`):
- Huawei cihazlarında Google Play hizmetleri yoktur: metinde Google Drive, Chrome ve Google Play geçmez (Google Drive bağlanamaz, AGENTS.md 3.12; "Google Mobil Hizmetleri (GMS) gerekmez" denir). Apple'a özgü özellik (iCloud, Face ID) ve Android'de henüz olmayan özellik (geçiş anahtarı) de geçmez.
- Adda arama eki yok (Play ve App Store'da var): Huawei mağazadaki adın cihazda görünen adla aynı olmasını ister (Codeyzer Screen'de de böyle).
- Görünen Türkçe metinlerde kayıt "parola"dır, "şifre" sadece şifreleme için kullanılır (AGENTS.md 5.9).
- Emoji ve başka 4 baytlık karakter olmaz: AppGallery genel bir hatayla reddeder (Screen, Ekim 2026).
- Sınırlar: ad 64, kısa tanıtım 80, açıklama 8000, yenilikler 500 karakter.

Görseller `magaza/ekran-goruntuleri/appgallery/<dil>/` altındadır (git'e girmez):
- `simge.png`: 216×216 ya da 512×512 PNG, köşeler kare (sistem yuvarlar), en çok 2 MB. AppGallery her dile simge ister: dilin kendi simgesi yoksa varsayılan dilinki yüklenir.
- `ekran/`: 3–8 ekran görüntüsü; 9:16 (dikey, ör. 1080×1920) ya da 16:9, saydamlık yok, en çok 2 MB; bir dilde hepsi aynı yönde. Dosya adlarının sırası mağazadaki sıradır.

Görseller AppGallery'dekilerle içerikten karşılaştırılır (indirilip SHA-256'ları): aynıysa yüklenmez. Ölçü sınırları Screen'in yüklemelerinden ve Huawei'nin önerisinden; AppGallery Connect'in formu farklı bir şey derse belge ve araç güncellenir. Görselleri `node scripts/gorsel/gorsel.mjs appgallery` iki dilde üretir (pazarlama karesi, 1080×1920 JPEG, 1,9 MB altı; simge varsayılan dilde, `en-US`'de); çıktı çalışma klasöründedir, `node scripts/gorsel/gorsel.mjs tasi magaza --commit` buraya taşır (`dokumanlar/MAGAZA_GIRISI.md` 10.7).

## Elle yapılanlar

API'de olmayan ya da kararı sende olan işler (AppGallery Connect):
- Uygulamayı oluşturmak (yapıldı; uygulama kimliği Ayarlar'da. İlk kayıt `119612341` 2 Aralık 2026'da push denemesinin konsol temizliğinde silindi, uygulama hiç yayımlanmamıştı; aynı gün yeniden açıldı): Uygulamalarım › Yeni uygulama: Android, cihaz telefon (ve tablet), ad "Codeyzer Pass", varsayılan dil İngilizce (ilk kayıt Türkçeydi; AppGallery Connect'te elle değişir, araç farkı uyarır), kategori Apps › Tools › Security (parola yöneticisine en uygun dal; Play ve App Store'da Verimlilik), ücretsiz. Paket adı sorulmaz: AppGallery onu ilk APK'dan alır ve sonra değişmez (APK'nın paket adı `com.codeyzer.pass`). O zamana kadar araç uygulamayı Ayarlar'daki uygulama kimliğiyle bulur (Uygulama bilgileri › Uygulama kimliği; gizli değildir, mağaza adresinde de görünür). Paket adı atanınca araç ikisinin aynı uygulama olduğunu denetler.
- Gizlilik politikası sayfası geliştiricinin adını yazar (Huawei kural 7.1; Screen'in reddi, Ekim 2026). AppGallery'deki adres İngilizce sayfadır (`/en/privacy/`, 23 Kasım 2026'ya kadar `/tr/gizlilik/`): inceleyici İngilizce okur ve ad orada AppGallery hesabındakiyle birebir aynıdır (Türkçe sayfada Türkçe harflerle); Türkçe okuyan sayfanın dil menüsünden geçer. Uygulama ilk açılışta politikaya götürür ve içinde kalıcı bağlantı vardır (kural 7.5): hoş geldin ekranında "Gizlilik politikasını okudum ve kabul ediyorum · Oku ›" kutusu işaretlenmeden giriş düğmeleri kapalı, Ayarlar › Genel › Gizlilik politikası (Kasım 2026; inceleme notunda yazılır).
- Google Play hizmetleri olmayan cihazda Ayarlar › Eşitleme'de Google Drive satırı görünmez (AGENTS.md 3.12): inceleyici dokununca hata görmez.
- Yaş derecelendirmesi: Huawei'nin kendi anketi (Play'in IARC'si değil). Hesap yok, kişisel veri ve konum toplanmaz, satın alma ve kullanıcı içeriği yok: bütün sorular "Hayır", beklenen sonuç 3+.
- Gizlilik etiketleri (Uygulamalarım › Codeyzer Pass › Privacy tags): "Collect personal data" = No. Duyuru bildirimleri için (30 Kasım 2026) "Yes" (HMS Push Kit'in bildirim jetonu ve AAID'si) hazırlanmıştı; push 2 Aralık 2026'da kaldırıldı (`dokumanlar/DUYURU_BILDIRIMLERI.md` 17.1), uygulamada HMS SDK'sı yok. Yeni sürüm denetimi GitHub'dan yalnız bir sürüm dosyası indirir, kimlik göndermez (17.4). QR okuyucu 2 Aralık 2026'dan beri açık kaynak zxing-cpp'dir (ML Kit'in kullanım ölçümü yok, 17.9). 4.0.0 bu beyan yüzünden reddedildi (kullanıcı 7 Aralık 2026'da iletti; bulgu 1: uygulamanın kişisel bilgi topladığı bulunmuş, etiket gerçeği yansıtmıyor; Huawei hangi kalemi bulduğunu yazmadı). Huawei'nin etiket belgeleri "toplama"yı tanımlamıyor, yalnız "If user data collection is not involved, select No" diyor; App Store'un ve Play'in tanımında cihazda kalan ve yalnız kullanıcının kendi cihazlarına uçtan uca şifreli giden veri toplanmış sayılmaz, Çin'in GB/T 35273-2020 standardında da (3.5, not 2) sağlayıcıya gitmeyen veri toplama değildir. Etiket mağaza sayfasında görünür ve "veri toplamıyor" bu kategoride ayırt edicidir (`dokumanlar/DUYURU_BILDIRIMLERI.md` 17.1): "No"da kalınır, etkileşim merkezinden hangi kalemin bulunduğu sorulur (metin aşağıda, "Etkileşim merkezine yazı"). Huawei bir kalemde ısrar ederse yalnız o kalem "App functionality" altında, verinin nerede kaldığını söyleyen açıklamayla beyan edilir ya da davranış değişir; o zaman açıklamadaki "Codeyzer Pass senden veri toplamaz" cümlesi de etiketle çelişmeyecek biçimde değişir. Screen'in etiketinde (Yes: push jetonu ve sürüm numarası) kullanıcının kendi Mac'ine giden kamera görüntüsü ve ses beyan edilmemişti; inceleme bunu sorun etmedi.
- İzin gerekçeleri: APK yüklenince sürüm bilgisinde "Privacy description" alanı çıkar (hassas izin başına; Screen Ekim 2026'da APK'dan önce aradığı için bulamamıştı). Alan "screenshots" dese de yalnız metin alır, dosya eklenmez. Kameranın metni aşağıda ("Kamera izninin gerekçesi"). Kameranın açıldığı iki yerin görselleri `magaza/ekran-goruntuleri/appgallery-kamera/`'dedir (git'e girmez; İngilizce Android görünümü); inceleyici sorarsa yazışmada kullanılır. İnceleyicinin görmediği hassas izin ret sebebidir: inceleme notu da kamerayı tek cihazda nasıl açacağını söyler (Codes › Add code › Scan QR code). Öteki izinler sıradandır: biyometri, ağ, WorkManager'ın kendi izinleri (`WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`, `FOREGROUND_SERVICE`), `READ_USER_DICTIONARY`. Sonuncusunu Chrome'un otomatik doldurma ayarını okuyan sağlayıcı ister, kullanıcı sözlüğüne erişim vermez.
- Ülkeler: Çin ana karası hariç (ek belge ister: yazılım telif sertifikası, olası ICP; Huawei politikanın Çincesini de ister). 4.0.0 "bütün ülkeler" seçiliyken gönderildi (API'de 201 girdi, `ALL` ve `CN` dahil): bulgu 2 budur, politikanın Çincesi yok (7 Aralık 2026). Version information › Country/Region for release'te Chinese mainland kaldırılır (kaldırıldı, 7 Aralık 2026: API'de 200 ülke, CN yok; kaldırınca sürüm yeniden taslak olur); `npm run magaza -- appgallery` provası CN varken uyarır. Screen de bütün ülkelerle gönderilmişti (Ekim 2026); Huawei onu iki gizlilik bulgusuyla (kural 7.1 ve 7.5) Çin ana karası ve Hindistan'sız onayladı (bugün 198 ülke; hangi ülkelerin neden düştüğü Screen'in belgelerinde yazmıyor, liste karşılaştırmasından).
- Filing information (Çin'in MIIT kaydı, sürüm bilgisinde) › App type: "App server is not in Chinese mainland" (Screen'deki gibi; 2 Aralık 2026). Kendi sunucumuz yok, uygulamanın bağlandığı internet adresleri (GitHub'daki sürüm dosyası, isteğe bağlı Google Drive, sitelerin simgeleri) Çin dışında. "Standalone app" seçilmez: AppGallery'nin uyarısına göre ağa bağlanan sürüm bu seçenekle incelemeden geçemez.
- Sürüm türü: "Testing and official release" (Play'in kapalı test kuralı AppGallery'de yok).
- APK: AppGallery AAB değil APK ister, kendi anahtarımızla imzalıdır (Huawei'nin imzalama hizmeti açılmaz). `npm run build:android`, sonra `cd android && sh ./gradlew assembleRelease -PczMagaza` (ortam ANDROID_UYGULAMASI.md 14.4) → `android/app/build/outputs/apk/release/app-release.apk` (2 Aralık 2026: 4.0.0, versionCode 1, 15 MB (QR okuyucu zxing-cpp; ML Kit'li Kasım paketi 27 MB'tı), imzanın SHA-1'i `27:D1:43:…:6B:45`). Yüklenecek kopya `magaza/paket/codeyzer-pass-appgallery-<sürüm>.apk`'dir (git'e girmez): bayraksız `assembleRelease` derleme klasöründekini debug imzalı APK'yla ezer. Sürüm › Yazılım paketi'ne elle yüklenir (API ile yükleme araçta yok); ilk APK paket adını atar (4.0.0 yüklendi: 23 Kasım 2026 silinen kayda, 2 Aralık 2026 yeni kayda). Her yeni yüklemede versionCode artar.
- İnceleme notu (aşağıda) ve incelemeye gönderme.

## Kamera izninin gerekçesi

Sürüm bilgisindeki "Privacy description" alanına (Camera), İngilizce. Alan yalnız metin alır.

```text
Codeyzer Pass uses the camera only to scan QR codes, and only when the user taps a scan button; it is never opened in the background.
- Pairing the user's own devices: Welcome screen › "Connect from my other device" › "Scan with the camera" reads the pairing QR code shown on the user's other device. On a phone that already has the vault, Devices › Add new device › "Scan the code on the new computer's screen" does the same for a new computer.
- Two-step verification codes: Codes › Add code › "Scan QR code" reads the setup QR code a website shows.
- Codes › "Import from Google Authenticator" reads that app's transfer QR codes.
The image is decoded on the device; no photo or video is saved or sent anywhere, and the app has no server. The camera is optional: the pairing code and setup keys can be pasted instead, and the app works without camera access.
```

## İnceleme notu

Sürümü gönderirken inceleyiciye yazılan not, İngilizce (elle girilir; araç bu bölümü okumaz). Etiketler uygulamanın İngilizce arayüzündeki adlardır.

```text
Codeyzer Pass is a password manager without a server and without accounts. No sign-in or demo account is needed: the vault is created on the device.

Privacy (rules 7.1 and 7.5): the privacy policy names the developer and is at https://pass.codeyzer.com/en/privacy/ (Turkish: https://pass.codeyzer.com/tr/gizlilik/). On first launch the welcome screen asks the user to read and accept it ("I've read and accept the privacy policy. Read ›"); its buttons stay disabled until it is accepted. A permanent link is in Settings › General › Privacy policy.

To try it:
1. Accept the privacy policy, tap "Create new vault", enter any device name and tap "Create vault". The device's screen lock (fingerprint or PIN) protects the vault.
2. Tap "+" to add an item with a website, a username and a password.
3. Codes › Add code › "Scan QR code" opens the camera to read a two-step verification QR code (a setup key can be pasted instead).
4. Autofill: Settings › Permissions › Autofill opens the system setting where Codeyzer Pass is chosen as the autofill service.

Syncing needs a second device of the user on the same Wi-Fi network; every other feature works on a single phone. The app does not need Google Mobile Services; on devices without them its optional Google Drive sync is not shown.

Permissions: CAMERA only to scan QR codes (pairing the user's own devices, two-step verification codes); the image is processed on the device and never stored or sent. The app collects no data, has no analytics or ads and does not talk to any server of ours. To check for a new version it downloads a small version file from GitHub; "Update" opens the app's AppGallery page.

Privacy tags ("Collect personal data: No"): what the user saves stays on the device, encrypted, and goes only to the user's own paired devices, end-to-end encrypted; nothing reaches us or any third party. QR camera images, autofill requests and the clipboard are handled on the device. Besides syncing between the user's own devices, the only internet requests are the version file from GitHub and the icons of saved websites, fetched directly from those websites; they carry no identifier, account or vault data.
```

## Etkileşim merkezine yazı

4.0.0'ın reddinden sonra (7 Aralık 2026) Huawei'nin bulduğu kişisel veri kalemini sormak için (yukarıda, Gizlilik etiketleri), İngilizce. Cevaba göre etiket "No"da kalır ya da yalnız o kalem beyan edilir; yeni derleme App Store'un ilk gönderimiyle birlikte gider. Kullanıcı ilk metni 7 Aralık 2026'da ret e-postasının "Contact us"ına (`developer@huawei.com`) gönderdi; Huawei 8 Aralık 2026'da inceleme sorularının Review Support Desk'in bilet sisteminden sorulmasını istedi. Soru bilet olarak yeniden sorulur (kullanıcı). Aşağıdaki metin biletin metnidir (8 Aralık 2026). E-postadaki "they carry no identifier" 4.0.0 için doğru değildi: site simgesi istekleri Android'in varsayılan User-Agent'ıyla cihaz modelini ve Android sürümünü, Capacitor'ın varsayılanıyla da dili kasadaki sitelere gönderiyordu (yeni derlemede yok, SITE_SIMGELERI.md 3.11 › Başlıklar). Bilet bunu söyler ve uygulamanın cihazda okuduğu öteki verileri sayar: cihazın adı, pano, kendi otomatik doldurma ayarı olan tarayıcılar ve o ayar. Böylece Huawei bulduğu kalemi listede tanıyabilir. Yeri: ret e-postayla geldi, AppGallery Connect › Interaction center boş (7 Aralık 2026: "App review" dahil hiçbir sekmede ileti yok; yardım sayfası retlerin oraya düştüğünü söylese de). Bilet: https://developer.huawei.com/consumer/en/support/feedback/#/ › Distribute Apps › AppGallery (Huawei'nin inceleme SSS'i, `doc/app/50106`, S5; e-postanın cevabı da aynı adresi verdi); "Subject" satırı biletin başlığına, gerisi açıklamaya. Açılan biletin Interaction center › Service requests'te görünmesi beklenir (denenmedi). Cevap gerçek zamanlı gelmez; destek cevap verdikten sonra iki iş günü içinde yazılmazsa konuşma kendiliğinden kapanır (Interaction center'ın yardım sayfası).

```text
Subject: Codeyzer Pass (app ID 120092289): which personal data item did the review find?

Hello,

Codeyzer Pass 4.0.0 (app ID 120092289) was rejected because the app "has been found to collect personal information" while its privacy tags say "Collect personal data: No". Could you tell us which personal data item your test found, and in which situation? We will then declare it or change the app. We first asked at developer@huawei.com and were referred to this desk.

We chose "No" because the app has no server and no accounts: the user's data stays on the device, encrypted, and is synced only to the user's own devices, end-to-end encrypted. Nothing is sent to us, and the app contains no analytics, advertising or push SDK. Apart from syncing, its only internet requests are a version file downloaded from GitHub and the icons of the websites the user saved, downloaded directly from those websites.

While checking the app again we found one item your test may have seen: in 4.0.0 these icon requests used the system's default HTTP headers, which include the device model, the Android version and the device's language. The next version sends a generic browser User-Agent and a fixed language instead.

The app also reads the following on the device; none of it is sent to us or to any third party:
- The device name (Settings.Global.DEVICE_NAME, or the manufacturer and model), suggested as the device's name when the user creates or joins a vault. It goes only to the user's own paired devices, end-to-end encrypted.
- The clipboard, only after the user copies a password or a verification code and only while the app is in the foreground, to check by hash that the clipboard still holds it before clearing it.
- The installed browsers that have their own autofill setting (Chrome's "Autofill using another service") and the state of that setting, shown in Settings › Permissions. READ_USER_DICTIONARY is declared only because Chrome protects this setting with it; the user dictionary is not read.

We have also removed the Chinese mainland from the release regions.

Thank you.
```

## Ayarlar

- Paket adı: `com.codeyzer.pass`
- Varsayılan dil: `en-US`
- Gizlilik politikası adresi: `https://pass.codeyzer.com/en/privacy/`
- Uygulama kimliği: `120092289`

## Türkçe (`tr-TR`)

### Ad (64)

```text
Codeyzer Pass
```

### Kısa tanıtım (80)

```text
Sunucusuz parola yöneticisi. Hesap yok, ana parola yok; kasan sadece sende.
```

### Açıklama (8000)

```text
Codeyzer Pass, sunucusu olmayan bir parola yöneticisi. Kasan bir sunucuda değil, kendi cihazlarında durur. Hesap açmazsın, e-posta vermezsin, hatırlaman gereken bir ana parola da yoktur: kasayı parmak izin ya da ekran kilidin açar. Google Mobil Hizmetleri (GMS) gerekmez.

UYGULAMALARDA DOLDURUR
• Codeyzer Pass’i otomatik doldurma hizmeti olarak seç; giriş alanına dokununca hesapların klavyenin öneri şeridinde ya da alanın altında çıkar.
• Hesabını seç, kilidi aç; kullanıcı adı ve parola birlikte doldurulur.
• Bir hesabı bir uygulamaya bir kez bağla, o uygulamada hep önerilsin.

İKİ ADIMLI DOĞRULAMA KODLARI
• Sitenin QR kodunu okut ya da kurulum anahtarını yapıştır; kod, hesabın parolasıyla aynı kayıtta durur.
• Google Authenticator’daki kodlarını “Hesapları aktar” QR’larıyla tek seferde taşı. QR’lar cihazın içinde okunur.

DİĞER CİHAZLARINLA EŞİTLENİR
• Mac uygulamasındaki ya da iPhone’daki QR kodunu okut; iki ekranda aynı güvenlik kodunu gördüğünde onayla.
• Aynı Wi-Fi’dayken cihazların birbirini bulur ve doğrudan eşitlenir, internet bile gerekmez. Uygulama kapalıyken de bekleyen değişiklikler arka planda alınır.
• Ağdan uzaktaki cihaza giden değişiklikler bu cihazda mühürlü bekler, aynı ağa dönünce gider.

GÜVENLİK
• Her cihaz kasasını kendi anahtarıyla şifreler (AES-256-GCM). Anahtar Android Keystore’a bağlıdır; parmak izi ya da ekran kilidi olmadan açılmaz.
• Eşitlemedeki her mesaj alıcının açık anahtarına mühürlenir (ECDH P-256), gönderen iki cihazın kalıcı anahtarlarıyla doğrulanır.
• Kayıtlar diske her zaman şifreli yazılır; açık hali yalnızca kasa açıkken bellekte durur.
• Uygulamanın kendi ekranları başka otomatik doldurma hizmetlerine ve ekran içeriğini okuyan özelliklere kapalıdır.

YEDEK
• Kasanın tamamını, seçtiğin parolayla şifrelenmiş tek bir dosya olarak istediğin yere, örneğin bir USB belleğe kaydet.

TOPLANACAK BİR ŞEY YOK
Hesap yok, analitik yok, reklam yok; Codeyzer Pass senden veri toplamaz. Kayıtlarındaki sitelerin simgeleri aracı bir servisten değil, doğrudan sitelerin kendisinden alınır.
```

## English (`en-US`)

### Ad (64)

```text
Codeyzer Pass
```

### Kısa tanıtım (80)

```text
Serverless password manager. No account, no master password, only your devices.
```

### Açıklama (8000)

```text
Codeyzer Pass is a password manager without a server. Your vault lives on your own devices, not on a server. There’s no account to create, no email to give and no master password to remember: your fingerprint or screen lock opens the vault. Google Mobile Services (GMS) aren’t needed.

FILLS IN APPS
• Choose Codeyzer Pass as your autofill service; tap a login field and your accounts appear in the keyboard’s suggestion strip or below the field.
• Pick your account and unlock; the username and password are filled together.
• Link an account to an app once and it’s always suggested there.

TWO-FACTOR CODES
• Scan the site’s QR code or paste the setup key; the code lives in the same entry as the account’s password.
• Move all your codes from Google Authenticator in one go with its “Transfer accounts” QR codes. QR codes are read on the device.

SYNCS WITH YOUR OTHER DEVICES
• Scan the QR code in the Mac app or on your iPhone, then confirm when both screens show the same security code.
• On the same Wi-Fi your devices find each other and sync directly; you don’t even need the internet. Pending changes are picked up in the background even when the app is closed.
• Changes for a device that’s away wait sealed on this device and go out when you’re back on the same network.

SECURITY
• Each device encrypts its vault with its own key (AES-256-GCM). The key is bound to the Android Keystore and doesn’t open without your fingerprint or screen lock.
• Every sync message is sealed to the recipient’s public key (ECDH P-256), and the sender is authenticated with both devices’ long-term keys.
• Entries are always written to disk encrypted; the decrypted data exists only in memory while the vault is open.
• The app’s own screens are closed to other autofill services and to features that read screen content.

BACKUP
• Save the whole vault as a single file, encrypted with a password you choose, wherever you like, for example on a USB drive.

NOTHING TO COLLECT
No account, no analytics, no ads; Codeyzer Pass collects no data from you. The icons of the websites in your entries come straight from the websites themselves, not from a third-party service.

LANGUAGES
English and Turkish. The app follows your device’s language; you can change it in Settings.
```
