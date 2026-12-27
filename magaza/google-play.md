# Google Play (Android) mağaza girişi

Codeyzer Pass'in Google Play sayfasının tek kaynağı bu belgedir. `npm run magaza -- google-play` Play'de bir taslak açar, belgeyi oradaki halle karşılaştırır, farkı yazar ve taslağı siler; hiçbir şey kaydetmez (prova). `--commit` ile kaydeder. Değişiklikleri "incelemeye gönderilmeden" kaydetmeyi dener; Play bunu kabul etmezse ve uygulama yayındaysa durur, `--incelemeye-gonder` ile kaydeder ve Play incelemeye gönderir. Pass'te yönetilen yayın açık olduğu halde Play kabul etmiyor: her yazış incelemeye gider, onaylanan değişiklik Play Console › Yayın özeti'nde "Yayınla"yı bekler. Yazılanlar: 23 Kasım 2026 iki dilde ilk sayfa ve görseller; 2 Aralık 2026 yeni açıklamalar, varsayılan dil `en-US`, iki dilde tablet görüntüleri ve İngilizce simge (ikisi de kullanıcının onayıyla incelemeye gönderildi).

Biçim katıdır, araç ayrıştırır (biçim bozulursa durur): `## Ayarlar` ve dil bölümleri (`## Türkçe (`tr-TR`)`). Dil bölümünde her alan bir `###` başlığıdır ve altında tek bir `text` kod bloğu durur; başlıktaki parantez (sınır) bilgi içindir. İsteğe bağlı alan: `### Video` (YouTube adresi). Belgede olmayan alana dokunulmaz. Başka `##` bölümleri (bunun gibi açıklamalar) okunmaz.

