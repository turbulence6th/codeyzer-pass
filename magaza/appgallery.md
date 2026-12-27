# AppGallery (Huawei) mağaza girişi

Codeyzer Pass'in AppGallery sayfasının tek kaynağı bu belgedir. `npm run magaza -- appgallery` AppGallery Connect'i okur, belgeyle karşılaştırır ve farkı yazar; hiçbir şey göndermez (prova). `--commit` ile yazar. AppGallery'de Play'deki gibi taslak yoktur: her yazma uygulamanın yayınlanmamış sürüm bilgisine hemen gider. İncelemeye göndermez. Yazılanlar: 23 Kasım 2026 ilk kayda (sonra silindi); 2 Aralık 2026 yeni kayda (`120092289`) iki dilde metinler, simge, ekran görüntüleri ve gizlilik adresi.

Biçim katıdır, araç ayrıştırır (biçim bozulursa durur): `## Ayarlar` ve dil bölümleri (`## Türkçe (`tr-TR`)`). Dil bölümünde her alan bir `###` başlığıdır ve altında tek bir `text` kod bloğu durur; başlıktaki parantez (sınır) bilgi içindir. İsteğe bağlı alan: `### Yenilikler (500)`. Belgede olmayan alana dokunulmaz. Başka `##` bölümleri (bunun gibi açıklamalar) okunmaz.