Kurallar (testler denetler: `scripts/magaza/googlePlay.test.mjs`):
- Metinler Android'deki uygulamayı anlatır: iCloud, Face ID, Touch ID, Safari ve App Store geçmez; Android'de henüz olmayan özellik (geçiş anahtarı, doğrulama kodunu doldurma) yazılmaz.
- Görünen metinlerde kayıt "parola"dır, "şifre" sadece şifreleme için kullanılır (AGENTS.md 5.9). Play'de görünmeyen anahtar kelime alanı yoktur, arama açıklamaya bakar.
- Başlıkta emoji, sıralama ("en iyi", "#1"), fiyat ya da tanıtım ifadesi ("ücretsiz", "yeni") olmaz; kısa açıklamada sıralama iddiası olmaz (Play meta veri politikası).
- Sınırlar: ad 30, kısa açıklama 80, açıklama 4000 karakter (Türkçe harf tek karakter).
- Ad dil başına bir arama eki taşır (kullanıcı kararı, 23 Kasım 2026; Codeyzer Screen'deki gibi): `Codeyzer Pass: Parola Kasası`, `Codeyzer Pass Password Manager` (19 Aralık 2026'da `Codeyzer Pass: Password Vault`'tan; aranan ifade "password manager", iki noktasız tam 30 karakter; Türkçede "Parola Yöneticisi" sığmıyor). Cihazdaki ad `Codeyzer Pass` kalır. 20 Aralık 2026'da Türkçe ad `Codeyzer Pass Şifre Yöneticisi` oldu (tam 30 karakter; kullanıcının kararı: "arama için şifre keywordü kullanabiliriz", Türkçede çoğu kişi "şifre" diye arar); "şifre" kayıt anlamında yalnız adda geçer, açıklamalarda "parola" kalır. Kısa açıklamalar aynı gün Google Authenticator kancasıyla yeniden yazıldı ("Parolalar ve doğrulama kodları tek yerde"), "Bilmen gerekenler" erken erişim ve fiyat sözüyle başlar (`dokumanlar/LISANS_VE_GUVEN.md` 5).
- Açıklama güven bloğuyla başlar ("Söylediklerimize inanmak zorunda değilsin": kaynak kodu, güvenlik sayfası) ve "Bilmen gerekenler"le biter (başka yöneticiden içe aktarma yok, tarayıcının dosyası var; diller, yedek, denetim yok; 19 Aralık 2026, büyüme planının 1. adımı).

Görseller `magaza/ekran-goruntuleri/google-play/<dil>/` altındadır (git'e girmez):
- `simge.png`: 512×512 PNG, en çok 1 MB (köşeler kare: Play kendisi yuvarlar).
- `one-cikan-grafik.png` (ya da `.jpg`): 1024×500, saydamlık yok.
- `telefon/`: 2–8 ekran görüntüsü; kenarlar 320–3840 px, uzun kenar kısa kenarın iki katını aşmaz.
- `tablet-7/`, `tablet-10/`: 1–8 ekran görüntüsü; 16:9 ya da 9:16, kenarlar 1080–7680 px.

Ekran görüntüleri saydamlık içermez (24 bit PNG ya da JPEG), dosya adlarının sırası mağazadaki sıradır (`01-…`, `02-…`). Görselin içeriği Play'dekiyle aynıysa yüklenmez; değiştiyse o türün bütün görselleri yenilenir. Kendi klasörü olmayan dilde Play varsayılan dilin görsellerini gösterir. Görselleri `node scripts/gorsel/gorsel.mjs google-play` iki dilde üretir (pazarlama karesi: telefon 1080×1920, 7 ve 10 inç tablet 2560×1440; öne çıkan grafik; simge yalnız `tr-TR`'de); çıktı çalışma klasöründedir, `node scripts/gorsel/gorsel.mjs tasi magaza --commit` buraya taşır (`dokumanlar/MAGAZA_GIRISI.md` 10.7).

## Elle yapılanlar

API'de olmayan ya da kararı sende olan işler (Play Console):
- Uygulamayı oluşturmak: Tüm uygulamalar › Uygulama oluştur: ad "Codeyzer Pass", varsayılan dil Türkçe (2 Aralık 2026'da İngilizceye çevrildi: Play çevirisi olmayan dilde varsayılan dilin sayfasını gösterir; araç `defaultLanguage`'ı Ayarlar'dan yazar), uygulama, ücretsiz. Paket adı (`com.codeyzer.pass`) ilk derleme yüklenince kesinleşir.
- Servis hesabının izni: Kullanıcılar ve izinler › servis hesabı › Uygulama izinleri › Codeyzer Pass › "Mağaza varlığını yönet".
- Mağaza ayarları: kategori (Verimlilik), etiketler, iletişim e-postası (herkese görünür; belgeye yazılırsa depoya girer, depo açılacak: bölüm 15).
- Uygulama içeriği: gizlilik politikası (`https://pass.codeyzer.com/en/privacy/`: Play tek adres alır, her dilde gösterir; inceleme ekibi İngilizce çalışır, Google'ın izin ekranındakiyle aynı adres; sayfanın dil menüsü Türkçeye geçirir), uygulamaya erişim (giriş gerekmez), reklam yok, içerik derecelendirmesi anketi, hedef kitle, veri güvenliği formu (aşağıda: "Veri güvenliği"), kamera izni.
- Görsellerin alt metinleri (API'de alan yok).
- Derlemenin yüklenmesi ve kapalı test (bu araç henüz yapmıyor). Kapalı test zorunlu: bireysel hesapta üretimden önce en az 12 test kullanıcısı kesintisiz en az 14 gün, sonra üretim erişimine başvuru. Test kullanıcıları herkese açık bir Google Grubu'ndan (Test › Kapalı test › Test kullanıcıları › Google Grupları; grubu kullanıcı açar, "Web'deki herkes" katılabilir, üyeleri yalnız yöneticiler görür); katılım bağlantısı `https://play.google.com/apps/testing/com.codeyzer.pass` sitede ve duyuruda (bekleyen işler › Yayın sırası 7; kullanıcının kararı, 4 Aralık 2026).

## Veri güvenliği

Play Console › Politika ve programlar › Uygulama içeriği › Veri güvenliği. Dayanak Google'ın rehberi (support.google.com/googleplay/android-developer/answer/10787469: "toplama" verinin cihazdan çıkıp geliştiriciye ya da üçüncü tarafa gitmesidir).

Tarihçe: duyuru bildirimleri için (30 Kasım 2026) form "Cihaz veya diğer kimlikler: toplanıyor, isteğe bağlı, amaç geliştirici iletişimleri" (Firebase kurulum kimliği ve FCM jetonu) olarak hazırlanmıştı; push 2 Aralık 2026'da kaldırıldı (`dokumanlar/DUYURU_BILDIRIMLERI.md` 17.1), o beyan gerekmez. Bildirim izni (`POST_NOTIFICATIONS`) de artık istenmez.

Uygulamanın kendi işleri veri toplamaz: hesap, analitik, reklam ve çökme raporu yok; eşitleme kullanıcının cihazları ve isteğe bağlı kendi Google Drive'ı arasında, uçtan uca şifreli (bize ulaşmaz); yeni sürüm denetimi GitHub'dan yalnız bir sürüm dosyası indirir, istekte kimlik, hesap ya da cihaz bilgisi yoktur (`dokumanlar/DUYURU_BILDIRIMLERI.md` 17.4).

**Mağaza değerlendirmesi** (`dokumanlar/ANDROID_UYGULAMASI.md` 14.6; 25 Aralık 2026): Play'in In-App Review kütüphanesi (`com.google.android.play:review`) eklendi. Google'ın Play Core veri tablosuna göre kütüphanenin işlediği tek veri kullanıcının Play'in kendi kartına girdiği puan ve yorumdur; Play işler, uygulamaya ve bize gelmez (uygulama kartın gösterilip gösterilmediğini bile bilmez). Beklenen: form değişmez ("veri toplanmaz"); yeni sürümü göndermeden önce bu cümleye göre bir kez bakılır.

**QR okuyucu** (`dokumanlar/DUYURU_BILDIRIMLERI.md` 17.9): 2 Aralık 2026'ya kadar Google ML Kit'ti ve Google'a kullanım ölçümü gönderiyordu (developers.google.com/ml-kit/android-data-disclosure), "veri toplanmaz" ile çelişiyordu. Yerine açık kaynak zxing-cpp geldi (ağ kodu yok); APK'da ML Kit, `datatransport` ve Firebase SDK'sı yok. Form aşağıdaki tabloyla doldurulur.

| Soru | Cevap (ZXing'e geçilirse) |
|---|---|
| Gerekli veri türlerinden herhangi birini topluyor ya da paylaşıyor musunuz? | Hayır |
| Veri türü | Hiçbiri: konum, kişisel bilgi, uygulama etkinliği, uygulama bilgileri ve performansı (analitik ve çökme raporu yok), cihaz veya diğer kimlikler, reklam kimliği yok |

## Ayarlar

- Paket adı: `com.codeyzer.pass`
- Varsayılan dil: `en-US`
- İletişim sitesi: `https://pass.codeyzer.com/`
- İletişim e-postası: `support@codeyzer.com`

## Türkçe (`tr-TR`)

### Ad (30)

```text
Codeyzer Pass Şifre Yöneticisi
```

### Kısa açıklama (80)

```text
Parolalar ve doğrulama kodları tek yerde. Hesap yok, ana parola yok, sunucu yok.
```

### Açıklama (4000)

```text
Codeyzer Pass, sunucusu olmayan bir parola yöneticisi. Kasan bizim bir sunucumuzda değil, yalnızca kendi cihazlarında durur: bizde olmayan bir şey bizden çalınamaz. Hesap açmazsın, e-posta vermezsin, hatırlaman gereken bir ana parola da yoktur: kasayı parmak izin ya da ekran kilidin açar.

SÖYLEDİKLERİMİZE İNANMAK ZORUNDA DEĞİLSİN
• Kaynak kodu GitHub’da açık: uygulamanın ne yaptığını herkes inceleyebilir.
• Neye karşı koruduğu ve neye karşı korumadığı güvenlik sayfasında: pass.codeyzer.com/tr/guvenlik/

UYGULAMALARDA VE CHROME’DA DOLDURUR
• Codeyzer Pass’i otomatik doldurma hizmeti olarak seç; giriş alanına dokununca hesapların klavyenin öneri şeridinde ya da alanın altında çıkar.
• Hesabını seç, kilidi aç; kullanıcı adı ve parola birlikte doldurulur.
• Bir uygulamada ya da Chrome’da yeni girdiğin parolayı kaydetmeyi önerir; kasan açıkken hemen, değilse açınca kasaya yazılır.
• Bir hesabı bir uygulamaya bir kez bağla, o uygulamada hep önerilsin.
• Chrome’da da doldurur: Chrome’un ayarlarında “Başka bir hizmet kullanarak otomatik doldur” seçilir, uygulama seni oraya götürür.

İKİ ADIMLI DOĞRULAMA KODLARI
• Sitenin QR kodunu okut ya da kurulum anahtarını yapıştır; kod, hesabın parolasıyla aynı kayıtta durur.
• Google Authenticator’daki kodlarını “Hesapları aktar” QR’larıyla tek seferde taşı. QR’lar cihazın içinde okunur.
• Chrome, Brave ya da Edge’deki parolalarını, tarayıcının dışa aktardığı dosyayla tek seferde taşı. Dosya yalnız cihazında okunur; kasandaki kayıtlar değişmez.

DİĞER CİHAZLARINLA EŞİTLENİR
• Bilgisayarındaki (Mac, Windows ya da Linux) ya da iPhone’undaki Codeyzer Pass’in gösterdiği QR kodunu okut; iki ekranda aynı güvenlik kodunu gördüğünde onayla.
• Aynı Wi-Fi’dayken cihazların birbirini bulur ve doğrudan eşitlenir, internet bile gerekmez. Uygulama kapalıyken de bekleyen değişiklikler arka planda alınır.
• Evden uzaktayken istersen kendi Google Drive’ını bağla: değişiklikler Drive’ındaki gizli uygulama klasöründen geçer. Her mesaj alıcı cihaza mühürlenir; Google da biz de içini göremeyiz. Uygulama Drive’ındaki diğer dosyalarını göremez.
• Chrome eklentisi de bilgisayarındaki kasadan doldurur.

GÜVENLİK
• Her cihaz kasasını kendi anahtarıyla şifreler (AES-256-GCM). Anahtar Android Keystore’a bağlıdır; parmak izi ya da ekran kilidi olmadan açılmaz.
• Kuantum bilgisayarlara karşı dayanıklı eşitleme: her mesaj alıcının açık anahtarlarına, klasik ECDH P-256 ile kuantuma dayanıklı ML-KEM-1024 (NIST FIPS 203) birlikte mühürlenir; bugün kopyalanan bir mesaj ileride de korunur (güncel Android System WebView’le). Gönderen, iki cihazın kalıcı anahtarlarıyla ve kuantuma dayanıklı ML-DSA-87 (NIST FIPS 204) imzasıyla doğrulanır.
• Kayıtlar diske her zaman şifreli yazılır; açık hali yalnızca kasa açıkken bellekte durur.
• Uygulamanın kendi ekranları başka otomatik doldurma hizmetlerine ve ekran içeriğini okuyan özelliklere kapalıdır.

YEDEK
• Kasanın tamamını, seçtiğin parolayla şifrelenmiş tek bir dosya olarak istediğin yere, örneğin bir USB belleğe kaydet.

TOPLANACAK BİR ŞEY YOK
Hesap yok, analitik yok, reklam yok; Codeyzer Pass senden veri toplamaz. Kayıtlarındaki sitelerin simgeleri aracı bir servisten değil, doğrudan sitelerin kendisinden alınır.

BİLMEN GEREKENLER
• Erken erişimdeyiz: bütün özellikler ücretsiz. Tam sürüm çıktığında bazı özellikler ücretli olacak; erken erişimde kasasını kuranlar için hepsi ücretsiz kalır.
• Başka bir parola yöneticisinden içe aktarma yok; tarayıcının parola dosyası (Chrome, Brave, Edge) ve Google Authenticator kodları taşınır. Dosyadaki notlar da kayıtların notuna aktarılır.
• Uygulama Türkçe ve İngilizce.
• Kasanın bizde kopyası yok: tek cihaz kullanıyorsan şifreli yedek al.
• Uygulama bağımsız bir güvenlik denetiminden geçmedi; kaynak kodu incelemeye açık.
```

### Video

```text
https://www.youtube.com/watch?v=L6jt-oorHG4
```

## English (`en-US`)

### Ad (30)

```text
Codeyzer Pass Password Manager
```

### Kısa açıklama (80)

```text
Passwords and 2FA codes in one place. No account, no master password, no server.
```

### Açıklama (4000)

```text
Codeyzer Pass is a password manager without a server. Your vault lives only on your own devices, not on a server of ours: what we never hold can’t be stolen from us. There’s no account to create, no email to give and no master password to remember: your fingerprint or screen lock opens the vault.

SO YOU DON’T HAVE TO TAKE OUR WORD FOR IT
• The source code is public on GitHub: anyone can check what the app does.
• What it protects against, and what it doesn’t, is on our security page: pass.codeyzer.com/en/security/

FILLS IN APPS AND CHROME
• Choose Codeyzer Pass as your autofill service; tap a login field and your accounts appear in the keyboard’s suggestion strip or below the field.
• Pick your account and unlock; the username and password are filled together.
• Offers to save a password you type in an app or in Chrome; it goes into your vault right away if it’s unlocked, otherwise when you open it.
• Link an account to an app once and it’s always suggested there.
• Fills in Chrome too: turn on “Autofill using another service” in Chrome’s settings; the app takes you there.

TWO-FACTOR CODES
• Scan the site’s QR code or paste the setup key; the code lives in the same entry as the account’s password.
• Move all your codes from Google Authenticator in one go with its “Transfer accounts” QR codes. QR codes are read on the device.
• Move your passwords from Chrome, Brave or Edge in one go with the file your browser exports; it’s read only on your device.

SYNCS WITH YOUR OTHER DEVICES
• Scan the QR code shown by Codeyzer Pass on your computer (Mac, Windows or Linux) or iPhone, then confirm when both screens show the same security code.
• On the same Wi-Fi your devices find each other and sync directly; you don’t even need the internet. Pending changes are picked up in the background even when the app is closed.
• Away from home, you can connect your own Google Drive: changes pass through the hidden app folder in your Drive. Every message is sealed to the receiving device; neither Google nor we can read it. The app can’t see your other files in Drive.
• The Chrome extension fills from the vault on your computer too.

SECURITY
• Each device encrypts its vault with its own key (AES-256-GCM). The key is bound to the Android Keystore and doesn’t open without your fingerprint or screen lock.
• Sync built to withstand quantum computers: every message is sealed to the recipient’s public keys with classic ECDH P-256 together with quantum-resistant ML-KEM-1024 (NIST FIPS 203), so a message copied today stays protected later (with an up-to-date Android System WebView). The sender is authenticated with both devices’ long-term keys and a quantum-resistant ML-DSA-87 (NIST FIPS 204) signature.
• Entries are always written to disk encrypted; the decrypted data exists only in memory while the vault is open.
• The app’s own screens are closed to other autofill services and to features that read screen content.

BACKUP
• Save the whole vault as a single file, encrypted with a password you choose, wherever you like, for example on a USB drive.

NOTHING TO COLLECT
No account, no analytics, no ads; Codeyzer Pass collects no data from you. The icons of the websites in your entries come straight from the websites themselves, not from a third-party service.

GOOD TO KNOW
• We’re in early access: every feature is free. When the full version comes out, some features will be paid; for everyone who set up their vault during early access, they all stay free.
• There’s no import from other password managers; a browser’s passwords file (Chrome, Brave, Edge) and Google Authenticator codes can be moved. Notes in the file come along to your items.
• The app is in English and Turkish; it follows your device’s language, and you can change it in Settings.
• We have no copy of your vault: if you use a single device, keep an encrypted backup.
• The app hasn’t had an independent security audit; its source code is open for review.
```

### Video

```text
https://www.youtube.com/watch?v=L6jt-oorHG4
```

## Sürüm notları 4.1.1

Play Console'da sürümü oluştururken "Sürüm notları" alanına elle yapıştırılır (araç bu bölümü okumaz; dil başına en çok 500 karakter, Play'in dil etiketleriyle). 4.0.6'dan bu yana Android'e gelenler: tarayıcıdan aktarma, bağlı siteler, son silinenler, Cihazlar'ın durumları, aynı ağda beklemeden eşitleme, arka planda eşitleme yönergeleri, sade ekranlar. Türkçesi 482, İngilizcesi 486 karakter.

```text
<tr-TR>
• Tarayıcıdaki parolalarını aktar: Chrome’un dışa aktardığı dosyayı seçmen yeter.
• Aynı hesabı kullanan siteler birbirinin hesabını önerir; otomatik doldurma daha çok formu tanır.
• Sildiğin kayıtlar 30 gün Son silinenler’de durur.
• Cihazlar’da her cihazın durumu: “Eşitlendi”, “Değişiklikler yolda”, kasası kilitliyse “Ulaştı”.
• Değişiklikler aynı ağdaki cihazlarına anında gider.
• Ayarlar › İzinler, arka planda eşitleme için telefonunda ne yapacağını söyler.
• Sade ekranlar.
</tr-TR>
<en-US>
• Import your browser’s passwords: just pick the file Chrome exported.
• Sites that share an account suggest each other’s logins; autofill recognizes more forms.
• Items you delete stay in Recently deleted for 30 days.
• Devices shows each device’s status: “Synced”, “Changes on the way”, or “Arrived” if its vault is locked.
• Changes reach your devices on the same network instantly.
• Settings › Permissions tells you what to set on your phone for background sync.
• Simpler screens.
</en-US>
```