Kurallar (testler denetler: `scripts/magaza/appGallery.test.mjs`):
- Huawei cihazlarında Google Play hizmetleri yoktur: metinde Google Drive, Chrome ve Google Play geçmez (Google Drive bağlanamaz, AGENTS.md 3.12; "Google Mobil Hizmetleri (GMS) gerekmez" denir). Apple'a özgü özellik (iCloud, Face ID) ve Android'de henüz olmayan özellik (geçiş anahtarı) de geçmez.
- Ad Play'deki gibi arama ekiyle (kullanıcının kararı, 27 Aralık 2026: "adı da google playdeki gibi"): `Codeyzer Pass Şifre Yöneticisi`, `Codeyzer Pass Password Manager`; "şifre" kayıt anlamında yalnız adda geçer. Cihazdaki ad `Codeyzer Pass` kalır. Önceki kural (Huawei mağazadaki adın cihazdaki adla aynı olmasını ister; Codeyzer Screen'de böyleydi) inceleme bu yüzden reddederse ad eskisine döner.
- Kısa tanıtım Play'inkiyle aynı, fayda önde (Google Authenticator kancası; Huawei ve "sunucusuz" önde değil, 20 Aralık 2026 konumlandırma); "GMS gerekmez" açıklamada kalır.
- Görünen Türkçe metinlerde kayıt "parola"dır, "şifre" sadece şifreleme için kullanılır (AGENTS.md 5.9); istisna adın arama eki "Şifre Yöneticisi".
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
- Gizlilik etiketleri (Uygulamalarım › Codeyzer Pass › Privacy tags; API ile yazılmaz, elle işaretlenir; kullanıcı 9 Aralık 2026'da aşağıdaki altı kalemle işaretledi, yeni açıklama da aynı gün yazıldı): "Collect personal data" = Yes, yalnız "App functionality" senaryosu. Kalemler uygulamanın cihazda işledikleridir, hiçbiri bize ya da üçüncü tarafa gitmez (kullanıcının kararı, 9 Aralık 2026: "tamam öyle yapalım"):
    - Basic information › Account information: kayıtlardaki kullanıcı adları ve parolalar (formun tarifi: "profile picture, nickname, and password").
    - User content › Other user content: kayıtların geri kalanı (site, not, doğrulama kodunun anahtarı, geçiş anahtarı). Kayıtlar cihazda şifreli durur, yalnız kullanıcının kendi cihazlarına uçtan uca şifreli gider.
    - User content › Pasteboard: kopyalanan parola ya da kod silinmeden önce panoda hâlâ duruyor mu diye bakılır (`SecureClipboard`).
    - User content › Software installation list: kendi otomatik doldurma ayarı olan yüklü tarayıcılar ve o ayarın açık olup olmadığı (İzinler; yalnız kasa açıkken), doldurulan uygulamanın imzası ve onu yükleyen mağaza (formun tarifi: "app installation status retrieved from the API interface").
    - Device information › Other hardware and software parameters/System settings: cihazın adı, yoksa üreticisi ve modeli (kasa kurulurken ya da kasaya katılırken önerilir; `DeviceNamePlugin`). Codeyzer Pass'in sürümü de bu kaleme girer (27 Aralık 2026: cihazlar birbirine uçtan uca şifreli duyurur, kalemin tarifinde "software version" var; panelde değişiklik gerekmez). Üretici İzinler'de Xiaomi'nin otomatik başlatma izni için de okunur, sistemin dili arayüzün dilini seçer (formun tarifi: "device model, display resolution, language, country/region, and software version"). "Other device information"ın tarifi ekranda dokunulan yerdir, cihazın adı ona girmez.
    - Device information › IP address: kullanıcının cihazlarının yerel ağdaki adresleri (aynı ağda eşitleme).
    - Yazılmayanlar: kamera (görüntü cihazda çözülür, saklanmaz; kameranın gerekçesinde anlatılır; Screen kamerayı ve sesi yazmadan onaylanmıştı); biyometri (doğrulamayı sistem yapar, uygulamaya veri gelmez); Location › Network location (tarifi yakındaki Wi-Fi cihazlarının MAC ve IP adresleri; uygulama konum çıkarmaz, Codeyzer Pass'in ilanına cevap veren cihazların adresini yalnız eşitlemek için kullanır: IP address yeter); Identifiers (MAC, IMEI, Android kimliği gibi kimlikler okunmaz); App information › Basic app information (doldurulan uygulamanın paket adı ve imzası Software installation list'te sayılır, politikanın "Yüklü tarayıcılar" maddesi de onları birlikte anlatır); App settings ve App running status (uygulamanın kendi ayarları ve kendi arka plan izni, kullanıcı hakkında veri değil). Kalemler formun gerçek sekme ve tariflerine göre aynı gün düzeltildi: ilk listede sekme "User information" yazılmıştı (formda "User content"), cihazın adı "Other device information"daydı ve "Account information" yoktu.
    - Mağaza değerlendirmesi (`dokumanlar/ANDROID_UYGULAMASI.md` 14.6, 25 Aralık 2026): AppGallery'nin kendi uygulama içi yorum penceresi açılır (HMS SDK'sı yok); puan ve yorum AppGallery'ye gider, uygulama görmez. Beklenen: etiketler değişmez; yeni sürümü göndermeden önce bir kez bakılır.
    - Formun 12 sekmesi: Contact information, Fitness and health information, Financial information, Transaction information, Location information, Special category data, Identifiers, Basic information, User content, App information, Device information, Other personal data. Senaryolar: App functionality, Product personalization, Analytics, Advertising and marketing, Disclosure to third parties, Cross-border transfer, Others. Kalem başına açıklama alanı yok.
    - Gizlilik onayından önce bu kalemlerin hiçbiri okunmaz ve uygulama hiçbir yere bağlanmaz (9 Aralık 2026): İzinler'in durumları (yüklü tarayıcılar dahil) yalnız kasa açıkken sorulur; güncelleme denetimi ve Google Play hizmetlerinin sorulması kasa kurulunca başlar (`src/app/permissions.ts`, `VaultApp.vaultServices`). Önceden İzinler'in durumları karşılama ekranında da her öne gelişte soruluyordu, telefonun sürüm denetimi de açılışta GitHub'a bağlanıyordu.
    - Gizlilik politikası etiketi açıklar (12.3, "Topladığımız veriler"; 9 Aralık 2026'da yayında): Huawei cihazda işlenen veriyi de toplanmış sayar, hiçbiri bize ya da başka birine ulaşmaz. App Store'un ve Play'in tanımında cihazda kalan ve yalnız kullanıcının kendi cihazlarına uçtan uca şifreli giden veri toplanmış sayılmaz: oradaki "veri toplanmaz" beyanları değişmez. Açıklamadaki "Codeyzer Pass senden veri toplamaz" cümlesi etiketle çelişmesin diye "Kayıtların ve cihazının bilgileri bize ya da başka birine gönderilmez" oldu (yalnız AppGallery'de).
    - Analitik eklenmedi: kullanıcı 9 Aralık 2026'da "Yes" zorunluysa analitik de eklemeyi sordu; App Store'un ve Play'in "veri toplanmaz" etiketini, telemetri olmaması vaadini (15.3) ve sunucusuzluğu (1.1) bozacağı için eklenmemesi önerildi, kabul edildi.
    - Tarihçe: 4.0.0 "No" ile gönderildi ve reddedildi (kullanıcı 7 Aralık 2026'da iletti; bulgu 1: uygulamanın kişisel bilgi topladığı bulunmuş, etiket gerçeği yansıtmıyor; Huawei hangi kalemi bulduğunu yazmadı). "No"nun gerekçesi App Store'un ve Play'in tanımıydı; Çin'in GB/T 35273-2020 standardında da (3.5, not 2) sağlayıcıya gitmeyen veri toplama değildir. Hangi kalemin bulunduğu soruldu (aşağıda, "Etkileşim merkezine yazı"); Huawei kalemi yine söylemedi, etiketin toplamanın ve işlemenin amacına ve kapsamına göre doldurulmasını istedi. Duyuru bildirimleri için (30 Kasım 2026) hazırlanan "Yes" (HMS Push Kit'in bildirim jetonu ve AAID'si) push'la birlikte 2 Aralık 2026'da kalkmıştı (`dokumanlar/DUYURU_BILDIRIMLERI.md` 17.1); uygulamada HMS SDK'sı yok, QR okuyucu zxing-cpp'dir (17.9). 4.0.4 (sürüm kodu 2) onaylandı ve yayında (11 Aralık 2026, kullanıcı iletti; AppGallery Connect'te yayındaki sürüm 4.0.4).
- İzin gerekçeleri: APK yüklenince sürüm bilgisinde "Privacy description" alanı çıkar (hassas izin başına; Screen Ekim 2026'da APK'dan önce aradığı için bulamamıştı). Alan "screenshots" dese de yalnız metin alır, dosya eklenmez. Kameranın metni aşağıda ("Kamera izninin gerekçesi"). Kameranın açıldığı iki yerin görselleri `magaza/ekran-goruntuleri/appgallery-kamera/`'dedir (git'e girmez; İngilizce Android görünümü); inceleyici sorarsa yazışmada kullanılır. İnceleyicinin görmediği hassas izin ret sebebidir: inceleme notu da kamerayı tek cihazda nasıl açacağını söyler (Codes › Add code › Scan QR code). Öteki izinler sıradandır: biyometri, ağ, WorkManager'ın kendi izinleri (`WAKE_LOCK`, `RECEIVE_BOOT_COMPLETED`, `FOREGROUND_SERVICE`), `READ_USER_DICTIONARY`. Sonuncusunu Chrome'un otomatik doldurma ayarını okuyan sağlayıcı ister, kullanıcı sözlüğüne erişim vermez.
- Ülkeler: Çin ana karası hariç (ek belge ister: yazılım telif sertifikası, olası ICP; Huawei politikanın Çincesini de ister). 4.0.0 "bütün ülkeler" seçiliyken gönderildi (API'de 201 girdi, `ALL` ve `CN` dahil): bulgu 2 budur, politikanın Çincesi yok (7 Aralık 2026). Version information › Country/Region for release'te Chinese mainland kaldırılır (kaldırıldı, 7 Aralık 2026: API'de 200 ülke, CN yok; kaldırınca sürüm yeniden taslak olur); `npm run magaza -- appgallery` provası CN varken uyarır. Screen de bütün ülkelerle gönderilmişti (Ekim 2026); Huawei onu iki gizlilik bulgusuyla (kural 7.1 ve 7.5) Çin ana karası ve Hindistan'sız onayladı (bugün 198 ülke; hangi ülkelerin neden düştüğü Screen'in belgelerinde yazmıyor, liste karşılaştırmasından).
- Filing information (Çin'in MIIT kaydı, sürüm bilgisinde) › App type: "App server is not in Chinese mainland" (Screen'deki gibi; 2 Aralık 2026). Kendi sunucumuz yok, uygulamanın bağlandığı internet adresleri (GitHub'daki sürüm dosyası, isteğe bağlı Google Drive, sitelerin simgeleri) Çin dışında. "Standalone app" seçilmez: AppGallery'nin uyarısına göre ağa bağlanan sürüm bu seçenekle incelemeden geçemez.
- Sürüm türü: "Testing and official release" (Play'in kapalı test kuralı AppGallery'de yok).
- APK: AppGallery AAB değil APK ister, kendi anahtarımızla imzalıdır (Huawei'nin imzalama hizmeti açılmaz). `npm run build:android`, sonra `cd android && sh ./gradlew assembleRelease -PczMagaza` (ortam ANDROID_UYGULAMASI.md 14.4) → `android/app/build/outputs/apk/release/app-release.apk` (2 Aralık 2026: 4.0.0, versionCode 1, 15 MB (QR okuyucu zxing-cpp; ML Kit'li Kasım paketi 27 MB'tı), imzanın SHA-1'i `27:D1:43:…:6B:45`; 9 Aralık 2026: 4.0.4, versionCode 2, 15 MB, aynı imza, kopyası `magaza/paket/codeyzer-pass-appgallery-4.0.4.apk` ve kullanıcının masaüstünde, henüz yüklenmedi). Yüklenecek kopya `magaza/paket/codeyzer-pass-appgallery-<sürüm>.apk`'dir (git'e girmez): bayraksız `assembleRelease` derleme klasöründekini debug imzalı APK'yla ezer. Sürüm › Yazılım paketi'ne elle yüklenir (API ile yükleme araçta yok); ilk APK paket adını atar (4.0.0 yüklendi: 23 Kasım 2026 silinen kayda, 2 Aralık 2026 yeni kayda). Her yeni yüklemede versionCode artar.
- İnceleme notu (aşağıda) ve incelemeye gönderme.

## Kamera izninin gerekçesi

Sürüm bilgisindeki "Privacy description" alanına (Camera), İngilizce. Alan yalnız metin alır.

```text
Codeyzer Pass uses the camera only to scan QR codes, and only when the user taps a scan button; it is never opened in the background.
- Pairing the user's own devices: Welcome screen › "Connect from my other device" › "Scan with the camera" reads the pairing QR code shown on the user's other device. On a phone that already has the vault, Devices › Add new device › "Scan the code on the new computer's screen" does the same for a new computer.
- Two-step verification codes: Codes › Add code › "Scan QR code" reads the setup QR code a website shows.
- Codes › "Import from Google Authenticator" reads that app's transfer QR codes.
- Settings › Backup › import passwords reads the passwords CSV file a browser exports, on the device only.
The image is decoded on the device; no photo or video is saved or sent anywhere, and the app has no server. The camera is optional: the pairing code and setup keys can be pasted instead, and the app works without camera access.
```

## İnceleme notu

Sürümü gönderirken inceleyiciye yazılan not, İngilizce (elle girilir; araç bu bölümü okumaz). Etiketler uygulamanın İngilizce arayüzündeki adlardır. Alan en çok 300 karakter alır (kullanıcı, 9 Aralık 2026, 4.0.4'ü gönderirken; 4.0.0'ın 2 174 karakterlik notunun alana sığdığı yazıyordu). Alana kısa not girer (278 karakter, düz ASCII): başlatmak, ekran kilidi, gizlilik etiketleri ve kamera. Uzun metin aşağıdadır; inceleyici soru sorarsa ya da bilette kullanılır.

```text
No account needed: accept the privacy policy, tap "Create new vault", enter any name, tap "Create vault" (needs a screen lock). Privacy tags list data handled only on the device; nothing is sent to us or third parties (pass.codeyzer.com/en/privacy/). Camera only scans QR codes.
```

Uzun metin:

```text
Codeyzer Pass is a password manager without a server and without accounts. No sign-in or demo account is needed: the vault is created on the device.

Privacy (rules 7.1 and 7.5): the privacy policy names the developer and is at https://pass.codeyzer.com/en/privacy/ (Turkish: https://pass.codeyzer.com/tr/gizlilik/). On first launch the welcome screen asks the user to read and accept it ("I've read and accept the privacy policy. Read ›"); its buttons stay disabled until it is accepted. A permanent link is in Settings › General › Privacy policy.

To try it:
1. Accept the privacy policy, tap "Create new vault", enter any device name and tap "Create vault". The device's screen lock (fingerprint or PIN) protects the vault.
2. Tap "+" to add an item with a website, a username and a password.
3. Codes › Add code › "Scan QR code" opens the camera to read a two-step verification QR code (a setup key can be pasted instead).
4. Autofill: Settings › Permissions › Autofill opens the system setting where Codeyzer Pass is chosen as the autofill service.

Syncing needs a second device of the user on the same Wi-Fi network; every other feature works on a single phone. The app does not need Google Mobile Services; on devices without them its optional Google Drive sync is not shown.

Permissions: CAMERA only to scan QR codes (pairing the user's own devices, two-step verification codes); the image is processed on the device and never stored or sent. The app has no analytics or ads and no server of ours. When a new version is out, "Update" opens the app's AppGallery page.

Privacy tags ("Collect personal data: Yes", App functionality only): the items are what the app handles on the device.
- Account information: usernames and passwords in the user's entries.
- Other user content: the rest of each entry, such as the site, notes and verification code keys. Entries stay encrypted on the device and sync only to the user's own devices, end-to-end encrypted.
- Pasteboard: after the user copies a password or code, to check the clipboard still holds it before clearing it.
- Software installation list: installed browsers with their own autofill setting (Settings › Permissions, only while the vault is open), and the signature and installing store of the app being filled.
- Other hardware and software parameters/System settings: the device's name (or model), suggested when creating or joining a vault, and the system language.
- IP address: local network addresses of the user's devices, to sync on the same Wi-Fi.
None of this is sent to us or to any third party. On the welcome screen, before the privacy policy is accepted, the app reads none of these and connects nowhere. Besides syncing between the user's own devices, the only internet requests are a small version file from GitHub (once a vault is set up) and the icons of saved websites, fetched directly from those websites with a generic browser User-Agent; they carry no identifier, account or vault data.
```

## Etkileşim merkezine yazı

4.0.0'ın reddinden sonra (7 Aralık 2026) Huawei'nin bulduğu kişisel veri kalemini sormak için (yukarıda, Gizlilik etiketleri), İngilizce. Cevaba göre etiket "No"da kalır ya da yalnız o kalem beyan edilir; yeni derleme App Store'un ilk gönderimiyle birlikte gider. Kullanıcı ilk metni 7 Aralık 2026'da ret e-postasının "Contact us"ına (`developer@huawei.com`) gönderdi; Huawei 8 Aralık 2026'da inceleme sorularının Review Support Desk'in bilet sisteminden sorulmasını istedi. Soru bilet olarak yeniden sorulur (kullanıcı). Aşağıdaki metin biletin metnidir (8 Aralık 2026). E-postadaki "they carry no identifier" 4.0.0 için doğru değildi: site simgesi istekleri Android'in varsayılan User-Agent'ıyla cihaz modelini ve Android sürümünü, Capacitor'ın varsayılanıyla da dili kasadaki sitelere gönderiyordu (yeni derlemede yok, SITE_SIMGELERI.md 3.11 › Başlıklar). Bilet bunu söyler ve uygulamanın cihazda okuduğu öteki verileri sayar: cihazın adı, pano, kendi otomatik doldurma ayarı olan tarayıcılar ve o ayar. Böylece Huawei bulduğu kalemi listede tanıyabilir. Yeri: ret e-postayla geldi, AppGallery Connect › Interaction center boş (7 Aralık 2026: "App review" dahil hiçbir sekmede ileti yok; yardım sayfası retlerin oraya düştüğünü söylese de). Bilet: https://developer.huawei.com/consumer/en/support/feedback/#/ › Distribute Apps › AppGallery (Huawei'nin inceleme SSS'i, `doc/app/50106`, S5; e-postanın cevabı da aynı adresi verdi); "Subject" satırı biletin başlığına, gerisi açıklamaya. Açılan biletin Interaction center › Service requests'te görünmesi beklenir (denenmedi). Cevap gerçek zamanlı gelmez; destek cevap verdikten sonra iki iş günü içinde yazılmazsa konuşma kendiliğinden kapanır (Interaction center'ın yardım sayfası). Cevap (bilet U317691, kullanıcı 9 Aralık 2026'da iletti; bilet "resolved" olarak kapandı): etiket sorunlarını sistem kendiliğinden bulur; Configure app information sayfasında gizlilik politikası adresinin altındaki Privacy tags de doldurulmalıdır; etiket kişisel bilginin toplanmasının ve işlenmesinin amacına ve kapsamına göre doldurulunca bu sebeple ret gelmez; belge "AppGallery Privacy Tag Service Description" (`https://developer.huawei.com/consumer/en/doc/privacy-label`). Hangi kalemin bulunduğunu yine söylemedi. Sonuç: etiket "Yes" oldu (yukarıda, Gizlilik etiketleri).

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
- Tanıtım videosu: `calisma/video/codeyzer-pass-tanitim.mp4`
- Video kapağı: `calisma/video/kapak.jpg`

## Türkçe (`tr-TR`)

### Ad (64)

```text
Codeyzer Pass Şifre Yöneticisi
```

### Kısa tanıtım (80)

```text
Parolalar ve doğrulama kodları tek yerde. Hesap yok, ana parola yok, sunucu yok.
```

### Açıklama (8000)

```text
Codeyzer Pass, sunucusu olmayan bir parola yöneticisi. Kasan bizim bir sunucumuzda değil, yalnızca kendi cihazlarında durur: bizde olmayan bir şey bizden çalınamaz. Hesap açmazsın, e-posta vermezsin, hatırlaman gereken bir ana parola da yoktur: kasayı parmak izin ya da ekran kilidin açar. Google Mobil Hizmetleri (GMS) gerekmez.

SÖYLEDİKLERİMİZE İNANMAK ZORUNDA DEĞİLSİN
• Kaynak kodu GitHub’da açık: uygulamanın ne yaptığını herkes inceleyebilir.
• Neye karşı koruduğu ve neye karşı korumadığı güvenlik sayfasında: pass.codeyzer.com/tr/guvenlik/

UYGULAMALARDA DOLDURUR
• Codeyzer Pass’i otomatik doldurma hizmeti olarak seç; giriş alanına dokununca hesapların klavyenin öneri şeridinde ya da alanın altında çıkar.
• Hesabını seç, kilidi aç; kullanıcı adı ve parola birlikte doldurulur.
• Bir hesabı bir uygulamaya bir kez bağla, o uygulamada hep önerilsin.

İKİ ADIMLI DOĞRULAMA KODLARI
• Sitenin QR kodunu okut ya da kurulum anahtarını yapıştır; kod, hesabın parolasıyla aynı kayıtta durur.
• Google Authenticator’daki kodlarını “Hesapları aktar” QR’larıyla tek seferde taşı. QR’lar cihazın içinde okunur.
• Parolalarını, bilgisayarındaki tarayıcının dışa aktardığı parola dosyasıyla (CSV) tek seferde taşı. Dosya yalnız cihazında okunur; kasandaki kayıtlar değişmez.

DİĞER CİHAZLARINLA EŞİTLENİR
• Bilgisayarındaki (Mac, Windows ya da Linux) ya da iPhone’undaki Codeyzer Pass’in gösterdiği QR kodunu okut; iki ekranda aynı güvenlik kodunu gördüğünde onayla.
• Aynı Wi-Fi’dayken cihazların birbirini bulur ve doğrudan eşitlenir, internet bile gerekmez. Uygulama kapalıyken de bekleyen değişiklikler arka planda alınır.
• Ağdan uzaktaki cihaza giden değişiklikler bu cihazda mühürlü bekler, aynı ağa dönünce gider.

GÜVENLİK
• Her cihaz kasasını kendi anahtarıyla şifreler (AES-256-GCM). Anahtar Android Keystore’a bağlıdır; parmak izi ya da ekran kilidi olmadan açılmaz.
• Eşitlemedeki her mesaj alıcının açık anahtarına mühürlenir (ECDH P-256), gönderen iki cihazın kalıcı anahtarlarıyla doğrulanır.
• Kayıtlar diske her zaman şifreli yazılır; açık hali yalnızca kasa açıkken bellekte durur.
• Uygulamanın kendi ekranları başka otomatik doldurma hizmetlerine ve ekran içeriğini okuyan özelliklere kapalıdır.

YEDEK
• Kasanın tamamını, seçtiğin parolayla şifrelenmiş tek bir dosya olarak istediğin yere, örneğin bir USB belleğe kaydet.

VERİN SENDE KALIR
Hesap yok, analitik yok, reklam yok. Kayıtların ve cihazının bilgileri bize ya da başka birine gönderilmez. Kayıtlarındaki sitelerin simgeleri aracı bir servisten değil, doğrudan sitelerin kendisinden alınır.

BİLMEN GEREKENLER
• Erken erişimdeyiz: bütün özellikler ücretsiz. Tam sürüm çıktığında bazı özellikler ücretli olacak; erken erişimde kasasını kuranlar için hepsi ücretsiz kalır.
• Başka bir parola yöneticisinden içe aktarma yok; tarayıcının parola dosyası (CSV) ve Google Authenticator kodları taşınır. Dosyadaki notlar da kayıtların notuna aktarılır.
• Bu cihazda eşitleme aynı Wi-Fi ağında olur; uzaktaki cihaza giden değişiklikler aynı ağa dönünce gider.
• Uygulama Türkçe ve İngilizce.
• Kasanın bizde kopyası yok: tek cihaz kullanıyorsan şifreli yedek al.
• Uygulama bağımsız bir güvenlik denetiminden geçmedi; kaynak kodu incelemeye açık.
```

### Yenilikler (500)

```text
• Tarayıcıdaki parolalarını aktar: tarayıcının dışa aktardığı dosyayı seçmen yeter.
• Aynı hesabı kullanan siteler birbirinin hesabını önerir; otomatik doldurma daha çok formu tanır.
• Sildiğin kayıtlar 30 gün Son silinenler’de durur.
• Bir kayıt iki cihazda aynı anda değişirse ezilen değişiklik kaybolmaz.
• Cihazlar’da her cihazın durumu: “Eşitlendi”, “Değişiklikler yolda”, kasası kilitliyse “Ulaştı”.
• Ayarlar › İzinler, arka planda eşitleme için telefonunda ne yapacağını söyler.
```

## English (`en-US`)

### Ad (64)

```text
Codeyzer Pass Password Manager
```

### Kısa tanıtım (80)

```text
Passwords and 2FA codes in one place. No account, no master password, no server.
```

### Açıklama (8000)

```text
Codeyzer Pass is a password manager without a server. Your vault lives only on your own devices, not on a server of ours: what we never hold can’t be stolen from us. There’s no account to create, no email to give and no master password to remember: your fingerprint or screen lock opens the vault. Google Mobile Services (GMS) aren’t needed.

SO YOU DON’T HAVE TO TAKE OUR WORD FOR IT
• The source code is public on GitHub: anyone can check what the app does.
• What it protects against, and what it doesn’t, is on our security page: pass.codeyzer.com/en/security/

FILLS IN APPS
• Choose Codeyzer Pass as your autofill service; tap a login field and your accounts appear in the keyboard’s suggestion strip or below the field.
• Pick your account and unlock; the username and password are filled together.
• Link an account to an app once and it’s always suggested there.

TWO-FACTOR CODES
• Scan the site’s QR code or paste the setup key; the code lives in the same entry as the account’s password.
• Move all your codes from Google Authenticator in one go with its “Transfer accounts” QR codes. QR codes are read on the device.
• Bring over your passwords in one go with the passwords file (CSV) your computer’s browser exports. The file is read only on your device; items already in your vault don’t change.

SYNCS WITH YOUR OTHER DEVICES
• Scan the QR code shown by Codeyzer Pass on your computer (Mac, Windows or Linux) or iPhone, then confirm when both screens show the same security code.
• On the same Wi-Fi your devices find each other and sync directly; you don’t even need the internet. Pending changes are picked up in the background even when the app is closed.
• Changes for a device that’s away wait sealed on this device and go out when you’re back on the same network.

SECURITY
• Each device encrypts its vault with its own key (AES-256-GCM). The key is bound to the Android Keystore and doesn’t open without your fingerprint or screen lock.
• Every sync message is sealed to the recipient’s public key (ECDH P-256), and the sender is authenticated with both devices’ long-term keys.
• Entries are always written to disk encrypted; the decrypted data exists only in memory while the vault is open.
• The app’s own screens are closed to other autofill services and to features that read screen content.

BACKUP
• Save the whole vault as a single file, encrypted with a password you choose, wherever you like, for example on a USB drive.

YOUR DATA STAYS WITH YOU
No account, no analytics, no ads. Your entries and your device’s details are never sent to us or anyone else. The icons of the websites in your entries come straight from the websites themselves, not from a third-party service.

GOOD TO KNOW
• We’re in early access: every feature is free. When the full version comes out, some features will be paid; for everyone who set up their vault during early access, they all stay free.
• There’s no import from other password managers; a browser’s passwords file (CSV) and Google Authenticator codes can be moved. Notes in the file come along to your items.
• On this device, sync happens on the same Wi-Fi; changes for a device that’s away go out when you’re back on the same network.
• The app is in English and Turkish; it follows your device’s language, and you can change it in Settings.
• We have no copy of your vault: if you use a single device, keep an encrypted backup.
• The app hasn’t had an independent security audit; its source code is open for review.
```

### Yenilikler (500)

```text
• Import your browser’s passwords: just pick the file it exported.
• Sites that share an account suggest each other’s logins; autofill recognizes more forms.
• Items you delete stay in Recently deleted for 30 days.
• If an item changes on two devices at once, the overwritten change isn’t lost.
• Devices shows each device’s status: “Synced”, “Changes on the way”, or “Arrived” if its vault is locked.
• Settings › Permissions tells you what to set on your phone for background sync.
```
