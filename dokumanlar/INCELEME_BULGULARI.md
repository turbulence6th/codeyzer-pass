# İnceleme Bulguları

Kasım 2026 incelemesi. Dört konu: otomatik doldurma (doğru mu, cihazı arkada yoruyor mu), şifreleme ve güvenlik, eşitleme (3–4 cihazda gereksiz mesaj), arayüz ve kullanım. İnceleme 2 Kasım 2026'da bitti: 63 bulgu (8 yüksek, 17 orta, 36 düşük, 1 sertleştirme, 1 çok düşük). Çözerken üç bulgu daha çıktı (E9, E10, E11), cihaz denemesinde bir tane (E12). Bulgular "Çözüm sırası"na göre tek tek çözülür, çözülen bulgu tabloda işaretlenir. 27 Kasım 2026'da ikinci, yalnız güvenliğe bakan bir inceleme yapıldı: bulguları (H1–H22) ve çözüm sırası belgenin sonunda, "İkinci inceleme" bölümünde. 10 Aralık 2026'da üçüncü, yalnız eşitlemeye bakan bir inceleme yapıldı: bulguları (S1–S32) ve çözüm sırası "Üçüncü inceleme" bölümünde. Depo açılmadan önce (15.4) bu dosya gözden geçirilir: çözülmemiş güvenlik bulgusu açık depoya girmez.

**Yöntem:** kod okuma; dört cihazlı eşitleme benzetimi (gerçek çekirdek ve `VaultApp`, bellek içi ağ ve iCloud: `src/__tests__/app/appTestHelpers.ts`; Ek A); bu Mac'te gerçek Bonjour'la ilan güncellemesi denemesi; yerel kod (Swift, Kotlin, Electron, C++), otomatik doldurma, Chrome eklentisi (başsız Chrome'da ölçüm, geçici bir eklentiyle deney; Ek C) ve arayüz (ekran görüntüleriyle) için ayrı incelemeler. İnceleme başında `npm run test:run`: 64 dosya, 732 test geçti.

**Önem:** Yüksek (kullanıcı fark eder, pil ya da veri harcar ya da güvenliği zayıflatır), Orta, Düşük. **Güven:** doğrulandı (kodda ya da denemede görüldü), olası (koda göre; çalışma anına ya da cihaza bağlı, cihazda denenmeli), rapor (ayrı incelemenin bulgusu, kodda ayrıca bakılmadı). Önem bu belgenin değerlendirmesidir; ayrı incelemelerin önerdiğinden farklı olabilir.

## Özet

| No | Önem | Bulgu | Güven | Durum |
|---|---|---|---|---|
| E1 | Yüksek | İlan her eşitlemeden sonra rastgele değişip yeniden yayınlanıyor; Android'de tur döngüsü riski | doğrulandı (döngü olası) | çözüldü |
| E2 | Yüksek | Boşta da her cihaz çifti dakikada iki tam tur yapıyor, her tur bütün kasanın özetini iki kez taşıyor | doğrulandı | çözüldü |
| E3 | Yüksek | Değişikliği alan her cihaz onu herkese yeniden mühürlüyor: 4 cihazda 3 yerine 9 mektup | doğrulandı | çözüldü |
| O1 | Yüksek | Android: uygulamaya bağlı hesap, uygulamanın web görünümündeki her sayfada öneriliyor, tek eşleşmede sorulmadan doluyor | doğrulandı | çözüldü |
| C1 | Yüksek | Eklenti: parola kutusu olmayan büyük formda her odaklanmada karesel tarama (400 kutuda 1,4 sn donma) | doğrulandı (ölçüm rapor) | çözüldü |
| C2 | Yüksek | http sayfasında https'te kaydedilen hesaplar öneriliyor ve dolduruluyor (eklenti ve Android) | doğrulandı | çözüldü (eklenti, Android; iPhone ve Mac uzantısı açık) |
| A1 | Yüksek | Kayıt formu Escape'le ya da dışarı tıklayınca sorusuz kapanıyor, üretilen parola kayboluyor | doğrulandı | çözüldü |
| A2 | Yüksek | "Bu cihazdaki kasayı sil" onayı tek cihazlı kasada da "başka cihazlarında kasa durur" diyor | doğrulandı | çözüldü |
| G1 | Orta | Windows: köprü yardımcısı bağlandığı pipe'ın sahibini denetlemiyor | doğrulandı | çözüldü |
| G2 | Orta | Windows ve Linux: kasanın anahtarı doğrulamaya bağlı değil, aynı kullanıcının programı sorusuz çözer | doğrulandı | çözüldü (Windows 3 Kasım; Linux 30 Kasım 2026, Ubuntu 26.04'te ve Fedora 44'te denendi) |
| G3 | Orta | Ele geçirilen cihazın geriye tarihli eklemelerine karşı arayüz önlemi (`addedBy`) yok | doğrulandı | çözüldü |
| E4 | Orta | Durum mektubu yeni bir şey gelmese de, bütün özetle ve aynı ağdayken bile buluttan gidiyor | doğrulandı | çözüldü |
| E5 | Orta | Her olayda bütün kasa yeniden çözülüyor, arayüz baştan çiziliyor | doğrulandı | çözüldü |
| E10 | Orta | Masaüstünde ana sürecin hata kodu köprüde kayboluyor: Mac'te "iCloud dolu", masaüstünde "Drive bağlantısı koptu" uyarısı çıkmıyor | doğrulandı (Electron deneyi) | çözüldü |
| E12 | Orta | iCloud'dan giden değişiklikte gönderen, alıcı işlemişken dakikalarca "kasası açılınca işlenecek" gösteriyor | doğrulandı (cihazda) | çözüldü (cihazda denenecek) |
| O2 | Orta | iPhone uzantısı öneri deposuna yaklaşık alan adı yazıyor (`deniz.github.io` → `github.io`) | doğrulandı | çözüldü |
| O3 | Orta | iPhone gelen kutusuna kilitsiz eşzamanlı yazma, mektup kaybolabilir | doğrulandı (kayıp olası) | çözüldü |
| O4 | Orta | Android: kayıt tek uygulamaya bağlanıyor, ikinci bağlama ilkini her cihazda siliyor | doğrulandı | çözüldü |
| O5 | Orta | iPhone uzantısı her açılışta ağa çıkıyor, kısma yok; Drive'da her seferinde yeni belirteç | doğrulandı (ayrıntılar rapor) | çözüldü |
| C3 | Orta | Eklenti: 2048 karakterden uzun adreste liste, doldurma, kaydetme ve ikinci adım sessizce bozuluyor | doğrulandı | çözüldü |
| C4 | Orta | Eklenti: ikinci adımın sayfa yükü dinleyicisi kalıcılaşıyor, her sayfa yükü arka plan çalışanını uyandırıyor | doğrulandı (deney rapor) | çözüldü |
| C5 | Orta | Eklenti: yakalanan parolalar iki dakika değil, tarayıcı kapanana kadar bellekte kalıyor | doğrulandı | çözüldü |
| A3 | Orta | Masaüstü penceresi 960 px'ten darken içerik başlık çubuğunun ve pencere düğmelerinin altına giriyor | doğrulandı | çözüldü |
| A4 | Orta | Düğme olarak çizilen satırlar Manrope değil, sistemin yazı tipiyle çıkıyor | doğrulandı | çözüldü |
| A5 | Orta | Klavye odağı görünmüyor (macOS ve iOS düğmeleri, bütün satırlar) | doğrulandı | çözüldü |
| A6 | Orta | Mobilde bildirimler alt menünün üstüne biniyor | doğrulandı | çözüldü |
| A7 | Orta | Hata bildirimlerinde ham, İngilizce teknik ileti çıkabiliyor | doğrulandı | çözüldü |
| G4 | Düşük | Mobil: kasa cihaz kilidi yokken kurulduysa sonradan kurulan kilit kasayı korumuyor | doğrulandı | çözüldü |
| G5 | Düşük | Mac otomatik doldurma soketi: imza denetimi bağlantı başında bir kez | olası | çözüldü (en az öneri) |
| G6 | Düşük | Eşitleme özeti tekrar oynatılabiliyor | doğrulandı | çözüldü |
| G7 | Düşük | Site simgesi istekleri: çözülen adres, port ve mobilde yönlendirme denetlenmiyor | doğrulandı | çözüldü (telefonda çözülen adres kalan) |
| G8 | Düşük | Aynı ağdan hizmet aksatma (büyük çerçeve, boşta tutulan bağlantılar) | kısmen doğrulandı | çözüldü |
| G9 | Düşük | Diske erişen saldırgan: tek kaydı eski haline döndürme, posta anahtarıyla sahte özet | doğrulandı | kabul edildi (belgelendi) |
| G10 | Sertleştirme | Mobilde CSP, anahtar zinciri eklentisinin adları, Linux'ta Drive belirteci ve diğerleri | karışık | çözüldü |
| E6 | Düşük | Boş giden kutusu ve eşitleme bilgisi her turda diske yazılıyor | doğrulandı | çözüldü |
| E7 | Düşük | Masaüstünde Drive'a 7/24 yarım dakikada bir, alınmamış mektuba süresiz 5 dakikada bir bakılıyor | doğrulandı | çözüldü |
| E8 | Düşük | Android arka plan işi her seferinde 20 sn arıyor | doğrulandı | çözüldü |
| E9 | Düşük | Haber vermeden ağdan çıkan eşe "ulaştı" bilgisi gitmiyor | doğrulandı (test) | çözüldü |
| E11 | Düşük | Telefonda ağ yokken Google Drive "bağlantı koptu" diye görünüyor | doğrulandı (kod) | çözüldü |
| O6 | Düşük | Mac uzantısı her gösterimde bütün kasayı alıp önerileri baştan yazıyor | doğrulandı (ayrıntılar rapor) | çözüldü |
| O7 | Düşük | Önerilerin yazımında bekletme ve sıra yok | doğrulandı | çözüldü |
| O8 | Düşük | Android alan bulucu sözcüğün parçasına bakıyor (`passenger`, "SMS şifresi") | doğrulandı | çözüldü |
| O9 | Düşük | Mac uzantısı: boş aramada Enter bütün kasanın ilk hesabını dolduruyor | doğrulandı | çözüldü |
| O10 | Düşük | iPhone uzantısı: mektup gelince liste parmağın altında değişiyor | olası | çözüldü |
| O11 | Düşük | Android: uygulama bağlantısı yalnız paket adına bakıyor | doğrulandı (risk olası) | çözüldü |
| O12 | Düşük | Android doldurma ekranı seçilen kayıt belliyken de bütün kasayı çözüyor | rapor | çözüldü |
| C6 | Düşük | Eklenti: ikinci adım tek "yeni parola" kutusuna eski parolayı kendiliğinden yazıyor | doğrulandı | çözüldü |
| C7 | Düşük | Eklenti: ikinci adım bütün çerçevelerde 2 dk boyunca 250 ms'de bir tarıyor, adım bitince durmuyor | doğrulandı | çözüldü |
| C8 | Düşük | Eklenti: herhangi bir kutuya yazılıp gönderilen metin kullanıcı adı diye yakalanıyor | doğrulandı | çözüldü |
| C9 | Düşük | Eklenti: alan içi listedeki "Kilidi aç" düğmesinde tıklatma koruması yok | doğrulandı | çözüldü |
| C10 | Düşük | Eklenti: açılır pencerede aramadan gelen başka sitenin hesabı uyarısız dolduruluyor | doğrulandı | çözüldü |
| C11 | Düşük | Eklenti: hesap sayısı için bütün liste simgeleriyle isteniyor; çok hesaplı sitede 1 MB sınırı | doğrulandı (sınır aşımı olası) | çözüldü |
| C12 | Düşük | Eklenti: kaydetme önerisi sayfanın kendi bildirdiği adı gösteriyor | doğrulandı | çözüldü |
| C13 | Düşük | Eklenti: her çerçevede her postMessage içerik betiğinde de açılıyor | olası | çözüldü |
| C14 | Düşük | Eklenti: kabuk öğesinin özel öğe adı kapalı gölge kökünü sayfaya açabilir | olası | çözüldü |
| A8 | Düşük | Yedek parolasının kuralı yazmaya başlayınca kayboluyor, düğme sebepsiz pasif | doğrulandı | çözüldü |
| A9 | Düşük | Kayıt formunda "Kaydet" pasifken sebebi yazmıyor | doğrulandı | çözüldü |
| A10 | Düşük | Eklentide parolasız kayıt (yalnız kod ya da geçiş anahtarı) düzenlenemiyor | doğrulandı | çözüldü |
| A11 | Düşük | Eklentinin "masaüstü çalışmıyor" ekranındaki yol yanlış | doğrulandı | çözüldü |
| A12 | Düşük | Platforma uymayan metinler (Mac'te "bu telefondaysa", Windows'ta "Mac'te") | doğrulandı | çözüldü |
| A13 | Düşük | Geçiş anahtarını taşırken "parolasıyla kalır" metni parolasız kaynakta da çıkıyor | doğrulandı | çözüldü |
| A14 | Düşük | Kasa listesinde satır düğmeleri kayıttan kayda yer değiştiriyor | doğrulandı | çözüldü |
| A15 | Düşük | 320 px'te kesilme ve taşma | doğrulandı (ekran görüntüsü) | çözüldü |
| A16 | Düşük | Bazı dokunma hedefleri 44 px'ten küçük | doğrulandı | çözüldü |
| A17 | Düşük | Erişilebilirlik: kodlar 30 sn'de bir okunuyor, onay pencerelerinde açıklama okunmuyor | doğrulandı | çözüldü |
| A18 | Düşük | Küçük görsel ve akış eksikleri | kısmen doğrulandı | çözüldü |
| O13 | Çok düşük | Küçükler (geçici dosya adı, listede parolasız kayıt, ...) | rapor | çözüldü (kod küçültme bekleyen işlerde) |

## 1. Otomatik doldurma

Genel: telefonda ve Mac'te otomatik doldurmanın hiçbir bileşeni zamanlayıcı, uyandırma ya da sürekli gözlemci kurmuyor (inceleme raporuna göre), arka plan yükü düşük; Chrome eklentisinde de sayfa yüklenirken hiçbir şey çalışmıyor, tek istisna ikinci adımın dinleyicisi (C4). Boşa giden iş kullanım anında: iPhone uzantısında her açılışta ağ, Mac uzantısında her gösterimde önerilerin baştan yazılması. Android'in istek yolu hızlı: öneriler önbellekte, sonek ve tarayıcı listeleri süreçte bir kez yükleniyor.

### 1.1 Telefon ve Mac

#### O1. Android: uygulamaya bağlı hesap uygulamanın web görünümündeki her sayfada öneriliyor
- **Önem:** Yüksek · **Güven:** doğrulandı (kod; belirli bir uygulamada denenmedi)
- **Yer:** `android/app/src/main/java/com/codeyzer/pass/autofill/Accounts.kt:28-32` (güvenilmeyen uygulamada eşleşme yalnız paket adına göre, sayfa adresi olsa da), `Suggestions.kt:78-80` (kilit açılmadan önceki öneriler, aynı kural), `AutofillActivity.kt:162-163` (tek eşleşen hesap seçtirmeden doldurulur).
- **Senaryo:** Facebook hesabı `com.facebook.katana`'ya bağlı. Kullanıcı mesajdaki oltalama bağlantısını uygulamanın kendi tarayıcısında açar: web görünümü, sayfa `facebook-guvenlik.com`. İstek bu paket adı ve bu sayfayla gelir, uygulama güvenilen tarayıcı değildir: Facebook hesabı kilit açılmadan önerilir; dokunup parmak izini veren kullanıcının kullanıcı adı ve parolası sayfanın alanlarına yazılır, sayfanın betiği okur. Öneri deposu boşsa "Codeyzer Pass ile doldur"dan sonra tek eşleşen hesap sorulmadan dolar. AutoSpill önlemi sayfanın sitesine uyan hesabı öneriye indiriyor, ama bağlı hesabın uygulama içi tarayıcıdaki başka siteye gitmesi ele alınmamış (Instagram, LinkedIn, X'in uygulama içi tarayıcıları da böyle).
- **Öneri:** istekte sayfa adresi varsa ve uygulama güvenilen tarayıcı değilse bağlı hesap ancak kaydın adresi yoksa ya da kaydın sitesi sayfanın sitesiyle aynıysa eşleşmiş sayılsın (LinkedIn'in kendi `linkedin.com` giriş sayfası yine çalışır); diğerleri "Diğer hesaplar"a insin: kilitten önce önerilmesin, kendiliğinden doldurulmasın. Aynı kural `Suggestions.matching`'e de girsin (`Suggestion.site` var).
- **Çözüm (2 Kasım 2026):** öneri olduğu gibi uygulandı. `Accounts.list` ve `Suggestions.matching`'te uygulama bir sayfa bildirdiyse bağlı hesap (kayıttaki paket adı ya da bekleyen bağlantı) ancak kaydın adresi yoksa ya da sitesi sayfanınkiyle aynıysa eşleşir. Öbürleri "Diğer hesaplar"dadır: seçilirse bağlı olduğu için sorulmadan dolar, ama kendiliğinden ne önerilir ne doldurulur. Sonek listesi artık sayfa bildiren uygulamalarda da yüklenir; yalnız tarayıcıda yüklenmesi gerekmiyordu. Testler: `AccountsTest` (oltalama sayfası, bekleyen bağlantı, uygulamanın kendi sitesi) ve `SuggestionsTest`. Önceki test LinkedIn uygulamasında github.com sayfasına bağlı hesabı öneriyordu; bu değişiklikle bilerek tersine döndü. Açık kalan: cihazda bir uygulamanın kendi tarayıcısıyla denenmeli (LinkedIn'in giriş sayfası çalışmaya devam etmeli).

#### O2. iPhone uzantısı öneri deposuna yaklaşık alan adı yazıyor
- **Önem:** Orta · **Güven:** doğrulandı (kod). iOS'un alt alan eşlemesi olası; proje buna dayanıyor (7.8).
- **Yer:** `ios/App/AutoFillExtension/CredentialProviderViewController.swift:297` (`suggest()`), `apple/Sources/CodeyzerKasa/VaultCrypto.swift:200-211` (`registrableDomain`: son iki etiket, kısa bir ikinci düzey listesiyle). Aynı yaklaşım listede ve `PasskeyChoice`'ta; `completePending` kaydın siteye uyup uymadığına yeniden bakmıyor.
- **Senaryo:** mektupla gelen `https://deniz.github.io` kaydı öneri deposuna `github.io` olarak yazılır (`x.shop.com.tw` → `com.tw`, `192.168.1.1` → `1.1`). iOS alan adını alt alanlarıyla eşlediği için hesap `kotu.github.io`'da önerilir, dokununca parola oraya dolar; listede de "github.io için" başlığıyla en üstte durur. Pencere: kayıt mektupla geldikten sonra uygulamanın kilidi açılana kadar (açılınca JS tldts ile hepsini yeniden yazar). Bölüm 13 yaklaşımı yalnız eşleşme için anıyor, öneri deposuna yazıldığını söylemiyor.
- **Öneri:** Public Suffix List gelene kadar `suggest()` tam alan adını yazsın; kalıcı çözüm Android'deki listenin ve ikili aramanın `CodeyzerKasa`'ya taşınması (bölüm 13'te var). `completePending` öneri kimliğinin `serviceIdentifier`'ını kaydın sitesiyle karşılaştırsın.
- **Çözüm (2 Kasım 2026):** kalıcı çözüm uygulandı, ara çözüme gerek kalmadı.
    - Liste: Android'deki Public Suffix List ve ikili arama `CodeyzerKasa`'ya taşındı (`Siteler.swift` › `PublicSuffixList`; `Sites.kt`'in karşılığı, uygulamadaki `siteOf` ile aynı sonuç). Liste Android'deki dosyanın aynısıdır, Swift kaynağı olarak gömülür (`OrtakSonekListesi.swift`, 150 KB, ilk kullanımda bir kez kopyalanır; derleme 1,3 sn). `scripts/android-listeleri.mjs` ikisini birlikte yazar, `--swift` indirmeden yeniden yazar; Swift testi ikisinin bayt bayt aynı olduğunu denetler. Paket kaynağı (`Bundle.module`) seçilmedi: bulunamazsa üretilen kod uzantıyı açılırken düşürür. Türkçe adlar karşılaştırmadan önce punycode'a çevrilir (Foundation'ın IDNA'sı): iOS 17 ve sonrasında `URLComponents.host` punycode'u Türkçeye çeviriyor, liste ve uygulama punycode'dur.
    - Uzantı (`AutofillSite`, ince bir kabuğun arkasında saf kurallar): öneri deposuna kaydın sitesi yazılır (`deniz.github.io`, `shop.com.tw`, IP'nin kendisi); listenin üstündeki bölüm aynı kuralla seçilir, önce ucuz bir son ek denetimiyle (liste açılınca bütün kasa denetlenir); geçiş anahtarında sorulacak kayıtlar (`PasskeyChoice`) da. `VaultCrypto.registrableDomain` silindi.
    - Öneri seçilince: kayıt hâlâ önerinin sitesinde değilse sorulmadan doldurulmaz, liste açılır ve üstünde önerinin sitesinin hesapları olur (önceden liste sitesiz açılıyordu). Böylece önceki sürümün yaklaşık alan adıyla yazdığı öneriler de (`github.io`; iOS onu `kotu.github.io`'da gösterir) uygulama kilit açılınca hepsini yeniden yazana kadar zararsızdır; adresi sonradan başka cihazda değişen kayıt da yakalanır.
    - Testler: Swift `SitelerTests` (10: Android'in listesiyle aynı olması, listedeki 10 bini aşkın kuralın her birinin bulunması, Android'in örnekleri ve tldts'in sonuçları, ortak alanlar, joker ve istisna, IP, listede olmayan uzantı, punycode; uzantının listesi, öneri deposu ve önerinin sitesi) ve `PasskeyTests`'te ortak alanlar. 17 bozma denemesinin hepsi yakalandı (ilk turda listede olmayan uzantı yakalanmıyordu, örnek eklendi); Android listesine kural eklenip Swift kopyası yazılmayınca test kırmızı. iPhone uygulaması ve uzantısı derlendi, liste uzantının ikili dosyasında.
    - Açık kalanlar:
        - Gerçek iPhone'da denenmedi: `deniz.github.io` kaydı mektupla gelince öneri `kotu.github.io`'da çıkmamalı; önceki sürümün yazdığı öneri seçilince liste açılmalı.

#### O3. iPhone gelen kutusuna kilitsiz eşzamanlı yazma
- **Önem:** Orta · **Güven:** yarış doğrulandı (kod), mektup kaybı olası (zamanlamaya bağlı)
- **Yer:** `ios/App/Shared/PostaFetcher.swift:133-148` (`Inbox.append`: okur, değiştirir, yazar; kilit yok). Uzantı üç kaynağı aynı anda çekiyor (`CredentialProviderViewController.swift:258-272`: aynı ağ, iCloud, Drive); arka plan yenilemesi (`App/BackgroundPosta.swift:38-43`) ve iCloud bildirimi (`App/AppDelegate.swift:28`) başka süreçte yazıyor; JS'in `PostOffice`'i (`src/app/postOffice.ts:310-317`) yalnız kendi içinde sıralı. `IcloudInbox.swift:20-22` ve `DriveInbox.swift:44-48` kendi yazmalarının hemen ardından okudukları kimliklere göre buluttan siliyor.
- **Senaryo:** uzantı açılır; iCloud'dan A (Mac'ten), Drive'dan B (Android'den) aynı anda gelir. Drive kutuyu okur (L); iCloud L+A'yı yazar, A'yı kutuda görüp iCloud'dan siler; Drive L+B'yi yazar. A hem kutudan hem iCloud'dan gider; gönderen, bıraktığı mektup kutuda olmadığı için "aldı" sayar (3.9). Değişiklik bu iPhone'a ancak sonraki etkileşimli turda, aynı ağda gelir.
- **Öneri:** süreç içinde tek sıralı kuyruk; süreçler arasında App Group'ta kilit dosyası (`flock` ya da `NSFileCoordinator`), `SharedStoragePlugin` da bu anahtarda aynı kilidi kullansın (Android bunu `VaultFiles.update` ile çözmüş). Ya da üç kaynak toplanıp tek seferde eklensin; buluttan yalnız kilitli yazmadan sonra kutuda doğrulanan kimlikler silinsin.
- **Çözüm (2 Kasım 2026):** öneri uygulandı: kutuya yazan herkes aynı kilidi bekler, buluttan yalnız kilidin içinde kutuda görülenler silinir.
    - iPhone'un yerel kodu: okuma, değiştirme ve yazma yanındaki kilit dosyasıyla (`codeyzer.gelen.kilit`, `flock`) tek iştir (`apple/Sources/CodeyzerKasa/GelenKutusu.swift`: `LockedFile`, `InboxFile`). Kilit açık dosya başınadır: uzantının aynı anda çalışan üç kaynağı (aynı süreç) ve uygulamanın iCloud bildirimi ile arka plan yenilemesi (başka süreç) birbirini bekler. Kilit yalnız yazma boyunca tutulur (askıya alınan uygulama App Group'ta kilit tutarsa iOS onu sonlandırır). `PostaFetcher.swift`'teki `Inbox` bu dosyanın üstünde ince bir kabuk oldu. Ekleme, eklenen sayıyla birlikte verilenlerden yazmadan sonra kutuda duranları kilidin içinde döner; `IcloudInbox` ve `DriveInbox` yalnız onları siler (önceden yazmadan sonra ayrı bir okumayla bakılıyordu).
    - Uygulama (JS): kutuyu iki ayrı istekle (oku, yaz) yazdığı için yerel kodun arada eklediğini eziyordu. Bu Android'de de vardı: `VaultFiles.update` yalnız arka plan işinin kendi yazmasını kapsıyordu, bu yüzden Drive'dan silmeden önce 3 sn bekleniyordu. Artık `PostOffice` kutuyu karşılaştırarak yazar: isteğe bağlı `StorageService.replaceItem(key, value, expected)` dosya hâlâ okunduğu gibiyse yazar, değilse `false` döner; `PostOffice` yeniden okuyup değişikliği yeniden uygular (en çok 5 kez, sonra hata: `receive` mektubu eklenmiş saymaz). iPhone'da `SharedStoragePlugin.replace` aynı kilitle çalışır, Android'de `KeyFiles.replace` uygulamanın süreç içi kilidiyle (arka plan işi aynı süreçte). Masaüstünde ve tarayıcıda kutuya yalnız JS yazar, `replaceItem` yoktur.
    - Kilit açılışı: kutu yazılamasa da (yerel kod durmadan yazıyor) kilit açılır. `SyncCoordinator.openInbox` birleştirdiği mektupları kutudan çıkaramazsa bırakır; kutu bir sonraki işlenişinde yeniden açılır (değişiklikler kasada, ikinci birleştirme bir şey değiştirmez).
    - Android: dosya işi `vault/KeyFiles.kt`'e (klasörle çalışır, `Context` istemez) ve gelen kutusu `posta/Inbox.kt`'e (bir `KeyFiles` üstünde) taşındı; `VaultFiles` uygulamanın klasörünü veren kabuk. Testler sistem sınıflarını taklit etmeden bu sınıfları kullanır. Drive'dan silmeden önceki 3 sn'lik bekleme kalktı.
    - Ölçüm: kilitsiz eklemede 8 iş parçacığının 25'er mektubundan 28'i kutuda kaldı (200'ün 172'si ezildi); kilitle 200'ü de, art arda 5 çalıştırmada.
    - Testler: `postOffice.test.ts` (yerel kodun JS okuduktan sonra eklediği mektup çıkarmada ve almada kaybolmuyor, boş kutuda da; durmadan değişen kutuda sınırlı deneme), `VaultApp.test.ts` (kutu yazılamasa da kilit açılıyor, birleşen mektuplar sonra çıkıyor), Swift `GelenKutusuTests` (7), Android `InboxTest` (4) ve `KeyFilesTest` (3). Uygulama ve uzantı Xcode'da derlendi.
    - Açık kalanlar:
        - Gerçek iPhone'da uzantı açıkken gelen iCloud bildirimiyle denenmedi.
        - Geçiş anahtarı bekleme deposunu (`codeyzer.ios-gecis-anahtarlari`) da uzantı ile uygulama okuyup yazar. Uygulama onu yalnız öndeyken işler, uzantı çalışırken uygulama askıdadır: aynı anda yazma pratikte olmaz. Gerekirse aynı `LockedFile`'a geçer.

#### O4. Android: kayıt tek uygulamaya bağlanabiliyor
- **Önem:** Orta · **Güven:** doğrulandı
- **Yer:** `android/.../autofill/AppLinks.kt:30-34` (kayıt başına tek paket), `src/app/VaultApp.ts:1154-1158` (`metadata.android` üzerine yazılır), `AutofillActivity.kt:224-233` (soru bunu söylemiyor), `Suggestions.kt:49-54` (yerel öneri deposu uygulamaları biriktiriyor, kilit açılana kadar kayıtla tutarsız).
- **Senaryo:** Instagram hesabı Instagram'a bağlı; kullanıcı aynı hesapla Threads'e girip "Bağla" der. Kilit açılınca kayıttaki uygulama Threads olur, Instagram'daki öneri bütün cihazlarda kalkar; geri bağlayınca bu kez Threads kaybeder. Facebook ve Messenger, Outlook ve Teams gibi çiftlerde de aynı.
- **Öneri:** kayda isteğe bağlı bir uygulama listesi (biçim sürümü artmadan; `android` eski cihazlar için kalır). Olmazsa soruda "X'teki bağlantı kalkar" uyarısı.
- **Çözüm (2 Kasım 2026):** öneri uygulandı: kayıt birden çok uygulamaya bağlanır. Biçimin sürümü değişmedi, önceki sürümler ilk uygulamayı görmeye devam eder.
    - Kayıt (`src/types/Parola.ts`): ilk uygulama yine `android` alanında, diğerleri yeni, isteğe bağlı `androidApps` listesinde. Bütün liste `androidAppsOf` ile okunur (tekrar, boş ad ve dizi olmayan alan atılır), `withAndroidApps` ile yazılır (tek uygulamada `androidApps` yazılmaz; kaydın diğer alanları ve sırası korunur). Önceki sürümler bilmedikleri `androidApps`'i korur: kaydı yazan her yol (form, eklenti, Google Authenticator aktarması, Android bağlantısı) eski kaydın alanlarını yayarak yazar. Önceki sürüm ilk uygulamayı silerse diğerleri kalır; önceki sürümün Android'i yeni bağlantıyı yine `android`'in üstüne yazar.
    - Bağlama: otomatik doldurma servisinin bekleyen bağlantıları kayıt başına paket adı listesidir (`AppLinks.kt`). Önceden aynı kayda ikinci bağlantı, daha kilit açılmadan, ilkinin yerine geçiyordu. Önceki sürümün tek paket adı da okunur. Kilit açılınca `VaultApp.applyAppLinks` yenilerini kayıttakilerin yanına ekler; kayıtta zaten olan bağlantı kaydı yeniden yazdırmaz (eşitlemeye boş değişiklik çıkmaz), geçersiz paket adı atılır. Hesap başka uygulamaya bağlıysa bağlama sorusu "… uygulamasında da …" der.
    - Kullanım: bütün liste şu yollarda kullanılır:
        - Android'in eşleştirmesi (`Accounts.list`: kayıttaki ve bekleyen bütün uygulamalar);
        - kilit açılmadan önerilen kimlikler (`AutofillIdentity.apps`, `Suggestions.fromIdentities`);
        - kasa çözücüsü (`VaultCredential.apps`; adı ve adresi olmayan kaydın adı ilk uygulamadır).
    - Arayüz:
        - Kayıt formunun "Android paket adları" alanı çok satırlıdır: her uygulama kendi satırındadır (`formatAndroidApps`), kutu yazdıkça uzar, boşken diğer alanlarla aynı boydadır (`Field`'in çok satırlı hali). Elle yazarken virgül, noktalı virgül, boşluk ya da satırla ayrılır (`parseAndroidApps`); Enter yeni satır açar, formu göndermez. Altında "Android'de hesabı bir uygulamada seçince kendiliğinden eklenir. Her satıra bir paket adı." notu var, telefon klavyesi paket adını büyük harfle başlatmaz.
        - Ayrıntıda her uygulama ayrı satırdır, arama ikinci uygulamayı da bulur.
        - Geçiş anahtarı taşınırken yalnız ikinci uygulaması olan kaynak silinmez.
    - Testler:
        - JS: yeni testler `parolaBicimi.test.ts` (2), `recordView.test.ts` (2) ve `VaultApp.test.ts`'te (Instagram'a bağlı hesap Threads'e de bağlanınca ilki kalır; önceki sürümün tek paket adıyla gelen, kayıtta zaten olan bağlantı kaydı yeniden yazdırmaz). `autofill.test.ts` ve `passkeys.test.ts` genişletildi.
        - Android: `AppLinksTest` (ikinci bağlantının eklenmesi ve bloğun biçimi, önceki sürümün tek paket adı, geçersiz ad), `AccountsTest` (iki uygulamada ve bekleyen bağlantıda eşleşme), `SuggestionsTest`, `VaultCryptoTest` (JS'in şifrelediği çok uygulamalı kayıt).
        - Bozma denemeleri: JS'te 17, Kotlin'de 13, hepsi kırmızı. İkisi ilk denemede kaçtı (yalnız `androidApps`'i olan kaydın başlığı; aynı bağlantının bloğa iki kez yazılması), testler güçlendirildi.
        - Arayüz başsız Chromium'da (iPhone ve Mac görünümü) denendi: ayrıntıda üç uygulama, formda satır satır liste, Enter'la eklenen üçüncü uygulamanın kayda `androidApps` olarak yazılması. İlk denemede tek satırlık alan ikinci uygulamayı kesiyordu, çok satırlı alan da kutunun dışına taşıyordu (kutunun boyu sabitti); ikisi düzeltildi.
    - Cihazda denenecek: Redmi Pad 2'de Instagram'a bağlı hesabı Threads'te de bağlayıp uygulamanın kilidini açınca hesabın iki uygulamada da önerilmesi, kaydın Mac'te ve iPhone'da iki uygulamayla görünmesi.

#### O5. iPhone uzantısı her açılışta ağa çıkıyor, kısma yok
- **Önem:** Orta · **Güven:** doğrulandı (kısma yok `:251`, her açılışta yeni Drive belirteci, sıralı indirme); Anahtar Zinciri okuma sayısı ve ana iş parçacığındaki hesaplama rapor
- **Yer:** `ios/App/AutoFillExtension/CredentialProviderViewController.swift:250-283`; `ios/App/Shared/GoogleDriveAuth.swift:45-53` (erişim belirteci saklanmıyor, her seferinde yenisi isteniyor; belirteç bir saat geçerli); `ios/App/Shared/DriveInbox.swift:31-43` (mektuplar sırayla indiriliyor, kutuya hepsi bitince ekleniyor); `ios/App/Shared/VaultReader.swift:38-53`.
- **Sorun:** eşleşmiş cihaz varsa her liste açılışında: aynı ağda 4 sn'ye kadar tarama ve bulunan her eşe bağlantı, bir CloudKit sorgusu ve silme, Drive'da belirteç isteği, liste, indirme ve silme. Anahtar Zinciri yaklaşık 8 kez okunuyor, kayıt dosyası 2–3 kez çözümleniyor. Mektup gelince birleşik liste ana iş parçacığında yeniden hesaplanıyor (gelen kutusundaki her zarf yeniden açılıyor). Bir dakikada beş açılış hepsini beş kez yapıyor; uzantı işini bitirip kapanırsa Drive'dan indirilenler boşa gidiyor.
- **Öneri:** son başarılı çekimin zamanı App Group'a yazılsın, 1–2 dakika içinde atlansın; erişim belirteci süresiyle saklansın; indirmeler paralel olsun, kutuya geldikçe eklensin; birleşik liste kutu değişince bir kez ve ana iş parçacığı dışında hesaplansın.
- **Çözüm (2 Kasım 2026):** öneri uygulandı; iş ortak Swift paketindeki saf sınıflarda, iPhone tarafı onlara bağlanır.
    - Kısma (`apple/Sources/CodeyzerKasa/PostaKisma.swift` › `LetterFetchLog`): kaynak başına (aynı ağ, iCloud, Drive) son tamamlanan bakışın zamanı App Group'un ortak ayarlarında. Uzantı son dakikada bakılmış kaynağa yeniden bakmaz; arka plan yenilemesi ve iCloud'un sessiz bildirimi de yazar. Eksik kalan bakış yazılmaz, bir sonraki açılış yeniden dener: aynı ağda kesilen arama (hesap seçildi), yarıda kalan konuşma ya da süre dolarken süren konuşma; iCloud'da alınamayan ya da silinemeyen; Drive'da bağlı değil, belirteç alınamadı, indirilemeyen ya da silinemeyen dosya. Ağda olmayan eş bakışı eksik bırakmaz (yoksa evden uzakta her açılış 4 sn tarardı). Bakılmayan kutudan önceden gelmiş mektuplar yine görünür (liste gelen kutusunu her açılışta okur).
    - Erişim belirteci (`ErisimBelirteci.swift` › `AccessTokenCache`): Anahtar Zinciri'nde uzun süreli belirteçle aynı tür öğe (`google-drive.erisim`); uygulama, uzantı ve arka plan yenilemesi ortak kullanır, son dakikasına kadar yenisi istenmez. Google reddederse (401) yenisi istenir; başka süreç çoktan aldıysa onunki kullanılır, aynı anda reddedilen indirmeler aynı yenilemeyi bekler. Yeni giriş öncekinin yerine geçer (başka hesapla bağlanılmış olabilir), bağlantı kesilince ve izin kaldırılınca silinir. Uygulamanın eklentisi bitiş anını da verir, arayüz belirteci bitişinden yarım dakika öncesine kadar kullanır (`NativeDriveTransport`; Android bildirmez, 45 dakika kalır): önceden arayüz uzantının aldığı belirteci de 45 dakika sanıp süresi dolunca bir istekte reddediliyordu.
    - Drive kutusu (`DriveKutusu.swift` › `DriveInboxPull`): dörder dörder aynı anda indirilir, her grup gelen kutusuna eklenir ve kutuda duranlar Drive'dan silinir; uzantı kapansa da inen gruplar kalır. İndirilemeyen dosya Drive'da kalır, diğerleri yine alınır (önceden tek hata bütün bakışı düşürüyordu). iCloud ile ortak kutuya alma (`LetterIntake`): mektubun kimliği zarfın geçici anahtarıdır; okunamayan ve geçici anahtarı olmayan zarf silinir (iCloud'da önceden kalıyor, her bakışta yeniden iniyordu).
    - Anahtar Zinciri ve dosyalar: uzantı kasayı açarken okuduğu ağ sırlarını mektup çekenlere verir (önceden her biri yeniden okuyordu); aynı ağdan alırken kayıtların ve cihaz listesinin özeti bakış başına bir kez hesaplanır (önceden her istekte), kayıtların damgaları uzantının okuduğundan gelir. Uzantıdaki okuma yaklaşık 8'den 4'e indi (kasa anahtarı, ağ sırları, Drive'ın iki belirteci).
    - Birleşik liste kilit açılınca ve mektup gelince bir kez, ana iş parçacığı dışında hesaplanır; geçiş anahtarları da aynı listeden alınır (önceden her anahtar isteği gelen kutusundaki bütün zarfları yeniden açıyordu).
    - Testler: Swift `PostaKismaTests` (4), `ErisimBelirteciTests` (8), `DriveKutusuTests` (8, bellekteki Drive ve geçici klasörde gelen kutusu: aynı anda en çok dört indirme ve her grubun bir sonrakinden önce kutuda olması dahil), `MektupGirisiTests` (2); JS `nativeDriveTransport.test.ts` (3). Bozma denemelerinin hepsi kırmızı oldu: Swift'te 20 (geri alınan saat, sınır, aralık, ortak anahtar, kısmanın kalkması; reddedilen ya da son dakikadaki belirteç, yenisinin, silmenin ve yeni girişin saklanmaması; hepsi birden ve teker teker indirme, indirilemeyen ve silinemeyen dosyada tamam sayılması, okunamayanın ve geçici anahtarsız zarfın silinmemesi, kutuda durmayanın silinmesi, özellikleri eksik dosyanın indirilmesi, kimliğin dosyadan alınması, gönderen gruplarının karışması), JS'te 5 (bitişin, payın ya da 45 dakika sınırının yok sayılması, bağlanırken alınanın saklanmaması, reddedilenin bildirilmemesi). iPhone uygulaması ve uzantısı derlendi.
    - iPhone'da denenecek: liste art arda açılınca dönen göstergenin bir dakika içinde çıkmaması, Drive'a bağlı telefonda belirteç isteğinin saatte bir olması (Google'ın istek kaydı), çok mektuplu Drive kutusunun hızı.

#### O6. Mac uzantısı her gösterimde bütün kasayı alıp önerileri baştan yazıyor
- **Önem:** Düşük · **Güven:** doğrulandı (her gösterimde yeniden yazma, `:186`); istek sayısı ve yerel modülün beklemesi rapor
- **Yer:** `desktop/mac/doldurma/Uzanti/AutofillModel.swift:73-95`, `:186`; `src/app/extensionGateway.ts:53-59` (site hesapları hesap başına 24 KB'a kadar simge taşıyor, uzantı kullanmıyor).
- **Sorun:** her gösterimde `durum`, bütün kasa listesi (`hesaplar`) ve `site-hesaplari` alınıyor, ardından bütün öneriler baştan yazılıyor (`oneriler-tazele`). Apple'ın yardımcısı depoyu tam o sırada okuyor: 7.8'deki "database is locked" çakışmasını artırabilir. QuickType'tan seçilip kilit açtırılan yolda da hepsi yapılıyor, oysa `kimlik-bilgisi` yeterdi. Yerel modülün yazması Node'un 4 işçili havuzunda bekliyor (zaman aşımında 15 sn).
- **Öneri:** yeniden yazma yapılandırma anına (zaten var) ve seyrek bir aralığa bağlansın; QuickType yolunda yalnız `kimlik-bilgisi`; uzantıya giden listede simge olmasın.
- **Çözüm (2 Kasım 2026):** öneri uygulandı.
    - Açılışın akışı ortak Swift paketine taşındı (`apple/Sources/CodeyzerKopru/AutofillLoad.swift`), uzantının modeli yalnız sonucu ekrana çevirir. Uzantının `Desktop`'ı bu akışın bağlandığı arayüzü (`AutofillDesktop`) uygular; testler aynı arayüzün bellekteki karşılığıyla çalışır.
    - Öneriden gelen istek (QuickType'tan seçilip kilit açtırılan yol): liste alınmaz, kilit açılınca sadece `kimlik-bilgisi` ya da `dogrulama-kodu` istenir. Hesap o arada silindiyse (ya da kodu kalmadıysa) liste açılır, kullanıcı seçer. İstek sırasında kasa kilitlenirse kilit ekranına dönülür. Önceden kilit açılınca `durum`, `hesaplar`, `site-hesaplari`, `oneriler-tazele` ve `kimlik-bilgisi` gidiyordu (simgeler ve bütün önerilerin yazılması dahil); şimdi `durum` ve `kimlik-bilgisi`.
    - Liste tek istekle gelir: `hesaplar` sayfanın kökenleriyle sorulur (tekrarsız, en çok 16), uygulama siteye uyanları Chrome eklentisinin eşleştirmesiyle işaretler (`matched`), simge göndermez. Site başına `site-hesaplari` kalktı. Uzantı o isteği artık yapamaz da (`AUTOFILL_REQUESTS`).
    - Öneriler: uzantı Sistem Ayarları'nda açılınca yeniden yazdırır (sistem önerileri silmiş olabilir). Liste açılınca da sorar (`oneriler-tazele` + `ifStale`), cevabı beklemez. Uygulama ancak son yazma başarısızsa, hiç yazılmadıysa ya da bir saatten eskiyse yazar (`AUTOFILL_STALE_MS`); yazma sürüyorsa bir şey yapmaz. Her kilit açılışında zaten yazılır. Önerileri uygulama aynı anda tek yazmayla yazar (O7), yerel modülün meşgul depoda beklemesi Node'un işçi havuzunda en çok bir işçiyi tutar.
    - Testler: Swift `AutofillLoadTests` (8: öneriden gelen istekte sadece parola ya da kod, silinen hesapta ve kodu kalmayan hesapta liste, kilitliyken sadece durum, parola alınırken kilitlenen kasa, liste ve yenileme isteği, kökenlerin tekrarsız ve en çok 16), `autofill.test.ts` (liste açılınca: yeni yazmada yazmama, bir saat dolunca ve yazılamadığında yazma, ayar ekranında her zaman; yazma sürerken, sıradayken ve kilitliyken fazladan yazmama), `extensionGateway.test.ts` (kökenlere uyanların işaretlenmesi, ortak alanlar, simgenin gitmemesi, yenilemenin iki türü, sözleşmenin sınırları), `autofillBridge.test.ts` (uzantının `site-hesaplari` soramaması, Chrome köprüsünün yeni alanlarla da reddi). Bozma denemelerinin hepsi kırmızı oldu: JS'te 12 (yenilemenin eskiliği yok sayması ya da hiç yazmaması, süren yazmanın yeni sayılmaması, sadece süreye bakılması, yazma zamanının tutulmaması, sınırın kayması, geçidin `ifStale`'i ya da kökenleri yok sayması, bütün hesapları işaretlemesi, sözleşmenin sınırları, uzantıya `site-hesaplari`'nın açılması), Swift'te 9 (öneriden gelen isteğin yok sayılması, kod isteğinde parola, silinen hesapta liste açılmaması, her hatada listeye düşülmesi, öneriden gelen istekte de yenileme, listede yenileme istenmemesi, tekrarların, boşların ve sınırın kalması). Uzantı Xcode'da derlendi.
    - Mac'te denenecek: paketlenmiş uygulamada Safari'de liste ve QuickType önerisinden doldurma (kilitli kasada da), sağlayıcıyı kapatıp açınca önerilerin geri gelmesi.

#### O7. Önerilerin yazımında bekletme ve sıra yok
- **Önem:** Düşük · **Güven:** doğrulandı (JS), rapor (Mac yerel modülü)
- **Yer:** `src/app/autofill.ts:60-74` (her durum değişikliğinde bütün kayıtlar için öneri hesaplanıyor; liste farklıysa önceki yazma beklenmeden yenisi gönderiliyor), `desktop/src/main.ts:558`, `desktop/mac/oneriler/oneriler.mm:108-129` (depo meşgulse uyuyup yeniden dener).
- **Senaryo:** meşgul cevabı alıp bekleyen eski yazma yenisinden sonra iner; silinen kaydın önerisi bir sonraki değişikliğe kadar kalır. Her kayıt değişikliği Android'de Keystore şifrelemesi ve dosya yazması, iOS'ta `replaceCredentialIdentities`, Mac'te tam yazma demek.
- **Öneri:** aynı anda tek yazma, sırada yalnız en son liste beklesin; 1–2 sn bekletme; `records` dizisi aynıysa hesaplama atlansın.
- **Çözüm (2 Kasım 2026):** öneri uygulandı (`src/app/autofill.ts` › `connectAutofill`; iOS, Android ve Mac aynı kodu kullanır).
    - Aynı anda tek yazma: yazma sürerken gelen değişiklik yalnız sistemde olması gereken son listeyi değiştirir, yazma bitince o gider. Meşgul cevabı alıp bekleyen eski liste artık yenisinden sonra inemez.
    - Bekletme: ilk yazma (açılış, kilit açılışı) beklemez; sonrakiler en az 1,5 sn arayla gider (`AUTOFILL_WRITE_INTERVAL_MS`), aradaki değişiklikler tek yazmada toplanır. Değişiklik yokken zamanlayıcı kurulmaz.
    - Hesaplama: kayıt dizisi ve kasanın durumu aynıysa (yükleme çizgisi, eşitleme durumu) öneriler yeniden hesaplanmaz.
    - Hata: yazılamayan liste aynı liste için yeniden denenmez (depo bozuksa her durum değişikliğinde yeniden yazmazdı); liste değişince, kilit açılınca ve yenilemede (Mac uzantısı açılınca, otomatik doldurma açılınca) denenir. Yenileme sürmekte olan yazmayı geçersiz sayar: sistem o arada önerileri silmiş olabilir, liste o yazmadan sonra yeniden gider.
    - Kilit: kilitlenince sırada bekleyen liste ve zamanlayıcı bırakılır (öneriler kilitten sonra bellekte tutulmaz); kilit açılınca liste yeniden yazılır.
    - Testler: `autofill.test.ts`'e elle ilerleyen saat ve elle biten yazmayla beş test (art arda değişikliklerin tek yazmada toplanması ve aynı anda tek yazma, kilitte sıradaki listenin bırakılması, başarısız yazmanın yeniden denenmemesi, yazma sürerken istenen yenileme, kayıtlar aynıyken yeniden hesaplanmaması ve durdurunca sıradaki yazmanın gitmemesi). Bozma denemeleri (aynı anda iki yazma, bekletmesiz yazma, hatada yeniden deneme, yenilemenin süren yazmayı geçerli sayması, kilitte listenin tutulması, aynı dizide yeniden hesaplama, durdurunca zamanlayıcının kalması) yedisi de testlerde kırmızı oldu.

#### O8. Android alan bulucu sözcüğün parçasına bakıyor
- **Önem:** Düşük · **Güven:** doğrulandı (kod; gerçek uygulamalardaki etkisi değişir)
- **Yer:** `android/.../autofill/LoginForm.kt:44-46` (`PASSWORD_WORDS`, `USERNAME_WORDS`, `NOT_USERNAME_WORDS`), `:73`, `:89`, `:96` (`containsMatchIn`).
- **Sonuç:** yerel alanlarda `passenger`, `passport`, `compass` parola alanı sayılıyor (parola görünür metin kutusuna yazılabilir); "SMS şifresi", "Tek kullanımlık şifre" kod kutuları parola sayılıyor; "Kullanıcı kodu", `userCode` kullanıcı adından çıkıyor; ipucusuz kayıt formunda iki parola kutusu da mevcut parola sayılıyor; yalnız kullanıcı adı olan form kabul edildiği için her e-posta, telefon ve "hesap" kutusunda (bülten, IBAN "hesap no") "Codeyzer Pass ile doldur" çıkıyor. Chrome eklentisi sözcük düzeyinde bakıyor (6.2).
- **Öneri:** sözcüklere bölüp `fields.ts`'in listeleri kullanılsın (yeni parola ve kod sözcüklerine parolaya bakmadan önce bakılır); ipucusuz iki ya da daha çok parola kutusu kayıt ya da değiştirme formu sayılsın.
- **Çözüm (19 Kasım 2026):** öneri uygulandı (`android/.../autofill/LoginForm.kt`).
    - Sözcükler: adlar eklentideki gibi sözcüklere bölünür (`LoginFormParser.words`: büyük harfle başlayan sözcük ayrılır, Türkçe harfler sadeleşir) ve `fields.ts`'in listeleriyle karşılaştırılır; "*" ile bitenler önek, diğerleri tam sözcük. `passenger`, `passport`, `compass` parola, "Hesap no" kullanıcı adı sayılmaz (eklentinin listesinde "hesap" yok).
    - Kod parolaya bakmadan önce: adından parola sayılacak kutu tek kullanımlık kodsa ("SMS şifresi", "Tek kullanımlık şifre", doğrulama kodu sözcükleri) parola değildir; kod ipucu taşıyan (`one-time-code`, androidx'in "otp"li ipuçları) gizli kutu da. "Kullanıcı kodu", `userCode`, "Müşteri kodu" kullanıcı adıdır: rakam bekleyen "kod" kutusu ancak kullanıcı adı sözcüğü yoksa koddur (eklentinin `oneTimeCodeScore` kuralı).
    - Kayıt ve parola değiştirme: birden çok parola kutusu olan ekranda yalnız mevcut parola kutusu belliyse o doldurulur: ipucu, "mevcut", "eski", "current" gibi sözcükler ya da her kutusu ipuçlu formda yeni olmayan tek kutu (androidx'in "password" ve "newPassword" ipuçları). Belli değilse parola doldurulmaz, kullanıcı adı kutusu yine doldurulabilir (ipuçlu kayıt formunda önceden de, eklentide de böyle). Tek parola kutusu "yeni", "tekrar", "confirm" gibi sözcük taşıyorsa doldurulmaz.
    - Kullanıcı adı: bülten, alıcı ve arama kutusu sayılmaz. Yalnız kullanıcı adı olan ekran (çok adımlı girişin ilk adımı) yine kabul edilir; bülten sözcüğü taşımayan e-posta ve telefon kutusunda öneri çıkmaya devam eder: Chrome sisteme formun yalnız kutularını bildirir, düğmelerini bildirmez (eklenti formun düğmelerine bakar).
    - Servis web sayfasındaki niteliklerin değerlerini küçük harfe çevirmez (`userName` sözcüklere bölünsün); tür ve autocomplete okunurken küçük harfe çevrilir.
    - Sınır: bitişik küçük harfli ad (`edtpassword`) sözcüklere bölünmez. Böyle formda parola kutusu türünden, kullanıcı adı parolanın önündeki kutudan bulunur (eklentideki gibi).
    - Cihazda denendi (19 Kasım 2026, Redmi Pad 2, Chrome, deneme sitesi; sistemin kaydından: `dumpsys autofill`): "Giriş ve kayıt yan yana"da kayıt formunun Şifre kutusuna öneri çıkmadı, yalnız e-postası doldurulabilir; giriş formunda iki kutu da doldurulabilir, öneri parola kutusunda gösterildi. "Şifre değiştir"de Yeni şifre'ye dokununca yalnız mevcut parola doldurulabilir; "Klasik giriş"te iki kutu.
    - Testler: `LoginFormTest`'e altı test: sözcüklere bölme; `passenger`, `passport`, `compass`, "Hesap no"; "SMS şifresi", "Tek kullanımlık şifre" ve kod ipuçlu gizli kutu; "Kullanıcı kodu" ve `userCode`; ipucusuz kayıt formu, tek yeni parola kutusu, sözcükle ve ipucuyla parola değiştirme; bülten. Davranış testlerinin beşi eski kodla düştü. Android'in 86 testi geçti.

#### O9. Mac uzantısı: boş aramada Enter bütün kasanın ilk hesabını dolduruyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `desktop/mac/doldurma/Uzanti/AutofillView.swift:68` (Enter ilk görünen hesabı seçer), `AutofillModel.swift:172`, `:178-180` (eşleşme yoksa "Tüm hesaplar").
- **Senaryo:** kaydı olmayan `paypa1.com`'da liste açılır, kullanıcı alışkanlıkla Enter'a basar, alfabedeki ilk hesap (ör. Adobe) sayfaya gider.
- **Öneri:** Enter yalnız arama doluyken ya da siteye uyan hesap varken seçsin.
- **Çözüm (19 Kasım 2026):** öneri uygulandı. Arama kutusunda Enter, arama yazılmışsa ilk sonucu, yazılmamışsa siteye uyan ilk hesabı seçer; siteye uyan hesap yoksa (liste "Tüm hesaplar") bir şey seçmez, hesap tıklanarak seçilir.
    - Bölümler ve Enter'ın kuralı uzantıdan ortak pakete taşındı (`apple/Sources/CodeyzerKopru/AutofillList.swift`), uzantı (`AutofillModel`, `AutofillView`) onu kullanır. iPhone uzantısında arama düğmesi yalnız klavyeyi kapatır, hesap seçmez: değişmedi.
    - Testler: Swift `AutofillListTests` (3: siteye uyan yokken boş ve boşluklu aramada Enter'ın seçmemesi, siteye uyan ilk hesap ve bölümler, aramada ilk sonuç ve sonuçsuz arama). Eski kuralla ilk test düştü (Adobe seçildi). Paketin 19 testi geçti, uzantı derlendi.
    - Mac'te denendi (19 Kasım 2026, paketlenmiş uygulama, Safari): kaydı olmayan sitede liste açılıp arama boşken Enter'a basılınca bir şey seçilmedi; aranıp Enter'la ya da tıklanarak seçilen hesap doldu.

#### O10. iPhone uzantısı: mektup gelince liste parmağın altında değişiyor
- **Önem:** Düşük · **Güven:** olası
- **Yer:** `CredentialProviderViewController.swift:273-281`, `:693-698` (`reloadData`), `:541-556` (seçim satır numarasıyla).
- **Senaryo:** açılıştan 1–4 sn sonra "Tüm hesaplar" listesi "x için" ve "Diğer hesaplar" diye bölünür ya da araya satır girer; dokunuş başka hesaba, belki başka sitenin hesabına denk gelir.
- **Öneri:** görünen düzen bozulmadan eklensin ya da "N yeni hesap" bandı gösterilsin.
- **Çözüm (19 Kasım 2026):** önerideki bant denendi, kullanıcının kararıyla kaldırıldı: başlıktaki eşitleme göstergesi yetiyor, ek öğe istenmedi. Liste yine eşitleme bitince güncellenir; yanlış hesaba dokunmayı dokunuşun zamanı önler (`ios/App/AutoFillExtension/CredentialProviderViewController.swift`).
    - Görünen satırlar (bölüm, sıra, başlık, kullanıcı adı, adres) değişiyorsa, değişiklikten önce ya da sonraki 0,8 sn içinde başlayan dokunuş yok sayılır: parmak eski düzendeki satıra nişan almıştı. Kullanıcı yeni listede yeniden dokunur. VoiceOver'ın etkinleştirmesi o an başlamış sayılır; liste değişince VoiceOver'a bildirilir.
    - Yalnız parola ya da kod değiştiyse liste yeniden kurulmaz, yeni veri satırlara dokunmadan alınır.
    - Listeyi eşitleme bitene kadar bekletmek seçilmedi: bir cihaz ağda değilken her açılış 4 sn beklerdi.
    - Kural ortak pakette (`apple/Sources/CodeyzerKasa/ListeDegisikligi.swift` › `AutofillListChange`). Testler: Swift `ListeDegisikligiTests` (3); kural "satırlar hiç değişmez" ve "her dokunuş kabul" diye bozulunca kendi testleri düştü. Paketin 83 testi geçti, iOS uygulaması derlendi.
    - iPhone'da denendi (19 Kasım 2026): iki denemede de Mac'te eklenen kayıt liste açılmadan gelen kutusuna düştü ve ilk listede göründü. Gelen kutusunun ve son bakışların zamanlarına göre mektubu uygulama iCloud bildirimiyle almıştı: iCloud'a bakış mektubun gelişinden 1–2 sn sonra, uzantının aynı ağ bakışından 7–43 sn önce bitti. Liste ekrandayken gelen mektup cihazda zamanlanamadı; o yol testlerle sınandı.

#### O11. Android: uygulama bağlantısı yalnız paket adına bakıyor
- **Önem:** Düşük · **Güven:** doğrulandı (kod), risk olası
- **Yer:** `Accounts.kt:29-31`, `Suggestions.kt:80`.
- **Senaryo:** bağlantı eşitlenir; başka bir cihazda dışarıdan yüklenmiş aynı paket adlı sahte uygulama hesabı öneri olarak alır, tek eşleşmede doldurulur.
- **Öneri:** bağlantıya imza sertifikasının özeti eklensin, `Browsers.kt`'teki gibi denetlensin (sektörde yaygın bir ödün; öncelik düşük).
- **Çözüm (20 Kasım 2026):** öneri uygulandı; kayıt biçimi isteğe bağlı alanla genişledi.
    - Bağlantı kurulurken uygulamanın imza sertifikası özetleri de alınır (SHA-256, `TrustedBrowsers.fingerprint` biçimi; anahtarı döndürülmüşse öncekiler de). Bekleyen bağlantıda `{ package, certs }` olarak durur (`AppLinks.kt`). Kilit açılınca kayda `androidCerts` (paket adı → özetler) olarak yazılır ve eşitlenir (`VaultApp.applyAppLinks`, `withAndroidCerts`); öneri kimliklerine `appCerts` olarak girer.
    - Eşleşme (`AppLinks.allows`; hesap listesi, kilit açılmadan öneriler, doldurma ekranı): bağlantıda özet varsa isteyen uygulamanın sertifikalarından biri tutmalı. Tutmayan uygulamada hesap önerilmez, sormadan doldurulmaz, "Diğer hesaplar"da kalır. Seçilirse bağlama sorusu "aynı adla yüklenmiş başka bir uygulama olabilir" uyarısıyla başlar; bağlanırsa o imza da eklenir (başka mağazanın imzası gibi).
    - Elle yazılan ve önceki sürümün kurduğu özetsiz bağlantı paket adıyla eşleşir: ödün, belgede (14.2). Başlatıcıda simgesi olmayan uygulamanın imzası paket görünürlüğü yüzünden okunamaz, bağlantısı özetsiz kalır. Kayıt formunda listeden çıkan uygulamanın özeti de kalkar.
    - Tablette denendi (20 Kasım 2026, Redmi Pad 2): bağlı olmayan bir uygulamada hesap "Kasada ara"dan seçilip bağlandı, uygulama yeniden açılınca hesap doğrudan önerildi (imzayla eşleşme); kilit açılınca bağlantı kayda yazıldı.
    - Testler: JS `parolaBicimi.test.ts` (2: okuma, yazma ve listeden çıkan uygulama), `VaultApp.test.ts` (özetli bağlantının kayda yazılması, aynısı gelince yeniden yazılmaması, yeni özetin eklenmesi), `autofill.test.ts` (öneride `appCerts`); dördü eski kodla düştü. Android: `AppLinksTest` (2), `AccountsTest`, `SuggestionsTest`, `VaultCryptoTest` (uygulamanın `LocalCipher`'ıyla şifrelenmiş örnekle); eşleşme yalnız paket adına bakınca üç eşleşme testi düştü. Android'in 91 testi geçti.

#### O12. Android doldurma ekranı seçilen kayıt belliyken de bütün kasayı çözüyor
- **Önem:** Düşük · **Güven:** rapor
- **Yer:** `AutofillActivity.kt:144-153`.
- **Sorun:** öneriden belli bir kayıt seçilmiş olsa da her dokunuşta bütün kasa çözülüyor; bütün parolalar ekran açık kaldıkça bellekte `String` olarak duruyor.
- **Öneri:** öneriden gelen istekte yalnız o kayıt çözülsün (bölüm 13'teki iPhone "nokta atışı çözme"nin Android karşılığı).
- **Çözüm (20 Kasım 2026):** öneri uygulandı (`AutofillActivity.load`, `VaultCrypto.credentialById`). Öneriden seçilen hesapta kayıt kimliğiyle bulunur (kimlik diskte açıktır) ve yalnız o çözülür; bekleyen bağlantılar ve uygulamanın imzası da okunmaz (liste açılmaz, hesap doğrudan doldurulur). Kayıt silinmişse, kurcalanmışsa ya da yoksa önceki gibi bütün kasa çözülüp liste açılır; "Kasada ara"da da öyle. Listedeki parolaların bellekte tutulmaması (listeye yalnız ad, site ve kullanıcı adı, parolanın seçilince yeniden çözülmesi) iPhone maddesiyle birlikte bölüm 13'te.
    - Tablette denendi (20 Kasım 2026, Redmi Pad 2): klavyenin şeridindeki hesap önerisine dokununca kilit açılıp hesap doldu; "Kasada ara"da liste açıldı, seçilen hesap doldu.
    - Test: `VaultCryptoTest`'e öneriden seçilen tek kayıt (aynı kaydın çözülmesi; silinmiş, kurcalanmış, olmayan kayıtta, kayıt dosyası yokken ve yanlış anahtarla null). Android'in 92 testi geçti.

#### O13. Küçükler
- **Önem:** Çok düşük · **Güven:** rapor
- `android/.../vault/VaultSecrets.kt:223-234`: geçici dosya adı sabit ve kilitsiz; aynı süreçte doldurma ekranı ile eklentinin yazması çakışırsa bir yazma kaybolabilir. `VaultFiles`'ın kilidi kullanılsın.
- iPhone `CredentialProviderViewController.swift:222`: parola listesinde parolasız (yalnız kodlu) kayıtlar var; seçilince boş parola dolar.
- iPhone `suggest()` (`:288-322`) yalnız ekliyor: değişen kullanıcı adını güncellemiyor, mektupla silineni kaldırmıyor.
- Android `CodeyzerAutofillService.kt:94-95`: klavye tek öneriye izin verirse "Kasada ara" şeritte çıkmıyor; `:63`'te imza sertifikası her istekte önbelleksiz soruluyor.
- Android `app/build.gradle:23`: yayın derlemesinde `minifyEnabled false` (soğuk açılışta dex yükü; ölçülmeli).
- **Çözüm (20 Kasım 2026):**
    - Android sırları: `VaultSecrets` dosyalarını kasa depolarının kilitli yazıcısıyla yazar (`KeyFiles`'a uzantı parametresi: `sirlar/<ad>.sir`, dosyalar değişmedi). Test: `KeyFilesTest`'e aynı anahtara aynı anda yazan 8 iş parçacığı; eski kilitsiz yazmayla "Depo yazılamadı." hataları çıktı (yazma kaybı).
    - iPhone listesi: parola isteğinde yalnız parolası olan hesaplar (`CodeyzerKasa` › `AutofillListContent`; kod isteğinde kodu, metin eklemede yazılacak bir şeyi olanlar; Mac uzantısıyla aynı kural). Hiç yoksa "Parolası olan hesap yok". Test: `ListeIcerigiTests`, eski süzgeçle düştü.
    - iPhone önerileri: mektup gelince kasadaki hal ile birleşik hal karşılaştırılır (`SuggestionUpdate`): değişen kaydın eski önerisi silinip yenisi yazılır, mektupla silinenin önerisi kalkar, yeni kaydınki eklenir. Kaldırılan öneri uygulamanın yazdığıyla aynı biçimde kurulur (kayıt edilebilir alan adı, kullanıcı adı, kayıt kimliği). Test: `OneriGuncellemeTests` (2), yalnız ekleyen eski kuralla düştü.
    - Android klavye şeridi: şeritte tek yer varsa yalnız "Codeyzer Pass ile doldur" (uyan tek hesabı sormadan doldurur, değilse liste açar; `Suggestions.offers`). Test: `SuggestionsTest`, eski kuralla düştü.
    - İmza her istekte sorulur, önbelleğe alınmadı: önbellek kaldırılıp aynı adla yeniden kurulan uygulamaya bir süre eski imzayı verirdi (O11'in koruması); sormak birkaç ms.
    - Kod küçültme (R8) değiştirilmedi: açmak ölçüm (soğuk açılış, paket boyu) ve bütün eklentilerin (ağ, posta işi, Drive, QR, otomatik doldurma, kilit) cihazda yeniden denenmesini ister; bekleyen işlerde (Android). 25 Aralık 2026'da açıldı (Play'in DEX optimizasyonu uyarısı; ANDROID_UYGULAMASI.md 14.4).
    - Android'in 95, Swift paketinin (CodeyzerKasa) 86 testi geçti; iOS uygulaması uzantısıyla derlendi.
    - Tablette denendi (20 Kasım 2026, Redmi Pad 2): kasanın kilidi açıldı (mühürlü sır yeni yazıcıyla okundu), klavyenin şeridinde hesap önerisi çıktı ve doldu. Sırrın yazılması cihazda ayrıca denenmedi, birim testiyle sınandı.

### 1.2 Chrome eklentisi

Genel: sayfa yüklenirken tarama, gözlemci, zamanlayıcı ve mesaj yok; iş odakta, tıklamada ve gönderimde. Arka plan çalışanında kalıcı zamanlayıcı yok (istisna C4). Büyük sayfada da tarama ucuz (100 bin öğede odak başına ~18 ms); tek pahalı yol parola kutusu olmayan büyük formlar (C1). Ölçümler ve eylem başına yük Ek C'de. İnceleme başında eklentinin birim testleri (15 dosya, 154 test) geçti.

#### C1. Parola kutusu olmayan büyük formda her odaklanmada karesel tarama
- **Önem:** Yüksek · **Güven:** doğrulandı (kod); ölçüm inceleme sırasında başsız Chrome'da
- **Yer:** `src/contentScript/fields.ts:258-278` (`pickStandaloneUsername`: her kullanıcı adı adayı için formun ipuçları ve bütün kutuları yeniden süzülüyor, `:265`, `:267`), `:291` (görünürlük `isPasswordField`'dan önce soruluyor: her aramada bütün kutuların görünürlüğü hesaplanıyor), `:21` (`TEXT_TYPES`'ta `number`: adet kutuları da aday). Çağıranlar: `src/contentScript/inline.ts:92-97` ve `:244-250` (her odakta `findOneTimeCode` ve `findLogin`), `src/contentScript/messages.ts:94`, `src/contentScript/secondStep.ts:39` (250 ms'de bir), `src/contentScript/savePrompt.ts:65`.
- **Sorun:** sayfada görünür parola kutusu yoksa kullanıcı adı aranırken aday sayısı × form boyu kadar görünürlük denetimi (her birinde `getComputedStyle`) yapılıyor; hiçbir sonuç saklanmıyor.
- **Ölçüm:** tek form, parola kutusu yok (Apple Silicon, başsız Chrome), `findLogin`: 25 kutu 8,6 ms; 50 kutu 22 ms; 100 kutu 88 ms; 200 kutu 349 ms; 400 kutu 1410 ms. Aynı 400 kutu formsuzken 9,5 ms, formda parola kutusu varken 9,7 ms. Odak başına iki tarama yapılıyor.
- **Senaryo:** Moodle not tablosu, ERP ızgarası, bütün sayfası tek form olan ASP.NET WebForms, ürün başına adet kutulu sipariş formu, uzun anket. Her Tab'da ve tıklamada sayfa 0,1–1,4 sn donuyor; ikinci adım bekliyorsa (C7) aynı tarama 2 dk boyunca 250 ms'de bir.
- **Öneri:** form bilgisi (ipuçları, metin kutusu sayısı) çağrı başına bir kez hesaplansın, görünürlük çağrı başına bir `WeakMap`'te tutulsun; ucuz denetimler (`isPasswordField`, `isUsernameCandidate`) görünürlükten önce gelsin; odaklanan kutu ne kullanıcı adı adayı, ne parola, ne kod kutusuysa belge hiç taranmasın. Beklenen: 400 kutuda ~10 ms. Ölçüm sayfası tarayıcı testine alınabilir.
- **Çözüm (2 Kasım 2026):** öneri olduğu gibi uygulandı (`src/contentScript/fields.ts`). Görünürlük bir arama boyunca kutu başına bir kez hesaplanır (`withVisibilityCache`; odakta giriş ve kod araması aynı önbelleği paylaşır, sayfa değişebileceği için önbellek saklanmaz); `isPasswordField`, `isUsernameCandidate` ve kod puanı görünürlükten önce gelir, kod hanesi dizisinde görünürlük sadece tek haneli kutularda sorulur; formun ipuçları ve "birkaç kutulu mu" form başına bir kez, kutu sayımı üçüncü kutuda durur. Odaklanan kutu doldurulabilecek bir alan değilse (`mayBeFillable`) sayfa hiç taranmaz. Ölçüm: 400 kutuda görünürlük çağrısı 160 800'den 400'e, odakta 324 800'den 400'e indi; gerçek Chrome'da tablolu 400 kutulu formda arama 667 ms'den 10 ms'e. Testler: `fields.test.ts` ve `inline.test.ts` (çağrı sayısı, aday olmayan kutuda sıfır), tarayıcı testi `icerikBetigi.test.ts` (`/buyuk-form`, 200 ms sınırı; eski kodda kırmızı). İkinci adımın 250 ms'lik yoklaması (C7) aynı taramayı kullanır, artık doğrusal; yoklamanın kendisi C7'de.

#### C2. http sayfasında https'te kaydedilen hesaplar öneriliyor ve dolduruluyor
- **Önem:** Yüksek · **Güven:** doğrulandı (kod)
- **Yer:** eşleşme şemaya ve porta bakmıyor: `src/app/recordView.ts:13-30` (`hostOf`, `siteOf`), `src/app/extensionGateway.ts:53-59`. Eklenti http'yi kabul ediyor: `src/background/inline.ts:92`, `src/background/secondStep.ts:112`, `src/background/capture.ts:257`, `src/ui/extension/ExtensionApp.tsx:387`; liste kendiliğinden açılıyor: `src/contentScript/inline.ts:186-191`. Android'de de aynı: servis sayfanın yalnız alan adını okuyor (`autofill/CodeyzerAutofillService.kt:166`, `node.webDomain`; şema API 28'den beri `ViewNode.getWebScheme()`'de), eşleşme alan adıyla (`Accounts.kt:27-28`). iPhone ve Mac uzantıları da yalnız alan adına bakıyor (olası; Safari'nin http sayfada ne bildirdiği denenmedi).
- **Senaryo:** halka açık Wi-Fi'de etkin bir saldırgan, HSTS'si olmayan bir alt alana (`http://x.example.com`) giden isteğe sahte giriş sayfası döner. Alan içi liste example.com hesaplarıyla kendiliğinden açılır; kullanıcı dokunur, parola şifrelenmemiş sayfaya yazılır, sayfaya eklenen betik form gönderilmeden okur. Kullanıcı adı adımında hesap seçildiyse parola adımı dokunmadan dolar. Chrome'un kendi parola yöneticisi https'te kaydedileni http'de doldurmaz. Hafifletici: Chrome'un "Her zaman güvenli bağlantı kullan" ayarı açıksa önce uyarı sayfası çıkar (Google bunu Chrome 154'te varsayılan yapacağını duyurmuştu; denenmedi); ayar kapalıysa, kullanıcı uyarıyı geçerse ya da Edge, Opera, Brave'de risk sürer.
- **Öneri:** sayfa http ise (localhost, IP, `.local` ve tek etiketli adlar hariç) liste kendiliğinden açılmasın, listede "şifrelenmemiş bağlantı" uyarısı ve ikinci bir onay olsun, ikinci adım hiç çalışmasın. Daha iyisi: masaüstü `SiteAccount`'ta kaydın https olup olmadığını bildirsin, https kaydı http sayfaya yalnız açık onayla gitsin; açılır penceredeki "Doldur" da aynı kurala uysun. Android'de `getWebScheme()` okunup aynı kural uygulansın.
- **Çözüm (2 Kasım 2026):**
    - Kural (`src/app/recordView.ts`): sayfa herkese açık bir sitenin http sayfasıysa (`isUnsecuredPage`; bu bilgisayardaki ve yerel ağdaki adresler, yani localhost, IP, `nas.local`, `router.lan` ve tek etiketli adlar sayılmaz, site simgelerindeki `publicSiteOf`) ve kaydın adresi açıkça `http://` ile başlamıyorsa (`savedOverHttp`) hesap ancak ayrıca onaylanınca doldurulur (`unsecuredFill`). Şemasız adres https sayılır. Yerel ağ sayfası kayıt başına değil sayfa tarafında ayrılır: modemin her açılışta uyarı vermesi uyarıyı değersizleştirirdi, Android de kayıt başına sonek listesine bakmak zorunda kalmaz.
    - Masaüstü geçidi `site-hesaplari` cevabında böyle hesapları `unsecured` işaretler.
    - Eklenti: özet bu hesapları saymaz, liste onlar için kendiliğinden açılmaz. Satırda "Şifrelenmemiş bağlantı" yazar, seçilince önce uyarı gelir ("Vazgeç" önde). "Yine de doldur" uyarı da 400 ms görünür kalmadan çalışmaz, çift tıklamanın ikincisi onaya denk gelmesin. Arka plan onaysız isteği `onay-gerekli` ile reddeder, onayı yalnız liste çerçevesinden kabul eder. Onaylı doldurmada parola adımı hatırlanmaz, ikinci adım bu hesapları yazmaz: onay o an yazılan içindir. Açılır pencerede "Doldur" ve "Kodu doldur" `ConfirmDialog` açar; şifrelenmemiş sayfada aramanın sonuçları için de, çünkü kaydın adresi bilinmez.
    - Android: hizmet sayfanın şemasını okur (`ViewNode.getWebScheme`, Android 9 ve sonrası). Öneri kimliklerine http ile kaydedilen hesabın işareti eklendi (`http`); şifrelenmemiş sayfada kilit açılmadan yalnız bunlar önerilir. Uyan tek hesap sormadan doldurulmaz; listeden seçilen https hesabı önce uyarı gösterir.
    - Testler: `app/recordView.test.ts`, `app/extensionGateway.test.ts`, `app/autofill.test.ts`, `background/inline.test.ts`, `background/secondStep.test.ts`, `inline/panel.test.ts`; Android'de `AccountsTest`, `SuggestionsTest` ve `SitesTest`. Alan içi listenin uyarı ve onay görünümünün ekran görüntüsü başsız Chromium'da denetlendi.
    - Açık kalanlar:
        - iPhone ve Mac otomatik doldurma uzantıları hâlâ yalnız alan adına bakıyor. Safari'nin http sayfada ne bildirdiği cihazda denenmeli.
        - Android'de cihazda denenmedi: Chrome'da herkese açık bir http giriş sayfası ve https'te kaydedilmiş hesapla öneri listesine, uyarıya ve "Codeyzer Pass ile doldur"a bakılmalı.

#### C3. 2048 karakterden uzun adreste eklenti sessizce bozuluyor
- **Önem:** Orta · **Güven:** doğrulandı (kod; inceleme testinde 2049 karakterlik adres `isExtensionRequest`'ten geçmedi)
- **Yer:** `src/services/desktopLink/protocol.ts:88` (`MAX_TEXT = 2048`), `:102-103`, `:143-144`; `src/services/desktopLink/ChromeDesktopLinkService.ts:87-89` (`site-hesaplari` tam adresi taşıyor, masaüstü yalnız sitesine bakıyor); `desktop/src/extensionBridge.ts:98-99` ("Geçersiz istek."); eklenti bu cevabı "masaüstü kapalı" sayıyor: `src/background/inline.ts:121-123`, `:135-137`. Mac otomatik doldurma uzantısı da adresi olduğu gibi gönderiyor (`desktop/mac/doldurma/Uzanti/Desktop.swift:68`).
- **Senaryo:** Microsoft, Okta, Keycloak, SAML ve Google girişlerinin adresleri sorgu dizesiyle 2 KB'ı kolayca geçer. Böyle bir sayfada liste kendiliğinden açılmaz, açılınca "Codeyzer Pass çalışmıyor" der; doldurma bağlantı hatası verir; kaydetme önerisi ve ikinci adım çalışmaz; açılır pencere "Bu sitenin hesapları alınamadı" der.
- **Öneri:** istemciler yalnız `new URL(url).origin` göndersin (tek satır; Mac uzantısında da); "Geçersiz istek" cevabı "kapalı"dan ayrı bir hata kodu olsun.
- **Çözüm (2 Kasım 2026):** öneri uygulandı. Eklentinin bütün yolları (alan içi özet ve liste, doldurma, kaydetme önerisi, ikinci adım, açılır pencere) hesapları tek yerden sorar: `ChromeDesktopLinkService.siteAccounts` artık yalnız `pageOrigin(url)` gönderir (`protocol.ts`; web adresi değilse boş). Mac uzantısı da `SiteOrigin.of` ile kökeni gönderir (`apple/Sources/CodeyzerKopru/SiteOrigin.swift`; Xcode projesi imzasız derlendi). Yan kazanç: sorgu dizesindeki belirteçler masaüstüne hiç gitmez. Masaüstünün iki köprüsü geçersiz isteği `{ error: 'Geçersiz istek.', code: 'gecersiz' }` ile reddeder. Eklenti bunu `LinkError` koduyla ayırır (`DesktopLinkService.ts`'e taşındı): alan içi özet ve liste `uyumsuz` durumuna geçer, liste "Codeyzer Pass bu isteği tanımadı. Uygulamayı ve eklentiyi güncelle." der (ekran görüntüsüyle denetlendi). Köken kısa olduğu için `site-hesaplari` için bu durum artık ancak sürümler uyuşmayınca çıkar. Testler: `services/ChromeDesktopLinkService.test.ts` (3000 karakterlik Microsoft adresi, kullanıcı bilgisi ve kapı, `about:blank`; giden istek `isExtensionRequest`'ten geçer), `desktop/autofillBridge.test.ts` (iki köprüde kod, uzun adres ve bilinmeyen istek), `background/inline.test.ts` (özet ve liste "kapalı" demez; bağlantı hatası yine "kapalı"), `inline/panel.test.ts`, Swift `SiteOriginTests` ve gerçek tarayıcı `satirIci.test.ts`. Sahte köprü gerçek uygulamanın 2048 sınırını uygular: 2 KB'ı geçen adresli sayfada liste açılır ve doldurur, düzeltme geri alınınca kırmızı. Masaüstü isteği tanımayınca da liste uyarıyı gösterir. Açılır pencere hesaplar alınamayınca hâlâ "Bu sitenin hesapları alınamadı" der; sebebi düzeldiği için ayrı bir metin eklenmedi.

#### C4. İkinci adımın sayfa yükü dinleyicisi kalıcılaşıyor
- **Önem:** Orta · **Güven:** doğrulandı (kod); kalıcılaşma inceleme sırasında geçici bir eklentiyle denendi
- **Yer:** `src/background/index.ts:57-68` (`webNavigation.onCompleted` dinleyicisi olay anında, eşzamansız ekleniyor, yalnız `setTimeout`'la kaldırılıyor), `src/background/secondStep.ts:66`, `:86` (adım tükenince dinleyici kaldırılmıyor).
- **Sorun:** Chrome, çalışma sırasında eklenen dinleyiciyi de kalıcı ("tembel") dinleyici olarak saklıyor. İki dakikalık sürede yarım dakika olay gelmezse çalışan uyuyor, zamanlayıcı kayboluyor, kayıt Chrome'da kalıyor. Bundan sonra her sekmedeki her http(s) belge yüklemesi (alt çerçeveler dahil) arka plan çalışanını başlatıyor: 128 KB'lık `background.js` yüklenip ~30 sn bellekte kalıyor. Yeni örnek dinleyiciyi kaydetmediği için olay boşa gidiyor; yeni sayfaya geçen ikinci adım da artık çalışmıyor. Kodun yorumu tam bunu önlemeyi amaçlıyor ("her sayfa yükü uyandırmasın").
- **Deney:** dinleyicisi eşzamansız eklenip kaldırılmadan durdurulan eklenti her sayfa yükünde başladı (birkaç durdurmadan sonra da); dinleyicisiz denetim eklentisi uykuda kaldı; kalıcı kaydı yalnız yeni örnekte aynı dinleyiciyi ekleyip kaldırmak temizledi.
- **Senaryo:** Trendyol'da e-posta adımında hesap seçilir, giriş yapılır, kullanıcı sayfayı okur; o andan sonra tarayıcıdaki her sayfa yükü, reklam çerçeveleri dahil, eklentiyi uyandırır.
- **Öneri:** dinleyici üst düzeyde, eşzamanlı kaydedilsin; çalışan açılışında `storage.session`'da süresi dolmamış adım yoksa hemen kaldırılsın (deneyde ekleyip kaldırmak kalıcı kaydı temizledi); adım tükenince ve süre dolunca da kaldırılsın; `navigated`'de `details.url`'nin sitesi bekleyen siteyle aynı değilse komut gönderilmesin.
- **Çözüm (2 Kasım 2026):** öneri olduğu gibi uygulandı. `src/background/index.ts` dinleyiciyi üst düzeyde, eşzamanlı ekler ve hemen `secondStep.resume()` çağırır. Bu, `storage.session`'daki bekleyen adımları sayar, süresi dolanları siler ve izlemeyi en geç biten adımın süresine kadar sürdürür; adım yoksa dinleyiciyi kaldırır. Aynı hesap adım tükenince (yazıldı ya da iptal edildi) ve süre dolunca yeniden yapılır; işler sırayla çalışır, arka arkaya gelen istekler birbirinin sonucunu ezmez. Başka sekmede bekleyen adım varken izleme sürer. `navigated` belgenin adresini alır, başka sitenin belgesine komut göndermez. Testler: `background/secondStep.test.ts` (dört yeni durum) ve tarayıcı testi `satirIci.test.ts` (gerçek çalışanda `chrome.webNavigation.onCompleted.hasListeners()`: açılışta yok, adım beklerken var, parola yazılınca yok; eski kodda son adımda kırmızı). Bilinen sınır: kapanan sekmenin adımı süresi dolana kadar (en çok iki dakika) izlemeyi sürdürür (sekme kapanışını dinlemek her kapanışta çalışanı uyandırırdı).

#### C5. Yakalanan parolalar tarayıcı kapanana kadar bellekte kalıyor
- **Önem:** Orta · **Güven:** doğrulandı (kod; inceleme testinde bir saat sonra öneri "yok" dönerken parola hâlâ depodaydı)
- **Yer:** `src/background/capture.ts:128-131` (`pendingOf` süresi dolanı yok sayıyor, silmiyor), `:199` (parola, parola değiştirmede mevcut parola da saklanıyor), `:175` (hatırlanan kullanıcı adı hiç silinmiyor), `:278-279` (öneri kapatılınca kayıt kalıyor); sekme kapanınca temizleyen yok.
- **Sorun:** kullanıcı öneriye "Kaydet" ya da "Şimdi değil" demezse açık parola `chrome.storage.session`'da tarayıcı kapanana kadar duruyor; 6.10 "iki dakika durur" diyor. İçerik betikleri okuyamaz, eklentinin kendi sayfaları okuyabilir.
- **Öneri:** `pendingOf` süresi dolan kaydı silsin; kapat düğmesi, gösterilemeyen öneri (`showWhenReady` vazgeçince) ve kullanılan kullanıcı adı kaydı silsin; çalışan her açılışta ve her yakalamada süresi dolanlar temizlensin (sekme kapanışını dinlemek her kapanışta çalışanı uyandırırdı).
- **Çözüm (2 Kasım 2026):** öneri uygulandı, bir sapmayla. `src/background/capture.ts`: süresi dolan yakalama okununca silinir (`pendingOf`). Öneri kapanınca (`kaydetme-kapat`: Escape, kaydettikten sonra, reddedilince), sonuçlanınca (Kaydet, "Şimdi değil", "Bu sitede sorma") ve gösterilemeyince yakalanan parola da hatırlanan kullanıcı adı da silinir. Gösterilemeyen öneri: `scheduleShow` artık sonucu döner (`showWhenReady`: giriş başarısız, sekme kapandı, sayfa hazır olmadı); eski bir yakalamanın sonucu araya giren yenisine dokunmaz (yakalamanın kimliği). Süresi dolanlar çalışan açılınca, her yakalamada ve kalanların ilk sona ereninde silinir (`purge`). Uyuyan çalışanı o an `chrome.alarms` uyandırır (manifeste `alarms` izni; uyarı çıkarmaz); alarm olmasaydı "iki dakika" ancak çalışanın bir sonraki uyanışında tutardı. Sapma: hatırlanan kullanıcı adı ilk kullanımda silinmez, çünkü parola yanlış yazıldıysa sonraki denemede de gerekir (çok adımlı girişte kullanıcı adı adımı yeniden gelmez). Öneri bitince ya da beş dakika dolunca silinir; C8'deki metin de böylece süresiz kalmaz (eşik C8'de). Sekme kapanışı dinlenmez: kapanan sekmenin yakalaması en geç süresi dolunca gider. Testler: `background/capture.test.ts` (beş yeni durum: süresi dolanın okununca silinmesi; Escape; gösterilemeyen öneri ve araya giren yeni yakalama; yanlış paroladan sonra kullanıcı adının korunması, sonra silinmesi; çalışan açılınca ve her yakalamada temizlik ve sonraki alarmın zamanı) ve tarayıcı testi `kaydet.test.ts`: gerçek çalışanda kaydettikten ve başarısız girişten sonra `chrome.storage.session`'da yakalama kalmaz. `index.ts`'teki bağlantı bozulunca iki başarısız giriş testi kırmızıya döndü.

#### C6. İkinci adım tek "yeni parola" kutusuna eski parolayı yazıyor
- **Önem:** Düşük (aynı site; parola başka siteye gitmez) · **Güven:** doğrulandı (kod; inceleme testinde tek kutu çıkınca içerik betiği arka plana sordu)
- **Yer:** `src/contentScript/secondStep.ts:39`, `src/contentScript/fields.ts:234` (yeni parola kutusu ancak iki ya da daha çok parola kutusu varken dışarıda kalıyor), `src/contentScript/messages.ts:83`.
- **Senaryo:** kullanıcı e-posta adımında hesabı seçer; site "hesap bulunamadı, oluştur" der ya da kullanıcı tek kutulu yeni parola sayfasına geçer: iki dakika içinde kutuya eski parola kendiliğinden yazılır. 6.13 "kayıt formunun yeni parola kutuları beklenen kutu sayılmaz" diyor; test yalnız iki kutuyu kapsıyor (`src/__tests__/contentScript/secondStep.test.ts:72-73`). Elle doldurmada tek yeni parola kutusunu doldurmak bilinçli bir ödün (girişini yanlış işaretleyen siteler), kendiliğinden yazmada gereksiz.
- **Öneri:** yalnız ikinci adım yolunda yeni parola kutusu (`isNewPassword`) ve kayıt görünümlü form atlansın; tek kutu için test eklensin.
- **Çözüm (2 Kasım 2026):** öneri uygulandı. Yeni `fields.ts › isSignupPassword`: yeni parola kutusu, tek de olsa (`isNewPassword`: `autocomplete="new-password"` ya da "yeni parola", "parola belirle" gibi alan adları; mevcut parola kutusu sayılmaz) ve giriş ipucu olmayan kayıt formundaki kutu (`formHints`: formun adı, adresi ve düğmeleri; "Hesap oluştur", `/hesap-olustur`). Kayıt bağlantısı da olan giriş formu kayıt formu sayılmaz ("Giriş yap" ile "Kayıt ol" yan yana). İkinci adım (`secondStep.ts`) böyle kutuyu beklenen kutu saymaz: sormaz, adım sürer, asıl parola kutusu gelince bir kez sorar. Elle seçilen hesapta tek yeni parola kutusu yine doldurulur (doldurma yolu değişmedi: girişini yanlış işaretleyen siteler). Test: `secondStep.test.ts` (tek yeni parola kutusu, "Yeni parolanı belirle" adlı kutu ve kayıt formu sormaz, adım sürer; ardından kayıt bağlantılı giriş formu bir kez sorar). Bozma denemeleri (4: ikinci adımdaki koşulun kaldırılması, yeni parola kutusunun, giriş ipucunun ve kayıt formunun sayılmaması) kırmızı.

#### C7. İkinci adım bütün çerçevelerde tarıyor, adım bitince durmuyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/background/secondStep.ts:67` (komut sekmenin bütün çerçevelerine), `:71-79` (`navigated` siteye bakmıyor), `src/contentScript/secondStep.ts:13` (250 ms), `:34-53`.
- **Sorun:** başka sitelerin reklam çerçeveleri de 2 dk boyunca 250 ms'de bir tam `findLogin` yapıyor; parola bir çerçevede yazılınca diğerleri sürüyor; aynı sekmede başka siteye geçilirse orada da izleme başlıyor ve o süre alan içi liste kendiliğinden açılmıyor.
- **Öneri:** komut yalnız bekleyen sitenin çerçevelerine gitsin (`webNavigation.getAllFrames` ve `siteOf`; `navigated`'de `details.url`); adım tükenince durdurma komutu gitsin; 250 ms'lik yoklama yerine `MutationObserver` ya da seyrelen aralık.
- **Çözüm (2 Kasım 2026):** öneri uygulandı. `navigated`'in site denetimi C4'ün çözümüyle gelmişti; kalanlar:
    - Hedef (`src/background/secondStep.ts`): izle komutu sekmenin bütün çerçevelerine değil, yalnız bekleyen sitenin çerçevelerine gider (`framesOf`: `webNavigation.getAllFrames`, `siteOf`). Reklam, adresi olmayan (`about:blank`) ve başka sitenin çerçevesi hiç taramaz. Çerçeveler alınamazsa (sekme kapandı) komut gitmez, adım yine hatırlanır.
    - Durdurma: adım tükenince (yazıldı ya da iptal edildi) aynı sitenin diğer çerçevelerine `IKINCI_ADIM_DUR` gider; soran çerçeve zaten bırakmıştır, başka sitenin sorusu adımı tüketmediği için kimseyi durdurmaz. Aynı sekmede başka sitede yeni adım başlarsa önceki sitenin çerçeveleri de bırakır.
    - Yoklama (`src/contentScript/secondStep.ts`): 250 ms'lik aralık yerine sayfa değişikliği (MutationObserver: kutu eklendi, gösterildi, türü değişti) en sık çeyrek saniyede bir bakış getirir, art arda değişiklikler tek bakışta toplanır; sayfa değişmezken saniyede bir bakılır (gözlemci gölge köklerinin içini ve yalnız CSS'le gelen kutuyu görmez). Boşta bekleyen çerçeve iki dakikada 480 yerine ~120 tarama yapar, kutu belirince yine hemen dolar. Yeniden gelen izle komutu yalnız süreyi uzatır, ikinci bir izleme kurmaz.
    - Testler: `background/secondStep.test.ts` (4 yeni: komutun yalnız aynı sitenin çerçevelerine gitmesi, adım tükenince diğer çerçevelerin durdurulması ve reklamın sorusunun kimseyi durdurmaması, aynı sekmede başka siteye geçen adım, çerçeveler alınamazsa), `contentScript/secondStep.test.ts` (2 yeni: durdurma komutu; on saniyede 11 tarama (önceden 41), yüz değişiklikte saniyede en çok 5, yeniden gelen komut). Bozma denemeleri: 12, hepsi kırmızı. Gerçek eklentiyle tarayıcı testleri (`satirIci.test.ts`, çok adımlı giriş, 7 test) geçti: aynı sayfada beliren kutuyu gerçek gözlemci, yeni sayfadakini `getAllFrames` buldu.
    - Yan bulgu: happy-dom'un (15.11) MutationObserver'ı dinleyicisini yalnız `WeakRef` ile tutuyor; yük altında çöp toplayıcı onu silince gözlemci sessizce susuyor, ilk yazılan testler 25 çalıştırmada 3 kez düştü. Birim değişiklik bildirimini dışarıdan alır (`watch`, varsayılanı gerçek gözlemci), test onu elle verir; sonra 25 çalıştırmada 0. AGENTS.md 9.2'ye not düşüldü.

#### C8. Gönderilen her metin kullanıcı adı diye yakalanıyor
- **Önem:** Düşük · **Güven:** doğrulandı (kod; inceleme testinde "Siparişim 3 gündür gelmedi" kullanıcı adı olarak yakalandı)
- **Yer:** `src/contentScript/capture.ts:48-54` (parola kutusu yoksa kullanıcının yazdığı ilk aday kutu; eşik yok), `:17-20` (`gonder`, `kaydet`, `next` gibi düğme sözcükleri), `:128-135` (her Enter); `src/background/capture.ts:174-176`.
- **Sorun:** sohbet, yorum ve destek kutularına yazılıp gönderilen metin arka plana gidiyor ve süresiz kalıyor (C5); aynı sitede 5 dk içinde kullanıcı adı kutusu olmayan bir parola adımında kaydetme önerisi bu metni kullanıcı adı diye öneriyor.
- **Öneri:** `usernameScore` en az 2 ya da giriş benzeri form şartı; kullanılınca ya da süresi dolunca silinsin.
- **Çözüm (2 Kasım 2026):** öneri uygulandı. Silme C5'in çözümüyle gelmişti (öneri bitince ya da beş dakika dolunca); kalan eşik: parola kutusu olmayan formda yakalanan kutu kullanıcı adına benzemeli (`fields.ts › isUsernameStep`): tarayıcı ipucu (`username`, `email`), e-posta türü ya da kullanıcı adı sözcükleri (`usernameScore` en az 2: e-posta, telefon, kullanıcı, müşteri no...), değilse giriş formunda (`formHints().login`: formun adresi, adı ya da düğmesi). Destek formuna, sohbete ya da yoruma yazılıp gönderilen metin artık arka plana gitmez. Google, Microsoft, Amazon, Trendyol (e-posta kutusu ve ipucu) ve Apple (`account_name_text_field`: "account" sözcüğü) ilk adımları eşiği geçer. Test: `contentScript/capture.test.ts` (destek formu ve formsuz sohbet kutusu yakalanmaz; telefon kutusu ve giriş formundaki ipucusuz kutu yakalanır). Bozma denemeleri (4: eşiksiz, eşik 3, giriş formu sayılmadan, yakalamada eski kural) kırmızı; gerçek eklentiyle kaydetme testleri (`kaydet.test.ts`, 9; çok adımlı girişte ilk adımın kullanıcı adı dahil) geçti.

#### C9. Alan içi listedeki "Kilidi aç" düğmesinde tıklatma koruması yok
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/inline/panel.ts:125-135`; kaydetme önerisindeki aynı düğme korumalı (`src/inline/savePanel.ts:96`, `guarded`).
- **Senaryo:** sayfa listeyi geçirgen bir katmanla örtüp kullanıcıya bir dokunuşla Touch ID ya da Windows Hello penceresi açtırır. Bir şey sızmaz (hesap düğmeleri korumalı), ama kullanıcı beklemediği bir doğrulama penceresi görür; onaylarsa kasa açılır.
- **Öneri:** aynı `visibleFor` koruması.
- **Çözüm (2 Kasım 2026):** öneri uygulandı. "Kilidi aç" da hesap düğmeleri gibi liste tam görünür olmadan ve en az 400 ms görünür kalmadan çalışmaz (`panel.ts › renderLocked`, `visibleEnough`); örtülmüş listede "Liste tam görünmüyor; tekrar tıkla." yazar, düğme beklemeye geçmez, masaüstüne istek gitmez. Test: `inline/panel.test.ts` (görünmezken ve 399 ms'de istek yok, tam 400 ms'de kilit açılır) ve gerçek eklentiyle `tarayici/satirIci.test.ts` (sayfa listeyi saydam yapınca köprüye `kilit-ac` gitmez, görünür olunca açılır; düzeltmesiz kırmızıydı). Bozma denemeleri (3: korumasız, sınırda `>`, koruma istekten sonra) kırmızı; alan içi tarayıcı testlerinin hepsi (25) geçti.

#### C10. Açılır pencerede başka sitenin hesabı uyarısız dolduruluyor
- **Önem:** Düşük (kullanıcının kendi eylemi) · **Güven:** doğrulandı
- **Yer:** `src/ui/extension/ExtensionApp.tsx:416-427`.
- **Senaryo:** oltalama sayfasında alan içi liste boş kalır (alan adı tutmuyor); kullanıcı açılır pencerede "paypal" arayıp "Doldur"a basar, parola o sayfaya gider: alan adı eşleşmesinin koruması böylece aşılır.
- **Öneri:** hesap sitenin listesinde değilse `ConfirmDialog` ("<site> için kayıtlı değil") ya da yalnız kopyalama.
- **Çözüm (2 Kasım 2026):** onay seçildi (kopyalama zaten sormaz). Aramadan seçilen hesap masaüstünün o site için verdiği hesaplarda değilse "Doldur" ve "Kodu doldur" önce sorar: "Bu hesap <site> için kayıtlı değil" (site kayıt edilebilir alan adı: `paypal.com.giris-yap.xyz` sayfasında `giris-yap.xyz` yazar), "Bu sayfa o sitenin taklidi olabilir"; sayfa şifrelenmemişse o da eklenir. Karar saf işlevde (`src/ui/fillNotice.ts`); sitenin listesindeki hesap aramadan gelse de listedeki `unsecured` işaretiyle karar verir (önceden şifrelenmemiş sayfada her arama sonucu soruyordu, http ile kaydedilen hesap da). Sitenin hesapları gelmeden seçilen sonuçta onlar beklenir, alınamazsa her arama sonucu sorar. Onaylı doldurmada çok adımlı girişin parola adımı hatırlanmaz (şifrelenmemiş sayfadaki gibi). Test: `ui/fillNotice.test.ts` (5); bozma denemeleri (6) kırmızı. Açılır pencere sahte köprüyle başsız Chromium'da sürüldü: başka sitenin hesabı ve kodu soruyor, Vazgeç'te sayfaya bir şey gitmiyor, "Yine de doldur" yazıyor, sitenin kendi hesabı aramadan seçilse de sormadan doluyor.

#### C11. Özet için bütün hesap listesi simgeleriyle isteniyor
- **Önem:** Düşük · **Güven:** doğrulandı (kod); 1 MB sınırının aşılması olası, denenmedi
- **Yer:** `src/background/inline.ts:114-124` (sayı için `site-hesaplari`), `src/contentScript/inline.ts:183-191`, `src/app/extensionGateway.ts:159-168` (her hesaba 24 KB'a kadar simge; aynı sitenin simgesi her hesapta tekrar), `src/background/inline.ts:109-112` ve `src/contentScript/messages.ts:93-101` (sayfa kimliğini doğrulamak için `GET_TAB_INFO`; formda yazılı parolayı da taşıyor).
- **Sorun:** her boş giriş kutusuna ilk odakta `durum` ve simgeli `site-hesaplari`; listeden bir doldurma ~11 tam tarama ve 8 yerel istek (her biri uygulamaya ayrı soket bağlantısı, her birinde bütün kayıtlar `siteOf`'tan geçiyor). Bir sitede ~40 hesap varsa (24 KB'lık simgeyle; 5 KB'la ~200) cevap Chrome'un yerel mesaj sınırını (1 MB) aşar; köprü 17 MB'a kadar geçirdiği için (`apple/Sources/codeyzer-pass-host/main.swift:12`) Chrome bağlantıyı koparır, site "masaüstü kapalı" görünür.
- **Öneri:** yalnız sayıları dönen bir istek; listede simge site başına bir kez; özet kısa süre önbellekte; eklentinin kendi odaklamasında özet atlansın; sayfa kimliği için yalnız kimliği dönen hafif bir mesaj; köprü 1 MB'ı aşan cevabı açık bir hatayla geri çevirsin.
- **Çözüm (2 Kasım 2026):** önbellek dışında öneri uygulandı. Simge `site-hesaplari` cevabında yalnız ilk hesapta gelir (hesaplar aynı sitenin), eklenti onu diğerlerine dağıtır; `simgesiz: true` istenince hiç gelmez: alan içi listenin özeti, doldurmadan önceki denetim, çok adımlı giriş ve kaydetme önerisi simgeye bakmaz (aramada her sonuç kendi simgesiyle). Kilitli kasa her istekte `kilitli` koduyla cevap verir; özet tek istektir, `durum` sorulmaz; liste de tek istek, kilitliyse kilit açma düğmesinin yazısı için durum ancak o zaman sorulur. Sayfa kimliği yeni `GET_PAGE_ID`'yle alınır: form taranmaz, yazılı parola arka plana gitmez (kaydetme önerisi formun türü için `GET_TAB_INFO`'yu kullanmaya devam eder). Eklentinin kendi doldurması sırasında kutudan kutuya geçen odak özet istemez (`fill.ts › fillInProgress`: sayfanın odağı varken bu odakların olayları da gerçek sayılır, ayırt etmenin yolu bir sayaçtır; alan işaretlenmez, doldurma yazamazsa kullanıcının sonraki odağında liste yine bir kez açılır). Chrome köprüsü, köprü programından Chrome'a sığmayacak cevabın (1 MB; Mac'in köprü programının `/`'yi `\/` yapması ve isteğin kimliği payıyla; 17 MB'lık çerçeve sınırını aşan da) yerine `buyuk` kodlu hata verir (`extensionBridge.ts › replyFrame`); alan içi liste "Bu sitede listeye sığmayacak kadar çok hesap var. Hesabı araç çubuğundaki Codeyzer Pass simgesinden ara." der (arama 20 sonuçla sınırlı). Sonuç: listeden bir doldurma 8 yerel istekten 4'e indi (gerçek tarayıcıda sırasıyla: simgesiz özet, simgeli liste, doldurmanın simgesiz denetimi, parola; `durum` yok), sayfa kimliği için tarama yok. Özet önbelleği eklenmedi: özet artık tek ve hafif bir istek, önbellek kilit, eşleşme ve yeni kayıtta bayat durum gösterirdi. Mac otomatik doldurma uzantısı kilidi iletiden tanır ("Kasa kilitli."), ileti değişmedi. Testler: `extensionGateway.test.ts` (simge bir kez, simgesiz istek, kilitli kodu), `ChromeDesktopLinkService.test.ts` (simgenin dağıtılması), `contentScript/messages.test.ts` (`GET_PAGE_ID`), `contentScript/inline.test.ts` (doldururken odak: giriş, hane kutuları, tek kod kutusu; doldurma bitince yine sorulması), `background/inline.test.ts`, `secondStep.test.ts`, `capture.test.ts`, `inline/panel.test.ts`, `desktop/autofillBridge.test.ts` (sığmayan cevap: eğik çizgi, Türkçe harf, kimlik payı, 17 MB); gerçek tarayıcıda `satirIci.test.ts` masaüstüne giden istekleri sırasıyla sabitler. Bozma denemeleri (doldurma sayacı 6, köprü ve liste 6, tarayıcı testi 1) kırmızı.

#### C12. Kaydetme önerisi sayfanın kendi bildirdiği adı gösteriyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/background/capture.ts:187`, `:223` (kayıt adı `og:site_name`'den), `src/inline/savePanel.ts:100`, `:106`.
- **Senaryo:** `paypa1.com` `og:site_name="PayPal"` yazar; öneri "PayPal · kullanıcı" der, kayıt bu adla açılır. Parola yine paypa1.com'a bağlı kalır, sızıntı yok; ama öneri sahte sayfaya güven verir, kasa listesinde "PayPal" görünür.
- **Öneri:** başlıkta gerçek site (`siteOf(pending.url)`) gösterilsin; `og:site_name` yalnız önerilen kayıt adı olsun.
- **Çözüm (2 Kasım 2026):** öneri olduğu gibi uygulandı. Öneri arka plandan gerçek siteyi alır (`SaveOffer.site`: Chrome'un bildirdiği adresin kayıt edilebilir alan adı; alt çerçevede çerçevenin) ve önce onu gösterir: "paypa1.com · deniz". Sayfanın kendi bildirdiği ad yalnız yeni kaydın adıdır (`name`); siteden farklıysa altta "Kayıt adı: PayPal" yazar, ikisi yan yana görünür (aynıysa, büyük küçük harf ayrımı olmadan, yazılmaz). Güncellemede kaydın kasadaki adı, kilitliyken site gösterilir; önceden kilitli öneri de sayfanın adını gösteriyordu. Kayıt yine sahte sayfanın adresine bağlıdır, gerçek sitede önerilmez. Testler: `background/capture.test.ts` (sahte adlı sayfa: kilitli ve açık öneri, kaydın adı ve adresi), `inline/savePanel.test.ts` (satırların sırası, aynı ad, Türkçe büyük I'nın küçülmesi, HTML olarak yorumlanmaması); gerçek tarayıcıda `kaydet.test.ts` (`og:site_name`'i "PayPal" olan sayfa). Bozma denemeleri (8) kırmızı.

#### C13. Her postMessage içerik betiğinde de açılıyor
- **Önem:** Düşük · **Güven:** olası (ölçülmedi)
- **Yer:** `src/contentScript/frameLocator.ts:20-29` (her çerçevede kalıcı `message` dinleyicisi; `event.data` okununca mesaj içerik betiğinin dünyasında ayrıca çözülüyor).
- **Öneri:** dinleyici yalnız çerçeve konumu işareti beklenirken eklensin.
- **Çözüm (2 Kasım 2026):** öneri olduğu gibi uygulandı. `message` dinleyicisi ilk işaret beklenmeye başlayınca (`CERCEVE_BEKLE`) eklenir, bekleyen son işaret bulununca ya da süresi (1 sn) dolunca kalkar; beklenmeyen zamanda sayfanın mesajlarının verisi içerik betiğinin dünyasında hiç okunmaz. Arka plan alt çerçeveye selamı ancak üst çerçeve beklemeye geçtiğini söyledikten sonra gönderdirdiği için işaret kaçmaz. Modülün birim testi yoktu: `contentScript/frameLocator.test.ts` (verisi okununca sayılan mesajla: beklenmiyorken okunmaması, bulunan işaret ve yer, süre dolması, iki işaret, tanınmayan pencere). Bozma denemeleri (4) kırmızı; alt çerçeve senaryoları gerçek tarayıcıda (`satirIci.test.ts`) geçti.

#### C14. Kabuk öğesinin adı kapalı gölge kökünü sayfaya açabilir
- **Önem:** Düşük · **Güven:** olası (Chrome'da denenmedi)
- **Yer:** `src/contentScript/overlay.ts:26-32` (`<codeyzer-pass>`, özel öğe adı), `src/contentScript/inline.ts:109`.
- **Sorun:** sayfa `codeyzer-pass` adını önceden tanımlarsa standarda göre kapalı kök `ElementInternals.shadowRoot`'tan erişilebilir olabilir; sayfa simgeye tıklatabilir (simgenin tıklamasında `isTrusted` denetimi yok) ve sayfa kimliğini okuyabilir. Hesaplar yine o sitenin, etkisi küçük.
- **Öneri:** kabuk `div` olsun (ya da her belgede rastgele ad); simge tıklamasında `isTrusted` denetlensin.
- **Çözüm (2 Kasım 2026):** risk Chrome'da doğrulandı: `codeyzer-pass` adını önceden tanımlayan sayfanın sınıfı eklentinin kabuğunu kurdu, `attachInternals()`'tan kapalı köke ulaştı ve liste çerçevesinin adresinden sayfa kimliğini okudu (`inline.html#<sayfa kimliği>`). Öneri olduğu gibi uygulandı: kabuk sıradan bir `div` (özel öğenin adında tire olmalıdır; `createElement('div')` sayfanın tanımlarına bakmaz, öğe sayfanın sınıfıyla kurulamaz). Kabuğa eklentiyi ele veren bir işaret konmadı (eklentinin kurulu olduğunun anlaşılmasını kolaylaştırırdı), testler onu yerinden bulur: kök öğenin doğrudan altındaki div. Her belgede rastgele ad seçilmedi: div daha basit ve kesin. Simgenin tıklaması yalnız gerçek tıklamayla listeyi açıp kapatır (`isTrusted`; kök bir gün yine açılsa da sayfa simgeye tıklatamaz). Testler: gerçek tarayıcıda adı önceden tanımlayan sayfa (`satirIci.test.ts`: kök de liste adresi de sayfaya gelmez; düzeltmeden önce kırmızıydı) ve simgeye gerçek tıklamanın listeyi açıp kapatması; birim testinde sayfanın ürettiği tıklama ve kabuğun özel öğe olmaması (`inline.test.ts`). Bozma denemeleri (4) kırmızı; alan içi doldurma ve kaydetme önerisinin tarayıcı testleri geçti.

## 2. Şifreleme ve güvenlik

Genel: çekirdeğin tasarımı sağlam (Ek B). Bulguların çoğu çekirdeğin dışında: işletim sistemiyle sınırlar (Windows köprüsü, masaüstünde anahtarın korunması) ve hizmet aksatma.

#### G1. Windows: köprü yardımcısı bağlandığı pipe'ın sahibini denetlemiyor
- **Önem:** Orta · **Güven:** doğrulandı (kod; Windows'ta denenmedi)
- **Yer:** `desktop/windows/yardimci.cpp:124-145` (`ask_app`: `CreateFileW(pipe, GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr)`); pipe adı `desktop/src/extensionBridge.ts:35-42` (`\\.\pipe\codeyzer-pass-<veri klasörü yolunun özeti>`).
- **Sorun:** pipe adları makinede tek ad alanındadır ve bu ad tahmin edilebilir; uygulama çalışmıyorken aynı adla pipe'ı ilk açan sunucu olur. Yardımcı sunucunun kim olduğuna bakmıyor (`GetNamedPipeServerProcessId`, sahibin SID'i) ve `SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION` vermeden, varsayılan taklit düzeyiyle bağlanıyor. Cevap için bellek üst sınır denetiminden önce ayrılıyor (`:140-141`; sahte sunucu 4 GB isteyip yardımcıyı düşürebilir).
- **Senaryo:** aynı Windows'taki başka bir hesap ya da ele geçirilmiş bir hizmet (6.8'deki "aynı kullanıcının programı" ödününün dışında) pipe'ı önceden açar. Eklentinin istemci anahtarı, ziyaret edilen sitelerin adresleri (`site-hesaplari`) ve eklentiden kaydedilen parolalar (`kaydet`) ona gider, eklentiye uydurma hesaplar döner; uygulama açılınca kendi pipe'ını kuramaz, köprü sessizce bozulur. Saldırganın `SeImpersonatePrivilege`'i varsa (hizmet hesaplarında olağan) bağlanan kullanıcıyı taklit edip DPAPI'ye, dolayısıyla kasanın sırlarına ulaşabilir (G2; olası).
- **Öneri:** bağlandıktan sonra sunucu sürecinin kullanıcı SID'i geçerli kullanıcınınkiyle karşılaştırılsın, tutmazsa bağlantı kesilsin; `CreateFileW`'ye `SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION`; pipe adına kurulumda üretilen rastgele bir sır (başlatıcı `.cmd` zaten yalnız kullanıcıya açık `%APPDATA%`'da) ya da yalnız kullanıcının SID'ine izin veren güvenlik tanımlayıcısı; `replyLength` bellek ayrılmadan denetlensin.
- **Çözüm (kod 2 Kasım 2026, Windows'ta 19 Kasım 2026'da denendi):** yardımcı (`desktop/windows/yardimci.cpp` › `ask_app`) pipe'ı `SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION` ile açar (sunucu bağlananı taklit edemez), bağlanınca sunucu sürecinin kullanıcısını (`GetNamedPipeServerProcessId`, `TOKEN_USER`) kendi kullanıcısıyla karşılaştırır; tutmazsa ya da okunamazsa hiçbir şey göndermez, eklentiye "Masaüstü uygulamasının bağlantısı doğrulanamadı." der. Cevabın uzunluğu bellek ayrılmadan denetlenir (en çok 17 MB). Pipe adı ve güvenlik tanımlayıcısı değişmedi: aynı kullanıcının programı 6.8'deki ödünün içinde. Denendi (Windows 11, kurulu sürüm, yardımcı Chrome'un yerine PowerShell'den çağrılarak): gerçek uygulama (başka oturumdaki aynı kullanıcı) eşleşmemiş tarayıcıya kendi cevabını verdi ("eşleştirilmemiş", 38 ms); aynı kullanıcının sahte sunucusu isteği aldı, 4 GB'lık uzunluk başlığı gönderdi, yardımcı bellek ayırmadan "çalışmıyor" deyip düzgün kapandı (44 ms, çıkış kodu 0); başka bir hesabın (geçici yerel hesap, herkese açık güvenlik tanımlayıcısı) aynı adla açtığı sahte sunucuya yardımcı bağlandı ama tek bayt göndermedi, "doğrulanamadı" dedi (40 ms). Başka kimlikle başlatılan sunucu masaüstü istemeyen küçük bir programdı: SSH oturumundan başka kimlikle açılan PowerShell masaüstüne erişemeyip başlamıyor. Geçici hesap ve profili silindi.

#### G2. Windows ve Linux: kasanın anahtarı doğrulamaya bağlı değil
- **Önem:** Orta (bilinen: bölüm 13, "anahtarın doğrulamaya bağlanması") · **Güven:** doğrulandı
- **Yer:** `desktop/src/secrets.ts:95-115` (sır yalnız `safeStorage` ile şifreli; doğrulama önce, uygulamanın kodunda), `desktop/src/windows/windowsHello.ts`, `desktop/src/linux/polkit.ts`.
- **Sorun:** Windows Hello ve polkit onayı uygulamanın kendi kodunda bir kapı. `safeStorage`'ın anahtarı Windows'ta DPAPI ile kullanıcıya (uygulamaya değil), Linux'ta oturumun anahtarlığına bağlı. Aynı kullanıcı hesabında çalışan bir program, kasa kilitliyken, uygulama kapalıyken bile `.sir` dosyalarını sorusuz açar: cihaz kimliği ve yerel kasa anahtarıyla bütün kasa çözülür. macOS'ta aynı yol anahtar zinciri öğesinin erişim listesine takılır. 7.9'daki "doğrulama macOS'taki gibi uygulama katmanında" ifadesi Windows'u olduğundan güçlü gösteriyor; 6.8'deki ödünden de geniş (orada kasa açıkken eklenti anahtarı, burada kilitliyken bütün kasa).
- **Öneri:** Windows'ta sarma anahtarı Windows Hello'ya bağlansın (`KeyCredentialManager` anahtarıyla sabit bir meydan okumanın imzasından türetmek ya da Microsoft Passport KSP'de kullanıcı onayı isteyen NCrypt anahtarı). Linux'ta en azından belgede açıkça yazılsın; TPM2 ya da her okumada soran anahtarlık değerlendirilsin. 7.9'daki ifade düzeltilsin.
- **Çözüm (3 Kasım 2026, Windows):** önerinin ikinci yolu uygulandı. `KeyCredentialManager` seçilmedi: imzadan anahtar türetmek imzanın her seferinde aynı çıkmasına (dolgunun belirlenimci olmasına) dayanır; şifre çözen anahtar bunu varsaymaz, KeePassWinHello'nun yıllardır kullanılan yoludur. Kasa anahtarları artık bağlı sırdır (`desktop/src/boundSecret.ts`): değer rastgele 32 baytlık anahtarla AES-256-GCM'le şifrelenir (ek veri sırrın ve sistemdeki anahtarın adı), o 32 bayt Microsoft Passport anahtar sağlayıcısındaki (Windows Hello'nun TPM'deki kabı) bir RSA-2048 anahtarıyla sarılır, zarf yine DPAPI'nin içindedir. Anahtarı yardımcı oluşturur, açar ve siler (`yardimci.cpp`: `anahtar-olustur`, `anahtar-ac`, `anahtar-sil`). Anahtar her kullanımda doğrulama ister: belgelenmemiş `NgcCacheType` (KeePassWinHello'nun yolu; oluşturulduktan sonra okunur, tutmazsa anahtar silinir, kasa yazılmaz) ve açarken `PinCacheIsGestureRequired`. Adı her yazmada rastgeledir (`<SID>//CodeyzerPass/<32 onaltılık>/kasa`), 32 bayt komut satırına hiç yazılmaz. Kilit açılışında ayrı onay penceresi açılmaz, açmanın kendisi doğrulamadır. Ağ sırları bağlanmaz: kasa kilitliyken sorulmadan okunurlar, kasa anahtarı değildirler. Önceki sürümün kasası ilk kilit açılışında taşınır: önce eski kapı sorar, bağlı anahtar oluşturulurken Windows bir kez daha; olmazsa eski dosya kalır, kasa yine açılır. Windows 11'de denendi: oluşturma PIN'i sordu, açma her seferinde sordu; sarılı anahtarı sessiz açmaya çalışan ayrı bir program `NTE_SILENT_CONTEXT` ile reddedildi, soran programın açtırdığı Windows Hello penceresini kullanıcı iptal edince anahtar verilmedi; taşıma ilk açılışta iki soru, sonra tek soru. Bedeli: Windows Hello'nun PIN'i kaldırılınca (ya da anahtarları silen bir PIN sıfırlamasında) Windows anahtarı da siler, kasa o bilgisayarda açılamaz. Bunun için kilit ekranına çıkış yolu eklendi (bütün platformlarda): anahtar kaybolduysa (Windows'ta `NTE_NO_KEY`, Android'de geçersiz kılınan Keystore anahtarı, iPhone'da silinen öğe) kilit açma bunu doğrulama sormadan anlar (`SecretLostError`, `AppState.keysLost`), kart ne olduğunu söyler, "Bu cihazdaki kasayı sil" kimlik sormadan siler (`resetDevice`). Onay penceresi kasa açılmadan bilinenle konuşur (`VaultApp.lostVaultInfo`: diğer cihazlar ağ sırlarındaki eşlerden; henüz hiçbir yere gitmemiş değişiklikler kayıtların damgalarından ve giden kutusundan, kasa ekranındaki sayıyla aynı kural `reach.ts › onlyHere`; metin `lostKeysResetNotice`). Giden kutusundaki mektuplar eşlere mühürlü olduğu için kilitli posta onları anahtarsız da götürür. Windows 11'de uçtan uca: anahtar yardımcıyla silinince kilit açma Windows Hello sormadan 0,65 sn'de kartı gösterdi, silme onayı tek cihazlı kasanın metnini söyledi, kurulum ekranı geldi, dosyalar ve Windows Hello'daki anahtar kalmadı. Ekran görüntüsüyle de denetlendi (masaüstü ve telefon genişliği). Windows 10'da kurulum paketiyle: önceki sürümün kasası taşındı, eklentiden kilit açma bağlı anahtarla çalıştı; PIN "PIN'imi unuttum"la sıfırlanınca Windows Codeyzer Pass'in anahtarını da sildi, kilit ekranı kartı Windows Hello sormadan gösterdi, kasa oradan silindi. Testler (önce kırmızı): `desktop/boundSecret.test.ts`, `secrets.test.ts` ve `windowsHello.test.ts`'in G2 bölümleri, yalnız Windows'ta gerçek yardımcıyla `windowsHelloKeyHelper.test.ts`; çıkış yolu için `VaultApp.test.ts` (kayıp anahtar, boş depo, ret kayıp değil, kimliksiz silme, onayın bilgisi ve kilitli postadan sonra sıfırlanması), `reach.test.ts`, `ui/resetNotice.test.ts`, `services/nativeErrors.test.ts`. Bilinen sınırlar (7.9): aynı kullanıcının programı kendi metniyle Windows Hello penceresi açtırabilir; kasa açıkken bellek aynı kullanıcının süreçlerine açıktır; uygulama kullanıcının yazabildiği klasörde ve imzasız; kasa açıkken PIN kaldırılırsa yedek almak da kimliği soramaz. Linux açık kaldı: belgeye yazıldı (AGENTS.md 7.10, bölüm 13), bağlama ayrı iş. Çıkış yolu sonra bütün masaüstlerine genişletildi (3 Kasım 2026): safeStorage'ın anahtarı değişince (Mac'te giriş parolası sıfırlanıp yeni anahtar zinciri açıldı, Windows'ta hesabın parolası sıfırlandı, Linux'ta anahtarlık sıfırlandı ya da başka masaüstü) kasa da kayıp sayılır, önceden yalnız "Kasa açılamadı" çıkıyordu; ağ sırları da açılamadığı için onay penceresi diğer cihazları bilmediğini söyler (AGENTS.md 7.2, 3.16; `secrets.test.ts`, `VaultApp.test.ts`, `ui/resetNotice.test.ts`; gerçek Electron 44.10'da sahte anahtar zinciriyle denendi). Kalıntı (AGENTS.md 7.9): Windows'ta böyle silinen kasanın Windows Hello'daki anahtarı orada kalır (adı açılamayan dosyadaydı); hiçbir şey açmaz, kendiliğinden temizlenmez (aynı kapta diğer profillerin anahtarları da var), temizliği bölüm 13'te.

- **Çözüm (30 Kasım 2026, Linux; Ubuntu 26.04'te ve Fedora 44'te denendi, 7.10):** önerinin TPM yolu, TPM'e doğrudan değil `systemd-creds` ile. Kasa anahtarları Windows'taki gibi bağlı sırdır (`boundSecret.ts`); 32 baytlık anahtar sistemin anahtarına (`/var/lib/systemd/credential.secret`, yalnız root) ve TPM varsa TPM'e mühürlenir, PCR'a bağlanmaz. Mührü root olarak çalışan yardımcı açar (`desktop/linux/kasa-anahtari`, POSIX `sh`), onu pkexec yalnız kullanıcı polkit'in penceresinde doğrulayınca çalıştırır (`com.codeyzer.pass.anahtar-ac`, her seferinde `auth_self`); oluşturmak sormaz (`anahtar-olustur`: gizli bir şey açmaz). Mühürlenen metin kullanıcıyı ve adı taşır, çözülen metin bu biçimde değilse verilmez. Kayıp anahtar yalnız kesin işaretle: zarftaki sistemin anahtarının izi ve SRK'nin izi tutmazsa ya da TPM görünmezse, çözmeye çalışılmadan; başka çözülememe sebebiyle hata (kasayı silmeye götürmesin). Paket `systemd (>= 252)`'ye bağımlı; bağlamasız Linux kasası kurulmaz. Önceki sürümün kasası ilk açılışta taşınır (eski kapı bir kez sorar, mühürlemek sormaz). Bilinen sınırlar Windows'takiyle aynı (AGENTS.md 7.10): aynı kullanıcının programı yardımcıyı çağırıp polkit'in penceresini açtırabilir (metin kural dosyasındadır), açık kasanın belleği. Testler: `desktop/kasaAnahtari.test.ts` (yardımcının kendisi, sahte `systemd-creds` ve sistemin anahtarıyla; Mac'te sh ve dash ile), `desktop/polkitBinding.test.ts` (pkexec'in sahtesiyle uygulama tarafı), `desktop/polkit.test.ts` (kurulu mu). Deneme planı 7.10'da.
#### G3. Ele geçirilen cihazın geriye tarihli eklemelerine karşı arayüz önlemi yok
- **Önem:** Orta · **Güven:** doğrulandı
- **Yer:** `src/core/sync/DeviceRegistry.ts:47-49` (bilinen sınır: "arayüz addedBy() ile çıkarılan cihazın eklediklerini gösterip onların da çıkarılmasını önermelidir"), `:166-168` (`addedBy`). Arayüzde ve uygulama katmanında `addedBy` hiç kullanılmıyor.
- **Senaryo:** kasası açık telefon çalınır ya da ele geçirilir. Saldırgan, telefon listeden çıkarılmadan önce, ileride yapılacak çıkarmadan eski tarihli bir "cihaz ekle" işlemi imzalar (zaman damgası imzalayanın beyanı). Kullanıcı telefonu çıkarır; saldırganın eklediği cihaz güvenilir kalır, bundan sonraki bütün değişiklikler ona da mühürlenir.
- **Öneri:** cihaz çıkarılırken onun eklediği cihazlar (`addedBy`) gösterilip birlikte çıkarılması önerilsin; kalıcı çözüm belgedeki gibi işlemlerin nedensel bağlanması (hash zinciri).
- **Çözüm (2 Kasım 2026):** öneri biraz genişletilerek uygulandı. `addedBy` yerine `DeviceRegistry.dependentsOf`: bu cihazın listede yalnız çıkarılacak cihaz üzerinden tanıdığı cihazlar, yani o cihazın eklemeleri sayılmasa listeden düşecek olanlar. Liste dolaylı eklenenleri de kapsar (saldırganın cihazının eklediği ikinci cihaz); başka bir yoldan da eklenen cihaz gösterilmez. Her cihaz kendi bakışından görür. `DeviceView.dependents`'tan beslenen onay penceresi bu cihazları ad ve türleriyle listeler (`src/ui/removeDeviceNotice.ts`, `ConfirmDialog`'a içerik yuvası, `DevicesScreen`'de seçim satırları). Pencere bu cihazların listede kalıp yeni parolaları almaya devam edeceğini söyler ve tanınmayanların ya da birlikte kaybolanların seçilmesini ister. Varsayılan seçim yok: aynı kişinin tableti de telefon üzerinden katılmış olabilir. Düğme seçime göre "2 cihazı çıkar" der. Seçilenler tek değişiklikle çıkarılır (`VaultApp.removeDevice(id, together)` → `SyncEngine.removeDevices`; her eşe tek mektup), bu cihaz ve listede olmayan cihaz seçilse de sayılmaz. Ekran görüntüsüyle denetlendi (masaüstü ve telefon genişliği). Satırlar da A4'teki yazı tipi hatasından etkileniyor, A4'le düzelecek. Testler: `DeviceRegistry.test.ts` (dolaylı eklenenler, başka yoldan eklenen, her cihazın bakışı, bu cihaz ve çıkarılmış cihaz, ele geçirilen telefonun geriye tarihli eklediği cihaz), `SyncEngine.test.ts` (birlikte çıkarma tek değişiklik), `VaultApp.test.ts` (telefon üzerinden katılan cihaz telefonun kartında; birlikte çıkarılınca yeni kayıt almaz; bu cihazı seçme koruması kaldırılınca kırmızı), `ui/removeDeviceNotice.test.ts`. Açık kalan bilinen sınır: imza anahtarı elde kaldıkça çıkarılan cihaz, çıkarılma anından eski tarihli bir eklemeyi çıkarmayı henüz duymamış bir cihaza verebilir; pencere yalnız çıkarma anında bilineni gösterir. Kesin çözüm hâlâ hash zinciri (mimari bölüm 12; AGENTS.md 3.17).

#### G4. Mobil: kasa cihaz kilidi yokken kurulduysa sonradan kurulan kilit kasayı korumuyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** iOS `ios/App/Shared/VaultStore.swift:128-154` (cihaz parolası yoksa öğe erişim denetimsiz `WhenUnlockedThisDeviceOnly` yazılır; öğe yalnız yazılırken kurulur, cihaz anahtarları bir kez yazılır). Android `vault/VaultSecrets.kt:112-121` (`prepare`: doğrulamasız anahtarda `Ready`), `:187-203` (anahtar yalnız `seal`'de üretilir, JS bunu yalnız kurulumda çağırır), `vault/VaultUnlock.kt:31`.
- **Senaryo:** kasa kilit ekranı olmayan telefonda kurulur; kullanıcı sonra PIN ya da parola kurar. Kasa ve otomatik doldurma sorusuz açılmaya devam eder, arayüz yine parmak izi ya da yüz simgesini gösterir. Kilidi açık telefonu kısa süre eline geçiren kasayı da açar.
- **Öneri:** kilit açılışında cihaz artık güvenliyse ve öğe ya da anahtar doğrulamaya bağlı değilse sır, doğrulamaya bağlı yeni bir öğeyle (iOS: `saveSecret`) ya da anahtarla (Android: yeni RSA çifti ve `seal`) yeniden yazılsın.
- **Çözüm (2 Kasım 2026):** önerildiği gibi, ama öneri olduğu gibi uygulansaydı iki platformda da sır kaybolabilirdi. Taşıma bu yüzden her adımda yarıda kalmaya dayanıklı yapıldı; mantık saf sınıflarda, platforma ince uyarlayıcılarla bağlı. Kilit açma sonucu önce verilir, taşıma ondan sonra yapılır: kilit açılışı beklemez.
    - iOS (`CodeyzerKasa/SirKorumasi.swift` › `SecretProtection`, `VaultStore.protectIfNeeded`, `KeychainPlugin.get`): Anahtar Zinciri erişim denetimini yerinde güvenle değiştirmez (Apple geliştirici forumları: [720592](https://developer.apple.com/forums/thread/720592), [97338](https://developer.apple.com/forums/thread/97338)), öğe silinip yeniden eklenir. `saveSecret`'in sil-ve-ekle'si arada ölen süreçte kasa anahtarlarını kaybettirirdi. Önce korumalı kopya (`<ad>.korumali`) yazılır, asıl öğe ondan sonra silinip doğrulamaya bağlı olarak eklenir, sonra kopya silinir. Okuma asıl öğe yoksa kopyaya bakar ve asıl öğeyi yerine koyar (otomatik doldurma uzantısı da). Asıl öğe varken eski bir kopya okunmaz. Kasa silinirken ve yeniden yazılırken kopya da silinir. Öğenin korumasız sayılması için erişim sınıfı tam olarak `WhenUnlockedThisDeviceOnly` olmalıdır (parolasız cihazda yazılan); ağ sırları dahil başka her sınıfa dokunulmaz.
    - Android (`vault/VaultKeys.kt`, `VaultSecrets.afterUnlock`, `VaultUnlock`): `seal` anahtarı aynı adda silip yeniden üretiyordu; arada ölen süreç dosyadaki sırrı açılmaz bırakırdı. Artık her mühürde anahtar öbür adda (`codeyzer.kasa`, `codeyzer.kasa.2`) yeni üretilir, dosya anahtarın adını taşır (`a`; önceki sürümün dosyasında yoktur, ilk ad sayılır; biçimin sürümü değişmedi), eski anahtar dosya yazıldıktan sonra silinir. Yarım kalan mühürlemenin eski anahtarı sonraki açılışta silinir. Açılandan beri silinen ya da yeniden yazılan sırra dokunulmaz (kasayı silme taşımayla yarışırsa sır geri gelmez). Uygulamanın kilit açması ve otomatik doldurma aynı yoldan geçer.
    - Testler: `SirKorumasiTests` ve `VaultKeysTest` bellekteki Anahtar Zinciri ve Keystore'la her yazmayı üç türlü keser: işlem hata verir, süreç işlemden önce ölür, süreç işlemden sonra ölür. Art arda iki kez yarıda kalan açılışlar da denendi. Her durumda sır açılır ve sonraki açılış işi bitirir. Bilerek bozulan sıralamaların hepsi (kopyasız ya da eski anahtarı önce silen taşıma, başarısız eklemede kopyayı silmek, eski kopyayı silmemek, aynı adda yeniden üretmek, "arada değişti mi" denetimini kaldırmak, yarım kalan anahtarı temizlememek) testleri kırmızıya düşürdü. iOS uygulaması ve uzantısı simülatör için, Android debug paketi derlendi.
    - Telefonda denenecek (simülatörde cihaz parolası yok, öğe hiç korumaya alınmaz): parolasız kurulan kasada parola kurup kilit açınca iPhone'da öğenin Face ID istemesi, Android'de BiometricPrompt'un çıkması; uzantının ve otomatik doldurmanın sonrasında da açması.

#### G5. Mac otomatik doldurma soketi: imza denetimi bağlantı başında bir kez
- **Önem:** Düşük · **Güven:** olası (çekirdeğin `LOCAL_PEERTOKEN`'ı hangi sürece göre verdiğine bağlı)
- **Yer:** `desktop/mac/oneriler/oneriler.mm:137-149` (`VerifyPeer`), `:297-306` (belirteç bağlantı kabul edilince bir kez alınır), `desktop/src/mac/autofillBridge.ts`.
- **Sorun:** soket tanımlayıcısı süreçler arasında devredilebilir (miras, `exec`); belirtecin gösterdiği süreç isteği yazan süreç olmayabilir. İmzası uymayan bir program denetimi imzalı uzantıya yaptırıp `hesaplar`, `kimlik-bilgisi`, `dogrulama-kodu` isteyebilir. Saldırgan aynı kullanıcıda çalışan ve ortak grup klasörüne erişen bir program olmalı; aynı program 6.8 gereği Chrome eklentisinin anahtarıyla zaten çok şeye ulaşır, artan risk küçük. Yine de 7.8 "uymayan bağlantının isteği okunmaz" diyerek daha güçlü bir güvence veriyor.
- **Öneri:** uzantı ile uygulama arasında XPC (`NSXPCConnection.setCodeSigningRequirement`, macOS 13+: her mesaj ayrı denetlenir) ya da her istekte paylaşılan anahtar zinciri grubundaki bir sırla imzalı meydan okuma. En azından denetim her istekte yinelensin.
- **Çözüm (19 Kasım 2026, en az öneri):** her bağlantı zaten tek istek taşıyor; imza denetimi artık bağlantı kabul edilince, istek okunduktan sonra ve cevap yazılmadan önce yapılır (`desktop/src/mac/autofillBridge.ts` › `stillTrusted`). Yerel modül her çağrıda belirteci soketten yeniden okur; belirteç bağlanma anındaki süreçtir. Bu Mac'te gerçek yerel modülle denendi (`codeyzer-oneriler.node`, düz Node'da): bağlanan Apple imzalı süreç öldürülünce ikinci denetim düştü; bağlantıyı açık tutarak gereksinimi karşılamayan bir programa (ad-hoc imzalı Node) `exec` edince düştü, gereksinimi karşılayan bir programa (`/bin/sleep`, "anchor apple") `exec` edince geçti (denetim süreçteki şimdiki programa bakar). Böylece bağlantıyı devredip kapanan ya da başka programa dönüşen süreç cevap alamaz; kalan yol, imzalı uzantının yaşarken bağlantısını kendisinin devretmesi (uzantıda kod çalıştırmayı gerektirir). XPC ya da imzalı meydan okuma yapılmadı: imzalı uzantının ve yerel modülün yeniden yazılmasını ve anahtar zinciri paylaşımını ister, artan güvence küçük. Test: `desktop/autofillBridge.test.ts` (istek okununca ya da cevaptan önce denetim düşerse kasaya sorulmaz ya da cevap gitmez; üç denetim aynı bağlantının dosya numarasıyla).

#### G6. Eşitleme özeti tekrar oynatılabiliyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/core/sync/SyncEngine.ts:330-345` (özet oturum denetimine girmeden cevaplanır; `sentAt` doğrudan eşin saat farkına yazılır), `:491-520` (`respondToSummary`), `:465-479` (en çok 32 bekleyen oturum, en eskisi düşer).
- **Senaryo:** aynı ağdaki biri bir özet zarfını yakalayıp tekrar tekrar gönderir. Cihaz her seferinde mesaj sınırı kadar (500) kaydı çözüp gerçek eşe mühürler (veri sızmaz: cevap gerçek eşe mühürlü), yeni bir cevaplayan oturumu açar ve gerçek turların oturumlarını düşürür; Cihazlar ekranında eşin saat farkı eski `sentAt`'e göre yanlış görünür.
- **Öneri:** özet zarflarının `epk`'sı oturum süresince saklanıp tekrarı reddedilsin, `sentAt` için tazelik penceresi olsun (ör. ±10 dk); saat farkı yalnız oturuma bağlı mesajlardan alınsın.
- **Çözüm (19 Kasım 2026):** önerinin üçü de uygulandı, tazelik penceresi alıcının saatine göre değil gönderenin kendi saatiyle (`SyncEngine.admitSummary`): o eşin en yeni özetinden 10 dakika önce gönderilmiş özet ve penceredeki bir özetin oturum değerini taşıyan özet reddedilir. Alıcının saatine göre ±10 dk, saati yanlış cihazın bütün turlarını durdururdu; iki cihazın saati hiç karşılaştırılmaz.
    - Eş başına en çok 256 özet hatırlanır. Aşılınca en eskisi unutulur, eşik onun hemen ardına konur: tam onun anına konsaydı unutulan özet eşiği geçer, yeniden kabul edilir, yine unutulurdu (sonsuz tekrar; tasarlarken bulundu).
    - Ret `epk`'ya değil özetin oturum değerine bakar: zarfı açmadan reddetmek bir şey kazandırmaz. Açmanın bedelini her zarf öder; asıl iş, 500 kaydın çözülüp mühürlenmesi ve yeni oturum, artık yapılmaz.
    - Saat farkı yalnız oturuma bağlı mesajdan (delta) ölçülür (`noteSessionMessage`).
    - Saati 10 dakikadan fazla geri alınan eşin başlattığı etkileşimli turlar reddedilir. Mektuplar yine gider: posta alışverişi (kısa özet, bırak ve getir) bu pencereden geçmez; tur yalnız kaybolan mektubu ve onarılacak kaydı kapatır, posta alışverişi yapılabildiyse turun hatası eşi düşürmez (`SyncCoordinator.syncWith`). Bu cihazın başlattığı tur iki yöne de veri taşır ve eşin bugünkü saatini öğretir: ret orada biter.
    - Kalan: pencere bellektedir, yeniden başlatılan cihaz yakalanmış bir özeti bir kez daha cevaplayabilir (cevap gerçek eşe mühürlü, oturumu bilinmez).
    - Test: `SyncEngine.test.ts` › Turu açan özetin tekrarı (beş durum; hepsi eski motorla düştü, sınır testi unutmayan eşikle de düştü); yakalanan mesaj testi artık özetin reddini de bekler.

#### G7. Site simgesi istekleri
- **Önem:** Düşük · **Güven:** doğrulandı (kod)
- **Yer:** `src/services/siteIcon/SiteIconService.ts:60` (`isPublicHttpUrl` yalnız adın biçimine bakar), `src/services/siteIcon/siteIconServiceFactory.ts:36-47` (iOS ve Android'de `CapacitorHttp.get`; yönlendirmeleri yerel katman izler, son adres istekten sonra denetlenir), `desktop/src/siteIcons.ts`.
- **Sorun:** adın çözüldüğü adres denetlenmiyor (özel IP'ye çözülen herkese açık ad, DNS yeniden bağlama), port sınırı yok; mobilde yerel adrese yönlenen istek gönderildikten sonra fark ediliyor. 3.11'deki "yönlendirmeden sonraki adres de denetlenir" güvencesi mobilde istekten sonra işliyor.
- **Senaryo:** kötü niyetli bir sitenin kaydı (eklentinin kaydetme önerisiyle kolayca eklenir) kök sayfasında özel IP'ye çözülen bir alt alanın simgesini gösterir; her cihaz kendi yerel ağındaki o adrese çerezsiz bir GET gönderir. Cevap sayfaya dönmez (kör istek), ama GET ile durum değiştiren eski yönlendirici arayüzlerine dokunabilir.
- **Öneri:** masaüstünde çözülen adresi denetleyen özel `lookup`; 80 ve 443 dışındaki portlar reddedilsin; mobilde `disableRedirects: true` ve yönlendirmeler elle, her adımda denetlenerek izlensin.
- **Çözüm (19 Kasım 2026):** önerinin üçü de uygulandı, masaüstündeki adres denetimi `lookup` yerine bir kapıyla.
    - Port: `isPublicHttpUrl` yalnız varsayılan portu (80, 443) kabul eder; bütün platformlarda, ilk adreste ve her yönlendirmede.
    - Telefon: istekler `disableRedirects: true` ile gider (`NATIVE_REQUEST_OPTIONS`), yönlendirmeler `followRedirects`'te elle izlenir: her adımın hedefi istek gitmeden önce denetlenir, en çok beş adım ve toplam 8 sn.
    - Masaüstü: Electron'un `net`'inde adı Chromium çözer; isteğin gittiği adres ancak istekten sonra öğrenilir (`webRequest`'in `ip` alanı), bu kör isteği önlemez. Önerideki `lookup` Node'un HTTP'sine geçmeyi gerektirirdi, bu da simgeleri kaybettirirdi: 40 popüler sitenin kök sayfasını Node 28'ine, Chromium 36'sına alabildi (Trendyol, Hepsiburada, n11, LinkedIn, Facebook, Canva, Epic Games ve THY yalnız Chromium'a verdi; Chrome kimliğiyle Node'un TLS'i bot koruması gibi görünüyor).
    - Seçilen: simge oturumunun bütün bağlantıları kapıdan (`desktop/src/siteIconGate.ts`), ana süreçte yalnız 127.0.0.1'de dinleyen küçük bir HTTP vekil sunucusu. Chromium adı çözmez; kapı çözer, herkese açık olmayan adresleri atar (IANA'nın özel amaçlı aralıkları, IPv6 ve NAT64 içindeki IPv4 dahil) ve bağlantıyı yalnız denetlediği adrese kurar. Denetim ile bağlantı aynı çözümü kullandığı için DNS yeniden bağlamaya da kapalı. TLS ve HTTP Chromium'da kalır.
    - Yazarken bulundu: Node'un `BlockList`'i IPv4 adresini IPv6 kurallarıyla karşılaştırırken `::ffff:` eşlemeli biçime çeviriyor. Listeye konan `::ffff:0:0/96` (IPv4 eşlemeli) bütün IPv4 adreslerini engelledi: ilk gerçek denemede 40 siteden 3'ü alındı. Eşlemeli adresleri IPv4 kuralları zaten denetliyor, o aralık çıkarıldı; test herkese açık adreslerin geçtiğini de dener.
    - Gerçek deneme (bu Mac, Electron'un Chromium'u 152): kapıyla 40 sitenin 37'si alındı, kapısız eski kodla da 37 (aynı siteler). Herkese açık ama 127.0.0.1'e çözülen adlarla (`127.0.0.1.nip.io`, `localtest.me`; 127.0.0.1:8099'da istekleri kaydeden sunucu, yerel ağdaki bir cihazın yerine): eski kodla üç istek sunucuya ulaştı ve cevap aldı (biri `/router/ayar?dns=1.2.3.4`), yeni kodla hiçbiri.
    - Kalan: telefonda adın çözüldüğü adres denetlenmez (yerel HTTP bağlanacağı adresi kendisi seçer): adı yerel ağa çözülen sitenin 80 ve 443'üne kör istek hâlâ gidebilir.
    - Ayrıca bulunan ve çözülen (G7'nin dışında, önceden vardı): telefonda yerel HTTP sitenin çerezini saklıyor ve sonraki isteklerde gönderiyordu; 3.11'deki "çerez gönderilmez" yalnız masaüstünde doğruydu. Site, simgesini isteyen telefonu sonraki isteklerde tanıyabilirdi. Bir iPhone'da uygulamanın kabındaki çerez dosyasında 74 siteden 153 çerez vardı (yalnız sayıldı).
        - iOS: Capacitor cevabın çerezini `HTTPCookieStorage.shared`'a yazar, ayrıca WebView'in deposuna kopyalar; varsayılan `URLSession` paylaşılan depodan gönderir. JS'ten her istekten önce silmek (`CapacitorCookies.clearCookies`) yarışa açık: silme WebView deposuna sonradan ulaşır, Capacitor'ın gözlemcisi arada çerezi geri yazar. Çözüm `AppDelegate.refuseCookies`: paylaşılan depo hiçbir çerezi kabul etmez (`.never`), açılışta o depo ve WebView'in deposu boşaltılır. Bu Mac'te ölçüldü (Capacitor'ın yolunu taklit eden Swift: varsayılan ayarlı `URLSession`, ayrı bir çerez deposu): varsayılan kuralla iki çerez saklandı ve gönderildi; `.never` cevabın çerezini ve Capacitor'ın `setCookies` ile yazdığını engelledi, tek tek `setCookie` ile yazılanı (gözlemcinin yolu) engellemedi. WebView'in deposu bu yüzden de boşaltılır.
        - Android: `CapacitorCookies` köprüyü kurarken her çerezi kabul eden bir `CookieHandler` kurar; yöneticisi kuralı da tanımaz (her `Set-Cookie`'yi WebView'in deposuna yazar). Çözüm `MainActivity.refuseCookies`: köprü kurulduktan sonra `CookieHandler.setDefault(null)`, önceki sürümün sakladıkları silinir. Capacitor'ın HTTP'si çereze yalnız bu yoldan dokunuyor.
        - Uygulamanın kendisi çerez kullanmaz (Drive ve Google girişi belirteçle). Cihazda denendi (19 Kasım 2026): yeni sürüm iPhone'a kurulup açıldıktan sonra uygulamanın çerez dosyası (`Library/Cookies/Cookies.binarycookies`, uygulamanın kabından sayıldı) 74 siteden 153 çerezden 0'a indi; dosya uygulama arka plana geçince yazıldı. Tablette denenmedi (sürüm paketinde dosya okunamıyor).
    - Test: `desktop/siteIconGate.test.ts` (adres tablosu, çözücünün süzmesi; tünel ve http iletimi: izinli ad, reddedilen hedefler, yerel ağa çözülen ad), `app/siteIcons.test.ts` (port; telefonun yönlendirmeleri: izlenen, reddedilen, beş adım, süre; yerel HTTP'nin yönlendirmeyi izlememesi).

#### G8. Aynı ağdan hizmet aksatma
- **Önem:** Düşük · **Güven:** Android çerçevesi ve masaüstü bağlantı sınırı doğrulandı, diğerleri rapor
- Android `net/PeerNetwork.kt:347-354`: `readFrame` uzunluğu okur okumaz 17 MB'a kadar dizi ayırıyor; 16 bağlantıda ~270 MB; `OutOfMemoryError` `catch (Exception)`'a takılmaz, uygulama düşebilir (olası, cihazın belleğine bağlı).
- Kimlik doğrulamadan önce bağlantı yuvaları uzun tutulabiliyor (Android `PeerNetwork.kt:162-179`, Swift `CodeyzerAg/PeerNetwork.swift`, masaüstü `desktop/src/network.ts:12`, `:76`: 16 yuva): boşta bekleyen 16 bağlantı gelen eşitlemeyi engeller.
- Swift `PeerNetwork.swift` › `readBody`: tampon her parçada kopyalanıyor, büyük çerçevede karesel.
- `desktop/src/mdns.ts`: PTR'den öğrenilen örnek sayısı sınırsız, her pakette hepsi dolaşılıyor.
- JS `src/core/post.ts`: 16 milyon karakterlik çerçeve, kimlik doğrulanmadan önce her eşin anahtarıyla deneniyor.
- **Öneri:** parça parça okuma ve ilk çerçeveye 10–15 sn süre; IP başına bağlantı sınırı; Android'de `Throwable` yakalansın; Swift'te tampon kapanışın dışında biriksin; mDNS örneklerine üst sınır, sorgulara hız sınırı; posta çerçevesinde doğrulamadan önce denenen boyut küçültülsün.
- **Çözüm (19 Kasım 2026):** önerinin hepsi uygulandı.
    - İlk çerçeve süresi ve adres başına yuva: bağlanan isteğini 15 sn içinde göndermeli, tek bir adres en çok 4 yuva tutar (toplam 16). Masaüstünde `desktop/src/envelopeServer.ts` (`IncomingSlots`; sunucu `network.ts`'ten ayrıldı, testte gerçek soketle denenir), Android'de `net/IncomingSlots.kt`, Swift'te `CodeyzerAg/IncomingSlots.swift`. Masaüstünde boşta süresi her baytta yeniden başladığı için damla damla bayt gönderen biri yuvayı süresiz tutabiliyordu. İstek geldikten sonra cevap yine 3 dk beklenebilir (eşleştirme onayı).
    - Android: gövde parça parça okunur (`net/FrameReader.kt`): bellek, karşı tarafın gerçekten gönderdiği kadar büyür. Bağlantı işleyicisi `Throwable`'ı yakalar.
    - Swift: gövde parçaları tek tampona eklenir (`readBody`): kapanış eski değeri tuttuğu için her eklemede tampon kopyalanıyordu.
    - mDNS (Windows, Linux): bir arayüzden en çok 256 ilan öğrenilir; dolunca yeni ilan, eskiler 150 sn görülmeyip düşene kadar alınmaz, öğrenilmiş ilan güncellenmeye devam eder. Eksik kayıt soruları arayüz başına saniyede en çok 10 paket. İlanlar zaten görülmeyince düşüyordu, TTL'e ayrıca sınır gerekmedi.
    - Posta isteği: çerçeve bir kez çözülür; her anahtarla yalnız ilk blok (16 bayt) etiketi denetlenmeden açılır (AES-GCM'nin şifrelemesi AES-CTR'dir; `aesGcmPeekFirstBlock`), düz metin JSON nesnesi gibi (`{"`) başlamıyorsa o anahtar tam denenmez. Biçim değişmedi: önceki sürümün, Swift'in ve Kotlin'in istekleri aynı yoldan açılır. Yanlış anahtar 65536'da bir geçer, etiket yine reddeder.
    - Testler: `core/post.test.ts` (50 eş ve 4 MB'lık çöp çerçeve: tam çözme yok, eski kodla 50), `desktop/envelopeServer.test.ts` (yuvalar, boşta ve damla damla bağlantı, cevabın ilk çerçeve süresinden uzun sürebilmesi), `desktop/mdns.test.ts` (300 sahte ilandan 256'sı, eksik kayıtlı 100 ilana en çok 10 soru; eski kodla 300 ve 100), Android `FrameReaderTest` ve `IncomingSlotsTest`, Swift `PeerNetworkTests` (yuvalar; gerçek dinleyicide beşinci bağlantı, ilk çerçeve süresi, 8 MB'lık çerçeve).
    - Kalan: çok adresten gelen sel (IPv6'da tek cihaz çok adres alabilir) ve ağın kendisini tıkamak bu katmanda önlenemez.

#### G9. Diske erişen saldırgan
- **Önem:** Düşük · **Güven:** doğrulandı
- `src/core/crypto/LocalCipher.ts`: her kaydın AAD'si kendi kimliğine, HLC'sine ve silme işaretine bağlı, kasanın bütününe değil. Cihazın diskine yazabilen biri tek bir kaydı eski şifreli haline döndürebilir ya da silebilir; fark edilmez, bir sonraki eşitleme düzeltir (eski HLC kaybeder).
- Posta anahtarları doğrulamasız depoda (`codeyzer.ag-sirlari`, 3.8): sızarsa sahte `getir` özetiyle eşin giden kutusu budanır, "ulaştı" göstergesi yanlış olur (mektuplar mühürlü kalır).
- **Öneri:** şimdilik ödün olarak belgeye yazılması yeter; istenirse kayıt dizininin bütününe kasa anahtarıyla bir MAC eklenir.
- **Karar (19 Kasım 2026):** ödün olarak kabul edildi, kayıt dizinine MAC eklenmedi; tehdit tablosuna yazıldı (mimari bölüm 9).
    - Kaydın zaman damgası (HLC) silme işaretiyle birlikte şifreli içeriğe bağlıdır (`LocalCipher.recordAad`): saldırgan zaman damgasını değiştiremez, yalnız gerçekten eski bir kopyayı koyabilir. Eski kopya eşitlemede kaybeder (son yazan kazanır), başka cihazın yeni sürümü geri gelir; silinen kayıt yeniden gelir, geri alınan silme yeniden silinir. Eski sürüm başka cihazlara yayılmaz.
    - Kalan: onarım etkileşimli turdadır, tur da iki cihaz aynı ağdayken ve kasaları açıkken olur. Tek cihazlı kasada ya da yalnız buluttan eşitlenen cihazlarda kayıt yeniden değişene ya da cihazlar aynı ağda karşılaşana kadar eski kalır.
    - MAC neden eklenmedi: yalnız tek kaydın geri alınmasını önlerdi, deponun bütününün (MAC dahil) eski bir kopyaya döndürülmesini önlemezdi; onun için sistemin güvenli deposunda bir sayaç gerekirdi. Diske yazabilen program daha kötüsünü de yapabilir (kasa açıkken belleği okumak), kazanç küçük.
    - Posta anahtarı sızarsa sahte kısa özetle bir eşin giden kutusu budanır, "ulaştı" yanlış görünür; mektuplar mühürlü kalır, fark tam eşitlemede kapanır.
    - Cihaz listesi dosyası da bütünlük korumasız (ikinci inceleme, 27 Kasım 2026; 29 Kasım'da metne ve tehdit tablosuna eklendi). İşlemleri tek tek imzalı (`RegistryOp`; `DeviceRegistry` imzayı ve işlem kimliğini denetler): saldırgan cihaz uyduramaz. Ama bir işlemi, ör. bir cihazın çıkarılmasını, dosyadan silebilir ya da listeyi eski haline döndürebilir. İşlem eşitlemede başka cihazdan yeniden gelir; aynı ödün.

#### G10. Sertleştirme
- **Güven:** mobil CSP doğrulandı, diğerleri rapor
- Mobil web görünümünde CSP yok: `index.html`'de meta yok, masaüstü başlıkla veriyor (`desktop/src/main.ts:253`). Capacitor derlemelerine `default-src 'self'` tabanlı bir CSP meta'sı: arayüzdeki bir açık bütün yerel eklentilere ulaşmasın.
- iPhone `ios/App/App/Plugins/KeychainPlugin.swift`: doğrulamalı `get` herhangi bir adı okuyor; Google'ın uzun süreli belirteci (`google-drive`, erişim denetimsiz öğe) web görünümünden sorusuz okunup üstüne yazılabiliyor. Eklenti bilinen adlarla (`codeyzer.*`) sınırlansın.
- `desktop/src/googleDrive.ts:43`: belirteç dosyası için yalnız `isEncryptionAvailable()`'a bakılıyor; Linux'ta `basic_text`'te sabit anahtarla şifreli kalır. `secrets.ts`'teki `basic_text` reddi burada da uygulansın.
- `desktop/src/googleDrive.ts:119-130`: yerel yönlendirme sunucusunda `state`'i tutmayan istek girişi bitiriyor; yok sayılıp süre dolana kadar beklensin (yerel bir program girişi bozamasın).
- Ağ yardımcısı (`Codeyzer Pass Sync.app`): aynı kullanıcının herhangi bir programı onu başlatıp iCloud kutularını listeleyebilir, mektup silebilir (mektuplar mühürlü). Yardımcı kendisini başlatan sürecin imzasını denetleyebilir.
- `desktop/src/extensionBridge.ts:41`, `:73-79`: veri klasörünün yolu uzunsa soket `os.tmpdir()`'e düşüyor ve izin `listen`'den sonra veriliyor (Linux'ta `/tmp` paylaşımlı). Soket 0700 izinli bir klasörde açılsın.
- Android `AndroidManifest.xml:63-71` ve `res/xml/file_paths.xml`: kullanılmayan FileProvider bütün harici depoyu ve önbelleği kapsıyor (dışa kapalı, ama gereksiz); kaldırılsın ya da daraltılsın.
- Android 12+ hedefinde `allowBackup="false"` cihazdan cihaza aktarımı kapatmıyor (olası); kasa `noBackupFilesDir`'de, yine de `dataExtractionRules` ile her şey dışlansın.
- **Çözüm (19 Kasım 2026):** sekiz maddenin hepsi.
    - Mobil CSP: masaüstüyle aynı politika (`src/services/contentSecurity.ts`), açılışta uygulamanın ilk satırında `<head>`'e eklenir, yalnız iOS ve Android'de. `index.html`'e konmadı: Capacitor eski Android web görünümünde köprüsünü sayfaya satır içi betik olarak ekler, sabit politika köprüyü durdururdu; masaüstünü ve eklentinin açılır penceresini de etkilerdi. Sonradan eklenen politikanın uygulandığı denendi: Chromium'da (http://localhost) ve WebKit'te (`WKWebView`, `capacitor://localhost` şeması) satır içi betik, `eval` ve başka kökenden betik engellendi; dinamik `import`, `data:` görsel ve satır içi stil çalıştı.
    - iPhone anahtar zinciri eklentisi yalnız `codeyzer.<ad>`'lara ulaşır (`CodeyzerKasa.UygulamaSirlari`): Google'ın belirteci (`google-drive`, `google-drive.erisim`) web görünümünden okunamaz, yazılamaz, silinemez.
    - Linux'ta Drive belirteci: `secrets.ts`'in denetimi ortak modüle alındı (`desktop/src/safeStore.ts`); anahtarlık yoksa belirteç ne yazılır ne okunur, Drive bağlanmaz.
    - Google girişinin yerel sunucusu `state`'i tutmayan isteği yok sayar (400), asıl yönlendirme beklenir.
    - Mac ağ yardımcısı üst sürecin imzasını denetler (takımımız ve `com.codeyzer.pass`), tutmazsa çıkar (78). Sıkı denetim varsayılan; geliştirme derlemesi `build.mjs --gelistirme` ile gevşek (geliştirme Electron'unun takım imzası yok). Bu Mac'te denendi: sıkı yardımcı kabuktan ve imzasız başlatıcıdan reddetti, takımımızın imzası ve uygulamanın kimliğini taşıyan başlatıcıdan çalıştı ve girdisi kapanınca bitti; geliştirme yardımcısı imzasız başlatıcıdan çalıştı; kurulu uygulama gereksinimi karşılıyor (`codesign -R`).
    - Eklenti soketi: yol uzunsa `$XDG_RUNTIME_DIR` ya da geçici klasörde 0700 izinli kendi klasörümüz; sahibi ve izni dinlemeden önce denetlenir, başkasına açık klasörde soket açılmaz.
    - Android: FileProvider kaldırıldı (Capacitor onu yalnız `capture`'lı dosya girdisinde kullanır, uygulamanınki taşımaz); `dataExtractionRules` her alanı bulut yedeğinden ve cihazdan cihaza aktarımdan dışlar. Birleşik manifest ve lint denetimi geçti.
    - Testler: `services/contentSecurity.test.ts`, `desktop/googleDrive.test.ts` (yabancı `state`, Linux'ta anahtarlıksız depo; ikisi de eski kodla düştü), `desktop/autofillBridge.test.ts` (soketin klasörü; eski kodla düştü), Swift `UygulamaSirlariTests`.
    - Cihazda denendi (19 Kasım 2026): iOS 27 simülatöründe ve tablette (Redmi Pad 2) arayüz politikayla eksiksiz açıldı (parçalar, yazı tipleri, stiller, `data:` site simgeleri; tablette aynı ağdaki Mac ve Windows görünüyordu), iPhone'a kuruldu ve açık kaldı. Mac'te paketlenmiş uygulama: paketteki yardımcı kabuktan başlatılınca reddetti (78), uygulamanın çocuğu olarak çalıştı ve açık kaldı (yeniden başlama yok), Mac aynı ağda Bonjour ilanını verdi.

## 3. Eşitleme

Genel: değişiklik doğru ve hızlı yayılıyor; sorun gereksiz iş. Hiçbir şey değişmezken de cihazlar sürekli konuşuyor, bütün kasanın özetini taşıyor ve bütün kasayı yeniden çözüyor; değişiklik olunca mektup sayısı cihaz sayısının karesiyle büyüyor. Rakamlar Ek A'da.

#### E1. İlan her eşitlemeden sonra rastgele değişip yeniden yayınlanıyor
- **Önem:** Yüksek · **Güven:** doğrulandı; Android'deki döngü olası (cihazda denenmeli)
- **Yer:** `src/core/discovery.ts:76-90` (`advertisement()`: dolgu etiketleri her çağrıda yeni rastgelelikle `:79-81`, etiketler her çağrıda yeniden karıştırılıyor `:82`); `src/app/SyncCoordinator.ts:578` (her başarılı turdan sonra `refreshAdvertisement`), `:221` (her yerel değişiklikte). Platformların "aynıysa yayınlama" denetimi bu yüzden hiç tutmuyor: Android `net/PeerNetwork.kt:82`, Swift `CodeyzerAg/PeerNetwork.swift:147`, masaüstü `desktop/src/network.ts:167-168`.
- **Sonuç:**
  - Her eşitlemeden sonra ilan yeniden yayınlanıyor. Windows ve Linux'ta her yayın 0, 1, 3, 7 ve 15. saniyede duyuru ve eski TXT'nin geri çekilmesi demek (7.9); her cihaz dakikada eş sayısı kadar tur başlattığı için ağdaki çoklu yayın hiç durmuyor. Apple'da TXT güncellenip duyuruluyor.
  - Android'de yayın NSD kaydını silip yeniden yapmak (`net/PeerNetwork.kt:112-134`). Eş bunu "kayboldu" diye duyarsa `onLost` onu hemen yakından düşürüyor (`SyncCoordinator.ts:487-493`), yeniden bulununca `onFound` hemen yeni bir tam tur başlatıyor (`:471-480`); o tur da ilanı yeniden yayınlatıyor. İki Android cihaz arasında bu kendini besleyen bir döngü (uygulamalar öndeyken ağ ve pil).
- **Ölçüm:** benzetimde 4 Apple cihazı boşta 2 dk: her cihaz ilanını 6 kez yeniledi, 6'sında da TXT farklıydı. 2 Android + Mac + iPhone, NSD'nin yeniden kaydı "kayboldu + bulundu" olarak taklit edilince zamanlayıcı olmadan 10 sn'de 483 etkileşimli tur oldu (gerçek hız NSD'nin zamanlamasına bağlı, ama döngü durmuyor). Bu Mac'te gerçek Bonjour'la: dinleyicinin servisini yeni TXT ile değiştirmek de, `dns_sd` ile silip aynı adla yeniden kaydetmek de tarayıcıda "changed" verdi, "removed" değil; Apple tarayıcısında döngü beklenmez. Android'in NSD tarayıcısının yeniden kayda ne dediği cihazda denenmeli (iki Android aynı ağda, uygulamalar önde, `adb logcat`).
- **Öneri:** ilan bir dönem içinde hep aynı olsun: dolgu etiketleri `HMAC(instanceSecret, [CONTEXT, 'pad', epoch, i])`'den türesin, etiketler karıştırılmak yerine sıralansın (etiketler zaten sözde rastgele, sıra bir şey söylemez). O zaman üç platformun denetimi tutar. Turdan sonraki yenileme kaldırılabilir: cihaz listesi değişince `updateSecrets` zaten yeniliyor (`src/app/VaultApp.ts:823`, `:892-897`). Ayrıca `onLost` birkaç saniye beklesin, aynı eş yeniden bulunursa düşürülmesin.
- **Çözüm (2 Kasım 2026):**
  - `src/core/discovery.ts`: sahte etiketler `HMAC(örnek sırrı, [CONTEXT, 'pad', dönem, gerçek etiketler, sıra])`'dan türüyor, etiketler sıralanıyor. Öneriden bir fark: gerçek etiketler de girdiye katıldı; yalnız sıra numarası olsaydı, eş eklenince sahte etiketlerin çoğu yerinde kalır, yeni gelen etiketin gerçek olduğu anlaşılırdı. Eş listesi değişince bugünkü gibi hepsi değişiyor.
  - `src/core/pairing.ts`: eşleştirme davetinin TXT alanları oturum boyunca aynı. Ters yönde şifreli bilgi her çağrıda yeni IV'le mühürleniyordu.
  - `src/app/SyncCoordinator.ts`: yerel değişiklikteki ve her turdan sonraki ilan yenilemesi kaldırıldı. İlanı yalnız eş listesi, dönem ve davet değiştiriyor.
  - Yan etki ve çözümü: ilan her turda değiştiği için yakından düşen eş eskiden kısa sürede yeniden duyuluyordu, artık ancak dönem değişince duyulurdu. Bu iki durumda görünür olurdu: bir an ulaşılamayan eş (Mac onu 10 dk'ya kadar uzakta sayardı) ve aynı ağda eşitlemesi kapalı cihaz (eşini 5 dk sonra uzakta sayardı). Bunun için düşen eşin son adresi dönem boyunca hatırlanıyor. Eş bu cihaza doğrulanmış bir posta isteği gönderince "görüldü" sayılıyor, düşmüşse geri geliyor. İlanını geri çeken eş (`onLost`, ör. arka plana geçen iPhone) geri alınmıyor.
  - `onLost`'u bekletmeye gerek kalmadı: Android ilanı artık yalnız dönemde, eş listesinde ve davette değişiyor. NSD'nin yeniden kaydı ancak o zaman "kayboldu + bulundu" doğurur.
  - Testler: `core/discovery.test.ts`'e iki test eklendi. Biri ilanın dönem boyunca aynı kaldığını, öteki eş eklenince sahte etiketlerin değiştiğini denetliyor. `core/pairing.test.ts`'e bir test eklendi: davet ilanı aynı kalıyor. `app/VaultApp.test.ts`'e üç test eklendi: boşta turlar ve kayıt değişikliği ilanı yeniden yayınlatmıyor; bir an ulaşılamayan eş istek gönderince geri geliyor; eşitlemesi kapalı cihaz eşini 7 dk boyunca yakında sayıyor. Sahte ağ (`NetworkHub`) da gerçek ağ katmanları gibi aynı ilanı yeniden duyurmuyor.
  - Benzetim (Ek A): 4 Apple cihazı boşta 2 dk kaldı; ilan yenileme cihaz başına 6'dan 0'a indi. 2 Android + Mac + iPhone NSD taklidiyle denendi; 10 sn'deki tur sayısı 483'ten 2'ye indi.
  - Cihazda denenecek: iki Android aynı ağda, uygulamalar önde. Dönem değişiminde tek tur beklenir (`adb logcat`).

#### E2. Boşta da her cihaz çifti dakikada iki tam tur yapıyor
- **Önem:** Yüksek · **Güven:** doğrulandı
- **Yer:** `src/app/SyncCoordinator.ts:510` (`tick` 60 sn'de bir `syncNearby`), `:400-403` (bütün yakın eşlerle; iki taraf da başlatıyor, gelen tur zamanlayıcıyı ertelemiyor), `:550-579` (`syncWith`: önce `getir`, sonra etkileşimli tur), `:615-627` (`fetchLetters`: her `getir` bütün kayıtların `[id, hlc]` listesini taşıyor); etkileşimli tur da bütün özetle başlıyor (`SyncEngine.startSync`).
- **Ölçüm:** 4 cihaz, 50 kayıt, boşta 1 dk: 12 etkileşimli tur (her çift 2 kez), cihaz başına 3 posta ve 6 zarf isteği, ~32 KB. 500 kayıtta cihaz başına dakikada ~250 KB, saatte ~15 MB; kayıt sayısıyla doğrusal büyüyor. Her tur ayrıca `refresh` (E5) ve disk yazması (E6) doğuruyor.
- **Öneri:**
  1. Eş başına son eşitleme zamanı tutulsun, gelen turlar da saysın; bir çiftte zamanlayıcıyla yalnız bir taraf başlatsın (ör. cihaz kimliği küçük olan). Cevaplayan da turdan sonra o eşe giden kutusunu boşaltsın.
  2. Tur önce kısa özetle başlasın (sıralı `[id, hlc]` listesinin ve işlem kimliklerinin SHA-256'sı); aynıysa tur biter, farklıysa bugünkü tur. `getir` de kısa özetle başlasın.
  3. Değişiklik yokken güvenlik turu 5–10 dakikada bir.
- **Çözüm (2 Kasım 2026):**
  - Kısa özet (`src/core/sync/knowledge.ts`, `knowledgeDigest`): kayıtların sıralı `[kimlik, hlc]` listesinin ve işlem kimliklerinin SHA-256'sı. Kilitli cihaz depodan (`storedKnowledge`), açık cihaz motorun dizininden (`SyncEngine.knowledge`) hesaplıyor; aynı kasada ikisi aynı çıkıyor (test). Okunamayan kayıt açık kasanın özetine girmiyor: özet farklı çıkıyor, tur onarıyor.
  - Öneriden bir fark: kısa özet etkileşimli turun özetine değil posta çerçevesine girdi (`src/core/post.ts`; `getir` ve `birak` isteklerinde ve cevaplarında isteğe bağlı `digest`, `birak` cevabında ayrıca `unlocked` ve `pending`). Posta isteğini kilitli cihaz da cevaplıyor; tur ancak özetler farklı kalınca gerekiyor.
  - `SyncCoordinator.exchange`: önce bırakılmamış mektuplar `birak` ile gidiyor, gerekirse kısa `getir` (listeler boş, gelen kutusundaki mektupların kimlikleri ve kısa özet). Özetler aynıysa iki taraf da eşitlenmiş sayıyor, o eşe giden mektuplar siliniyor. Etkileşimli tur ancak özetler hâlâ farklıysa ve iki kasa da açıksa.
  - Zamanlama (`syncDue`): bir çiftte cihaz kimliği küçük olan 5 dakikada bir, öteki 7 dakika eşinden ses çıkmazsa yokluyor; gelen istekler de sayılıyor (`lastContact`). Bırakılmamış mektubu olan eşle her turda (30 sn). 60 sn'deki tam eşitleme kaldırıldı. Eşin yakında sayılma süresi 10 dakikaya çıktı: yoklamalar arasında düşmesin.
  - Testle bulunan iki ek: eşinden mektup çekip birleştiren cihaz, özetler aynı olunca bir kısa `getir` daha gönderiyor (yoksa gönderen bir sonraki yoklamaya kadar o cihazı "kasası açılınca işlenecek" gösterirdi). Önceki sürüm kısa özeti tanımayınca cevabında özet olmuyor; isteyen ardından bütün özetle soruyor, önceki sürüm neyin ulaştığını öğreniyor.
  - Uyum: alanlar isteğe bağlı, çerçevenin sürümü değişmedi. Önceki sürümün kısa özetsiz isteği önceki yolla karşılanıyor. Yerel kod (Android ve iPhone'un `PostaFetcher`'ı) kısa özetsiz `getir` gönderiyor, değişmedi.
  - Testler: `core/SyncEngine.test.ts` (kısa özet), `core/post.test.ts` (çerçevede kısa özet, geçersiz özet, önceki sürümün çerçevesi), `app/syncLoad.test.ts` (Ek A'nın benzetimi ölçüm testi olarak), `app/VaultApp.test.ts` (çekilen mektubun göndericiye bildirilmesi; önceki sürümdeki eşle alışveriş: önceki sürümün posta tarafı testte taklit ediliyor).
  - Ölçüm (Ek A): boşta 10 dakikada etkileşimli tur 120'den 0'a, posta isteği 120'den 12'ye, zarf 240'tan 0'a, yerel ağ trafiği ~1,3 MB'tan ~6 KB'a indi.

#### E3. Değişikliği alan her cihaz onu herkese yeniden mühürlüyor
- **Önem:** Yüksek (bulutta) · **Güven:** doğrulandı
- **Yer:** `src/app/SyncCoordinator.ts:700-716` (`queueLetters`: değişikliği getiren eş dışındaki bütün eşlere).
- **Sorun:** N cihazda bir değişiklik için kaynak N−1, diğer her cihaz N−2 mektup mühürlüyor: (N−1)². 4 cihazda 9 (3'ü gerekli), 5'te 16, 6'da 25. Aktarma çok adımlı yollar için gerekli (ör. Drive'a bağlı olmayan Android'e Mac üzerinden), ama kaynak eşe kendisi ulaşabiliyorken de yapılıyor.
- **Ölçüm:** evde hepsi açık, Mac'te 1 değişiklik: 9 mektup (aynı ağdaki turlar sonra siliyor: mühürleme ve disk boşa). Sadece iCloud: 9 güncelleme mektubu iCloud'a gitti; her biri alıcıda iCloud bildirimi (iPhone'da sessiz bildirim), kutu okuması ve silme. iPhone ve iPad kilitliyken: kilitli cihazların gelen kutusunda aynı değişikliğin 2'şer kopyası (Mac'ten ve MacBook'un aktarmasından); kilit açılınca ikisi de zaten herkeste olan değişikliği 2'şer mektupla yeniden aktardı.
- **Öneri:** kaynak, güncelleme mektubuna hangi eşlere bıraktığını yazsın (mühürlü içerikte); aktaran yalnız kaynağın ulaşamadığı eşlere aktarsın. Daha basit ara çözüm: aktaran kaynağın o eşe kendi rotasını yerelde hesaplasın (`routeFor`: iki Apple cihazı arasında iCloud, ikisi de Drive okuruysa Drive), varsa aktarmasın. Aktarmalar ayrıca gecikmeli kuyruğa girebilir (ör. 10 dk), hedefin özeti kaydı gösterirse atılır. Gelen kutusundan birleşen değişiklikte de aynı kural.
- **Çözüm (2 Kasım 2026):**
  - Güncelleme mektubu değişikliğin yolda olduğu cihazları taşıyor (`covered`; mühürlü içerikte, isteğe bağlı alan, biçimin sürümü değişmedi). Değişikliği yapan cihaz listeye kendisini ve o an ulaşabildiği eşleri yazıyor: aynı ağda olanlar (otomatik eşitleme açıksa) ve sorunsuz bir bulut kutusu olanlar (`routeFor`: iki Apple cihazı arasında iCloud, Drive'dan okuyan eşe Drive; o bulutta depolama ya da hesap sorunu yoksa).
  - Mektubu alan cihaz yalnız gönderen ve listedekiler dışındaki eşlere aktarıyor, kendi mektubuna listeyi ve kendi ulaşabildiklerini ekliyor (`SyncCoordinator.queueLetters`): sonraki cihaz onlara aktarmıyor. Çok adımlı yol sürüyor: evden uzaktaki iPhone'un değişikliği bulutu olmayan tablete iCloud'dan Mac'e, oradan aynı ağdan gidiyor; tablet onu kimseye aktarmıyor.
  - Öneriden farkı: listede "bırakıldığı" değil "ulaşabildiği" eşler var. Mektup mühürlenirken liste yazılıyor, bırakma ondan sonra; bırakılan yer mektuba yazılamazdı. Ara çözüm (aktaranın kaynağın rotasını kendisinin hesaplaması) seçilmedi: aktaran, kaynağın aynı ağda kimi gördüğünü bilemez. Gecikmeli aktarma kuyruğu gerekmedi.
  - Listesiz mektupla (önceki sürüm) ve etkileşimli turla gelen değişiklik eskisi gibi gönderen dışındaki herkese aktarılıyor (turlar onarım içindir, E2'den sonra seyrek).
  - Kayıt ekranında yeni durum: "Başka cihazdan gidiyor" (`reachOf` → `elsewhere`). Başka cihazın değişikliğini bu cihaz o eşe aktarmadı ve ulaştığını henüz bilmiyor. Cihaz kartı ve kenar çubuğu (`peerBehind`) onu bu cihazda bekleyen saymıyor; bekliyorsa değişikliği yapan cihazın kartı gösteriyor. Bunun için giden kutusunun yoldaki kayıtları bırakılmamış mektupları da veriyor (`PostOffice.inTransit` → `outbox`).
  - Bilinen sınırlar (değişiklik kaybolmuyor, gecikiyor; mimari 13.7). Kaynak, eşi yakında sanabilir (eş ağdan haber vermeden çıktı, 10 dakika daha yakında sayılır) ya da eşin iCloud ayarı kapalı olabilir (kaynak bunu bilemez). İki durumda da başka cihaz o eşe aktarmıyor; değişiklik kaynakla buluşunca ya da kilit açılışındaki etkileşimli turla geliyor. Kötü niyetli güvenilir bir cihaz listeyi doldurup aktarmayı durdurabilir; o cihaz zaten bütün kasaya sahip (mimari 13.6).
  - Testler: `core/SyncEngine.test.ts` (listenin kayıtlarla ve cihaz listesi işlemleriyle taşınması; önceki sürümün mektubunda ve yerel değişiklikte olmaması; bozuk liste, en çok 256 kimlik), `app/VaultApp.test.ts` (evden uzaktaki iPhone'dan iCloud'la Mac'e, oradan tablete; kimsenin geri aktarmaması; herkes evdeyken alanların aktarmaması, kartlarda bekleyen olmaması, kasada "Eşitlendi"), `app/reach.test.ts` ("Başka cihazdan gidiyor"), `app/postOffice.test.ts` (yoldaki kayıtlar giden kutusunda), `app/syncLoad.test.ts` (sınırlar sıkılaştı: değişiklikte tam 3 mektup, alan cihazlarda giden kutusu yazması yok, kilit açılışında mektup yok). Ölçümden önce bütün çiftler bir kez konuşuyor: aktarmalar kalkınca alan çiftlerin 5 ve 7 dakikalık yoklamaları ölçülen iki dakikaya denk gelebiliyordu (boştaki yük, değişikliğin değil).
  - Ölçüm (Ek A): evde 1 değişiklik 9 mektuptan 3'e, 9 posta isteğinden 3'e (~16 KB'tan ~6 KB'a) indi. Kilitli iki cihazda değişikliğin 2'şer kopyası 1'e, kilit açılınca giden 4 aktarma mektubu 0'a indi. Evden uzakta buluta bırakılan 12 mektup (~13 KB) 6'ya (~6 KB) indi.

#### E4. Durum mektubu: yeni bir şey gelmese de, bütün özetle, aynı ağdayken bile buluttan
- **Önem:** Orta · **Güven:** doğrulandı
- **Yer:** `src/app/SyncCoordinator.ts:519-543` (`openInbox`: mektubu açılan her göndericiye; rota bulut, gönderici aynı ağda olsa da), `:645-668` (`accept`: buluttan gelen her güncelleme mektubunun göndericisine), `:682-698` (`sendStatus`), `src/core/sync/SyncEngine.ts:395-409` (`sealStatus`: bütün indeks).
- **Ölçüm:** sadece iCloud, Mac'te 1 değişiklik: 9 güncelleme mektubunun yanında 9 durum mektubu, her biri bütün kasanın `[id, hlc]` listesi. Kilitli iPhone ve iPad aynı evde açılınca: 5 durum mektubu iCloud'dan gitti, hepsi aynı ağdayken; Mac ve MacBook'ta 2'şer iCloud okuma ve silme.
- **Öneri:** durum mektubu yalnız mektup yeni bir şey getirdiyse ve gönderici aynı ağda değilse gitsin; eş başına birleştirilsin (dakikada en çok bir); içeriği küçülsün (alınan mektupların kimlikleri; bütün özet seyrek aralıkla). Göndericinin "aldı" bilgisi zaten `checkTaken`'dan da geliyor (kutuda yoksa almıştır).
- **Çözüm (2 Kasım 2026):**
  - Durum mektubu yalnız yeni bir şey getiren mektuba gidiyor (`SyncEngine.receiveLetter` → `changed`). Aktarılan ikinci kopya ve durum mektubu yanıtlanmıyor.
  - Gönderici aynı ağdaysa durum mektubu yerine kısa yoklama yapılıyor (`SyncCoordinator.confirm`): gönderici bu cihazın kısa özetini orada görüyor.
  - Eş başına en sık dakikada bir (`STATUS_MS`), ilki beklemeden; kasa kilitliyken biriken kilit açılınca gidiyor.
  - İçerik: öneriden farklı olarak mektup kimlikleri değil kısa özet (`{ type: 'status', records: [], ops: [], digest }`, E2). Özet aynıysa gönderen mektuplarını budayıp ulaşılan HLC'yi yazıyor; değilse özeti saklıyor, o eşten yeni değişiklik gelince yeniden karşılaştırıyor (`recheck`). Önceki sürümün bütün listeli durum mektubu da işleniyor.
  - Bilinen sınır: önceki sürüm kısa durum mektubundan bir şey çıkaramıyor (listeler boş). O cihazın göstergeleri bulut yolunda ilerlemiyor, mektupları budanmıyor; etkileşimli turla ve bütün özetli isteklerle düzeliyor. Uygulama yayında olmadığı için kabul edildi.
  - Ölçüm (Ek A): evden uzakta, Mac'te 1 değişiklik: durum mektubu 9'dan 3'e, buluta bırakılan 18 mektup (~56 KB) 12'ye (~13 KB) indi. Aynı evde kilitli iki cihazın kilidi açılınca durum mektubu 5'ten 0'a indi (göndericiler aynı ağda). Kalan 12 mektubun 6'sı aktarmaydı; E3'ten sonra 6 mektup (~6 KB).

#### E5. Her olayda bütün kasa yeniden çözülüyor, arayüz baştan çiziliyor
- **Önem:** Orta · **Güven:** doğrulandı
- **Yer:** `src/app/VaultApp.ts:877` (`onChange: () => void this.refresh()`, birleştirme yok), `:909-952` (`refresh`: `listRecords` → `engine.list()` bütün kayıtları çözer; `records.getAll()`, `post.inTransit()` giden ve gelen kutusunu okuyup çözümler, cihaz başına `peerBehind`, kayıt × eş `pendingCount`, sıralama; değişiklik olmasa da her seferinde `setState`), `:1311-1313`. Koordinatör her tur başında ve sonunda, yakın eş değişince ve her durum mektubunda `onChange` çağırıyor.
- **Ölçüm:** 4 cihaz boşta 1 dk: cihaz başına 15 tam çözme ve 15 `refresh`; iki cihazın kilitli olduğu senaryoda 2,5 dk'da toplam 92 `refresh`. 500 kayıtta tek tam çözme Node'da 6,1 ms; telefonun web görünümünde birkaç katı, üstüne her seferinde liste yeniden çiziliyor.
- **Öneri:** `refresh` birleştirilsin (100–250 ms içinde bir kez); çözülmüş kayıtlar bellekte tutulsun, yalnız değişen kimlikler yeniden çözülsün (motorun değişiklik olayı kayıtları zaten veriyor); yalnız cihaz durumu değiştiyse kayıtlara dokunulmasın; sonuç aynıysa `setState` çağrılmasın.
- **Çözüm (2 Kasım 2026):**
  - Çözülmüş kayıtlar oturumda bellekte (`Session.plain`): kasa açılınca bir kez çözülüyor, sonra motorun değişiklik olayı (`EngineChange.records`) yalnız değişen kaydı güncelliyor. Sıralı liste yalnız kayıtlar değişince yeniden kuruluyor; kilitlenince bırakılıyor.
  - Ağın bildirimleri birleşiyor (`requestRefresh`: sırada bekleyen yenileme varken yenisi eklenmiyor), yenilemeler sırayla çalışıyor (`renderQueue`). Öneriden bir fark: süreye bağlı bekleme yok, sıra yetiyor.
  - Durum aynıysa (kayıt listesi, cihazlar, eşitleme özeti) `setState` çağrılmıyor: arayüz yeniden çizilmiyor.
  - Ölçüm (Ek A): boşta 10 dakikada bütün kasayı çözme 600'den 0'a, cihaz başına arayüz bildirimi 150'den 6'ya indi. Değişiklikte bütün kasa çözülmüyor; kilit açılınca cihaz başına bir kez.

#### E6. Gereksiz disk yazmaları
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/app/postOffice.ts:299-308` (`updateOutbox` hiçbir şey değişmese de yazıyor), `:210-216` (`clear` her başarılı turdan sonra), `src/app/VaultApp.ts:1051-1061` (`recordSync` her `onSynced`'de `esitleme`'yi yazıyor).
- **Ölçüm:** boşta 1 dk, giden kutusu boşken cihaz başına `giden` 6, `esitleme` 6 yazma. Kilitli senaryoda Mac 2,5 dk'da `giden` 14, `esitleme` 15; kilitli iPhone `esitleme` 13.
- **Öneri:** değişmeyen kutu yazılmasın; `esitleme` bellekte tutulup yolu değişince ya da dakikada en çok bir kez yazılsın.
- **Çözüm (2 Kasım 2026):**
  - `src/app/postOffice.ts`: değişmeyen kutu yeniden yazılmıyor (boş kutu hiç yazılmıyor, yoksa silinmiyor). Bir değişikliğin bütün eşlere giden mektupları tek yazmayla giriyor (`postMany`).
  - Giden kutusu her bakışta depodan okunuyor, metni değişmedikçe yeniden çözümlenmiyor. İlk hali bellekte tutuyordu; tam takımda kilitli yeniden başlatma testi yakaladı: yeni örnek, eski örneğin yolda kalan yazmasını hiç görmüyor, bir sonraki yazmada onu ezerdi. Gerçekte de olabilir: masaüstünde sayfa yeniden yüklenirken eski sayfanın son yazması yeni sayfanın ilk okumasından sonra diske inebilir. Test: `app/postOffice.test.ts`.
  - `VaultApp.recordSync`: son eşitleme bilgisi bellekte. Yeni eş, ulaşılan HLC ya da yol değişince en geç bir dakikada yazılıyor (gerekirse zamanlayıcıyla); yalnız zaman değiştiyse 10 dakikada bir, kilitlenince hemen. Test: `app/VaultApp.test.ts`.
  - Ölçüm (Ek A): boşta 10 dakikada cihaz başına `giden` 60'tan 0'a, `esitleme` 60'tan 1'e indi. Kilitli senaryoda Mac'te `giden` 14'ten 4'e, `esitleme` 15'ten 1'e indi.

#### E7. Bulut yoklamaları
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/app/SyncCoordinator.ts:39` (`CLOUD_FETCH_MS.drive` 30 sn: masaüstü tepside 7/24 yarım dakikada bir Drive isteği, günde ~2 900), `:375-395` (`checkTaken`: buluttaki mektubu alınmamış her eş için 5 dakikada bir, süresiz; kutusuna hiç bakmayan cihaz için de).
- **Öneri:** Drive'da uyarlanabilir aralık (pencere açıkken ya da değişiklikten sonra 30 sn, boşta 2–5 dakikaya çıkan); `checkTaken` için üstel bekleme (bir günden sonra saatte bir).
- **Çözüm (19 Kasım 2026):** Drive kutusuna bakma aralığı son etkinlikten bu yana geçen süreye göre (`SyncCoordinator.fetchInterval`, `DRIVE_FETCH_STEPS`): 10 dakikaya kadar 30 sn, bir saate kadar 2, sonra 5 dakika. Etkinlik: yerel değişiklik, gelen mektup, zorlanan bakış (açılış, kilit açma, öne gelme) ve kullanıcının dokunuşu (`VaultApp.lastActivity`, `userActiveAt` seçeneği); "pencere açık" ayrıca sorulmaz, açıkken kullanıcı dokunur. Masaüstü bildirim alanında boşta günde ~2 900 yerine ~300 bakış. iCloud değişmedi (bildirimi var, 2 dakikalık yedek aralık). Alınmamış mektuba bakma aralığı en yeni bekleyen mektubun yaşına göre (`TAKEN_CHECK_STEPS`): 10 dakikaya kadar 30 sn, bir saate kadar 5, bir güne kadar 15 dakika, sonra saatte bir; yeni mektup bırakılınca yeniden sıklaşır. Testler: `VaultApp.test.ts` › Drive (boşta 30 sn, 2 dk, 5 dk; değişiklik sıklaştırır) ve iCloud (kutusuna bakmayan cihaza: 30 sn, iki saatte 15 dk, bir günden sonra saatte bir), saat ve tur testten verilerek (`tickMs`; `MemoryDrive.listed`, `MemoryCloud.remainingCalls`).

#### E8. Android arka plan işi her seferinde 20 sn arıyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `android/app/src/main/java/com/codeyzer/pass/posta/PostaFetcher.kt:26` (`SEARCH_MS`), `:42-85` (bütün eşler duyulana kadar bekleniyor).
- **Sorun:** iPhone ve Android uygulamaları arka planda ilan vermiyor (8.2, 14.2): telefonu ya da tableti olan her kasada iş, 15 dakikada bir, her seferinde 20 sn tarıyor (NSD ve kendi mDNS sorgusu).
- **Öneri:** arka planda ilan veren eşler (masaüstü) duyulunca bitsin; hiç ilan duyulmazsa 5 sn'de bırakılsın.
- **Çözüm (19 Kasım 2026):** öneri olduğu gibi uygulandı. Karar saf bir nesnede (`posta/SearchWindow.kt`, `keepSearching`): arka planda ilan veren eşlerin (platformu ios ya da android olmayan; ağ sırlarındaki açık bilgiden, `PeerSecret.platform`) hepsiyle konuşulunca biter; bizim eşlerimizden hiçbirinin ilanı duyulmazsa 5 sn'de, duyulduysa en geç 20 sn'de bırakılır; masaüstü eşi yoksa önde olabilecek bir telefon için 5 sn dinlenir. Duyulan eşlerle başlayan konuşmalar eskisi gibi bitirilir. Test: `SearchWindowTest` (dört durum), `PostaTest` (platformun okunması). Cihazda (19 Kasım 2026, Redmi Pad 2; aynı ağda Mac'te ve Windows'ta uygulama açık): iş kendiliğinden çalıştı, 2 ilan duydu, 2 cihazla konuştu ve 4,2 sn'de bitti (iş geçmişinde START 20:40:07, STOP 20:40:11; önceden her çalışma 20 sn sürüyordu). Hiç ilan duyulmayan durum (5 sn) cihazda ölçülmedi, `SearchWindowTest` dener.

#### E9. Haber vermeden ağdan çıkan eşe "ulaştı" bilgisi gitmiyor
- **Önem:** Düşük · **Güven:** doğrulandı (test). O3 çözülürken bulundu: bütün testler birlikte koşunca bir Drive testi ara sıra düşüyordu.
- **Yer:** `src/app/SyncCoordinator.ts` › `confirm` (yakında sayılan göndericiye durum mektubu yerine kısa yoklama) ve `syncWith` (yoklama düşünce eş yakından çıkıyor, ulaştı bilgisi hiçbir yoldan gitmiyordu).
- **Senaryo:**
    - Telefon Mac'i aynı ağda sayarken Wi-Fi kapanır: ilan geri çekilmez, kimse haber almaz.
    - Mac'te kaydedilen parola iCloud'dan telefona gelir. Telefon ulaştığını Mac'e aynı ağdan söylemeye çalışır, ulaşamaz; iCloud'dan da söylemez.
    - Sonuç: Mac kaydı "Ulaştı · kasası açılınca işlenecek" gösterir (mektubun kutudan alındığını görür), oysa telefonun kasası açıktır ve kayıt birleşmiştir. Cihaz kartında son eşitlemenin yolu güncellenmez, giden kutusundaki mektuplar bir sonraki temasa kadar kalır.
    - Dalgalanan test: Drive'a bağlı tablet öne gelince, yerel ağ yoklaması mı Drive'dan alma mı önce bitiyor, sonuca o karar veriyordu.
- **Çözüm (2 Kasım 2026):**
    - Aynı ağdan gidecek ulaştı bilgisi eş başına not edilir (`lanConfirms`). Yoklama eşe ulaşınca not düşer; ulaşamazsa bilgi, mektubun geldiği buluttan durum mektubu olarak gider.
    - Ölçüm (`syncLoad.test.ts`) değişmedi: bu yol yalnız yoklama düşünce kullanılır.
    - Test (`VaultApp.test.ts`): telefon Mac'i yakında sayarken ağ kesilir, Mac değişikliğin ulaştığını iCloud'dan öğrenir. Eski kodda kırmızıydı.
    - Drive testi artık iki sırada da geçiyor: art arda 8 çalıştırmada.

#### E10. Masaüstünde ana sürecin hata kodu arayüze ulaşmıyor
- **Önem:** Orta · **Güven:** doğrulandı (Electron 44.10'da deney). A7 incelenirken bulundu.
- **Yer:** `desktop/src/preload.ts` › `call`: ana sürecin `{ ok: false, message, code }` cevabını kodlu bir `Error`'a çevirip atıyor, yorumu "kodu varsa korunur" diyor. Kodu ana süreçte `desktop/src/main.ts` › `handle` yazıyor, sayfada `src/services/cloudPost/CloudPostService.ts` › `cloudIssueOf` okuyor.
- **Sorun:** Electron'un `contextBridge`'i köprüden atılan hatanın yalnız iletisini geçiriyor. Kodu, adı ve sebebi (`cause`) sayfaya ulaşmıyor; eşzamanlı ve eşzamansız atılan hatada aynı. Deneyde preload'un bugün attığı hata sayfada `{ name: 'Error', message: 'Google Drive bağlı değil.', code: undefined }` oldu. Düz nesne olarak reddedilen değer ise alanlarıyla geçiyor.
- **Sonuç:**
    - Mac'te iCloud'un "depolama dolu" reddi (`icloud-dolu`; ağ yardımcısı bildiriyor, 3.9) `AppState.cloudIssues`'a hiç yazılmıyor. Ayarlar › İzinler'deki satır, menüdeki işaret ve kasa ekranındaki uyarı çıkmıyor. Ekim 2026'daki durum (ücretsiz 5 GB'ı Fotoğraflar doldurmuştu) iPhone'da görünür, Mac'te sessiz kalırdı. Hesap yoksa uyarı yine çıkıyor: o bilgi hesap durumundan (`bulut-durum`) değer olarak geliyor.
    - Masaüstünde (Mac, Windows, Linux) Google Drive'ın belirteci yenilenemeyince uyarı çıkmıyor (`drive-hesap`: bağlantı koptu ya da izin kaldırıldı). İzin ekranı test kipindeyken bu 7 günde bir oluyor (3.12); eşitleme Drive'dan sessizce duruyor. "Depolama dolu" uyarısı (`drive-dolu`) çalışıyor: o kodu sayfa Drive'ın cevabından kendisi üretiyor.
    - iPhone'da ve Android'de sorun yok: Capacitor kodu taşıyor.
- **Öneri:** ana süreç hatayı düz nesneyle bildirsin (ileti ve kod). Sayfa tarafı köprünün her çağrısında onu yeniden `Error`'a çevirsin; A7'nin kullanıcı hatası işareti de bu yoldan geçer. Köprünün iki ucu saf işlevlerle test edilir, uçtan uca Electron'da denenir.
- **Çözüm (2 Kasım 2026):** ana süreç hatayı düz nesneyle bildirir (`src/services/desktop/bridgeErrors.ts` › `failureOf`: ileti, kod, kullanıcı hatası mı, kullanıcı hatasının sebebi metin olarak; `main.ts` › `handle`), preload onu olduğu gibi reddeder (`valueOf`; Error atsaydı köprü yine kodu düşürürdü), sayfa köprünün bütün işlevlerini (iç içe nesneler dahil) bir kez sarar, reddi yeniden `UserError` ya da `Error` yapar ve kodu geri koyar (`getDesktopBridge` → `withPageErrors`; eşzamanlı işlevin döndürdüğü, aboneliği bırakan işlev olduğu gibi döner). Electron 44.10'da gerçek contextBridge ve IPC üzerinden köprünün modülleriyle (`failureOf`, `valueOf`, `withPageErrors`) uçtan uca denendi: Drive'ın reddi (`driveAccountError`) sayfaya `drive-hesap` koduyla `UserError` olarak ulaştı (sorun: hesap), iCloud'unki `icloud-dolu` koduyla `Error` olarak (sorun: dolu), kullanıcı hatasının sebebi metin olarak geldi, Node'un teknik hatası genel iletiyle gösterildi; sarılmamış köprüden gelen nesnede kod vardı ama Error değildi. Test: `desktop/bridgeErrors.test.ts`. Bozma denemeleri (5) kırmızı.

#### E11. Telefonda ağ yokken Google Drive "bağlantı koptu" diye görünüyor
- **Önem:** Düşük · **Güven:** doğrulandı (kod). E10 çözülürken bulundu.
- **Yer:** `src/services/cloudPost/driveTransportFactory.ts` › `NativeDriveTransport.token`: yerel katmanın her reddini `drive-hesap` koduna çeviriyor. iPhone'un yerel kodu geçici ağ hatasını bilerek kodsuz reddediyor (`GoogleDrivePlugin.swift` › `token`, yorumu: "Ağ hatası geçicidir: bağlantı koptu sayılmaz"); sarmalayıcı onu da "bağlı değil" yapıyor. Android'in yerel kodu Play hizmetlerinin ağ hatasını (`NETWORK_ERROR`) kendisi `drive-hesap`'la bildiriyor (`GoogleDrivePlugin.kt` › `token`).
- **Sonuç:** erişim belirtecinin süresi dolduktan sonra (bir saat) telefon çevrimdışıyken kutuya bakılınca `AppState.cloudIssues.drive` `account` oluyor. Ayarlar › İzinler'de "bağlantı koptu" satırı, menüde işaret ve kasa ekranında engelleyici uyarı çıkıyor, satır yeniden bağlanmayı öneriyor. İnternet gelince kutuya bakılabildiği için kalkıyor. Masaüstünde doğru: ana süreç yalnız belirteç reddedilince (`invalid_grant`) ya da hiç yokken kod veriyor (E10 çözülünce sayfaya da ulaşıyor).
- **Öneri:** sarmalayıcı yalnız `drive-hesap` kodlu reddi "bağlı değil" saysın, kodsuz ret geçici hata olarak kalsın. Android'de ağ hatası ve zaman aşımı kodsuz reddedilsin.
- **Çözüm (2 Kasım 2026):** telefonun sarmalayıcısı (`NativeDriveTransport.token`) yalnız `drive-hesap` kodlu reddi bağlantı koptu sayar (`driveAccountError`, `CloudPostService.ts`); kodsuz ret olduğu gibi geçer, uyarı çıkmaz. iPhone ağ hatasını zaten kodsuz veriyordu. Android'de Play hizmetlerinin geçici durum kodları (ağ yok, zaman aşımı, kesinti, iç hata, Play hizmetlerine o an bağlanılamadı) kodsuz reddedilir (`drive/DriveFailure.kt`, saf nesne); hesap ve ayar sorunu ve ApiException olmayan hata `drive-hesap` kalır. İzni kaldırılan hesabı Play hizmetleri reddetmez, sonuç ekran ister: o yol değişmedi. Bağlanırken de (`connect`) yalnız "izin verilmedi" (`iptal`) yerel katmanın iletisiyle gösterilir; diğer hatada genel ileti, Play hizmetlerinin İngilizce iletisi günlükte (A7). Test: `services/nativeErrors.test.ts` (geçici hata bağlantı koptu sayılmaz, hesap sorunu sayılır, Drive'sız cihaz) ve Android `DriveFailureTest`. Bozma denemeleri (TypeScript'te ve Kotlin'de) kırmızı.

#### E12. iCloud'dan giden değişiklikte gönderen, alıcı işlemişken dakikalarca "kasası açılınca işlenecek" gösteriyor
- **Önem:** Orta · **Güven:** doğrulandı (cihazda, 2 Kasım 2026). Çözümden sonraki cihaz denemesinde bulundu.
- **Yer:** `src/app/SyncCoordinator.ts` › `pumpOne`, `checkTaken`. Gönderen, buluta bıraktığı mektubun alıcının kutusunda durup durmadığına yarım dakikada bir bakar (`TAKEN_CHECK_MS`); mektup yoksa alıcıda sayar (`markDelivered`; `reach.ts` › `inbox`: "ulaştı, kasası açılınca işlenecek"). Kasası açık alıcı mektubu hemen birleştirir ve göndericiye durum mektubu bırakır. Gönderen o mektubu kendi kutusunda ancak iCloud bildirimi gelince ya da yedek aralıkta (`CLOUD_FETCH_MS.icloud`, 2 dk) görür; iOS sessiz bildirimleri kısıyor.
- **Ölçüm:** iPhone hücresel ağdayken iPhone'da yapılan değişiklik (22:25:16). Mac mektubu hemen alıp işledi, ama iPhone "eşitlendi"yi 22:27:36'da gösterdi (2 dk 20 sn); arada "ulaştı, kasası açılınca işlenecek" yazdı. Ters yönde (Mac'te 22:30:21) Mac 16 sn'de öğrendi: Mac'in ağ yardımcısına bildirim geliyor. Kullanıcı her durumun 2–3 dk beklediğini gözledi.
- **Sonuç:** kayıt öbür cihazda çoktan işlenmişken gösterge iki dakikadan uzun süre "kasası açılınca işlenecek" diyor; kullanıcı öbür cihazın kilitli olduğunu sanıyor. "Eşitlendi" gecikiyor. Evden uzaktaki iPhone'un her değişikliğinde oluyor.
- **Öneri:** gönderen, mektubunun alındığını gördüğü turda kendi kutusuna da baksın: kasası açık alıcının durum mektubu oradadır. Durum mektubu aynı eşe dakikada birden sık gitmez (`STATUS_MS`); bu yüzden alınmış mektup görüldükten sonra iki dakika boyunca kendi kutusuna her turda (yarım dakikada bir) bakılsın, sonra yedek aralığa dönülsün. Alıcı kilitliyse ya da iPhone uygulaması arka plandaysa durum mektubu gelmez, gösterge doğru olarak "kasası açılınca işlenecek" kalır. Bildirim gelen cihazda bir şey değişmez; fazladan iş, bir değişiklik başına birkaç küçük sorgudur.
- **Çözüm (19 Kasım 2026):** öneri olduğu gibi uygulandı (`SyncCoordinator.pumpOne`): `checkTaken` bu turda alınmış mektup görürse true döner; gönderen o turda kendi kutusuna bakar ve 2 dakika boyunca (`STATUS_WATCH_MS`) yarım dakikada bir bakmayı sürdürür, sonra yedek aralığa (`CLOUD_FETCH_MS`) döner. Test: `VaultApp.test.ts` › iCloud posta kutusu: bildirimi gelmeyen iPhone, kasası açık Mac'in işlediği değişikliği yarım dakikada "eşitlendi" görür; kilitli Mac'te (mektup kutudan alındı, durum mektubu yok) "kasası açılınca işlenecek" kalır, iki dakika boyunca kutuya yarım dakikada bir, sonra iki dakikada bir bakılır. Test eski davranışla düştü ("eşitlendi" gelmedi). Testin saati ve turu dışarıdan verilir: `VaultApp`'in ve `SyncCoordinator`'ın `tickMs` seçeneği, benzetimdeki iCloud'da cihaz başına bildirim susturma (`MemoryCloud.muted`) ve kutuya bakma sayacı (`fetches`). Kalan: iPhone hücresel ağdayken cihazda denenmeli.

## 4. Arayüz ve kullanım

Yöntem: başsız Chrome'da iOS, Android, macOS ve Windows görünümleri (`?arayuz=`); 320, 360, 390, 959, 960 ve 1280 px genişlik, 1138 px yatay tablet; eklentinin açılır penceresi sahte `chrome.*` ve sahte köprüyle. 145 örnek kayıt (uzun Türkçe adlar, yalnız kodlu, yalnız geçiş anahtarlı, adsız, zayıf). iCloud dolu, Drive, izin ve saat farkı durumları elle konarak çizildi. Geliştirme sürümünde pencereler açılınca odağın kaybolması React StrictMode'un etkisi, bulgu sayılmadı.

#### A1. Kayıt formu Escape'le ya da dışarı tıklayınca sorusuz kapanıyor
- **Önem:** Yüksek · **Güven:** doğrulandı (kod ve ekran görüntüsü)
- **Yer:** `src/ui/screens/RecordFormDialog.tsx:114-116` (`<Dialog onClose={onClose}>`, değişiklik denetimi yok).
- **Senaryo:** kullanıcı "Üret"le parola üretip sitede kullanır, kaydetmeden önce yanlışlıkla Escape'e basar ya da pencerenin dışına tıklar (masaüstü): girilen her şey, üretilen parola dahil, gider; sitedeki parola artık hiçbir yerde yok.
- **Öneri:** form değiştiyse kapatma isteği (`onClose(event, reason)`) yakalanıp `ConfirmDialog` ile "Kaydedilmemiş değişiklikler silinsin mi?" sorulsun; dışarı tıklama (`backdropClick`) hiç kapatmasın.
- **Çözüm (2 Kasım 2026):** öneri olduğu gibi uygulandı. Karar saf bir işlevde (`src/ui/formGuard.ts`: `closeAction`, `formChanged`): dışarı tıklama formu hiç kapatmaz; Escape, kapat ve Vazgeç form ilk halinden farklıysa (yazılmış kurulum anahtarı dahil) "Kaydedilmemiş değişiklikler silinsin mi?" diye sorar ("Değişiklikleri sil" ya da "Vazgeç": form girilenlerle açık kalır). Değişmemiş form eskisi gibi hemen kapanır. Test: `ui/formGuard.test.ts`. Masaüstü görünümünde başsız Chrome'da denendi: boş form Escape'le kapandı, üretilen parolalı form dışarı tıklayınca açık kaldı, Escape'te soru çıktı, Vazgeç'ten sonra girilenler yerindeydi.

#### A2. "Bu cihazdaki kasayı sil" onayı tek cihazlı kasada da "Başka cihazlarında kasa durur" diyor
- **Önem:** Yüksek (geri dönüşü yok) · **Güven:** doğrulandı (kod)
- **Yer:** `src/ui/screens/SettingsScreen.tsx:111-120` (metin sabit, cihaz sayısına bakılmıyor; kimlik yeniden sorulmuyor).
- **Senaryo:** kasa yalnız bu cihazda (ör. yalnız Windows'u olan kullanıcı); onay penceresi kasanın başka cihazlarda durduğunu söyleyerek yanlış güvence verir. Silinince bütün parolalar ve doğrulama kodları kalıcı olarak gider.
- **Öneri:** başka cihaz yoksa "Bu kasa yalnız bu cihazda; silersen bütün kayıtlar kalıcı olarak gider" yazsın, yanında "Önce şifreli yedek al" düğmesi olsun; silmeden önce kimlik yeniden sorulsun (yedek almadaki gibi).
- **Çözüm (2 Kasım 2026):** öneri olduğu gibi uygulandı. `VaultApp.resetDevice` silmeden önce anahtar deposunu doğrulamayla okur (kasa açıkken de); reddedilirse hiçbir şey silinmez. Onayın metni cihaz listesine göredir (`src/ui/resetNotice.ts`): başka cihaz yoksa "Kasa yalnız bu cihazda: silersen bütün kayıtlar ve doğrulama kodları kalıcı olarak gider. Silmeden önce şifreli yedek al." ve en üstte "Önce şifreli yedek al" (yedek penceresini açar); yedek alınamayan yerde düğme ve öneri yok. `ConfirmDialog`'a isteğe bağlı önerilen iş (`extra`) eklendi. Testler: `VaultApp.test.ts` (doğrulama reddedilince bir şey silinmez) ve `ui/resetNotice.test.ts`. iPhone görünümünde tek cihazlı, masaüstünde eşli kasada ekran görüntüsüyle denetlendi; düğme yedek penceresini açtı. AGENTS.md 3.16.

#### A3. Masaüstü penceresi 960 px'ten darken içerik başlık çubuğunun altına giriyor
- **Önem:** Orta · **Güven:** doğrulandı (kod; ölçüm ve ekran görüntüsü)
- **Yer:** `src/ui/components/Screen.tsx:21` (mobil kabukta üst pay `env(safe-area-inset-top) + 24px`: Electron'da 24 px); tam ekran pencerelerin üst payı aynı (`RecordFormDialog.tsx:131`, `BackupDialog.tsx:78`, `RestoreBackup.tsx:195`, `MovePasskeyDialog.tsx:78`, `AuthenticatorImportDialog.tsx:96`); `src/ui/components/Page.tsx:55-72` (sabit, `zIndex` 1200'lük sürükleme katmanı her kabukta çiziliyor: `src/ui/App.tsx:70`; hiçbir yerde `no-drag` yok); `desktop/src/main.ts:270` (`minWidth: 380`).
- **Ölçüm (959 px):** Windows'ta formun kapatma düğmesinin üst 24 px'i pencere düğmelerinin (sağ üstte 140×40) altında: tıklayan pencerenin kendi kapat düğmesine basabilir; "Düzenle", "Kasayı kilitle" ve "Kod ekle"nin 14–16 px'i de orada. macOS'ta "Düzenle"nin üst 26 px'i, "Kasayı kilitle"nin 28 px'i sürükleme katmanının altında (tıklama düğmeye gitmez); geri düğmesi trafik ışıklarının hemen altında.
- **Ne zaman:** pencere daraltılınca ya da Windows'ta ekranın yarısına yapıştırılınca (%125 ölçekte 1920 px'lik ekranın yarısı 768 px).
- **Öneri:** Electron'da mobil kabuğa ve tam ekran pencerelere `platform.titleBar.height` payı eklensin, başlıktaki düğmelere `-webkit-app-region: no-drag` verilsin; ya da `minWidth` 960 olsun.
- **Çözüm (19 Kasım 2026):** temaya üst pay girdi: `platform.topInset` (telefonda `env(safe-area-inset-top)`, masaüstünde `max(güvenli alan, başlık çubuğu)`; `src/ui/theme/theme.ts`). Ekran sütunu (`Screen.tsx`), mobil kabuğun üst şeridi (`MobileShell.tsx`), beş tam ekran pencere (`belowTopInset`: kayıt formu, yedek, geri yükleme, geçiş anahtarı taşıma, Authenticator aktarma) ve ortada açılan pencerelerin kenar payı (`MuiDialog`) içeriği bunun altından başlatır; kurulum ve kilit sayfaları (`Page.tsx`) payı zaten bırakıyordu. `no-drag` gerekmedi: şeritte tıklanabilir öğe kalmadı. `minWidth` 960 seçilmedi: Windows'ta ekranın yarısına yapıştırmayı (%125'te 768 px) engellerdi. Test: `ui/theme.test.ts` (platform başına üst pay, ortadaki pencerenin payı). Denendi (760 px, `?arayuz=windows` ve `macos` önizlemesi, sürükleme şeridi ve sistem düğmelerinin alanı boyanarak): Windows'ta kasa listesi 64 px'ten, formun kapat düğmesi 56 px'ten başlıyor (şerit 40 px); Mac'te 76 ve 68 px (şerit 52 px).

#### A4. Düğme olarak çizilen öğeler Manrope değil, sistemin yazı tipiyle çıkıyor
- **Önem:** Orta · **Güven:** doğrulandı (kod; masaüstü kasa sayfasında 68 düğmenin 64'ü Arial ölçüldü)
- **Yer:** `src/ui/theme/theme.ts:115-130` (`MuiCssBaseline`'da `button { font: inherit }` yok, `MuiButtonBase`'de yazı tipi verilmemiş).
- **Etki:** `ButtonBase` ile çizilen her şey: kasa satırları, kenar çubuğu, filtre çipleri, ayar satırları, cihaz kartları, kod satırları, "N cihazda eşitlendi" etiketi, eklentinin hesap satırları ve hızlı eylemleri. Listedeki "Amazon" ile ayrıntı başlığındaki "Amazon" farklı yazı tipinde.
- **Öneri:** `MuiCssBaseline`'a `'button, input, select, textarea': { font: 'inherit' }` (ya da `MuiButtonBase` köküne `fontFamily: 'inherit'`).
- **Çözüm (2 Kasım 2026):** `MuiCssBaseline`'a `'button, input, select, textarea': { fontFamily: 'inherit' }` (`src/ui/theme/theme.ts`). Önerinin ilk yolu (`font: inherit`) denendi, seçilmedi: boyutla birlikte satır yüksekliğini de devralıyor (`normal` → 1,5), kasa satırı 54 px'ten 59 px'e, iPhone'un cihaz kartı 107 px'ten 122 px'e çıkıyordu; sadece aileyle satır 55 px, kart 117 px (Manrope'un satır yüksekliği Arial'ınkinden biraz büyük; alt satıra geçen yazı yok). Hiçbir satır yazısı tarayıcının varsayılan boyutuna (13,33 px) dayanmıyor (ölçüldü), boyutlar ve kalınlıklar değişmedi. Ölçüm (masaüstü, macOS görünümü; düğmelerin içindeki yazılı öğeler): kasa 181/185, Kodlar 6/11, Cihazlar 7/8, Ayarlar 11/12 öğe Manrope değildi, şimdi hiçbiri. Ekran görüntüleri (masaüstü kasa ve cihazlar, mobil kasa) önce ve sonra karşılaştırıldı. Test: `ui/theme.test.ts` (her platformda kural; tema çizilmeden denetlenir, bölüm 9.3).

#### A5. Klavye odağı görünmüyor
- **Önem:** Orta · **Güven:** doğrulandı (kod ve ekran görüntüsü)
- **Yer:** `src/ui/theme/theme.ts:131-133` (macOS ve iOS'ta `disableRipple`: MUI'nin odak göstergesi o dalga, yerine stil yok); `ButtonBase` satırlarında hiçbir platformda odak izi yok; odak stili yalnız `src/ui/components/Controls.tsx:38`, `:62`, `:176`, `:200` ve `src/ui/screens/LockScreen.tsx:70`'te.
- **Sorun:** masaüstünde ⌘K ve Tab ile gezinen kullanıcı nerede olduğunu göremiyor (WCAG 2.4.7).
- **Öneri:** temada `MuiButtonBase` köküne `'&.Mui-focusVisible': { outline: 2px solid primaryText, outlineOffset: 2 }`.
- **Çözüm (2 Kasım 2026):** temada `MuiButtonBase` köküne `'&.Mui-focusVisible': { outline: 2px solid primaryText, outlineOffset: -2 }` (`src/ui/theme/theme.ts`). Önerideki dışa çizilen iz (`outlineOffset: 2`) seçilmedi: ayar ve ayrıntı satırları ile menü seçenekleri taşanı kesen kartların içinde, kenardaki satırların izi kesilirdi; içe çizilen iz her yerde tam görünür. Kendi izini veren denetimler (`Controls.tsx`: simge düğmesi, anahtar, filtre çipi, geri bağlantısı; kilit ekranının düğmesi) kendininkini korur. Windows ve Android'de MUI düğmesinin odak dalgası da çıkıyordu (çizgiyle iki gösterge): kapatıldı (`disableFocusRipple`), tıklama dalgası kalır. Ölçüm (gerçek Tab basışlarıyla, masaüstü macOS görünümü): kasa ekranında 14 durağın 14'ünde iz yoktu, şimdi hepsinde var; Ayarlar'da 20 durağın hepsinde. Ekran görüntüleri: kasa satırı, kenar çubuğu, kartın içindeki ayar satırı, anahtar, Windows görünümünde düğme (yalnız çizgi), klavyeyle açılan menü (seçeneğin izi menünün kenarında kesilmiyor). Test: `ui/theme.test.ts` (her platformda). Bozma denemeleri (5) kırmızı.

#### A6. Mobilde bildirimler alt menünün üstüne biniyor
- **Önem:** Orta · **Güven:** doğrulandı (kod; ölçüm)
- **Yer:** `src/ui/App.tsx:43-48` (`anchorOrigin` alt orta; alt menü ve alt pay hesaba katılmıyor).
- **Ölçüm (390×844):** bildirim y 770–830, alt menü 746–810, alt pay 34: her kopyalamada "Parola kopyalandı" 2,5 sn alt menüyü örtüyor.
- **Öneri:** mobil kabukta bildirim alt menünün üstünde açılsın (`bottom: calc(env(safe-area-inset-bottom) + alt menü yüksekliği + 8px)`); alt menünün gizlendiği sayfalarda yalnız alt pay.
- **Çözüm (2 Kasım 2026):** bildirimin yeri ekranın altındaki sabit öğelerden hesaplanır (`src/ui/bottomLayout.ts`; `App.tsx › ToastPlacement` notistack kabının alt kenarını verir): mobilde alt menünün 8 px üstünde; kasa listesinde yeni kayıt düğmesinin de 8 px üstünde (önerideki yerde bildirim düğmenin sol alt köşesine biniyordu; Material'in kuralı da bildirimi yüzen düğmenin önüne çıkarmamaktır); alt menünün gizlendiği sayfalarda ve kilit, kurulum ekranlarında ana ekran çubuğunun payının 20 px üstünde; masaüstünde değişmedi (alttan 20 px, notistack'in kendi yeri). Alt menünün yüksekliği, gizlendiği sayfalar ve düğmenin yeri tek yerde (`MobileShell` ve kasa listesi oradan okur). Ölçerken iki sorun daha çıktı, ikisi de çözüldü: (1) notistack bildirimi kabın genişliğinde bir satıra koyup satıra satır içi stille `pointer-events: all` veriyordu: bildirim açıkken alt menünün beş öğesinin beşine, görünür kalan "Ayarlar"a da, dokunmak bildirime gidiyordu. Satır artık dokunmayı geçirir, dokunmayı yalnız görünen bildirim alır (temada `.notistack-SnackbarContainer > div`; satır içi stili ancak `!important` geçer). (2) Bildirim notistack'in verdiği alanın soluna yaslanıyordu: mobilde kısa bildirim 71 px, masaüstünde 36 px soldaydı; artık ortada (`Toast`). Ölçüm (390×844, iPhone payları; önce → sonra): kasada bildirim 776–824 → 612–660 (düğme 668'de başlar), alt menüyle kesişim 14 561 px² → 0, paya taşma 14 px → 0, yutulan alt menü öğesi 5 → 0; Kodlar'da iki satırlık bildirim 760–824 → 674–738 (alt menü 746'da); kayıt ayrıntısında 776–824 → 742–790 (pay 810'da başlar), ortadan uzaklık −71 → 0 px. Gerçek dokunmayla: bildirim açıkken satırın boş kısmına dokunmak alttaki kaydı açtı, bildirime dokunmak onu kapattı. Ekran görüntüleri (kasa, Kodlar, kayıt ayrıntısı; masaüstünde kısa bildirim) önce ve sonra karşılaştırıldı. Test: `ui/bottomLayout.test.ts` (alt menünün göründüğü sayfalar, alt menü ve düğmenin yalnız mobil kabukta, düğmenin yalnız kasa listesinde olması, bildirimin yeri) ve `ui/theme.test.ts` (satırın dokunmayı geçirmesi). Bozma denemeleri (12) kırmızı.

#### A7. Hata bildirimlerinde ham, İngilizce teknik ileti çıkabiliyor
- **Önem:** Orta · **Güven:** doğrulandı (kod)
- **Yer:** `src/app/VaultApp.ts:1364-1366` (`messageOf` `error.message`'ı olduğu gibi döndürüyor), `src/ui/AppContext.tsx:60-73` (`useRun`).
- **Görülen:** "Failed to execute 'writeText' on 'Clipboard': Document is not focused." (web, başsız tarayıcı). Aynı yol her platformda yerel katmanın iletisini olduğu gibi gösterir.
- **Öneri:** uygulamanın kendi (Türkçe iletili) hataları ayrı bir hata sınıfıyla işaretlensin; diğerlerinde genel bir Türkçe ileti gösterilip ayrıntı günlüğe yazılsın.
- **Çözüm (2 Kasım 2026):** kullanıcı için yazılan hatalar `UserError`'dır (`src/core/errors.ts`): eşleştirme, yedek dosyası ve parolası, doğrulama kodu, kimlik doğrulaması ve eklentinin masaüstü hatası ondan türer; `VaultApp`'ın 17 Türkçe hatası, kod aktarma, geçiş anahtarı taşıma, desteklenmeyen platform servisleri ve masaüstünün ana sürecindeki doğrulama (Touch ID, Windows Hello, polkit), dosya, Google girişi ve "Kasa cevap vermedi" hataları da. `messageOf` (`src/app/errorMessages.ts`) yalnız onların iletisini verir; diğer hatalarda yerine göre genel bir ileti çıkar ("Beklenmeyen bir hata oluştu."; eklentide "Kasa açılamadı.", eşleşmede "Eşleşme tamamlanamadı.", açılışta "Bu cihazdaki kasa okunamadı.") ve hata günlüğe yazılır; kullanıcı hatasının sebebi (`cause`) de. Sistemle konuşan sarmalayıcılar teknik hatayı kısa iletiyle sarar (`asUserError`): pano ("Panoya kopyalanamadı."; bulgudaki ileti), eşleşmede ağ ("Diğer cihaza ulaşılamadı."), dosya (`fileError`: kaydedilemedi, açılamadı, çok büyük), QR ("Tarayıcı açılamadı.", "Görüntüdeki QR okunamadı."), Google Drive ("Google Drive'a bağlanılamadı…"; bağlanırken kutuya yazılamazsa Google depolama alanının dolu olduğu ayrıca söylenir). Yerel katmanın Türkçe iletisi yalnız tanınan koduyla gösterilir (`kamera-izni`, `iptal`, Android'in `gecersiz`'i; "Dosya çok büyük." için iPhone ve Android eklentileri artık `buyuk` kodu verir). Eklentide Chrome'un İngilizce bağlantı iletisi ("Native host has exited.") yerine "Masaüstü uygulamasına ulaşılamadı." çıkar ("masaüstü kapalı" ayrımı değişmedi), açılır pencerenin üç bildirimi `messageOf`'la; masaüstünün köprüleri (Chrome, Mac uzantısı) teknik iletiyi göndermez, "İstek işlenemedi." der. Masaüstünde hatanın sınıfı köprüden geçemiyordu: E10'la birlikte çözüldü. Windows Hello'nun "açılamadı: <sebep>" iletisi belgelendiği gibi (7.9) sebebiyle kalır. Test: `app/errorMessages.test.ts`, `services/nativeErrors.test.ts`, `VaultApp.test.ts` (pano, eşleşme, Drive'a bağlanma, açılış), `extensionGateway.test.ts`, `authenticatorImport`, `passkeys`, `core/backup`, masaüstünde `secrets`, `windowsHello`, `polkit`, `autofillBridge`, `ChromeDesktopLinkService`. Bozma denemeleri (29) kırmızı.

#### A8. Yedek parolasının kuralı yazmaya başlayınca kayboluyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/ui/screens/BackupDialog.tsx:39-41` (`problem` hesaplanıyor, gösterilmiyor), `:116-122` ("En az 8 karakter" yalnız kutu boşken).
- **Sorun:** 8 karakterden kısa parolada "Yedeği kaydet" sebepsiz pasif. **Öneri:** kutu doluyken de `problem` gösterilsin.
- **Çözüm (20 Kasım 2026):** kutu doluyken kural güç çubuklarının altında yazar ("Yedek parolası en az 8 karakter olmalı."), kural tutunca kalkar. Ekran görüntüsüyle denendi (web, 390 px).

#### A9. Kayıt formunda "Kaydet" pasifken sebebi yazmıyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/ui/screens/RecordFormDialog.tsx:102` (ad ya da adres, ayrıca parola, kod ya da geçiş anahtarından biri gerekiyor). **Öneri:** eksik olanın altında kısa bir not.
- **Çözüm (20 Kasım 2026):** "Kaydet"in üstünde eksik olan yazar ("Kaydetmek için site adı ya da web adresi ve parola ya da iki adımlı doğrulama anahtarı gir."), not düğmeye `aria-describedby` ile bağlı; kod anahtarının hatası kendi kutusunun altında kalır. Ekran görüntüsüyle denendi (boş, ad yazılmış, tamam).

#### A10. Eklentide parolasız kayıt düzenlenemiyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/ui/extension/ExtensionApp.tsx:768` (`canSave` parolayı şart koşuyor; form kaydın kodu ya da geçiş anahtarı olduğunu göstermiyor).
- **Sorun:** yalnız kodlu ya da yalnız geçiş anahtarlı kayıtta "Kaydet" hep pasif, sebep yazmıyor. **Öneri:** `kayit-getir` "başka gizli alanı var" bilgisini de dönsün (o zaman parola şart olmasın) ya da form "Bu kaydı masaüstünde düzenle" desin.
- **Çözüm (20 Kasım 2026):** önerinin ilk yolu: `kayit-getir` isteğe bağlı `otherSecret` alanıyla gizli alanın olduğunu bildirir (anahtarın kendisi gitmez), `kaydet` böyle kayıtta parolasız güncellemeyi kabul eder. Form parolanın boş kalabileceğini ve "Kaydet" pasifken eksik olanı yazar. Test: `extensionGateway.test.ts` (eski kodla düştü). Form, eklentinin temasıyla geçici önizleme sayfasında ekran görüntüsüyle denendi.

#### A11. Eklentinin "Masaüstü uygulaması çalışmıyor" ekranındaki yol yanlış
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/ui/extension/ExtensionApp.tsx:170` ("Masaüstü › Ayarlar › Tarayıcı bağlantısı"; doğrusu "Ayarlar › Masaüstü › Tarayıcı bağlantıları", `SettingsScreen.tsx:143`, `:170`). O satır da yalnız onayları sıfırlar, köprüye ulaşılamıyorsa işe yaramaz.
- **Öneri:** uygulamayı yeniden açmayı (köprü kaydı açılışta yazılır) ve tarayıcıyı yeniden başlatmayı önersin.
- **Çözüm (20 Kasım 2026):** öneri uygulandı: "Codeyzer Pass'i menü çubuğundaki (Windows ve Linux'ta bildirim alanındaki) simgesinden kapatıp yeniden aç, sonra tarayıcıyı yeniden başlat." (`desktopPlace`). 25 Aralık 2026'da kayıt uygulama çalışırken de yenilenmeye başlayınca metin değişti: "penceresini … simgesinden aç; bağlantı kendiliğinden tamamlanır. Yine olmazsa uygulamayı kapatıp yeniden aç." (CHROME_EKLENTISI.md 6.3 › Kaydın zamanı).

#### A12. Platforma uymayan metinler
- **Önem:** Düşük · **Güven:** doğrulandı
- `src/ui/screens/AuthenticatorImportDialog.tsx:222`: Mac'te "Google Authenticator bu telefondaysa…".
- `src/ui/screens/SettingsScreen.tsx:180`: Windows ve Linux'ta tarayıcı bağlantılarını sıfırlama onayı "Mac'te tekrar onay ister" diyor; eklentideki `desktopPlace()` burada kullanılmamış.
- **Çözüm (20 Kasım 2026):** metinler tarafsız: "QR'ın ekran görüntüsünü de buradan seçebilirsin (Google Authenticator başka bir cihazdaysa görüntüyü bu cihaza aktar)." ve "yeniden bağlanmak için bu bilgisayarda tekrar onay ister" (sıfırlama yalnız masaüstünde). Ortak arayüz platformun adını bilmez.

#### A13. Geçiş anahtarını taşırken "Bu kayıt parolasıyla kalır" metni parolasız kaynakta da çıkıyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/ui/screens/MovePasskeyDialog.tsx:139-143` (kaynakta yalnız kod, bağlı uygulama ya da bilinmeyen gizli alan olabilir). **Öneri:** "Bu kayıt geçiş anahtarı olmadan kalır."
- **Çözüm (20 Kasım 2026):** öneri uygulandı: "Bu kayıt geçiş anahtarı olmadan kalır, sadece anahtar taşınır."

#### A14. Kasa listesinde satır düğmeleri kayıttan kayda yer değiştiriyor
- **Önem:** Düşük · **Güven:** doğrulandı
- **Yer:** `src/ui/screens/VaultScreen.tsx:218-227` (düğmeler alan doluysa çiziliyor: yalnız kodlu satırda kişi simgesi diğer satırlardaki parola düğmesinin yerine geçiyor). **Öneri:** sabit yuvalar ya da o satırda "kodu kopyala".
- **Çözüm (20 Kasım 2026):** satırda iki sabit yuva: kullanıcı adı yoksa boş yuva; parola yoksa okunabilen doğrulama kodu anahtarı varsa o anki kodu kopyalayan düğme (önerilerdeki "yalnız kodlu kayıtta kod kopyalama kısayolu" da), ikisi de yoksa boş yuva. Ekran görüntüsüyle denendi (parolalı, yalnız kodlu, kullanıcı adsız satırlar).

#### A15. 320 px'te kesilme ve taşma (360 px'te yok)
- **Önem:** Düşük · **Güven:** doğrulandı (ekran görüntüsü)
- Ayar anahtarlarının başlıkları kesiliyor ("Aynı ağda otomatik e…"; `SettingsScreen.tsx:285-289`); üç satıra kırılan eylem satırları sabit 48 px'ten taşıyor (`SettingsScreen.tsx:499-504`); "Zayıf" etiketi "Z…" oluyor. **Öneri:** satırlarda `height` yerine `minHeight`, başlığa iki satır izni.
- **Çözüm (20 Kasım 2026):** ayar satırlarında `height` yerine `minHeight` ve dikey pay; başlık iki satıra kadar kırılır, sağdaki değer tek satırda kalır. Etiket (`Pill`) kısalmaz, satırdaki başlık kısalır. 320 px'te öncesi ve sonrası ekran görüntüsüyle denendi.

#### A16. Bazı dokunma hedefleri 44 px'ten küçük
- **Önem:** Düşük · **Güven:** doğrulandı (ölçüm)
- Filtre çipleri 34 px (`src/ui/components/Controls.tsx:185-191`), kayıt ayrıntısındaki "N cihazda eşitlendi" etiketi 30 px.
- **Çözüm (20 Kasım 2026):** dokunma alanı en az 44 px (`MIN_TOUCH`, `src/ui/theme/styles.ts`). Filtre çipinin düğmesi 44 px, görünen çip 34 px: görünmez uzantı burada işlemedi, çiplerin satırı yatay kayar ve Chrome kaydırılan kapsayıcıda alt paya taşan alanı isabet denetimine katmıyor. "N cihazda eşitlendi" düğmesine görünmez uzantı (`touchArea`). Çip tarayıcıda ölçüldü (görünen 34 px; görünen sınırın 4 px üstüne ve altına dokunuş çipe düşüyor); eşitlenme etiketi tek cihazlı deneme kasasında görünmediği için ölçülmedi. Çip satırının kaydırma çubuğu gizlendi (çiplerin altında ince bir çizgi kalıyordu).

#### A17. Erişilebilirlik ayrıntıları
- **Önem:** Düşük · **Güven:** doğrulandı
- Kodlar ekranında her kod `aria-live="polite"` (`src/ui/components/OtpCode.tsx:51`): ekran okuyucu 30 sn'de bir bütün kodları okur.
- Onay pencerelerinde `aria-describedby` yok (`src/ui/components/ConfirmDialog.tsx:28-39`): açılınca yalnız başlık okunur, "kalıcı olarak silinir" gibi sonuç okunmaz.
- **Çözüm (20 Kasım 2026):** kod `aria-live` değil, istenince okunur; onay penceresinin iletisi `aria-describedby` (kimlikler `useId` ile benzersiz). Tarayıcıda denetlendi: Kodlar ekranında `aria-live` yok, "Bu cihazdaki kasa silinsin mi?" penceresinin açıklaması iletisi.

#### A18. Küçük görsel ve akış eksikleri
- **Önem:** Düşük · **Güven:** kısmen doğrulandı
- Arama kutusunun temizleme düğmesi tarayıcının mavi ×'i (`src/ui/components/Controls.tsx`, `type="search"`; rapor).
- Masaüstünde yeni kayıt ayrıntıda açılıyor ama liste ona kaymıyor (`DesktopVault.tsx`'te `scrollIntoView` yok).
- Eklentideki "Parola üret" panoya yazamazsa bir şey demiyor (`src/ui/extension/ExtensionApp.tsx:467-469`, `.catch` yok).
- **Çözüm (20 Kasım 2026):** arama kutusunda tarayıcının × düğmesi gizli, yerine temanın "Aramayı temizle" düğmesi (44 px). Masaüstünde seçilen kayıt listede görünür: henüz çizilmemiş parçadaysa o parça da çizilir, satırı görünür alana kayar, zaten görünüyorsa liste kıpırdamaz. Eklentide "Parola üret" panoya yazamazsa "Parola panoya kopyalanamadı." der. Arama ve masaüstü listesi tarayıcıda denendi (16 kayıtlı kasada liste yeni kayda kaydı); pano hatası denenmedi.

### Öneriler (bulgu değil)
- **Liste ve arama:** sayılar metin gibi sıralanıyor ("Ankara Kargo 104", "26"dan önce; `src/app/recordView.ts:92-93`, `localeCompare(..., { numeric: true })`). Arama sürerken çip sayıları bütün kasayı gösteriyor ("Sonuç yok." yanında "Tümü · 144"); "Sonuç yok"a "aramayı temizle" ve "bu adla yeni kayıt". **Çözüm** (20 Kasım 2026): üçü de yapıldı (`sortRecords` `numeric`, çip sayıları aramanın sonuçlarından, `NoResults`; ARAYUZ_KURALLARI 5.4).
- **Kayıt formu ve ayrıntı:** mobil formda "Kaydet" uzun formun en altında kalıyor (yapışkan alt çubuk ya da başlıkta Kaydet); silmeden sonra "Geri al"; formdaki "Üret" düzenlemede eski parolanın üstüne sorusuz yazıyor; ayrıntıdaki "Çok Güçlü · 63 karakter" parolanın uzunluğunu ekrana bakana veriyor; masaüstünde kesilen başlığa `title` ipucu; yalnız kodlu kayıtta kod kopyalama kısayolu; geçiş anahtarı satırında sitenin kullanıcı adı; adsız kaydın avatarı küçük harf ("r"; `toLocaleUpperCase('tr')`). **Çözüm:** hepsi yapıldı: yapışkan alt çubuk (Kaydet ve Vazgeç yan yana, eksik notuyla), silince 6 sn "Geri al" (`VaultApp.restoreRecord`), düzenlemede "Üret" önce sorar, ayrıntıda parola gizliyken güç etiketi uzunluk yazmaz, masaüstü listesinde başlık ipucu (ayrıntının başlığında vardı), geçiş anahtarı satırında kullanıcı adı, büyük baş harf; kod kopyalama kısayolu A14'le geldi (ARAYUZ_KURALLARI 5.1, 5.3, 5.5).
- **Cihazlar:** cihaz penceresindeki "Saat · Saati 7 dk ileri" tekrar ediyor ve sonucu söylemiyor ("Saat farkı: 7 dk ileri · doğrulama kodları tutmayabilir"); pencerede bekleyen değişiklik durumu da gösterilebilir (kartta var); Mac'teki "Bilgisayardaki kodu okut" belirsiz, Mac de bilgisayar ("Diğer bilgisayarın ekranındaki kodu okut"). **Çözüm:** pencerede "Saat · 7 dk ileri · doğrulama kodları tutmayabilir" (kart "Saati 7 dk ileri" der) ve kartın durumu "Durum" satırında, bekleyenin ne olunca gideceğiyle; düğme "Yeni bilgisayarın ekranındaki kodu okut" (kodu gösteren, katılacak yeni bilgisayardır; çekirdeğin iletisi ve belgeler de).
- **Ayarlar ve durum:** tıklanmayan "Kurtarma anahtarı · Yakında" satırı kısa bir açıklamaya dönüşebilir ya da gizlenebilir; otomatik kilit menüsü değerin değil satırın solunda açılıyor; eşitlemeyi durduran izin varken etiketin "Eşitlendi" demesi çelişkili ("Eşitleme durdu"). **Çözüm:** "Yakında" satırı kaldırıldı (yedek penceresindeki "seçeneği gelecek" cümlesi de; mağaza incelemesi de yer tutucu istemez); menü değerin altında, sağda açılır; izin varken etiket "Eşitleme durdu" değil "Son eşitleme · Telefon, 5 dk önce" der: eşitlemeyi durduran izin tek yolu durdurur (yerel ağ izni kapalıyken iCloud çalışır), "durdu" çoğu zaman yanlış alarm olurdu (POSTA_VE_BULUT 3.9).
- **Eklenti:** sayfadan alınan parola yeni kayıt formunda baştan açık görünüyor (`src/ui/extension/ExtensionApp.tsx:764`). **Çözüm:** baştan gizli (CHROME_EKLENTISI 6.1).

## Ek A. Eşitleme benzetimi

Gerçek `VaultApp`, `SyncEngine` ve `SyncCoordinator`; ağ ve iCloud bellek içi (`NetworkHub`, `MemoryCloud`); dört Apple cihazı (Mac, iPhone, iPad, MacBook), 50 kayıt (bir senaryoda 500), ML-KEM kapalı. 30 sn'lik zamanlayıcılar elle, saat ileri alınarak sürüldü. Betikler geçici; çözümlere başlamadan ölçüm testi olarak depoya alınabilir, böylece her düzeltmeden sonra aynı rakamlar yeniden ölçülür.

| Senaryo | Gereken | Olan |
|---|---|---|
| Evde, hepsi açık, boşta 1 dk | hiçbir şey | 12 etkileşimli tur; cihaz başına 3 posta ve 6 zarf isteği (~32 KB; 500 kayıtta ~250 KB), 15 tam çözme, 15 `refresh`, `giden` 6 ve `esitleme` 6 yazma |
| Evde, hepsi açık, Mac'te 1 değişiklik | 3 tur | 9 mektup mühürlendi (6'sı aktarma); sonraki 2 dk'da boşta 24 tur, 120 tam çözme |
| Evde, iPhone ve iPad kilitli, Mac'te 1 değişiklik (+2 dk) | kilitli iki cihaza birer mektup | 5 mektup (MacBook 2 aktardı), kilitli cihazlarda 2'şer kopya; Mac'te `giden` 14, `esitleme` 15 yazma; toplam 92 `refresh` |
| Aynı evde iPhone ve iPad kilidi açılınca | gelen kutusunu birleştirmek | 4 aktarma mektubu (herkeste olan değişiklik), iCloud'dan 5 durum mektubu, 5 tur |
| Evden uzakta (sadece iCloud), hepsi açık, Mac'te 1 değişiklik | 3 mektup | 9 güncelleme ve 9 durum mektubu iCloud'a |
| İlan, 4 Apple cihazı boşta 2 dk | değişmemesi | cihaz başına 6 yenileme, 6'sında da TXT farklı |
| İlan, 2 Android + Mac + iPhone, NSD'nin yeniden kaydı taklit edilince | — | zamanlayıcı olmadan 10 sn'de 483 tur |

**E2–E6'dan sonra** (2 Kasım 2026). Benzetim ölçüm testi olarak depoda: `src/__tests__/app/syncLoad.test.ts` (aynı dört cihaz ve 50 kayıt; `ESITLEME_RAPOR=1` rakamları yazdırır). Boşta senaryo 10 dakika sürüyor. Değişiklik senaryoları değişiklikten sonraki 2 dakikayı da sayıyor.

| Senaryo | Önce | E2, E4, E5 ve E6'dan sonra | E3'ten sonra |
|---|---|---|---|
| Evde, hepsi açık, boşta 10 dk | 120 tur; 120 posta ve 240 zarf isteği (~1,3 MB); 600 tam çözme; cihaz başına 150 arayüz bildirimi, `giden` 60 ve `esitleme` 60 yazma | 0 tur; 12 kısa yoklama (~6 KB); 0 tam çözme; cihaz başına 6 bildirim, `giden` 0 ve `esitleme` 1 yazma | aynı |
| Evde, hepsi açık, Mac'te 1 değişiklik (+2 dk) | 9 mektup; sonraki 2 dk'da 24 tur, 120 tam çözme | 9 mektup (6'sı aktarma); 9 posta isteği (~16 KB); 0 tur; 0 tam çözme | 3 mektup; 3 posta isteği (~6 KB); alan cihazlarda `giden` yazması yok |
| Evde, iPhone ve iPad kilitli, Mac'te 1 değişiklik (+2 dk) | 5 tur; 31 posta ve 10 zarf isteği (~167 KB); 54 tam çözme; Mac'te `giden` 14, `esitleme` 15 | 0 tur; 5 posta isteği (~9 KB); 0 tam çözme; kilitli cihazlarda 2'şer kopya; Mac'te `giden` 4, `esitleme` 1 | 3 mektup; 3 posta isteği (~6 KB); kilitli cihazlarda 1'er kopya; MacBook'ta `giden` yazması yok |
| Aynı evde iPhone ve iPad kilidi açılınca (+2 dk) | 4 aktarma mektubu; iCloud'dan 5 durum mektubu; 5 tur | 4 aktarma mektubu; 6 posta isteği (~8 KB); 0 durum mektubu; 0 tur; kilit açılışında cihaz başına 1 tam çözme | 0 mektup; 6 posta isteği (~3 KB); kilit açılışında cihaz başına 1 tam çözme |
| Evden uzakta (sadece iCloud), Mac'te 1 değişiklik (+2 dk) | 9 güncelleme ve 9 durum mektubu: 18 bulut mektubu (~56 KB); 32 tam çözme | 9 güncelleme (6'sı aktarma) ve 3 kısa durum mektubu: 12 bulut mektubu (~13 KB); 0 tam çözme; sonraki 2 dk'da hiçbir şey | 3 güncelleme ve 3 kısa durum mektubu: 6 bulut mektubu (~6 KB); alan cihazlarda `giden` yazması yok; sonraki 2 dk'da hiçbir şey |

## Ek B. Baktık, sağlam

- Çekirdek (JS): ilkeller (her şifrelemede rastgele 12 baytlık IV, dışa aktarılamaz anahtarlar, sabit zamanlı HMAC denetimi), `LocalCipher`'ın AAD'si, zarf (gönderen bilgisi geçici ECDH'yle gizli, içerik statik ECDH'yle doğrulanmış; AAD geçici anahtarı, ML-KEM özetini ve göndereni bağlıyor), ML-KEM sarmalayıcısı (uzunluk denetimleri, örtük ret), sıkı base64url, HLC ve son yazan kazanır, imzalı cihaz listesi (ML-KEM anahtarı yalnız cihazın kendi işleminden), eşleştirme (tek kullanımlık, 5 dk, HMAC kanıtı, güvenlik kodu; ters yönde onay bilgisayarda), posta çerçevesi (cevap isteğe bağlı, yansıtmaya karşı gönderen denetimi), şifreli yedek (PBKDF2 600 000 tur, başlık AAD'de, NFC).
- Swift ve Kotlin'deki zarf, posta ve kasa biçimleri JS ile birebir (HKDF bağlamları, AAD, JSON kaçışları, karma mühürde özetlerin bağlanması, CryptoKit'te tohumla açık anahtarın eşleşmesi, P-256 nokta doğrulaması).
- Android: Keystore (RSA-OAEP ile sarma, API 30+'da her kullanımda doğrulama ve `CryptoObject`, arka plan yolu yalnız `.ag-sirlari`), dosyalar `noBackupFilesDir`'de, düz metin trafik kapalı, dışa açık tehlikeli bileşen yok.
- iPhone: kasa öğeleri `.userPresence` ve `WhenPasscodeSetThisDeviceOnly`, dosyalar `completeUntilFirstUserAuthentication`, pano `localOnly` ve süreli, geçiş anahtarında `rpId` ve izinli anahtar denetimi, Google girişi PKCE ve `state`'le.
- Electron: fuse'lar, uzaktan hata ayıklama reddi, `contextIsolation` ve `sandbox`, IPC'de gönderen çerçeve denetimi, `app://`'da yol kaçışı denetimi, izinlerde yalnız kamera ve pano.
- Chrome köprüsü: 32 baytlık istemci anahtarının özeti `timingSafeEqual` ile karşılaştırılıyor, onaysız istemci reddediliyor, köken Chrome'un verdiği değer, soket 0600, `hesaplar` ve `oneriler-tazele` Chrome'a kapalı, listelerde parola ve kod anahtarı yok.
- Chrome eklentisi: sayfa kimliği (belge başına 128 bit) arka planda ve içerik betiğinde denetleniyor, doldurma yalnız hedef çerçeveye gidiyor; site her zaman Chrome'un bildirdiği gönderen adresinden ya da çerçevenin kendi betiğinden, parola istenmeden önce hesap çerçevenin sitesine karşı yeniden doğrulanıyor (kod kipinde kod şartı). Gönderen denetimleri yerinde (sekme, çerçeve numarası, http(s), `inline.html` ve `kaydet.html` öneki); `ikinci-adim-hatirla` yalnız eklentinin en üst sayfasından; dışarıdan mesaj yolu yok; `storage.session` içerik betiklerine kapalı. Kapalı gölge kökü, `all: initial`, en üst katman; liste `textContent` ile çiziliyor, simge yalnız `data:image`; hesap ve kaydetme düğmelerinde IntersectionObserver v2 ve 400 ms koruması. Doldurma tarayıcının kendi değer atayıcısıyla, değer niteliğe yazılmıyor, olaylarda `isTrusted` denetleniyor; yakalamada yalnız kullanıcının yazdığı ve değişmemiş değer. Yerel bağlantıda istek kimliği, zaman aşımı ve boşta kapanma, köprüde 64 KB istek sınırı; 6.14'teki izin akışı başka eklentinin ya da kuruluş ilkesinin ayarına dokunmuyor.
- Arayüz: yedekten geri yüklemede ne olacağı sayılarla önceden gösteriliyor, yanlış parola ve kurcalanmış dosya aynı açık iletiyle reddediliyor; eşleştirmede iki ekranda aynı güvenlik kodu, bekleme ve onay ekranları net; cihaz kartlarındaki bekleme ipuçları anlaşılır ("2 değişiklik iCloud'da bekliyor · O cihaz internete bağlanınca alır"); geri alınamayan işlemlerin hepsinde onay var, `window.alert` ve `window.confirm` yok; "şifre" yalnız şifreleme anlamında (5.9); uzun Türkçe adlar üç noktayla ya da kırılarak düzgün, yatay kaydırma yok; güvenli alan payları, 960 px sınırı ve yatay tablet düzgün; boş ekranlar açık, kopyalama bildirimi silinme süresini söylüyor; eklentinin kapalı, eşleşmemiş ve kilitli durumları ayrı ve net, açılınca odak arama kutusunda.
- Otomatik doldurma: Android'de AutoSpill önlemi (tarayıcıya yalnız Google'ın listesindeki imzayla güven), doldurma ekranı dışa kapalı ve `FLAG_SECURE`, uygulamanın kendi ekranları doldurmaya kapalı, gelen kutusu kilitle yazılıyor; Kotlin ve Swift çözücüleri `LocalCipher`'la birebir; kayıtlara (log) site ya da kullanıcı adı yazılmıyor; JS aynı öneri listesini ikinci kez yazmıyor (`src/app/autofill.ts`).
- Ağ ilanında cihaz kimliği, adı ya da anahtarı yok; etiketler eş başına ve 10 dakikalık döneme bağlı.

## Ek C. Chrome eklentisinin yükü

İnceleme sırasında başsız Chrome'da ölçüldü (Apple Silicon). Her çerçeveye 22 KB'lık `contentScript.js` yükleniyor; sayfa yüklenirken tarama, gözlemci, zamanlayıcı ve mesaj yok (sayfa odaklı bir kutuyla açılırsa en çok 5 deneme × 2 tarama).

| Dinleyici (her çerçevede) | Ne zaman iş yapıyor | Ne yapıyor |
|---|---|---|
| `focusin` | odak bir kutuya gelince | iki tam belge taraması; giriş olmayan kutularda da (arama kutusu) |
| `pointerdown` | hedef odaktaki kutuysa | iki tarama |
| `keydown` | Enter'da | formun ya da en çok 10 üst öğenin kutuları ve görünürlük |
| `input` | her tuşta | `WeakMap`'e değer (ucuz) |
| `click` | yazısında gönderme sözcüğü olan düğmede | en çok 10 üst öğe tarama |
| `submit` | form gönderiminde | formun kutuları ve sınıflandırma |
| `scroll`, `resize` | yalnız odakta giriş kutusu varken | `requestAnimationFrame`'de konum: `getBoundingClientRect`, 4–5 `elementsFromPoint` |
| `message` | her `postMessage`'da | C13 |

Odak başına iki taramanın toplamı: 10 bin öğe ve 20 kutu 3,4 ms; 50 bin öğe 9,3 ms; 100 bin öğe 18,1 ms; parola kutusu olmayan büyük form C1'de.

| Eylem | Sayfada | Masaüstüne |
|---|---|---|
| Sayfa yükü | iş yok | 0 |
| Boş giriş kutusuna ilk odak (kutu başına bir kez) | 2 tarama, arka plana 1 mesaj | `durum`, simgeli `site-hesaplari` |
| Liste açılınca | `GET_TAB_INFO` (2 tarama) | 2 istek |
| Listeden doldurma (baştan sona) | ~11 tam tarama | 8 istek |
| Kaydetme | yakalama; öneri için en çok 24 × 500 ms deneme | `durum`, `site-hesaplari`, en çok 10 `kimlik-bilgisi`; karar üç kez verilir, toplam en çok ~36 |

Her yerel istek uygulamaya ayrı bir soket bağlantısı açıyor. Köprü süreci ilk istekte başlıyor, son cevaptan 30 sn sonra kapanıyor; eşleştirilmemiş tarayıcı hiç bağlanmıyor. Açılır pencere açıkken 3 sn'de bir `durum` soruluyor. Arka plan çalışanında kalıcı zamanlayıcı ya da alarm yok; onu uyandıranlar kullanıcı eylemiyle gelen mesajlar, açık liste, öneri ve açılır pencere, `permissions.onAdded`, açık yerel bağlantı ve ikinci adım süresince `webNavigation` (C4).

## Çözüm sırası

İlke: önce parolayı yanlış yere götürebilen ve veri kaybettiren bulgular, sonra cihazı arkada yoranlar ve eşitlemeyi şişirenler, sonra doğruluk, en son görünüm; küçük ve kolay denenen işler aynı önemdeki büyük işlerin önüne geçer. Her adım kendi testleriyle gelir, davranışı değişen yer belgede de güncellenir (AGENTS.md'nin haritasındaki alt belgede), çözülen bulgunun durumu "çözüldü" olur. Telefonda ya da Windows'ta denenmesi gerekenler adımda yazılır.

1. **E1:** ilan bir dönem içinde değişmesin (küçük, JS; Android'deki olası tur döngüsünü keser). Test: aynı dönemde `advertisement()` hep aynı; ilan benzetimi.
2. **C2, O1:** parola şifrelenmemiş sayfaya ve uygulama içi tarayıcıdaki başka siteye gitmesin (eklenti, masaüstü geçidi, Android). Test: eklenti birim ve tarayıcı testleri, Android birim testleri; cihazda bir uygulamanın kendi tarayıcısında denenmeli.
3. **A1, A2:** veri kaybı: form sorusuz kapanmasın; tek cihazlı kasada silme uyarısı ve yedek düğmesi.
4. **C1, C4:** eklenti sayfayı dondurmasın, arka plan çalışanı her sayfa yükünde uyanmasın. Test: ölçüm sayfası ve çalışanın dinleyicisi tarayıcı testlerine.
5. **E2, E4, E5, E6:** boşta eşitleme ve gereksiz iş. Önce Ek A'daki benzetim depoya ölçüm testi olarak girer (boşta dakikada tur, mektup, tam çözme ve disk yazması sınırlarıyla), düzeltmeler o testi tek tek geçirir. Kısa özetle başlayan tur eşitleme mesajına isteğe bağlı bir alan ekler; eski sürümlerle uyum korunur, biçim sürümü artmaz.
6. **E3:** aktarma (N−1)²'den N−1'e insin (mektuba bırakıldığı eşler yazılır); benzetimle ölçülür.
7. **O3, C5, C3:** iPhone gelen kutusunda mektup kaybı, eklentide bellekte kalan parolalar, uzun adresler.
8. **G1, G4, G3:** Windows köprüsü pipe'ın sahibini denetlesin (Windows'ta denenmeli); cihaz kilidi sonradan kurulunca anahtar doğrulamaya bağlansın (telefonda denenmeli); çıkarılan cihazın eklediği cihazlar gösterilsin.
9. **O2, O4, O5, O6, O7:** telefon ve Mac'te otomatik doldurmanın kalan doğruluk ve yük bulguları.
10. **C6–C14:** eklentinin kalanları.
11. **A3–A7, E10, E11:** arayüzün orta bulguları (dar masaüstü penceresi, yazı tipi, odak, bildirim yeri, hata iletileri). E10 ve E11 A7'yle birlikte çözülür: üçü de hatanın katmanlar arasında taşınmasıdır (masaüstü köprüsü, telefonun Drive sarmalayıcısı).
12. **E12:** iCloud'dan giden değişiklikte "eşitlendi" göstergesi gecikmesin (cihaz denemesinde bulundu). Test: iCloud benzetiminde bildirimi gelmeyen gönderen, kasası açık alıcının işlediği değişikliği yarım dakikada "eşitlendi" görür; kilitli alıcıda "kasası açılınca işlenecek" kalır; iki dakikadan sonra kutuya yeniden yedek aralıkla bakılır. iPhone hücresel ağdayken denenmeli.
13. **E7, E8, G5–G10, O8–O13:** yoklama aralıkları, düşük güvenlik bulguları ve küçükler.
14. **A8–A18 ve öneriler:** arayüz ayrıntıları.
15. **G2:** Windows'ta yapıldı (3 Kasım 2026; kilit ekranındaki kayıp anahtar çıkış yoluyla birlikte), 7.9'daki "macOS'taki gibi" ifadesi düzeltildi. Windows 10'da kurulum paketiyle taşıma, eklentiden kilit açma ve PIN sıfırlanınca çıkış yolu denendi. Linux (30 Kasım 2026): anahtar `systemd-creds` ile sistemin anahtarına ve TPM'e mühürlü, mührü pkexec'in sorduğu root yardımcısı açar; kod ve testler yazıldı, Ubuntu ve Fedora'da denenecek (AGENTS.md 7.10'daki deneme planı).

## İkinci inceleme: güvenlik (27 Kasım 2026)

Soru: kasadaki parolalar, kullanıcı fark etmeden dışarı çıkabilir mi? Üç ayrı salt okunur inceleme: Chrome eklentisi ve masaüstü köprüsü; Android ve iOS'ta otomatik doldurma, kaydetme ve geçiş anahtarları; eşitleme, eşleştirme, bulut posta kutuları, yedek ve masaüstünün sertleştirilmesi. Önceki incelemenin çözülmüş bulguları dışarıda bırakıldı. Yüksek önemli bulgular kodda ayrıca doğrulandı. İnceleme sırasında var olan testler koştu: eklenti 88, eşleştirme ve posta 41, otomatik doldurmada kaydetme 45; hepsi geçti.

Sonuç: ağdaki ya da bulut hesabını ele geçiren biri parolaları okuyamaz; zarf, eşleştirmenin kanıtı ve imzalı cihaz listesi sağlam. Fark edilmeden çıkış yolları:
- kasası açık cihaza kısa fiziksel erişim (H1);
- masaüstünde aynı kullanıcının programı (H2, H3, H20 ve 6.8'in kabul edilmiş riski);
- Android'de kullanıcıyı yanıltan bir uygulama (H4);
- panoda kalan parola (H6);
- zayıf parolalı yedek dosyası (H9).

Teslimi sessizce engelleme (H7, H8) içeriği açmaz. Ama bir cihazın listeden çıkarılmasının yayılmasını geciktirebilir.

| No | Önem | Bulgu | Güven | Durum |
|---|---|---|---|---|
| H1 | Yüksek | Yeni cihaz eklemek kimliği yeniden sormuyor, diğer cihazlara haber verilmiyor | doğrulandı | çözüldü |
| H2 | Yüksek | Masaüstü: paketli uygulamanın hata ayıklama yasağı tek tireli yazımla atlanıyor | doğrulandı | çözüldü |
| H4 | Yüksek | Android: doğrulanmamış uygulamanın bildirdiği alan adı doğrulanmış gibi gösteriliyor, seçilen hesap sorusuz doluyor | doğrulandı | çözüldü |
| H3 | Orta | Masaüstü: test ve geliştirme kiplerinin kapısı programın adı (`app.isPackaged`) | doğrulandı | çözüldü |
| H5 | Orta | Telefonda siteye uymayan hesap uyarısız dolduruluyor (C10'un karşılığı) | doğrulandı | çözüldü (Mac uzantısında da) |
| H6 | Orta | Pano: masaüstünde ve eklentide parola silinmiyor; Android'de gizli işaret yok, silme çoğu zaman çalışmıyor | doğrulandı | çözüldü (Linux'ta işaret yok) |
| H7 | Orta | Bulut kutusu: kaybolan mektup "ulaştı" sayılıyor, sahte zarflar gelen kutusunu boşaltıyor, okur işareti doğrulanmıyor, indirmede boyut sınırı yok | doğrulandı (zincir olası) | çözüldü (okur işaretinin imzası bilerek yok) |
| H8 | Orta | Posta isteğinde tekrar koruması yok: kaydedilmiş `getir` isteği mektupları "bırakıldı" saydırıyor | doğrulandı | çözüldü |
| H9 | Orta | Yedek parolasında güç alt sınırı yok | doğrulandı | çözüldü |
| H10 | Orta | Mac: kasa dosyaları ve safeStorage anahtarı Time Machine yedeğine giriyor | doğrulandı (yedeğe girmesi olası) | çözüldü (Time Machine dışlandı; anahtar güvenlik çipine bağlı) |
| H11 | Orta | Android: kaydetme uygulamayı aynı kullanıcı adı ve parolalı ilgisiz kayda sorusuz bağlıyor, güncellemeler geri alınamıyor | doğrulandı | çözüldü (kaydederken sorulur; eski parola saklanmaz, 5 dakika geri alınır) |
| H12 | Orta | Android: kaydetmenin site ve uygulama bilgisi, uygulamanın değiştirebildiği istemci durumundan okunuyor | olası | çözüldü |
| H13 | Orta | Eklenti: alan içi listenin tıklatma koruması taşıma ve klavyeyle aşılıyor | doğrulandı | çözüldü (liste yalnız tıklayınca ya da yazınca açılır; kalanlar bölümde) |
| H14 | Düşük | Eklenti: doldurma odaktaki kutunun formuna değil en yüksek puanlı forma gidiyor, formun hedefine bakılmıyor | doğrulandı | çözüldü (kalanlar bölümde) |
| H15 | Düşük | Eklenti: ikinci adım aynı sitenin başka kökenindeki görünmez çerçeveye yazıyor | doğrulandı | çözüldü (kalanlar bölümde) |
| H16 | Düşük | Eklenti: kaydetme önerisini sayfa açtırabiliyor, var olan parola eziliyor, eskisi tutulmuyor | doğrulandı | çözüldü (eski parola saklanmaz, 5 dakika geri alınır; kalanlar bölümde) |
| H17 | Düşük | Paketli köprü geliştirme eklenti kimliğini de kabul ediyor | doğrulandı | çözüldü (dağıtılan paket yalnız mağaza eklentisi; geliştirme eklentisi geliştiricinin kendi derlemesinde) |
| H18 | Düşük | Windows: köprü pipe'ı uzak istemciyi reddetmiyor, güvenlik tanımlayıcısı varsayılan | olası | çözüldü (H23 ile) |
| H19 | Düşük | Ters yönde eşleştirmede güvenlik kodu taahhütsüz ve 20 bit | doğrulandı | çözüldü (bilgisayarın teklifi seçtikten sonra ürettiği sayı koda girer; telefon kodu selam gelince gösterir) |
| H20 | Düşük | Mac ağ yardımcısının üst süreç denetimi atlatılabiliyor (G10'un eksiği) | olası | çözüldü (başlatma kısıtı, yalnız çekirdeğin adları, geliştirme derlemesi iCloud'un geliştirme ortamında; kalanlar bölümde) |
| H21 | Düşük | Android: ana uygulamada ekran koruması (`FLAG_SECURE`) yok | doğrulandı | çözüldü (varsayılan korumalı; Ayarlar'da açıklamasıyla izin) |
| H22 | Düşük | Android: güvenilen tarayıcı listesi geniş; geliştirme imzası bir girişte "yayın" | olası | çözüldü (iki kat: kararlı olmayan ve az bilinen tarayıcıya kullanıcının izniyle; geliştirme imzası hiçbir yerde) |
| H23 | Orta | Chrome köprüsü: aynı kullanıcının programı sokete doğrudan bağlanabiliyor ya da imzalı köprüyü kendisi başlatabiliyor (6.8'in genişleyen kısmı) | doğrulandı | çözüldü (Mac, Windows; macOS 14 ve sonrasında başlatma kısıtıyla) |

#### H1. Yeni cihaz eklemek kimliği yeniden sormuyor, diğer cihazlara haber verilmiyor
- **Güven:** doğrulandı
- **Yer:**
  - `src/app/VaultApp.ts` › `startInvite` ve `addDeviceFromCode`: ters yönde karar sorusuz `true`.
  - `src/app/SyncCoordinator.ts`: onaydan sonra `pairWith` ve `startSync`, yani bütün kasa yeni cihaza gider.
- **Sorun:**
  - Kasası açık cihaza yarım dakika erişen biri kendi cihazını ekler: normal yönde iki ekran da onun elindedir, ters yönde telefon hiç onay sormaz.
  - Cihazı bütün kasayı alır (parolalar, doğrulama kodu anahtarları, geçiş anahtarları), listeden çıkarılana kadar sonraki değişiklikleri de alır.
  - Cihazın adı ve türü onun kendi beyanıdır; hiçbir cihazda bildirim çıkmaz.
  - AGENTS.md'nin "bütün kasayı dışarı çıkaran iş kimliği yeniden doğrular" kuralı yedeğe ve silmeye uygulanmış, eşleştirmeye uygulanmamış.
- **Öneri:**
  - Davet açılmadan ve QR okutulunca kimlik yeniden sorulsun, reddedilirse bir şey olmasın.
  - Listeye yeni cihaz girince her cihazda kalıcı bildirim çıksın: "Mac, 'iPad'i ekledi · tanımıyorsan çıkar".
  - Cihazlar ekranında ekleyen cihaz ve tarih görünsün.
  - Ters yönde telefon da bilgisayarın adını ve kodunu gösterip onay istesin.
- **Çözüm (27 Kasım 2026; KASA_VE_ANAHTARLAR.md 3.5):**
  - Cihaz ekleme ekranı açılırken kimlik yeniden doğrulanır (`startInvite`, yedekteki gibi anahtar deposunun okunması). Reddedilirse kod gösterilmez. O ekranda okutulan ters yön kodu için yeniden sorulmaz, açık davet yokken okutulursa sorulur. Aynı anda gelen çağrılar tek pencereyi paylaşır, doğrulama sürerken ekrandan çıkılırsa davet açılmaz.
  - Ters yönde telefon da bilgisayarın adını ve aynı güvenlik kodunu gösterip onay ister (`askDecision`).
  - Listeye giren cihaz, ekleyen dahil her cihazda "Tamam" denene kadar kasa ve Cihazlar ekranında bildirilir. Her cihaz tanıdığı cihazları kendi deposunda tutar (`bilinen-cihazlar`).
  - Cihazın ayrıntısında ekleyen ve tarih görünür. Biçim değişmedi: imzalı ekleme işlemlerinden çıkarılır (`DeviceRegistry.introducer`).
  - Testler: çekirdekte ekleyenin bulunması (kurucu, duyurusuz kurucu, eski üyenin eklediği, kasa dışından imza, çıkarılan ekleyen); uygulamada kimliğin sorulması ve reddi, tek pencere ve ekrandan çıkma, ters yönde telefonun onayı ve reddi, bildirim ve "Tamam", dosyasız açılış. Arayüz başsız Chromium'da üç sekmeyle (`?profil=2`, `?profil=3`) gerçek eşleşmeyle görüntülendi.
- **Kalan:** cihazın parolasını bilen biri yine cihaz ekleyebilir; bildirimi ekleyen cihazda kapatabilir ama diğer cihazlarda görünür. Tek cihazlı kasada bildirim yalnız o cihazdadır.

#### H2. Masaüstü: paketli uygulamanın hata ayıklama yasağı tek tireli yazımla atlanıyor
- **Güven:** denetimin darlığı kodda doğrulandı. Tek tireyi anahtar saymak Chromium'un (`base::CommandLine`) bilinen davranışı.
- **Sorun:**
  - `desktop/src/main.ts` yalnız `process.argv`'de `/^--remote-debugging-(port|pipe)/`'u arıyordu.
  - Chromium `-remote-debugging-port`'u, Windows'ta `/remote-debugging-port`'u ve büyük harfli yazımı da anahtar sayar.
  - Mac'te aynı kullanıcının programı imzalı uygulamayı bu anahtarla yeniden başlatıp CDP'ye bağlanabilirdi. Kullanıcı kilidi Touch ID'yle açınca bellekteki kasaya ulaşırdı; anahtar zinciri gerçek uygulamaya soru sormaz.
  - Aynı kökten: `NODE_EXTRA_CA_CERTS` ve vekil sunucu ortam değişkenleri süzülmüyor, Drive belirtecinin yenilenmesine araya girilebilir (düşük, olası; açık).
- **Çözüm (27 Kasım 2026):**
  - Paketli uygulama yalnız kendi argümanlarıyla açılır (`desktop/src/launchGuard.ts`): `--gizli`, `--profil=ad`, `--updated` (Windows kurulumunun güncellemeden sonraki açışı; 3 Aralık 2026'da eklendi, tanınmadığı için güncellemeden sonra uygulama açılmıyordu) ve açtırılan bağlantılar. Başka her anahtarda (`-` ile, Windows'ta `/` ile başlayan) açılmaz.
  - Chromium'un ayrıştırdığı hata ayıklama anahtarlarına ayrıca `app.commandLine.hasSwitch` ile bakılır.
  - Test: `desktop/launchGuard.test.ts` (tek tire, büyük harf, `/`, `--` ayracı, vekil sunucu ve TLS anahtar günlüğü anahtarları, geliştirme bayrakları, meşru açılışlar).
  - MASAUSTU_UYGULAMASI.md 7.7 güncellendi.
  - Paketli uygulamada cihazda denenecek (derle ve kur).

#### H3. Masaüstü: test ve geliştirme kiplerinin kapısı programın adı
- **Güven:** doğrulandı. Anahtar zincirinin yeniden adlandırılan kopyaya soru sormaması olası; Mac'te denenmedi.
- **Sorun:**
  - Uçtan uca test kipi (sistemin doğrulaması kendiliğinden onaylanır), `--gelistirme` (arayüz yerel sunucudan), DevTools ve `--kopru-kaydi` `app.isPackaged`'e bağlıydı.
  - Electron bu değeri yalnız programın adından çıkarır. İmzalı paketi kopyalayıp ana programın adını `electron` yapan aynı kullanıcı programı, kopyayı test kipinde açabilirdi.
  - Windows'ta bağlı sır (G2) bu yolu kapatıyor; Linux G2 kapsamında.
- **Çözüm (27 Kasım 2026):**
  - Geliştirmeye özgü her şeyin kapısı `process.defaultApp` (`launchGuard.ts` › `developmentRun`): uygulama Electron'un varsayılan uygulamasıyla klasörden açıldıysa (`electron .`).
  - Paket `onlyLoadAppFromAsar` sigortasıyla derlendiği için paketli program varsayılan uygulamayı hiç çalıştırmaz; adı değiştirilse de bu değer orada true olmaz. Paketli uygulama bu bayrakları tanımaz ve onlarla açılmaz (H2).
  - Dosya düzenine bakan yerler (arayüzün, yardımcıların ve yerel modülün yolu, oturum açılışı kaydı) `app.isPackaged`'de kaldı.
  - Test: `desktop/endToEnd.test.ts`.
  - Uçtan uca testler geliştirme çalıştırmasıyla koşmaya devam ediyor (Mac'te eklenti testi geçti).
- **Açık kalan:**
  - Arayüz kodu (`Resources/dist`) asar'ın bütünlük denetiminin dışında.
  - Paket notarize edilmiyor; bölüm 13.

#### H4. Android: doğrulanmamış uygulamanın bildirdiği alan adı doğrulanmış gibi gösteriliyor
- **Güven:** doğrulandı (`AutofillActivity.kt` › `offer`: `trusted || linked || browserLike || …` doğrudan doldurur; bağlama sorusunda "Bağla" da "Bu sefer değil" de doldurur)
- **Sorun:**
  - Herhangi bir uygulama kendi görünümünde istediği alan adını bildirir (`ViewStructure.setWebDomain`).
  - Panel hesabı "<alan adı> sayfası için" başlığıyla gösterir. Kullanıcı seçerse parola o uygulamaya gider.
  - Her https adresini açtığını bildiren uygulama (`Browsers.kt` › `handlesWeb`) tarayıcı sayılır, sorusuz doldurulur.
  - "Bağla" denirse bağlantı uygulamanın imzasıyla yazılır, eşitlenir; hesap sonra kilit açılmadan önerilir. (AutoSpill'in arayüz tarafı)
- **Öneri:**
  - İmzasıyla bağlı olmayan uygulamaya web hesabını doldurmadan önce güvenlik onayı: "Doğrulanmış bir tarayıcı değil; adresi kendisi bildiriyor ve doldurulanı okuyabilir". "Vazgeç" önde; paket adı ve yükleyen mağaza (`getInstallSourceInfo`) yazsın.
  - Başlık "Uygulamanın bildirdiği sayfa (doğrulanmadı)" olsun.
  - `browserLike` yalnız bağlama önerme kararında kullanılsın.
  - Bağlama ayrı ve açık bir adım olsun.
- **Çözüm (27 Kasım 2026; ANDROID_UYGULAMASI.md 14.2):**
  - Panelden seçilen hesap `Accounts.fillCheck`'ten geçer. İmzasıyla bağlı olmayan uygulamada güvenlik onayı gelir: sayfa bildirdiyse "Doğrulanmış bir tarayıcı değil" (adresi kendisi bildiriyor, doldurulanı okuyabilir), bildirmediyse "Bu uygulamada doldurulsun mu?".
  - Onay paket adını ve yükleyen mağazayı yazar (`Stores.kt`). "Vazgeç" önde, "Bu sefer doldur" ve ayrı bir "Bağla ve doldur".
  - Her web adresini açtığını bildiren uygulama artık sorusuz doldurulmaz; ona yalnız bağlamak önerilmez.
  - Bildirilen sayfanın başlığı "Uygulamanın bildirdiği sayfa: x.com (doğrulanmadı)".
  - Testler: `AccountsTest` (bağlı, bağlı olmayan, sayfa bildiren, her web adresini açan), `StoresTest`.
  - Pencere cihazda görüntülenmedi: uçtan uca düzenek öneriyi klavye şeridinden seçemiyor (TEST_STRATEJISI.md 9.6).

#### H5. Telefonda siteye uymayan hesap uyarısız dolduruluyor
- **Güven:** doğrulandı
- **Yer:** `AutofillActivity.kt` (güvenilen tarayıcıda seçilen her hesap doğrudan doldurulur); iPhone `CredentialProviderViewController.swift` › `complete` (hesabın sitenin listesinde olup olmadığına bakılmaz)
- **Sorun:** Oltalama sayfasında öneri çıkmaz ama "Kasada ara" ya da anahtar simgesi bütün kasayı açar; aranıp seçilen hesap sayfaya uyarısız yazılır. Eklentide C10 bunu onayla kapattı.
- **Öneri:** `src/ui/fillNotice.ts`'in kuralı iki platforma taşınsın: hesap sitenin eşleşenleri arasında değilse ve site biliniyorsa onay, "Vazgeç" önde.
- **Çözüm (27 Kasım 2026):**
  - Kural ve metin eklentiyle aynı: "Bu hesap github.com için kayıtlı değil", sayfa o sitenin taklidi olabilir. "Vazgeç" önde, "Yine de doldur".
  - Android'de güvenilen tarayıcıda (`FillCheck.OtherSite`); şifrelenmemiş sayfa uyarısı aynı pencerede.
  - iPhone'da `AutofillSite.needsConfirm` (`CodeyzerKasa`), doğrulama kodu için kendi metniyle.
  - Mac'in otomatik doldurma uzantısında da: aynı açık oradaydı (arama bütün kasada), kural uygulamanın işaretlediği eşleşmeyle (`AutofillAccount.matched`).
  - Testler: `AccountsTest` (Kotlin), `SitelerTests` (Swift). Pencereler cihazda görüntülenmedi; üç platform derlendi.

#### H6. Pano: parola silinmiyor ya da gizli işaretlenmiyor
- **Güven:** doğrulandı. Pano geçmişine ve buluta gitmesi platform ayarına bağlı.
- **Sorun:**
  - **Masaüstü:**
    - `WebClipboardService` odak isteyen web API'siyle siliyor. Kullanıcı yapıştırmak için başka uygulamaya geçince yazma reddedilir, hata yutulur.
    - Parola kilitten sonra da kalır, oysa kullanıcıya "silinecek" denir.
    - Gizli ve geçici işaretler yazılmıyor: Windows pano geçmişi ve bulut panosu, Mac'te Evrensel Pano.
  - **Eklenti:** açılır pencere kopyaladığı parolayı, kodu ve üretilen parolayı hiç silmez.
  - **Android:** `EXTRA_IS_SENSITIVE` yok; arka plandaki uygulama panoyu okuyamadığı için "değişmediyse sil" denetimi düşer, parola kalır.
- **Öneri:**
  - Masaüstünde panoyu ana süreç yazıp silsin: Electron `clipboard` odak istemez. Kilitte ve çıkışta da silsin, işaretler yerel yardımcılarla yazılsın.
  - Eklentide kopyalamayı masaüstü yapsın (parola eklentiye hiç gelmez) ya da silme arka plan çalışanından yapılsın.
  - Android'de yerel bir güvenli pano eklentisi: işaret, okumadan karar veren yerel zamanlayıcı, öne gelince ve kilitte silme.
- **Çözüm (27 Kasım 2026):**
  - Masaüstünde pano ana süreçte (`desktop/src/clipboard.ts`; MASAUSTU_UYGULAMASI.md 7.2). Mac'te yerel modül: yalnız bu Mac, gizli ve geçici işaret. Windows'ta yardımcı: pano geçmişine ve bulut panosuna gitmez. Linux'ta Electron'un panosu, işaretsiz. Süre dolunca, kilitte ve çıkışta, pano hâlâ yazılanı taşıyorsa silinir.
  - Eklentide kopyalamayı ve "Parola üret"i masaüstü yapar (`kopyala`, `uret-kopyala`); parola eklentiye gelmez. Önceki sürümdeki masaüstünde eklenti kendisi kopyalar.
  - Android'de `SecureClipboardPlugin` (`pano/`): gizli işaret, yerel zamanlayıcı ve sistem alarmı, okumadan karar (`ClipboardRule`), öne gelince ve kilitte silme. iPhone'un eklentisiyle aynı sözleşme (`SecureClipboardService`).
  - Kilitte silme bütün platformlarda: `VaultApp.lock` bekleyen parolayı siler.
  - Testler: `desktop/clipboard.test.ts` (süre, kilit, çıkış, başka kopyalama, Windows'ta metnin standart girişten gitmesi, yedek yol), eklenti geçidi (`kopyala`, `uret-kopyala`, kilitliyken), `VaultApp` (kilitte silme), Kotlin `ClipboardRuleTest`, Windows'ta gerçek yardımcıyla `pano-yaz` ve `pano-sil`.
  - Mac'in yerel modülü derlendi ama gerçek panoda denenmedi (kullanıcının panosuna yazılırdı). Android cihazda denenmedi.
- **Kalan:** Linux'ta gizli işaret yok (KDE'nin biçimi Electron'un tek biçimli yazmasıyla eklenemiyor). Android'de arkadayken süre dolunca kullanıcının arada kopyaladığı da silinir.

#### H7. Bulut kutusu: teslim doğrulanmamış gözlemden çıkarılıyor
- **Güven:** (a), (b), (c) doğrulandı; (d) ve çıkarma zinciri olası
- **Sorun:**
  - (a) Kutudaki mektup ya da bütün bölge silinince gönderen "ulaştı" sayar (`SyncCoordinator.ts` › `checkTaken`, `IcloudPosta.swift`), mektup bir daha gitmez.
  - (b) Kilitli alıcının kutusuna konan 500 sahte zarf gelen kutusundaki gerçek mektupları attırır (`postOffice.ts`, 500 mektup / 16 MB).
  - (c) Drive'daki okur işareti doğrulanmıyor, mektubun yolu değiştirilebilir.
  - (d) İndirmede boyut ve sayı sınırı yok: iPhone uzantısı ve Mac ağ yardımcısı düşebilir.
  - En kötü sonuç: ele geçirilen cihazın çıkarılması evden uzaktaki cihaza ulaşmaz, o cihaz yeni parolaları ona mühürlemeye devam eder.
- **Öneri:**
  - "Kutudan kayboldu" yalnız ipucu olsun; teslim alıcının doğrulanmış onayıyla sayılsın, onaylanmayan yeniden verilsin.
  - Cihaz listesi işlemleri (özellikle çıkarma) her eşe ulaşana kadar yeniden gönderilsin ve arayüzde görünsün.
  - Gelen kutusu doluyken bulut mektubu bulutta kalsın.
  - Okur işareti cihazın imzalı duyurusuyla bildirilsin.
  - İndirmeye boyut ve sayı sınırı konsun.
  - Mimari 9'un tehdit tablosuna "bulut hesabı ele geçirildi" satırı eklensin.
- **Çözüm, 1. adım (27 Kasım 2026; POSTA_VE_BULUT.md 3.8):**
  - (a) Kutudan kaybolan mektup yalnız ipucu (`markTaken`): alıcıda sayılır, ama alıcı bildiğini söylemezse (durum mektubu, aynı ağda kısa özet) 12 saatte bir yeniden bırakılır (`retryTaken`).
  - Cihaz çıkarma taşıyan mektup saatte bir yeniden bırakılır ve giden kutusu taşınca düşmez. Eş bildiğini söyleyene kadar Cihazlar'da o eşin satırı "Cihaz çıkarma bu cihaza henüz ulaşmadı" der ve neden önemli olduğunu söyler.
  - (b) TypeScript'in gelen kutusu doluyken yeni mektubu almaz, eskisini de atmaz. Bulut mektubu kutuda kalır, yalnız alınanlar silinir. Yerel ağda gönderen yalnız alınanları bırakılmış sayar.
  - Tehdit tablosuna "bulut hesabı ele geçirildi" satırı eklendi (mimari 9).
  - Testler: `postOffice.test.ts` (dolu kutu, kaybolma ipucu ve yeniden bırakma, çıkarmanın düşmemesi), `VaultApp` (silinen mektubun 12 saat sonra yeniden bırakılması; dolu kutuda mektubun bulutta kalıp kasa açılınca gelmesi).
- **Çözüm, 2. adım (27 Kasım 2026; POSTA_VE_BULUT.md 3.9, 3.12):**
  - (b) iPhone uzantısının ve Android'in arka plan işinin gelen kutusu da (`InboxFile.append`, `Inbox.append`) doluyken yeni mektubu almaz, eskisini atmaz; sınır uygulamadaki gibi 500 mektup ya da 16 MB. Bulutta kalan mektup sayılır (`LetterIntake.take` › `kept`); iPhone uzantısı gelen kutusu dolunca Drive'dan indirmeyi bırakır.
  - (d) Bir bakışta en çok 500 mektup ve 16 MB (ilk mektup her zaman), eskiden yeniye. iCloud'da kayıtlar 50'şer istenir, bakış dolunca işlem durdurulur (`IcloudPosta.fetch`). Drive'da boyut listeden okunur: 16 MB'ı aşan (açılamayan) mektup indirilmeden silinir, Android okurken de denetler. Uygulama (`DriveCloudPostService.fetch`), iPhone uzantısı (`DriveInboxPull`) ve Android'in arka plan işi (`DriveInbox`) aynı sınırı kullanır.
  - (c) Okur işareti silinirse cihaz onu yeniden koyar (`SyncCoordinator.cloudReaders`); önceden yalnız bağlanırken konuyordu, silinen işaretle gönderenler o cihaza Drive'dan mektup bırakmayı sessizce bırakıyordu. Bağlantı kesilirken ayar önce kapanır, işaret geri gelmez.
  - (c) İşaret imzalanmadı, bilerek: sahte işaret yalnız yolu değiştirir (mektup okumayan cihazın kutusunda bekler). Google hesabına giren biri mektupları silerek de aynı gecikmeyi yaratabilir, imza teslimi daha iyi korumazdı. İkisinde de sonuç görünür bir gecikmedir; içerik okunamaz, sahte mektup sokulamaz. Apple cihazlarının yolu işarete bakmaz.
  - Testler: `GelenKutusuTests`, `InboxTest` (dolu kutu, toplam boyut, bakışın sınırı), `DriveKutusuTests` (büyük mektup indirilmeden silinir, kutu dolunca gerisi indirilmez), `IcloudPostaTests` (bakışın sınırı), `driveCloudPost.test.ts` (500 mektup, eskiden yeniye; 16 MB; büyük mektup indirilmez), `VaultApp` (silinen okur işaretinin geri gelmesi, bağlantıyı kesenin gelmemesi).

#### H8. Posta isteğinde tekrar koruması yok
- **Güven:** doğrulandı; ağda denenmedi
- **Sorun:** `src/core/post.ts`'te istek kimliği ve zamanı denetlenmiyor. Aynı ağda kaydedilen tek bir `getir` isteği yeniden gönderilince eş, bekleyen mektuplarını "bırakıldı" işaretler (`postOffice.ts` › `collectUndelivered`); mektuplar ne aynı ağdan ne buluttan gider. İçerik sızmaz, teslim sessizce bekletilir.
- **Öneri:** isteğe isteğe bağlı `sentAt` (biçim sürümü artmadan) ve G6'daki gibi tazelik penceresi; ya da verilen mektup eşin sonraki isteğindeki özet onaylayınca bırakılmış sayılsın.
- **Çözüm (27 Kasım 2026):** ikinci yol. Kısa yoklamada verilen mektup ancak eşin sonraki isteği onu gelen kutusunda gösterince bırakılmış sayılır (`collectUndelivered`); onaylanmayan bir sonraki yoklamada yine verilir. Kaydedilip yeniden gönderilen istek mektupları "bırakıldı" saydıramaz; olsa olsa eski isteğin gösterdiği, gerçekten bırakılmış mektupları onaylar. Biçim değişmedi. Test: `postOffice.test.ts`.

#### H9. Yedek parolasında güç alt sınırı yok
- **Güven:** doğrulandı; kırma hızı tahmin
- **Sorun:** `src/app/backup.ts` yalnız 8 karakter istiyor; güç göstergesi yalnız bilgi veriyor. PBKDF2-SHA-256 600 000 turla zayıf parola çevrimdışı denemede saatler ya da günler içinde düşer. Dosyada bütün kasa var: parolalar, kod anahtarları, geçiş anahtarları.
- **Öneri:** en az "güçlü" düzey ya da 12–14 karakter zorunlu; pencereye rastgele parola cümlesi düğmesi; tur sayısı cihazda ölçülerek yükseltilsin (biçim izin veriyor).
- **Çözüm (27 Kasım 2026; YEDEK_VE_KURTARMA.md 3.13):**
  - En az 14 karakter. Güç göstergesinin "zayıf" dediği parola da alınmaz (`backupPasswordProblem`). "Güçlü" düzey şart koşulmadı: gösterge karakter türlerini sayıyor, uzun bir küçük harfli cümleyi "orta" sayarken "Password123456!"ı "güçlü" sayıyor; uzunluk daha iyi bir ölçü.
  - 28 Kasım 2026, kullanıcının kararı: gösterge en az "Güçlü" diyorsa 10 karakter yeter (önerinin "güçlü düzey" yolu; 11 karakterlik güçlü parola 14 kuralına takılıyordu). Alt sınır 10: gösterge 6 karakterlik "Ab1!xY"ya da "Güçlü" der. Pasif düğmenin sebebi kutunun altında gri bir not olarak kalıyor, yeşil "Güçlü" etiketinin yanında uyarı gibi okunmuyordu; ikinci kutu boşken hiç yazılmıyordu. Not artık düğmenin hemen üstünde, her durumda (ARAYUZ_KURALLARI.md 5.3).
  - "Güçlü parola üret" düğmesi: dörder karakterlik beş grup (yaklaşık 99 bit), kâğıda yazılıp yedekten ayrı saklanması söylenir. Kelime listesi yok: parola cümlesi yerine kâğıda yazması kolay gruplar.
  - Tur sayısı yedeği alan cihazda ölçülür: türetme orada yaklaşık bir saniye sürer, 600 000 ile 5 milyon arası (`calibrateBackupIterations`). Biçim değişmedi.
  - Eski yedekler açılır; kural yalnız yedek alırken.
  - Testler: `core/backup.test.ts` (ölçme, sınırlar, yuvarlama), `app/backup.test.ts` (kural, üretici), `VaultApp` (kısa ve zayıf parola, ölçülen tur). Pencere tarayıcıda masaüstü ve telefon boyutunda görüntülendi.

#### H10. Mac: kasa dosyaları ve anahtar Time Machine yedeğine giriyor
- **Güven:** dışlamanın olmadığı doğrulandı; yedeğe girmesi macOS'un varsayılanı, denenmedi
- **Sorun:** `~/Library/Application Support/Codeyzer Pass` ile giriş anahtar zinciri ("Codeyzer Pass Safe Storage") yedeklenir. Şifrelenmemiş yedek diski ve giriş parolası bütün kasayı Touch ID'siz açar. iPhone'da anahtarlar `ThisDeviceOnly`, Android'de yedekten dışlı.
- **Öneri:** `anahtarlar/` yedekten dışlansın (`NSURLIsExcludedFromBackupKey`); kalıcı çözüm Mac'te anahtarın doğrulamaya bağlanması (`SystemAuth.binding`, `ThisDeviceOnly`). Bedeli belgeye yazılsın: Geçiş Yardımcısı'yla taşınan Mac yeniden eşleştirilir.
- **Çözüm, 1. adım (27 Kasım 2026; MASAUSTU_UYGULAMASI.md 7.2, KASA_VE_ANAHTARLAR.md 3.2):**
  - `anahtarlar/` Time Machine yedeğine girmez: yerel modülün `excludeFromBackup`'ı her sır yazılırken ve açılışta çağrılır (önceki sürümün klasörü de).
  - Gerçek Mac'te denendi: geliştirme uygulaması açılınca `tmutil isexcluded` "Included"dan "Excluded"a döndü; işaret klasör taşınınca da duruyor.
  - Yedekten geri yüklenen Mac kurulum ekranına düşmez: kilit ekranı "anahtarlar bulunamadı" der, Mac kasaya yeniden bağlanır ya da şifreli yedekten kurulur. Bedeli belgede ve güvenlik sayfasında.
  - Testler: `desktop/secrets.test.ts` (her yazmada ve açılışta dışlama, klasör yoksa dokunmama, dışlanamazsa sırrın yine yazılması).
- **Çözüm, 2. adım (28 Kasım 2026; MASAUSTU_UYGULAMASI.md 7.2, KASA_VE_ANAHTARLAR.md 3.2):**
  - Kasa anahtarları güvenlik çipine (Secure Enclave) bağlı: Windows'taki bağlı sır (`SystemAuth.binding`, G2) Mac'te çipin anahtarıyla (`mac/touchId.ts`, yerel modülün `enclave*` işleri). Disk kopyaları (Carbon Copy Cloner gibi Time Machine işaretine bakmayan araçlar), Geçiş Yardımcısı ve yedek dosyaları ve giriş anahtar zincirini taşır, çipin anahtarını taşıyamaz.
  - Kilit açılışında yine tek pencere: açmanın kendisi doğrulamadır. Önceki sürümün kasası ilk kilit açılışında çipe taşınır.
  - Profilsiz geliştirme sürümünde ve çipsiz Mac'te (T2'siz Intel) eski yol (`KeyBinding.available`). Anahtar zinciri yetkisiz uygulamaya da "yok" der: çip bu sürüme kapalıyken kasa kayıp sayılmaz.
  - Testler: `desktop/touchId.test.ts` (yerel modülün sonuçları: oluşturma, açma, iptal, kayıp, çipin kapalı olması), `desktop/secrets.test.ts` (çipe bağlı yazma, çipsiz eski yol, önceki sürümden taşıma, kopyalanan kasa).
  - Mac'in kendisine erişen ve parolasını bilen kişiye karşı ek koruma getirmez: Touch ID penceresi parolayı da kabul eder (güvenlik sayfasında yazılı).
  - Gerçek Mac'te denendi (28 Kasım 2026, paketli uygulama, kullanıcının kasası): ilk kilit açılışında anahtar dosyası bağlı zarfa geçti (819 bayttan 1363 bayta); yedek almak kimliği çipin anahtarıyla sordu (Touch ID), yedek kaydedildi. Önceden, uygulamanın kimliği ve gömülü profiliyle imzalı deneme programıyla çipte oluşturma, sarma, arama, silme ve açma denenmişti.

#### H11. Android: kaydetme ilgisiz kayda sorusuz bağlıyor, güncellemeler geri alınamıyor
- **Güven:** doğrulandı; davranış `savedLogins.test.ts`'te sabit
- **Sorun:**
  - Kaydedilen girişin uygulamaya bağlı kaydı yoksa, aynı kullanıcı adı ve parolalı tek kayda uygulama kendi imzasıyla sorulmadan bağlanır (`src/app/savedLogins.ts`). Parola başka yerde de kullanılıyorsa ilgisiz bir kayıt (ör. Gmail) o uygulamaya bağlanır; sonraki parola değişikliği de oraya önerilir.
  - İmza özeti olmayan bağa kaydeden uygulamanın imzası eklenir.
  - Kullanıcıya yalnız sayı bildirilir, eski parola tutulmaz.
- **Öneri:** otomatik bağlama kaldırılsın ya da açık onay istensin; özetsiz bağa imza onayla eklensin; değişen kayıtlar adlarıyla gösterilsin, "Geri al" olsun; sistemin kaydetme penceresinde kullanıcı adı ve site görünsün (`setCustomDescription`).
- **Karar (28 Kasım 2026, kullanıcı):** kaydederken sorulur: Codeyzer Pass'in penceresi "<kayıt> kaydına bağla" ya da "Yeni kayıt olarak kaydet" der. Güncellenen parolanın eskisi kasada saklanmaz: güncellemeden sonra birkaç dakika "Geri al" çıkar (H16 ile aynı).
- **Çözüm (28 Kasım 2026; ANDROID_UYGULAMASI.md 14.2):**
  - Sorusuz bağlama hiçbir yolda kalmadı. Bağlı kayıt yoksa ama aynı kullanıcı adı ve parolalı kayıtlar varsa (en çok üçü, adlarına göre) uygulama sorar: "<kayıt> kaydına bağla", "Yeni kayıt olarak kaydet" ya da "Şimdi değil" (`SavedLoginDialog`). O paketin imzası tutmayan bağı olan kayıt aday olmaz (O11).
  - İmza özeti olmayan bağ (elle yazılan, önceki sürümün kurduğu) aynı soruya bağlandı: kaydeden uygulamanın imzası ve yeni parolası sorusuz yazılmaz, aday o kayıttır; "bağla" parolayı günceller ve imzayı ekler. Ayrı bir imza sorusu seçilmedi: kullanıcının verdiği karar aynı (bu giriş o kaydın mı), ikinci bir pencere ve teknik bir "imza ekle" sorusu gerekmez. Uygulamanın imzası okunamadıysa eklenecek imza yoktur, paket adıyla eşleşen kayıt doldurmadaki gibi güncellenir.
  - Soru kasa açılınca uygulamanın arayüzünde sorulur (`writePendingLogins`, `AppState.savedLoginQuestions`, `VaultApp.answerSavedLogin`). Giriş cevaba kadar kutuda mühürlü kalır; aynı uygulama ve kullanıcı adı için ondan sonra gelenler de bekler, cevaptan sonra sırayla uygulanır. Cevap yalnız bellekte durur, kilitte silinir; karar o anki kasaya göre yeniden verilir (seçilen kayıt silindiyse ya da başka imzayla bağlandıysa yeniden sorulur, girişten sonra değiştiyse daha yeni parola ezilmez).
  - "Şimdi değil", pencerenin kapanması ve uygulamanın cevapsız kapanması girişi kaybettirmez: kasa bir sonraki açılışta yeniden sorar. Soru sırasında diske açık veri yazılmaz; soruda parola yoktur.
  - Değişen kayıtlar adlarıyla bildirilir (yeni, parolası güncellenen, uygulamaya bağlanan; sonradan değiştiği için yazılmayan da). Güncellenen ve bağlanan kaydın önceki hali kasada saklanmaz, 5 dakika bellekte durur (`rememberUndo`, `UNDO_WINDOW_MS`): bildirim o süre "Geri al"la ekranda kalır, kilitte kapanır.
  - Sistemin kaydetme penceresinde site ya da uygulamanın adı ve kullanıcı adı görünür ("github.com · deniz"; Android 8.1 ve sonrası, `setCustomDescription`). Kullanıcı adını sistem kutunun değerinden yazar, parola gösterilmez; metinler `values` ve `values-tr`'de.
  - Uçtan uca testte bulundu ve düzeltildi (28 Kasım 2026, emülatör): ilk sürüm düz açıklamayı (`setDescription`) da yedek diye veriyordu. Android ikisini birlikte kabul etmez (`IllegalStateException: Can call setDescription() or setCustomDescription(), but not both`): servis kaydetme önerisi olan her doldurma isteğinde çöküyordu. Birim testleri sistemin bu sınıfını çalıştırmadığından yakalamadı. Artık 8.1 ve sonrasında yalnız özel açıklama, 8.0'da yalnız düz metin; testin hata çıktısına emülatörün çökme kaydı eklendi.
  - Testler: `savedLogins.test.ts` (sorusuz bağlanmama, imza özeti olmayan bağın sorusu, "bağla" ve "yeni" cevapları, adaylar ve sıraları, geçersiz cevap, sonradan değişen kayıt, bekleyen girişler, aynı turda açılan kaydın aday olması), `VaultApp.savedLogins.test.ts` (kutuda kalan mühürlü giriş, diskte açık veri olmaması, cevaplar, "şimdi değil", yeniden açılışta yeniden sorulma, silinen aday, geri alma, kilitte cevap verilememesi), `PendingLoginsTest` (kaydetme penceresinin satırı). Pencere ve bildirimler başsız Chromium'da telefon boyutunda (390 px) iki dilde görüntülendi.
  - Cihazda denenmedi: tablette kaydetme penceresinin satırı, soru ve "Geri al". Uçtan uca Android testine (`android.test.ts`) kaydetme penceresinde kullanıcı adının göründüğü denetimi eklendi; henüz koşmadı.

#### H12. Android: kaydetmenin site ve uygulama bilgisi istemci durumundan okunuyor
- **Güven:** (a) olası (Android çatısının belgesi ve kaynağıyla), (b) doğrulandı
- **Sorun:**
  - (a) `CodeyzerAutofillService.kt` site, uygulama ve imza özetlerini istemci durumuna koyup `onSaveRequest`'te doğrulamadan kullanıyor. Doğrulama sonucunu sisteme doldurulan uygulama ilettiği için, kendi sürecindeki çatı kodunu değiştiren uygulama bu durumu değiştirip başka bir site adına kaydetme yapabilir.
  - (b) "Kasada ara" ve "Codeyzer Pass ile doldur" amaçlarında `EXTRA_RECORD` yok; `Intent.fillIn` dışarıdan ekleyebilir. Koruma, kayıt kimliğinin gizli kalmasına dayanıyor.
- **Öneri:**
  - `onSaveRequest` site, uygulama ve imzayı `fillContexts`'teki yapıdan yeniden hesaplasın. İstemci durumunda yalnız alan kimlikleri kalsın ya da durum Keystore HMAC'ıyla imzalansın.
  - Etkinlik seçilen kaydı yeniden denetlesin.
  - Her amaca `EXTRA_RECORD` ve `EXTRA_PICK` anahtarları konsun.
- **Çözüm (28 Kasım 2026; ANDROID_UYGULAMASI.md 14.2):**
  - (a) Kaydetmenin yeri (`SaveTarget.of`: imzası doğrulanan tarayıcıda sayfanın adresi, değilse paket adı ve imza özetleri) doldurma isteğinde de kaydetme isteğinde de isteğin yapısından hesaplanır. `onSaveRequest` parola kutusunu taşıyan son yapıyı bulur: paketi (sistem, uygulamanın bildirdiği bileşeni oturumunkiyle değiştirir), o paketin imzası (paket yöneticisinden) ve bildirdiği sayfa. Yapıların paketi farklıysa kaydedilmez. İstemci durumunda yalnız formun türü ve alanların kimlikleri kalır.
  - Keystore HMAC'ı seçilmedi. Gereken her şey istekte zaten var, doldurmadaki kuralla aynı kaynaktan. İmza durumun bu servisçe yazıldığını kanıtlar, bu oturuma ait olduğunu kanıtlamaz: başka bir oturumun durumu (doğrulanmış tarayıcıdaki bir banka sayfasınınki) tekrar oynatılabilirdi. Her doldurma isteğine de bir Keystore işlemi ve anahtar yönetimi eklerdi.
  - Kalan alan kimlikleri zararsız: alanlar ve değerleri zaten doldurulan uygulamanın. Uygulama durumu değiştirirse yalnız kendi hangi kutusunun kaydedileceğini seçer, yeri değiştiremez.
  - (b) Her öneri seçilen kaydı ve listenin açılmasını açıkça taşır (`OfferChoice`): "Kasada ara"da ve "Codeyzer Pass ile doldur"da kayıt boş yazılır. `Intent.fillIn` amaçta olan anahtarı ezmez, dışarıdan kayıt eklenemez.
  - (b) Etkinlik öneriden seçilen kaydı yeniden denetler (`Accounts.fits`, listenin "uyanlar" kuralı): güvenilen tarayıcıda sayfanın sitesi, uygulamada imzası tutan bağ ya da bekleyen bağlantı, uygulamanın bildirdiği sayfa. Uymuyorsa liste açılır, hesap orada gerekirse onayla doldurulur (H4, H5).
  - Testler: `PendingLoginsTest` (kaydetmenin yeri: doğrulanmış tarayıcı, sayfa bildiren uygulama, imza özetleri, kendi paketi, geçersiz paket), `SuggestionsTest` (her önerinin seçimi), `AccountsTest` (`fits`: başka site, bağlı olmayan ve başka imzalı uygulama, bekleyen bağlantı, bildirilen sayfa; listenin kuralıyla aynı).
  - Cihazda denenmedi: değiştirilmiş çatıyla durumu bozan bir deneme uygulaması yazılmadı. Kaydetme ve öneriden doldurma cihazda yeniden denenmeli.

#### H13. Eklenti: alan içi listenin tıklatma koruması taşıma ve klavyeyle aşılıyor
- **Güven:** doğrulandı; ölçekle (`zoom`) küçültme ve sahte imleç olası
- **Sorun:**
  - Koruma yalnız "çerçeve tam görünür ve en az 400 ms görünür" kuralı (`src/inline/ui.ts`).
  - Sitede betik çalıştırabilen sayfa (XSS, ele geçirilmiş alt alan adı) listeyi `focus()` ile açtırıp kullanıcının tıklamak üzere olduğu yere taşıyabilir; taşıma süreyi sıfırlamaz.
  - Liste çerçevesi Tab sırasında: Tab'dan sonra Boşluk ya da Enter hesap seçer.
  - Kaydetme önerisi ve "Kilidi aç" (C9) aynı korumaya dayanıyor.
- **Öneri:**
  - Liste taşındıkça süre baştan başlasın.
  - Tıklama ancak imleç listeye girdikten en az 400 ms sonra kabul edilsin.
  - Çerçeveler `tabIndex=-1` olsun; klavyeyle seçim yalnız kutudaki ↓ ile başlayan gezinmede kabul edilsin.
  - Ölçek ya da boyut tutmazsa liste gösterilmesin.
  - Liste yalnız gerçek bir kullanıcı eyleminden sonra kendiliğinden açılsın.
  - `satirIci.test.ts`'e senaryolar eklensin.
- **Karar (28 Kasım 2026, kullanıcı):** liste yalnız kutuya tıklayınca ya da yazınca kendiliğinden açılır; sayfanın odaklaması açtırmaz.
- **Çözüm (28 Kasım 2026; CHROME_EKLENTISI.md 6.9, 6.10, 6.12):**
  - Liste kutudaki gerçek bir işaretçi ya da tuş olayından sonra kendiliğinden açılır (`pointerdown`/`mousedown`, odak aynı görevde gelir; `keydown`). Odak olayına bakılmaz: sayfanın `focus()` çağrısında da `isTrusted` olabilir. Sayfanın odaklaması ve `autofocus` listeyi açtırmaz, masaüstüne de sorulmaz; simgeye tıklamak ve ↓ açar.
  - Koruma ortak koddadır (`src/inline/ui.ts › ClickGuardState`, `createClickGuard`): liste, "Kilidi aç" (C9), şifrelenmemiş sayfa onayı ve kaydetme önerisi aynı kurallarla korunur. Kaydetme önerisinin kaynak dosyalarına (`savePanel.ts`, `kaydet.ts`, `savePrompt.ts`) dokunulmadı: öneri `trackVisibility`'yi kullanmaya devam ediyor, kurallar onun içinde.
  - Taşıma süreyi baştan başlatır: içerik betiği köke giren her çerçevenin kutusunu her karede ölçer (`overlay.ts`), yer ya da boy değişince çerçeveye haber verir (`frameNotice.ts › tasindi`). Sayfa kökü ya da kabuğu `transform`'la kaydırsa da ölçüm görür. İmleç dururken çerçeve altında kayarsa çerçeveye olay gelmez (Chrome'da denendi); sonraki olayın ekran ve çerçeve koordinatları bunu ele verir, çerçeve de taşıma sayar.
  - Fareyle tıklama ancak imleç basıştan en az 50 ms önce listedeyse kabul edilir (`POINTER_ARRIVAL_MS`; ilk sürümde 400 ms'ydi ve tıklama anında ölçülüyordu, aşağıdaki düzeltme). Dokunmada imleç yok: görünürlük ve taşıma kuralları uygulanır.
  - Çerçeveler `tabIndex = -1` (köke giren her çerçeve, kaydetme önerisi dahil). Klavyeyle seçim (tıklamanın `detail`'i 0) yalnız kutudaki ↓ ile başlar: içerik betiği odağı listeye geçirir ve anahtarlı haber yollar (`frameNotice.ts › klavye`). Anahtar listenin adresindedir (`hash.ts`), sayfa göremez: çerçeve kapalı kökte, başka kökende, Resource Timing'de de görünmüyor (Chrome'da denendi). Odak listeden çıkınca yeniden ↓ gerekir. Listede ↓ ↑ gezinir, Escape ve Tab kapatıp kutuya döner (alt çerçevede `SATIR_ICI_KLAVYE`, `SATIR_ICI_KAPANDI` › `focus`).
  - Çerçeve verilen boyunda çizilmiyorsa (kökün ya da kabuğun `zoom`'u, `transform: scale`) gösterilmez (`visibility: hidden`), ölçek düzelince döner. Ölçüm Chrome'da denendi: `zoom: 0.5`'te çerçevenin kutusu yarıya iner, `offsetWidth` inmez.
  - Reddedilen tıklamada liste sebebini yazar (görünmüyor, yeni açıldı ya da yer değiştirdi, klavyeyle ↓ gerekir; duran imlecin altına kayan liste de "yer değiştirdi" der).
  - Testler: `inline/ui.test.ts` (kurallar: görünürlük, taşıma, imleç süresi, imlecin altında kayan çerçeve, klavye, dokunma), `contentScript/overlay.test.ts` (yer ve ölçek kuralı, Tab sırası), `contentScript/inline.test.ts` (sayfanın `focus()`'u ve sahte basışı açmaz, tıklama ve tuş açar, yazılan harf açmaz, autofocus, ↓ ile listeye geçiş, alt çerçevede klavye ve odağın dönmesi), `inline/panel.test.ts` (sebebe göre ipucu), `background/inline.test.ts` (`satir-ici-uzak-klavye`, kapanınca odak). Gerçek Chromium'da (`tarayici/satirIci.test.ts`): sayfanın `focus()`'u ve autofocus açmaz; imleç listeye gelip 100 ms'de basınca seçer, duran imlecin altına kayan listede ilk tıklama seçmez, ikincisi seçer; imleçle birlikte taşınan liste beklemeyi baştan başlatır; kökün ve kabuğun `zoom`'u ve `scale` ile küçültme listeyi gizler, küçük listenin yerine tıklamak doldurmaz; son kutudan Tab listeye girmez, Boşluk ve Enter seçmez; ↓ ile listeye geçip Enter'la seçmek ve Escape'le kutuya dönmek; `window.frames` listeyi saymaz. Kaydetme önerisinde (`tarayici/kaydet.test.ts`): Tab sırasında değil, imleç 100 ms'de basınca "Kaydet" çalışır. Dört koruma (imleç süresi, taşıma haberi, ölçek, Tab sırası) geçici olarak kapatılınca ilgili dört tarayıcı senaryosu düştü.
- **Düzeltme (29 Kasım 2026, kullanıcı):** imleç kuralı kısaltıldı. Kullanıcı imleci listeye götürüp hemen tıklayınca "Tıklamadan önce imleci bir an listenin üstünde tut" ipucunu görüyor, ne istendiğini anlamıyordu.
  - Kural: imleç basıştan en az 50 ms önce listede olmalı (`src/inline/ui.ts › POINTER_ARRIVAL_MS`). Ölçü basış anında ve olayın zaman damgasıyla alınır. Önceki ölçü tıklama anındaydı, basış uzun sürünce süre şişiyordu.
  - Liste duran imlecin altına kayarsa çerçeveye olay gelmez. Tarayıcının basıştan hemen önce verdiği giriş olayları basışın damgasını taşır, sayfa meşgulken geç işlense de. Böyle ilk tıklama "Liste yeni açıldı ya da yer değiştirdi; tekrar tıkla" ile reddedilir; ipucu kaldırıldı (`imlec` sebebi yok).
  - Ödün: liste 400 ms yerinde ve görünür durduktan sonra imleç ona girip 50 ms'den sonra basarsa tıklama kabul edilir; önceden 400 ms beklenirdi. Bunun için sayfa listeyi görünür ve yerinde tutmak, yani kullanıcıya göstermek zorundadır.
  - Testler: `inline/ui.test.ts` (basıştan önce gelen imleç, basışla gelen imleç, uzun basış, ikinci tıklama), `tarayici/satirIci.test.ts` (100 ms'de basınca seçer; duran imlecin altına kayan listede ilk tıklama seçmez, ikincisi seçer), `tarayici/kaydet.test.ts`. Kural geçici olarak kapatılınca kayan liste senaryosu düştü: ilk tıklama parolayı doldurdu.
- **Kalan:**
  - Kendi kökünde `zoom` kullanan sitede liste çıkmaz (koruma gereği); açılır pencere çalışır.
  - İmleç listeye girerken basan (50 ms'den hızlı) kullanıcı ilk tıklamada "tekrar tıkla" görür.
  - Sayfanın ana iş parçacığı kilitliyken bileşikleştiricide süren bir `transform` animasyonu ölçümden kaçabilir; imleç ve görünürlük kuralları yine geçerli.
  - Kaydetme önerisi klavyeyle hiç onaylanamaz (Tab sırasında değil, ↓ ile başlayan gezinmesi yok).

#### H14. Eklenti: doldurma odaktaki kutunun formuna gitmiyor, formun hedefine bakılmıyor
- **Güven:** doğrulandı; senaryo betiksiz enjeksiyona bağlı
- **Sorun:** `src/contentScript/messages.ts` belgedeki en yüksek puanlı formu doldurur. `form.action` ve gönder düğmesinin `formaction`'ı yalnız sözcük ipucu olarak okunur. Sayfaya form ekleyebilen biri parolayı başka siteye gönderen bir forma yazdırabilir.
- **Öneri:** listenin açıldığı kutunun formu doldurulsun; formun hedefi başka siteyse liste kendiliğinden açılmasın, uyarı ve onay istensin, ikinci adım yazmasın.
- **Çözüm (28 Kasım 2026; CHROME_EKLENTISI.md 6.1, 6.2, 6.9, 6.13):**
  - Doldurma listenin açıldığı ya da odaktaki kutunun formuna gider (`fields.ts › findLoginFor`; formsuz sayfada kutunun kapsayıcısı; kod alanında kutunun grubu, `findOneTimeCodeFor`). Kutu giriş alanı değilse (arama) ya da odakta kutu yoksa belgedeki giriş formu.
  - İçerik betiği formun hedeflerini okur (`formTargets`: `form.action`, gönder düğmelerinin `formaction`'ı; belgenin kendi kökeni dışındaki http(s) kökenleri) ve sayfa bilgisinde, sayfa kimliğinde (yalnız kutunun formu) ve özette yollar. Site karşılaştırması arka planda ve açılır pencerede (`recordView.ts › otherSiteOf`): içerik betiğine Public Suffix List yüklenmez. Aynı sitenin başka kökeni sorulmaz.
  - Form başka siteye gönderiyorsa: özette hesap sayılmaz, liste kendiliğinden açılmaz; liste açılınca formun gönderdiği siteyi yazar, seçim onay ister ("Bu form başka bir siteye gönderiyor", "Vazgeç" önde). Arka plan onaysız isteği parolayı istemeden reddeder (`baska-site`). Açılır pencerede de "Doldur" sorar (`fillNotice.ts › formSite`; başka sitenin hesabıysa uyarısına eklenir).
  - Doldurma isteği kabul edilen hedefleri taşır (`targets`); içerik betiği formun o anki hedeflerinden biri bunlarda yoksa yazmaz (`sayfa-degisti`): sayfa formu kontrolden sonra değiştirse de, onaysız başka site de.
  - İkinci adım: parola kutusunun formu başka siteye gönderiyorsa yazılmaz, adım tükenir. Onaylanan doldurmada sadece kullanıcı adı yazıldıysa parola adımı hatırlanmaz.
  - Doğrulama DOM'suz modülde (`background/formTargets.ts`): arka plan çalışanına içerik betiğinin DOM kodu girmez.
  - Testler: `contentScript/fields.test.ts` (kutunun formu, formsuz sayfa, arama kutusu, hedefler, izin, kod grubu), `messages.test.ts` (kutunun formuna doldurma, belgedeki form başka siteye gidiyorsa izinsiz yazılmaz, hedefler sayfa bilgisinde ve kimlikte, form sonradan değişirse, ikinci adım, hedef listesinin doğrulanması, kod), `contentScript/secondStep.test.ts`, `contentScript/inline.test.ts` (özette hedefler), `background/inline.test.ts` (özet, liste, onaysız red, onaylı doldurma, aynı sitenin başka kökeni), `background/secondStep.test.ts`, `ui/fillNotice.test.ts`, `services/ChromeBrowserTabService.test.ts` (hedefler, izinli olanlar), `inline/panel.test.ts` (uyarı, onay, iki onay birlikte, sonradan değişen form). Gerçek Chromium'da (`tarayici/satirIci.test.ts`): başka siteye gönderen formda liste kendiliğinden açılmaz, ↓ ile açılınca uyarır, "Vazgeç" bir şey yazmaz, onay doldurur; sayfa liste açıldıktan sonra daha yüksek puanlı bir form eklese de listenin açıldığı form dolar; açılır pencerenin mesajlarıyla hedef ve izin; ilk adımın formu başka siteye gönderiyorsa onaylı seçimde parola adımı yazılmaz. Kutunun formu ve özetteki hedef kuralı geçici olarak kapatılınca ilgili iki senaryo düştü. Liste uyarısı ve onayı, açılır pencerenin onayı iki dilde görüntülendi (açılır pencere derlenmiş `dist/`'ten, etkin sekme test sayfası gösterilerek).
- **Kalan:**
  - Formu betikle gönderen sayfa (formsuz giriş, `fetch`) için hedef bilinmez; sayfanın betiği kutudakini zaten okuyabilir (bulgunun senaryosu betiksiz enjeksiyon).
  - Açılır pencerenin "Kodu doldur"u kod formunun hedefine bakmaz; alan içi listede kod kipinde de bakılır.
  - Simge yine belgedeki en yüksek puanlı formun kutularında çıkar (`inline.ts › modeOf`); sayfaya eklenen form simgeyi kendi kutusuna çekebilir, ama başka siteye gönderiyorsa liste uyarır.

#### H15. Eklenti: ikinci adım aynı sitenin başka kökenindeki görünmez çerçeveye yazıyor
- **Güven:** doğrulandı
- **Sorun:** `src/background/secondStep.ts` adımı kayıt edilebilir alan adına bağlıyor. İki dakika içinde aynı sitenin herhangi bir kökeninde (kullanıcı içeriği barındıran ya da ele geçirilmiş alt alan adı) görünen boş parola kutusu parolayı tıklamasız alır. Çerçevenin üst sayfada görünür olup olmadığına bakılmıyor (6.13'ün şartı çerçevenin kendisi için sağlanmıyor).
- **Öneri:** adım kullanıcı adının yazıldığı kökene bağlansın; alt çerçeveye yazmadan önce üst sayfada görünürlüğü doğrulansın; üst sayfa başka kökene geçince adım silinsin.
- **Çözüm (28 Kasım 2026; CHROME_EKLENTISI.md 6.13):**
  - Adım kullanıcı adının yazıldığı çerçevenin kökenine (şema, alan adı, kapı) bağlı; o an üst sayfanın kökeni de hatırlanır. İzleme komutu yalnız o kökenin çerçevelerine gider; başka kökenin çerçevesi (aynı sitenin başka alt alan adı da) adımı tüketemez, parola almaz. Önceki sürümün siteye bağlı kaydı geçersiz sayılır (bellekte iki dakikalık durum).
  - Üst sayfa başka kökene geçince adım silinir: yeni belge yüklenince (`webNavigation.onCompleted`, üst çerçeve) ve yükleme olayı gelmeden sorulursa parola istenirken (`framesOf` ile üst sayfanın kökeni). Üst sayfanın kökeni bilinmiyorsa (sekme kapandı) adım hatırlanmaz.
  - Alt çerçevedeki kutu: içerik betiği kutunun çerçevenin görünen alanında olduğuna bakar ve yerini soruya ekler; arka plan yeri çerçeve zincirinde üst sayfaya taşırken her basamakta çerçeve öğesinin görünür olduğunu (`isVisible`) ve kutunun ortasının çerçevenin görünen bölgesinde olduğunu denetler (`frames.ts › shownInTop`; `frameLocator.ts`'in cevabında `visible` ve `area`, isteğe bağlı alanlar). Görünmüyorsa adım tükenmez, çerçeve beklemeyi sürdürür (`again`).
  - Testler: `background/secondStep.test.ts` (köken ve üst sayfanın kökeni, aynı sitenin başka kökeni ve kapısı, üst sayfa başka kökene geçince, alt çerçevede görünmeyen ve yeri bilinmeyen kutu, önceki sürümün kaydı, izleme komutlarının kökene göre gitmesi, çerçeveler alınamazsa), `background/frames.test.ts` (`shownInTop`: görünür zincir, görünmeyen basamak, kırpılmış çerçeve, önceki sürümün cevabı, üst sayfa), `contentScript/frameLocator.test.ts`, `contentScript/secondStep.test.ts` (kutunun yeri, "yine bekle"). Gerçek Chromium'da (`tarayici/satirIci.test.ts`): parola adımı aynı sitenin başka kökenine geçen sayfada yazılmaz; aynı kökenli saydam ve 2 piksellik çerçeve adımı harcayamaz, üst sayfadaki parola adımı dolar; alt çerçevede (Apple gibi) parola adımı dolar. Görünürlük denetimi ve köken kuralları geçici olarak kapatılınca ilgili senaryolar düştü.
- **Kalan:**
  - Parola adımı başka bir kökene geçen girişlerde (`login.ornek.com` → `auth.ornek.com`) parola kendiliğinden yazılmaz; kullanıcı hesabı yeniden seçer.
  - Çerçevenin örtülmesi (sayfanın başka bir öğesi üstüne biner) denetlenmez: kutuların görünürlük kuralıyla aynı (`isVisible`).
  - Görünmez çerçeve süre dolana kadar saniyede bir sorar (en çok iki dakika).

#### H16. Eklenti: kaydetme önerisini sayfa açtırabiliyor, var olan parola eziliyor
- **Güven:** doğrulandı
- **Sorun:**
  - `kaydet.html` bütün sitelere açık; arka plan sekmedeki her öneri çerçevesinin isteğini kabul ediyor (`src/background/capture.ts`).
  - Sayfa, kasadaki kullanıcı adını yazıp formu betikle göndererek "Parola güncellensin mi?" önerisi çıkarabilir.
  - "Güncelle"de eski parola tutulmaz, değişiklik bütün cihazlara yayılır.
  - Her istek otomatik kilidi erteler.
- **Öneri:** öneri başına tek kullanımlık işaret; "Güncelle" yalnız kullanıcı adını kullanıcı yazdıysa ya da eklenti doldurduysa; önceki parola isteğe bağlı alanda tutulsun ve geri alınabilsin; karşılaştırma masaüstünde yapılsın.
- **Karar (28 Kasım 2026, kullanıcı):** önceki parola kasada saklanmaz; "Güncelle"den sonra birkaç dakika "Geri al" çıkar (eski değer yalnız o süre bellekte).
- **Çözüm (28 Kasım 2026; CHROME_EKLENTISI.md 6.4, 6.10):**
  - Öneri başına tek kullanımlık işaret: arka plan her öneri için 128 bitlik bir işaret üretir (`src/inline/saveToken.ts`), içerik betiği çerçeveyi `kaydet.html#<işaret>` ile açar (kapalı gölge kökünde). İşareti ilk getiren çerçevenin belgesi (`sender.documentId`) öneriye bağlanır, işaret bir daha kullanılamaz; işaretsiz, yanlış işaretli ya da işareti ikinci getiren çerçeveye cevap yok (`background/capture.ts › claim`). Sayfanın kendi açtığı `kaydet.html` öneriyi göremez, kaydettiremez, kilidi açtıramaz, "Bu sitede sorma"yı yazdıramaz, gerçek öneriyi kapattıramaz. Yeni öneri yeni işaret getirir, eski çerçevenin yerine yenisi açılır: eskisinin istekleri (onay, "Geri al") geçmez. İşaret sır taşımaz, yakalamadan ayrı durur: yakalamanın süresi dolsa da çerçeve kapanabilir.
  - "Güncelle" koşulu: var olan kaydı yalnız güvenilir değer seçer (`CapturedLogin.trusted`): kullanıcının gerçekten yazdığı (`isTrusted` girişi, yapıştırma dahil) ya da eklentinin doldurduğu ve o andan beri değişmemiş kullanıcı adı. Eklentinin olayları da güvenilmez olduğundan doldurulan kutuyu `fill.ts` işaretler (`src/contentScript/filled.ts`; `fill.ts`'e tek çağrı). Çok adımlı girişte ilk adımın kullanıcı adı (yazılan ya da eklentinin doldurduğu) parola adımında kaydı seçer. Parola değiştirmede kaydı mevcut parola seçer (formda kullanıcı adı çoğu zaman yok ya da sitenin yazdığı): onu kullanıcı yazmış ya da eklenti doldurmuş olmalı.
  - "Yeni kayıt olarak kaydet" yolu açık kaldı: kullanıcı adını sayfa yazdıysa (betikle, sunucudan dolu ya da sonradan değiştirdi) ve o kullanıcı adının kaydı varsa öneri "Parola yeni kayıt olarak kaydedilsin mi?" der, o kaydın değişmeyeceğini ve güncellemek için kullanıcı adını yazmak ya da listeden seçmek gerektiğini yazar. Gerekçe: kullanıcı adı yeni kaydın yalnız adıdır, var olan hiçbir kaydı değiştirmez; en kötü sonuç kullanıcının onayladığı ikinci bir kayıttır, eski parola yerinde kalır. Kapatmak, kullanıcı adını sunucudan dolu getiren siteleri öneriden düşürürdü (kayıt yokken bu yol bugün de var). Öneriyi gizlemek de sayfaya kullanıcı adının kasada olup olmadığını öneri çıktı mı diye sınatırdı.
  - Karşılaştırma masaüstünde: yeni istek `kaydetme-karari` (yakalanan giriş: sayfanın kökeni, tür, kullanıcı adı, parola, değiştirmede mevcut parola, `trusted`); karar `extensionGateway.ts › saveDecision`'da. Kasadaki parolalar eklentiye gelmez: önceden arka plan aynı kullanıcı adlı en çok on hesabın parolasını `kimlik-bilgisi` ile çekiyor, güncellemede kaydı parolasıyla `kayit-getir` ile alıyordu. Güncellemeyi masaüstü yapar (`parola-guncelle`): kararı eklentiden almaz, yeniden verir; hâlâ o kaydın güncellenmesi değilse bir şey yazmaz, öyleyse yalnız parolayı değiştirir. "Kaydet"/"Güncelle" çerçevenin gösterdiği kararı onaylar: karar bu arada değiştiyse yazılmaz, öneri yeniden çizilir.
  - Geri al (ortak parça, 6444d80): `parola-guncelle` `saveRecord(…, { undoable: true })` ile yazar ve geri alma süresini (`undoMs`, `UNDO_WINDOW_MS`) döner. Öneri "Parola güncellendi" der, birkaç dakika "Geri al" ve "Tamam" gösterir, süre dolunca kapanır. "Geri al" yeni istek `geri-al` (`VaultApp.undoUpdate`); süre dolduysa, kayıt bu arada değiştiyse ya da kasa kilitlendiyse öneri ne olduğunu söyler. Eski parola yalnız masaüstünün belleğindedir; arka plan yalnız kaydın kimliğini ve sürenin sonunu tutar.
  - Otomatik kilit: öneri kendiliğinden yalnız `durum` ve `kaydetme-karari` sorar, ikisi de kasayı kullanılmış saymaz. `app.touch()` yalnız kullanıcının eyleminde: Kaydet (`kaydet`), Güncelle (`parola-guncelle`), Geri al (`geri-al`).
  - Önceki sürüm masaüstü yeni istekleri bilmez (`gecersiz`): parolalar yine çekilmez; sitede o kullanıcı adının kaydı yoksa yeni kayıt önerilir, varsa öneri çıkmaz, güncelleme ve "Geri al" yok. Biçim sürümü değişmedi; yeni istekler Mac otomatik doldurma uzantısına kapalı (`AUTOFILL_REQUESTS`).
  - Testler: `background/capture.test.ts` (işaretle bağlanma, sayfanın çerçevesi, işareti ikinci getiren belge, eski önerinin çerçevesi, işaretsiz boy bildirimi, masaüstüne giden giriş, parolanın istenmemesi, kendiliğinden yalnız durum ve karar, kararın değişmesi, güncelleme ve geri alma, geri almanın sonuçları ve süresi, önceki sürüm masaüstü, çok adımlı girişte güvenilir kullanıcı adı, "Geri al"ın temizliği); `contentScript/capture.test.ts` (sayfanın betikle yazdığı, sunucudan dolu gelen ve sonradan değiştirdiği kullanıcı adı, eklentinin doldurduğu, parola değiştirmede mevcut parola, ilk adımda eklentinin doldurduğu); `contentScript/savePrompt.test.ts` (işaretle açma, işaretsiz açmama, yeni işaretle yeni çerçeve); `inline/savePanel.test.ts` (yeni kayıt olarak, Geri al ve tıklatma koruması, geri almanın sonuçları, sürenin dolması, kararın değişmesi); `app/extensionGateway.test.ts` (karar, parolanın gitmemesi, otomatik kilidin ertelenmemesi, değiştirmede mevcut parola, `parola-guncelle`'nin kararı yeniden vermesi ve diğer alanları koruması, `geri-al`, sözleşme); `services/ChromeDesktopLinkService.test.ts` (yeni istekler, önceki sürüm). Gerçek tarayıcıda `tarayici/kaydet.test.ts`: güncelleme ve Geri al, geri almanın sonuçları, eklentinin doldurduğu kullanıcı adında "Güncelle", sayfanın betikle yazıp kendisi gönderdiği kullanıcı adında yeni kayıt, sayfanın kendi açtığı ve sızan işaretle açılan çerçeve (boş kalır, sayfa gerçek çerçevenin adresini göremez), önceki sürüm masaüstü. Bozma denemeleri (işaret denetimi, belge bağı, masaüstünde güven koşulu, içerik betiğinde güven, `fill.ts`'in işareti) kırmızı.
  - Öneri çerçevesinin bütün durumları başsız Chromium'da Türkçe ve İngilizce görüntülendi (Kaydet, Güncelle, yeni kayıt olarak, Parola güncellendi ve Geri al, geri alındı, süre doldu, kayıt değişti, kasa kilitlendi, süre dolunca kapanma).
- **Kalan:**
  - Android'in kaydetmesi (`savedLogins.ts`) aynı karşılaştırmayı yapar ama değeri kimin yazdığını bilmez; sorusu H11'de.
  - Sitede betik çalıştırabilen sayfa kullanıcıya parola yazdırıp "yeni kayıt olarak" kaydetmeyi önerdirebilir: kayıt kullanıcının onayıyla girer, var olan kayıt değişmez.
  - Sitede betik çalıştırabilen sayfa, kullanıcı adını kendisi yazıp formu sahte parolayla gönderince önerinin çıkıp çıkmamasından kasadaki parolanın o tahmin olup olmadığını öğrenebilir (aynıysa öneri çıkmaz). Önceki davranışta da vardı; yalnız o sitenin parolası için ve gönderim başına bir tahmin. O sayfa kullanıcı giriş yaparken parolayı zaten okuyabilir (birleştirmede gözden geçirmeyle bulundu, 28 Kasım 2026).
  - Açılır pencerenin ve alan içi listenin istekleri (doldurma, kopyalama, düzenleme) kullanıcının eylemidir, kasayı kullanılmış saymaya devam eder (6.8'in kabul edilmiş riski ayrıca aşağıda).
  - Gerçek masaüstü uygulamasıyla ve kullanıcının tarayıcısında denenecek: gerçek bir sitede "Güncelle" ve "Geri al", listeden seçilen hesapta "Güncelle", kullanıcı adını sunucudan dolu getiren sitede yeni kayıt önerisi, otomatik kilidin öneri açıkken ertelenmemesi.

#### H17. Paketli köprü geliştirme eklenti kimliğini de kabul ediyor
- **Güven:** doğrulandı (`desktop/src/extensionBridge.ts` › `EXTENSION_ORIGINS`)
- **Sorun:** manifestteki `key`'den türeyen kimliği taşıyan her paketlenmemiş eklenti köprüye bağlanabilir; onay penceresi hangi eklentinin istediğini göstermiyor.
- **Karar (27 Kasım 2026):**
  - Mağaza çıkışında paketli köprüden geliştirme kimliği çıkarılır.
  - Bugün çıkarılmadı: paketli uygulamanın `dist/`'ten yüklenen eklentiyle kullanılması buna dayanıyor.
  - Kazanç da sınırlı: mağaza kimliği de mağazanın açık anahtarını `key` alanına yazan paketlenmemiş bir eklentiyle alınabilir. Yerel köprü eklentinin kimliğini kanıtlayamaz; asıl engel kullanıcının onayı ve Chrome'un geliştirici kipi uyarısı.
  - Onay penceresi geliştirme kimliğinden gelen istekte ayrıca uyarabilir.
- **Çözüm (29 Kasım 2026, kullanıcının kararı: "geliştirme ortamında sadece bendeki appte izin olsun"; CHROME_EKLENTISI.md 6.5, MASAUSTU_UYGULAMASI.md 7.7):**
  - Dağıtılan paket geliştirme kimliğini tanımaz: köprü cevap vermez, tarayıcı kaydının `allowed_origins`'ine de yazılmaz (`extensionOrigins(false)`: yalnız mağaza eklentisi).
  - Geliştirme kimliğini tanıyanlar: geliştirme çalıştırması (`electron .`) ve geliştiricinin kendi kurulumu için `CZ_GELISTIRME_EKLENTISI=1` ile derlenen paket. Bayrak derlemede ana sürecin koduna gömülür (`desktop/derleme/ana-surec.mjs`, esbuild `define`); kurulu pakette app.asar'ın bütünlük denetimi değiştirilmesini engeller. Windows'ta aynı bayrak (MASAUSTU_WINDOWS.md 7.9).
  - Onay penceresinin ayrıca uyarması yapılmadı: dağıtılan pakette geliştirme kimliği hiç bağlanamaz, kendi kurulumunda uyarı her eşleşmede gürültü olurdu.
  - Testler: `desktop/extensionOrigins.test.ts` (dağıtım ve geliştirme listesi, bayrağın derlemeye ve main.ts'e bağlanması), `desktop/autofillBridge.test.ts` (bayraksız köprü geliştirme kökenini reddeder, bayraklı kabul eder). Bayraksız ve bayraklı derlemenin ana sürecinde `extensionOrigins(development || false/true)` görüldü.

#### H18. Windows: köprü pipe'ı uzak istemciyi reddetmiyor
- **Güven:** olası (libuv'nin bayraklarına ve dosya paylaşımına bağlı); başka bir makineden denenmeli
- **Sorun:** `desktop/src/extensionBridge.ts` pipe'ı güvenlik tanımlayıcısı ve `PIPE_REJECT_REMOTE_CLIENTS` olmadan açıyor. Ağdan SMB'yle doğrulanabilen biri `eslestir` onay penceresi açtırabilir. G1 yardımcının bağlandığı sunucuyu denetletmişti; bu, sunucunun kimi kabul ettiği.
- **Öneri:** yalnız kullanıcının SID'ine ve SYSTEM'e izin veren tanımlayıcı ve `PIPE_REJECT_REMOTE_CLIENTS` (yardımcıda ya da küçük bir yerel modülde); en azından `GetNamedPipeClientComputerName` ve oturum kimliğiyle uzak istemci reddedilsin.

#### H19. Ters yönde eşleştirmede güvenlik kodu taahhütsüz
- **Güven:** doğrulandı; yarışın zamanlaması olası
- **Sorun:** `src/core/pairing.ts` › `safetyCode` 6 hane (20 bit). Yeni bilgisayarın QR'ını gören ve aynı ağda olan biri, aynı kodu veren bir anahtarı saniyeler içinde bulup kendi teklifini önce ilan edebilir. Bilgisayar onun kasasına katılır, sonra o bilgisayarda kaydedilen parolalar ona gider. Gerçek kasa sızmaz.
- **Öneri:** taahhütlü kod (teklif rastgele bir değerin özetini taşır, değer karşı taraftan sonra açılır); en azından onay açıkken tarama sürsün, ikinci bir teklif görülürse eşleşme iptal edilsin. Mimari 8.1'deki "kodlar farklı çıkar" ifadesi düzeltilsin.
- **Çözüm (29 Kasım 2026; mimari 8.1):**
  - Bilgisayar teklifi seçtikten sonra 16 baytlık rastgele bir sayı (nonce) üretir, teklif sahibine selam verir (`createPairingHello`, `pair-hello`): ona mühürlü, sayı ve QR'ın sırrıyla HMAC kanıtı (isteğinkinden ayrı bağlam). Telefon selamı yalnız QR'daki cihazdan kabul eder, sayıyı saklar, mühürlü kısa cevap verir (`pair-hello-reply`); bilgisayar cevabı teklif sahibinin anahtarıyla doğrular (`openPairingHelloReply`). Cevap gelmez ya da doğrulanmazsa kod göstermez, hata verir. Aynı sayıyla tekrarı cevaplanır, başka sayıyla ikinci selam reddedilir.
  - Güvenlik kodu sayıyı da içerir (`safetyCode(a, b, nonce)`; sayı verilmezse kod bugünkü yönünkiyle aynı). Teklif sahibinin anahtarı ilanında sabitlendikten sonra gelen sayı yüzünden kod önceden hesaplanıp öğütülemez.
  - Telefon kodu ancak selam gelince gösterir; o zamana kadar "Kod okundu. Masaüstü bu cihazı aynı ağda bulunca iki ekranda da aynı güvenlik kodu çıkar." yazar (`AddDeviceScreen`, `PairingView` 'scanned' aşamasının `code` alanı isteğe bağlı). Bilgisayar saldırganın teklifini seçtiyse telefonda kod hiç çıkmaz; bilgisayarın onay penceresi "kodlar farklıysa ya da iPhone ekranında kod yoksa reddet" der.
  - Ters yönde istek ancak selamdan sonra kabul edilir, kanıtı sayıya bağlıdır (`createPairingRequest`'in isteğe bağlı sayısı); telefonun istek gelince sorduğu onay (`askDecision`) aynı sayıyla hesaplanan kodu gösterir. Bugünkü yön (telefon QR gösterir, yeni cihaz okur) değişmedi.
  - Biçimin sürümü artırılmadı, yeni ileti türleri eklendi. Önceki sürümle ters yön eşleşmesi "Diğer cihaza ulaşılamadı." ile düşer; sayı olmadan hesaplanan koda geri dönülmez (uygulama henüz yayında değil).
  - Testler: çekirdekte (`pairing.test.ts`) selamın gidiş-dönüşü, cevabın yalnız teklif sahibinden ve aynı sayıyla geçmesi, iki tarafta sayıyla hesaplanan kodun aynı olması, öğütülmüş anahtarın (Node'un crypto'suyla on çekirdekte 9 saniyede bulunan gerçek bir eşleşme) kodu sayı olmadan tutturup sayıyla tutturamaması, saldırganın teklifi seçilince telefonun selamı alamaması, QR'daki cihazdan başkasının selamının ve isteğinin reddi, başka sayıyla gelen ikinci selamın reddi, selamsız isteğin ve kanıtı başka sayıyla üretilen isteğin reddi, selamın kanıtının istek yerine geçmemesi, bugünkü yönde selamın reddi ve sayı verilmeyen kodun sabit örneği. Uygulamada (`VaultApp.test.ts`) telefonda kodun selamdan önce olmaması ve sonra iki tarafta aynı olması, araya giren saldırganın teklifi seçilince telefonda kod çıkmaması, selam cevapsız kalınca ya da cevabı doğrulanmayınca bilgisayarın kod göstermeden düşmesi.
  - Mutasyon: 15 koruma tek tek bozuldu (kodun, isteğin kanıtının ve onaydaki kodun sayıyı yok sayması, selamsız istek, başka sayıyla ikinci selam, selamın kanıtı ve göndereni, bugünkü yönde selam, cevabın sayısı, göndereni ve yokluğu, ortak bağlam, telefonun kodu okutunca göstermesi, koordinatörün selamı bildirmemesi, bilgisayarın cevabı doğrulamaması). İlk denemede kaçan ikisi (ortak bağlam, cevabı doğrulamamak) için test eklendi; sonra hepsi yakalandı.
  - Arayüz başsız Chromium'da iki sekmeyle (`?profil=`, BroadcastChannel ağı) gerçek eşleşmeyle görüntülendi: telefonda kod selamdan önce yok, sonra iki ekranda ve telefonun onayında aynı kod, bilgisayarın onay penceresinde yeni uyarı; eşleşme tamamlandı.
- **Kalan:** iki ekranı karşılaştırmadan bilgisayarda onaylayan kullanıcı korunmaz. Önerideki "ikinci teklif görülürse iptal" yapılmadı: sayıyla gereksiz, saldırgan telefonun ilanını bastırabildiği için de güvenilir değil. Cihazlarda (Windows ve iPhone) uçtan uca denenmedi.

#### H20. Mac ağ yardımcısının üst süreç denetimi atlatılabiliyor
- **Güven:** kod ve derleme doğrulandı; `exec` yarışı denenmedi
- **Sorun:**
  - `desktop/mac/ag/main.swift` üst süreci `getppid()` ile, açılışta bir kez denetliyor. Yardımcıyı başlatıp hemen kendini imzalı uygulamaya `exec` eden program denetimi geçer.
  - Geliştirme derlemesinde (`--gelistirme`) denetim yok ve bu derleme üretim iCloud yetkisini taşıyor.
  - Program kutuları listeleyebilir, mektup silebilir (H7'yi bulut parolası olmadan), yardımcının yerel ağ izniyle bağlanabilir. Kasa anahtarına ulaşamaz.
- **Öneri:**
  - macOS 14 ve sonrasında başlatma kısıtı (launch constraint).
  - Geliştirme derlemesi Development iCloud ortamıyla imzalansın.
  - Yardımcı yalnız `posta-<kimlik>` ve `bonjour:` biçimlerini kabul etsin.
  - 7.2'deki "mektup silemez" cümlesi düzeltilsin.
- **Çözüm (27 Kasım 2026, başlatma kısıtı):**
  - Yardımcının ve Chrome köprüsünün imzasında üst süreç kısıtı var (`desktop/derleme/baslatma-kisitlari.mjs`). `build.mjs` köprüyü kısıtla imzalar, yardımcının dışa aktarılan imzasını aynı Developer ID'yle, yetkileri ve gereksinimi koruyarak kısıtla yeniden atar. electron-builder köprüye dokunmaz (`mac.signIgnore`): onun ek imza argümanları bütün dosyalara giderdi.
  - Paketli yardımcıyı çekirdek yalnız Developer ID'li `com.codeyzer.pass` başlatınca açar, köprüyü yalnız listedeki tarayıcılar (takım ve kimlik birlikte). macOS 14 ve sonrasında exec yarışı kapandı. Yardımcının ve köprünün kendi denetimi macOS 13 için ve ikinci kat olarak kalır.
  - Biçim: üst düzey örtük "ve"; aynı olgu birden çok kez denetlenecekse `$or-array`, her öğe `['$and', {olgular}]`. `codesign --validate-constraint` geçersiz kısıtta da 0 koduyla çıkar, hatayı standart hataya yazar.
  - Denendi:
    - Deneme programlarıyla: izinli üst süreç açar; yanlış kimlik, aynı takım ve kimlikle Apple Development imzası (Developer ID koşulu) ve kabuktan doğrudan başlatma SIGKILL; Chrome'un yolu (`/bin/sh` ile exec) açar.
    - Uçtan uca: Chrome for Testing ve imzalı Brave (gerçek takım imzası) köprüyü açar, 6/6. Köprü ve yardımcı test sürecinden başlatılınca SIGKILL (çekirdek günlüğü: "Launch Constraint Violation"). Geliştirme uygulamasının yardımcısı açılır.
    - Paket: köprü ve yardımcı Developer ID, zaman damgası ve kısıtla; uygulamanın imzası geçerli.
  - 7.2'deki cümle düzeltildi: macOS 14 ve sonrası için doğru, 13'te tek denetimin exec yarışına açık olduğu yazılı.
- **Çözüm (29 Kasım 2026, adlar ve geliştirme ortamı):**
  - Yardımcı yalnız çekirdeğin ürettiği adları kabul eder (`desktop/mac/ag/main.swift`; denetimler ortak pakette: `CodeyzerBulut/PostaAdlari.swift`, `CodeyzerAg/PeerNames.swift`). Önerideki iki biçimin kesin tanımı:
    - iCloud: kutu `posta-<cihaz kimliği>`. Cihaz kimliği iki açık anahtarın SHA-256'sının ilk 16 baytı, standart yazılışlı base64url (22 karakter, son karakter A, Q, g ya da w; `DeviceIdentity.computeDeviceId`). Kaydın adı mektup kimliği: zarfın geçici anahtarı, P-256'nın sıkıştırılmamış noktası (65 bayt, 0x04 ile başlar, 87 karakter). `bulut-gonder`'deki gönderen de cihaz kimliği olmalı.
    - Ağ: `exchange` yalnız `bonjour:<örnek adı>` (DNS-SD adı: 1–63 bayt, denetim karakteri yok). Başka cihazın adı çekirdeğin biçiminde olmayabilir: Bonjour ve Android'in NSD'si ad çakışınca " (2)" ekler. `host:port` kabul edilmez: yardımcının yerel ağ izniyle ağdaki başka bir adrese bağlanılamaz. Tarama, geri kabul edilmeyecek adı (denetim karakterli, 63 bayttan uzun) bildirmez.
    - Bu cihazın ilanı (`serve`, `update`) yalnız çekirdeğin biçiminde: örnek adı 12 karakter; TXT'de `v=1`, etiket grupları `t0`… (bir grupta 11 karakterlik 1–20 etiket), eşleştirme etiketi `p`, ters yönün şifreli bilgisi `o0`–`o3`; değerler base64url, başka alan yok. Tarama ve istek kimliği UUID.
    - Biri uymayan komut bir şey yapmadan "Geçersiz komut." döner. Önceden `bulut-gonder` bozuk mektupları sessizce atlayıp gerisini gönderiyordu.
    - Adı mektup kimliği olmayan kayıt uygulamaya verilmez. Verilseydi silme komutu onu kabul etmez, aynı bakıştaki diğer mektuplar da silinemezdi. Kutuda kalır ve bir bakışın sınırına sayılır; böyle bir kaydı ancak kapsayıcıya yazabilen biri koyabilir.
    - Ortak örnekler `test-verileri/adlar/` (node:crypto ile, iki taraftan bağımsız; TEST_STRATEJISI.md 9.5). TypeScript testi çekirdeğin ürettiği cihaz kimliklerinin, zarf anahtarlarının ve ilanların kurala uyduğunu dener (`core/adlar.test.ts`). Swift testleri denetimlerin örnekleri kabul edip bozukları reddettiğini dener (`PostaAdlariTests`, `PeerNamesTests`).
  - Geliştirme derlemesi iCloud'un geliştirme ortamıyla imzalanır, bildirimler de geliştirme ortamında (`desktop/mac/ag/CodeyzerPassAg.gelistirme.entitlements`; MASAUSTU_UYGULAMASI.md 7.7). Kısıtını taklit edip o yardımcıyı başlatan program artık gerçek kutulara ulaşamaz.
    - Developer ID profili yalnız üretimi verir: geliştirme derlemesi dışa aktarılmaz. Arşiv, Xcode'un takımın Apple Development sertifikası ve geliştirme profiliyle (iki ortamı da verir, bu Mac'i taşır) imzaladığı haliyle alınır; başlatma kısıtı aynı sertifikayla atılır.
    - Kullanıcının kararı: geliştirme derlemesinin kutuları gerçek cihazlarınkinden ayrıdır, geliştirme masaüstü iPhone'la yalnız aynı ağda eşitlenir (POSTA_VE_BULUT.md 3.9). Uçtan uca testlerde iCloud zaten kapalı.
    - Bu Mac'te denendi (macOS 27.2, Xcode 27.2): `codesign -d --entitlements` `icloud-container-environment` Development, `aps-environment` development gösterdi. Gömülü profil ("Mac Team Provisioning Profile: com.codeyzer.pass.ag") iki ortamı da veriyor, imzalayan sertifika ve bu Mac içinde.
    - Yardımcı geliştirme Electron'undan (Node kipi) açıldı, düz Node'dan açılmadı (SIGKILL). Açılınca 12 geçersiz komutun hepsini ("host:port", önekli ve dolgulu cihaz kimliği, başka adlı kayıt, bilinmeyen ilan alanı, UUID olmayan tarama) reddetti.
    - Paket derlemesi bu işte çalıştırılmadı: üretim yolu (Developer ID ile dışa aktarma) değişmedi.
- **Kalan:**
  - macOS 13'te kısıt uygulanmaz (denenmedi). Orada yardımcıyı başlatan program geçerli adlarla mektup alıp silebilir. Bütün kutuları listeleyen tanı komutu (`bulut-ozet`) 29 Kasım 2026'dan beri yalnız geliştirme derlemesinde var: uygulama onu kullanmıyor.
  - Geliştirme derlemesinin kısıtı geliştirme Electron'unu kimliğiyle kabul eder (imzası geçici, taklit edilebilir). O yardımcı yalnız geliştirme ortamının kutularına ulaşır.

#### H21. Android: ana uygulamada ekran koruması yok
- **Güven:** doğrulandı (bölüm 13'te bekleyen iş)
- **Sorun:** `MainActivity`'de `FLAG_SECURE` ve `setRecentsScreenshotEnabled(false)` yok. Son uygulamalar ekranı kilitten sonra da açılmış parolayı, kodları ve listeyi gösterebilir. Doldurma ekranında koruma var.
- **Öneri:** en azından parola ya da kod açıkken `FLAG_SECURE`; API 33 ve sonrasında son uygulamalar görüntüsü kapalı.
- **Çözüm (29 Kasım 2026, kullanıcının kararı: varsayılan açık, Ayarlar'da açıklamasıyla bir "Ekran görüntüsüne izin ver" anahtarı, 1Password ve Bitwarden'daki gibi; ANDROID_UYGULAMASI.md 14.2, KASA_VE_ANAHTARLAR.md 3.4):**
  - `MainActivity` içerik çizilmeden, `super.onCreate`'ten önce `FLAG_SECURE` koyar (`ScreenGuard.start`): ekran görüntüsü, ekran kaydı ve ekran paylaşımı uygulamanın ekranını boş görür. Android 13 ve sonrasında son uygulamalar önizlemesi her durumda kapalı (`setRecentsScreenshotEnabled(false)`). Uygulama her açılışta korumalı başlar.
  - Ayarlar › Güvenlik › "Ekran görüntüsüne izin ver", yalnız destekleyen platformda. Açıklaması neyi koruduğunu ve izin verilince ne olacağını söyler: kapalıyken ekran görüntüsünde, kaydında ve ekran paylaşımında boş görünür; açılırsa ekrandaki parolalar ve kodlar görüntüye ve kayda girebilir.
  - Ayar cihaza özel, eşitlenmez (`codeyzer.ayarlar` › `allowScreenCapture`). Varsayılan kapalı; önceki sürümün ayarında yok, o da kapalı sayılır. Yalnız açıkça `true` izindir: bozuk değer ekranı korumasız bırakmaz.
  - Platform servisi `ScreenCaptureService` (`src/services/screenCapture/`). Android'de `ScreenCapturePlugin` › `ScreenGuard.allow`; diğer platformlarda desteklenmiyor (iPhone ekran görüntüsünü engellemeye izin vermez, son uygulamalarda gizlilik kapağı var).
  - `VaultApp.start` ayarı arayüz yüklenince bildirir, kasa kilitliyken de; bildirilemezse ekran korumalı kalır. `updateSettings` değişince hemen uygular: korumaya dönerken önce bayrak, izin verirken önce ayar yazılır (yarıda kalan iş ekranı korumasız bırakmaz).
  - İzin yalnız ekran görüntüsü ve kaydı içindir: son uygulamalar önizlemesi Android 13 ve sonrasında kapalı kalır. Android 12 ve öncesinde önizlemeyi ayrıca kapatmanın yolu yok: izin verilince önizleme de görünür.
  - QR tarayıcı da aynı izne uyar: kamerada doğrulama kodunun kurulum anahtarı ve eşleştirme kodu görünür. Otomatik doldurma ekranı izne bakmaz, hep korumalı.
  - Testler: `app/screenCapture.test.ts` (ayar yokken korumalı; izin hemen ve yeniden açılışta, kasa kilitliyken de; başka ayar değişince bildirilmez; ayar yazılamazsa sıra; yerel ret; desteklemeyen platform; yalnız `true`). Cihazda denendi (30 Kasım 2026, Android 16 emülatörü): ekran görüntüsü siyah, son uygulamalarda önizleme boş, izin hemen ve yeniden açılışta, QR okuyucu da izne uyuyor. Bulunan: doldurma ekranının onay pencereleri korumasızdı (pencere etkinliğin bayrağını almaz, kendi penceresidir); `AutofillActivity.showSecure` bayrağı göstermeden önce koyar (`ScreenGuardSourceTest`).

#### H22. Android: güvenilen tarayıcı listesi geniş
- **Güven:** olası (özetin listede olduğu doğrulandı, anahtarın kime ait olduğu doğrulanmadı)
- **Sorun:** `android/app/src/main/assets/privileged_apps.json` 73 paket (kanarya, geliştirme sürümleri, tarayıcı olmayanlar). Bir yerde "userdebug" geçen bir imza özeti `com.google.android.gms` altında "release" diye kabul ediliyor. Cihazda kurulu olmayan listedeki paket adını listedeki bir anahtarla imzalanmış uygulama alırsa bildirdiği alan adına güvenilir.
- **Öneri:** liste elle seçilmiş kararlı tarayıcılarla sınırlansın; bir yerde "userdebug" geçen özet her yerde dışlansın; listede herkese açık test anahtarı olmadığı testle denetlensin.
- **Çözüm (29 Kasım 2026, kullanıcının kararı: "Kararlı olmayanlarda ek bilgilendirme ile açalım, özel izin versin kullanıcı."; ANDROID_UYGULAMASI.md 14.2):**
  - İki kat (`autofill/Browsers.kt`). Birinci kat doğrudan güvenilir: Chrome, Firefox, Focus ve Klar, Edge, Brave, Samsung Internet, Opera, Opera Mini, Vivaldi, DuckDuckGo, Yandex, Vanadium, Whale, OPPO'nun tarayıcısı (`com.heytap.browser`) ve Google Play hizmetleri; 16 paket, `TrustedBrowsers.STABLE`. İkinci kat listedeki diğer her şey: beta, dev, canary, nightly, alpha ve snapshot sürümleri; az bilinen, kurumsal ve tarayıcı olmayan uygulamalar.
  - Katlar kodda, liste Google'ın biçiminde ve kendi dosyasında kalır (`assets/privileged_apps.json`). Liste betikle yenilenir (`scripts/android-listeleri.mjs`), yeni gelen paket ikinci katta başlar; birinci kattaki bir paket listeden düşerse test yakalar.
  - İzin yokken ikinci kattaki tarayıcı doğrulanmamış uygulama sayılır (H4'ün akışı): bildirdiği site yalnız öneridir, kaydetme önerilmez, hesap ona bağlanmaz.
  - İlk karşılaşmada, kilit açılmadan önce bilgi: tarayıcının adı; kararlı olmayan ya da az bilinen bir tarayıcı olduğu; güvenilirse gösterdiği site adresine güvenileceği ve kötü niyetli ya da hatalı bir tarayıcının başka bir sitenin parolasını isteyebileceği; iznin Ayarlar › İzinler'den geri alınacağı; paket adı ve yükleyen mağaza. "Şimdi değil" önde, "Bu tarayıcıya güven"; geri tuşu doldurmadan çıkar.
  - "Şimdi değil"den sonra bilgi bir daha gösterilmez. Güvenmek doğrulanmamış tarayıcı onayında da seçilebilir (bağlamanın yerinde): liste güvenilen tarayıcıdaki gibi yeniden kurulur, seçilen hesap sitenin kuralıyla yeniden denetlenir (H5).
  - İzin paket adına ve listede tutan imza özetine bağlı, yerel (`autofill/BrowserApprovals.kt`, `codeyzer.guvenilen-tarayicilar`; düz JSON, kasa kilitliyken de okunur). Listede olmayan ya da imzası tutmayan uygulamaya izin işlemez.
  - Ayarlar › İzinler'de güvenilen tarayıcı başına bir satır (`AutofillService.approvedBrowsers`, `revokeBrowser`): dokununca sorar, güveni geri alır; bilgi de silinir, bir dahaki karşılaşmada yeniden gösterilir.
  - Geliştirme imzası: listenin herhangi bir yerinde "release" dışı bir derleme türüyle (userdebug) geçen özet hiçbir pakette kabul edilmez. Bulgu doğrulandı ve genişledi:
    - Chrome'un userdebug imzası (`19:75:B2:F1…`) Google Play hizmetleri altında "release" diye geçiyor; önceki kod yalnız userdebug satırlarını atıyordu, bu satır kabul ediliyordu.
    - AOSP'nin herkese açık platform anahtarı (`C8:A2:E9:BC…`) Samsung Internet ile Samsung Internet Beta'nın userdebug imzası.
    - Chromium'un depodaki hata ayıklama anahtarı (`32:A2:FC:74…`; `build/android/chromium-debug.keystore`, parolası "chromium") Edge'in iki geliştirme paketinin userdebug imzası.
    - Özel anahtarı herkese açık olan bu iki imzayla herkes uygulama imzalayabilir: "release" sayılsalardı aynı adla yüklenen uygulama tarayıcı yerine geçerdi. İkisi userdebug oldukları için önceki kodda da kabul edilmiyordu.
  - Herkese açık anahtarlar testte kaynağıyla sabit: AOSP'nin `build/make/target/product/security/` altındaki 11 sertifikası (testkey, platform, shared, media, networkstack, bluetooth, nfc, sdk_sandbox, cts_uicc_2021, fsverity-release; verity Android 13'e kadarki dallarda) ve Chromium'un hata ayıklama anahtarı. Hiçbiri hiçbir katta kabul edilmiyor, listede yalnız geliştirme imzası olarak geçiyor.
  - Geçiş anahtarları Android'de henüz yok (GECIS_ANAHTARLARI.md 3.15): Credential Manager sağlayıcısı yapılınca aynı katlar geçerli olur.
  - Testler: `BrowsersTest` (katlar, izin, imzaya bağlılık, döndürülmüş anahtar, geliştirme imzasının dışlanması, uygulamadaki listede birinci katın tamamı ve ikinci kat örnekleri, herkese açık anahtarlar), `BrowserApprovalsTest` (izin ve bilgi, imzaya bağlılık, geri alma, biçim, bozuk dosya, kasa klasörü), `app/permissions.test.ts` (İzinler'de satır ve geri alma). Pencereler cihazda görüntülenmedi.
  - Cihazda denendi (30 Kasım 2026, Android 16 emülatörü; Chrome 133, Firefox Beta 162): Chrome'da hesap doğrudan önerildi ve sorusuz doldu. Firefox Beta'da güven verilmeden yalnız "Codeyzer Pass ile doldur" çıktı. Güven sorusu tarayıcının adını, riski ve kaynağını gösterdi; güvenilince hesap doğrudan önerildi, İzinler'den geri alınınca soru geri geldi.

#### H23. Chrome köprüsü: bağlananın ve başlatanın imzasına bakılmıyor
- **Güven:** doğrulandı
- **Sorun:** uygulama köprü soketine bağlananın kim olduğuna bakmıyordu; tek engel onaylı istemci anahtarıydı, o da Chrome profilinde şifresiz (6.8). Köprü programı da kendisini kimin başlattığına bakmıyordu: aynı kullanıcının programı imzalı köprüyü başlatıp Chrome'muş gibi konuşabilirdi.
- **Çözüm (27 Kasım 2026, Mac):**
  - Uygulama soketine bağlananın imzasını denetler (`desktop/src/codeSignatures.ts`, yerel modül › `verifyPeer`): bağlanınca, istek okununca ve cevaptan önce (G5'teki gibi).
  - Paketli uygulama yalnız takımın Developer ID imzasını kabul eder. Geliştirme çalıştırması (H3) takımın Apple Development sertifikasını da kabul eder; geliştirme derlemesi (`build.mjs --gelistirme`) köprüyü onunla ve `Codeyzer Pass Bridge` kimliğiyle imzalar.
  - Köprü programı (`apple/Sources/codeyzer-pass-host`) üst sürecin imzalı bir tarayıcı olduğunu denetler: Chrome, Edge, Brave, Opera; kararlı, beta ve canary. Değilse açılmaz (78). Chromium imzasız, paketli sürümde desteklenmez; geliştirme derlemesinin köprüsü Chrome for Testing'i de kabul eder.
  - Aynı kural otomatik doldurma uzantısının soketine (G5) ve ağ yardımcısının üst süreç denetimine (G10, H20) de uygulandı: paketli uygulamada yalnız Developer ID.
  - Testler: `desktop/codeSignatures.test.ts`, `desktop/autofillBridge.test.ts` (imzasız bağlantı, denetimin yinelenmesi); uçtan uca `eklenti.test.ts` Mac'te gerçek uygulamaya karşı (test süreci sokete bağlanınca cevap alamaz, köprü tarayıcı dışından başlatılınca açılmaz). Brave'in çalışan süreci gereksinime karşı denendi.
- **Çözüm (27 Kasım 2026, Windows):**
  - Pipe'ın sunucusu yardımcı programdır (`desktop/windows/yardimci.cpp` › `kopru-sunucu`; uygulama tarafı `desktop/src/windows/bridgeServer.ts`). Node bağlanan sürecin numarasını vermediği için uygulama yardımcıyı başlatır, onunla standart giriş ve çıkıştan ikili çerçevelerle konuşur.
  - Pipe yalnız bu kullanıcıya ve SYSTEM'e açık, uzak istemciyi reddeder (`PIPE_REJECT_REMOTE_CLIENTS`; H18 böylece kapandı). Adın ilk örneği açılamazsa (ad başka bir süreçte) yardımcı açılmaz.
  - Bağlananın bizim imzalı yardımcımız olduğu (aynı dosya ve o dosya bizim imzamızla) bağlanınca, istek okununca ve cevaptan önce denetlenir.
  - Köprü kipindeki yardımcı üst süreç zincirini denetler: sistem klasöründeki `cmd.exe`, onun üstünde Authenticode'la imzalı tarayıcı (Google LLC, Microsoft Corporation, Brave Software, Inc., Opera Norway AS). Sunucunun bu kullanıcının süreci (G1) ve bizim imzalı yardımcımız olduğuna da bakar.
  - Paketli yardımcı yalnız IV imzasını kabul eder. Geliştirme derlemesi (`/DGELISTIRME`) `CN=Codeyzer Test`'i de, imzasız Chrome for Testing'i de (sürüm bilgisindeki adıyla) kabul eder; derleme betiği yardımcıyı o sertifikayla imzalar.
  - Paket imzası `desktop/derleme/windows-imza.cjs`'tedir (Codeyzer Screen'in yolu: tek `signtool` sürecinde 1 PIN, imzacı ve zaman damgası denetimi). İmzasız yardımcının sunucusu açılmaz.
  - Testler:
    - `desktop/windowsBridgeServer.test.ts` (protokol), `desktop/windowsSigning.test.ts` (paket imzası).
    - `desktop/windowsBridgeHelper.test.ts`, Windows'ta gerçek yardımcıyla: tarayıcı başlatmayınca köprü açılmaz; sunucu imzasız bağlantıyı cevapsız kapatır ve isteği uygulamaya vermez; adı alınmış borunun sunucusu açılmaz; uygulama kapanınca sunucu biter.
    - Uçtan uca eklenti testi Windows'ta 5/5: Chrome for Testing → `cmd.exe` → imzalı köprü → imzalı sunucu → uygulama zinciri; olumsuz senaryo da geçti.
- **Çözüm (27 Kasım 2026, macOS başlatma kısıtı):** köprünün üst sürecini macOS 14 ve sonrasında çekirdek de denetler; tarayıcı listesi köprünün çalışma anındaki listesiyle aynıdır (H20'nin çözümünde).
- **Kalan:**
  - Windows'ta üst süreç numarası taklit edilebilir (`PROC_THREAD_ATTRIBUTE_PARENT_PROCESS`): zincir denetimi kararlı bir saldırgana karşı tam koruma değil, sıradan bir programın imzalı yardımcıyı başlatmasını durdurur.
  - Paket imzası cihazda denenecek (YubiKey PIN'iyle `CZ_WIN_SIGN=1`).

### Kabul edilmiş risklerde genişleyenler ve küçükler
- **6.8 (aynı kullanıcının programı), belgede anlatılandan geniş:**
  - Eklentinin onaylı istemci anahtarı Chrome profilinde şifresiz, onaylı tarayıcı listesi düz JSON.
  - Anahtarı okuyan ya da listeye kendini ekleyen program, kasa açıkken bütün parolaları ve kodları iz bırakmadan alır, kayıt siler. Kasa kilitliyken kilidi açtırmak için uygulamanın gerçek doğrulama penceresini açtırır. Eklenti istekleri otomatik kilidi erteler (`touch()`).
  - Öneriler:
    - Mac'te sokete bağlanan köprü programının imzası denetlensin (G5 gibi).
    - Liste safeStorage'a alınsın.
    - Eklenti isteklerinden `touch()` kaldırılsın.
    - Kısa sürede çok sayıda parola ya da silme isteğinde bildirim ya da yeniden doğrulama istensin.
    - Reddedilen onaydan sonra beklensin.
  - **Sonuç (29 Kasım 2026):**
    - İfade CHROME_EKLENTISI.md 6.8'de genişletildi.
    - İlk öneri H23'le yapıldı: Mac ve Windows'ta sokete yalnız imzalı köprü bağlanır, onu yalnız imzalı tarayıcı başlatır.
    - Reddedilen ya da cevapsız kalan onaydan sonra 30 sn yeni onay penceresi açılmaz (`APPROVAL_COOLDOWN_MS`, 6.6).
    - Liste safeStorage'a alınmadı, `touch()` kaldırılmadı, çok istekte bildirim yapılmadı. Mac ve Windows'ta program önce imza denetimini aşmalı. Kalan yollar (Linux, tarayıcının içinde çalışan kod) bekleyen işlerde.
- **Alt alan adı eşleşmesi (6.4):** H13–H15 bu zemine dayanıyor. Sayfanın alan adı kaydınkinden farklıysa satırda "login.example.com'da kayıtlı" yazsın; liste kendiliğinden açılmasın, ikinci adım yazmasın.
  - **Sonuç (29 Kasım 2026):** ödün 6.4'e yazıldı; öneri bekleyen işlerde.
- **Keşif etiketleri iki yönde aynı** (`src/core/discovery.ts`): pasif gözlemci aynı kasadaki cihazları eşleyebilir. Mimari 7'deki "görünen tek şey" ifadesi fazla güçlü; etiket ilan eden cihaza bağlansın.
  - **Sonuç (29 Kasım 2026):** mimari 7'nin tehdit tablosu düzeltildi (aynı dönemde aynı etiketi ilan eden cihazların eşleşmiş olduğu görünür). Etiketin ilan edene bağlanması bekleyen işlerde: bütün cihazların birlikte güncellenmesini ister.
- **G8'in Apple ayağı:** `PeerNetwork.swift`'te Bonjour sonuçlarına sınır yok, `.removed` silmiyor.
  - **Çözüm (29 Kasım 2026):** taramada en çok 256 servis bilinir (`CodeyzerAg/FoundServices.swift`; Windows ve Linux'un mDNS'iyle aynı sınır). Dolunca yeni servis, bilinenlerden biri kaybolana kadar alınmaz ve uygulamaya bildirilmez; bilinen servis güncellenmeye devam eder.
  - Kaybolan servis unutulur. Örnek adı her keşif döneminde değiştiği için uzun açık kalan Mac'te adlar birikiyordu: sınır tek başına gelseydi bir süre sonra gerçek eşleri de dışarıda bırakırdı.
  - Bir servisi iki tarama görebilir (eşitleme ve eşleştirme). Servis onu gören bütün taramalar kaybedince ya da durunca unutulur. Yerine yenisi kurulan tarayıcının geç kalan sonucu yok sayılır: yenisinin bulduğunu silmesin.
  - iPhone'un ağ çekirdeği de aynı (ortak paket).
  - Test: `PeerNetworkTests`. Sınır; 5 000 dönemde adların birikmemesi; iki taramanın ayrı kaybı. Gerçek Bonjour'da geri çekilen ilan unutulur.
- **G9:** cihaz listesi dosyası da bütünlük korumasız; G9'un metnine eklenmeli.
  - **Sonuç (29 Kasım 2026):** G9'un metnine ve mimari 9'un tehdit tablosuna eklendi.
- **C2'nin iPhone kısmı açık:** uzantı adresin şemasını atıyor; Safari'nin listesinde şema geliyor, kural uygulanabilir.
  - **Sonuç (29 Kasım 2026):** bekleyen işlerde; cihazda denenmesi gerekir.
- **Küçükler:**
  - Drive'daki `gonderen` alanı kullanılmıyor. Sonuç: değiştirilmedi. Mektupları göndericiye göre gruplar, güven zarfın imzasından gelir.
  - Masaüstünün `media` izni mikrofonu da kapsıyor. Sonuç (29 Kasım 2026): yalnız görüntü istenince verilir (`desktop/src/webPermissions.ts`, MASAUSTU_UYGULAMASI.md 7.3).
  - Android'de kilit açılmadan öneriler kullanıcı adlarını gösterir (kabul edilmiş).

### Baktık, sağlam
- **Eklenti:**
  - Doldurma sayfa kimliğine (belge başına 128 bit) ve çerçeve numarasına bağlı; başka siteye ya da çerçeveye parola gitmiyor.
  - Taklit alan adları ve IDN eşleşmiyor.
  - Gizli ve tuzak kutular ayıklanıyor; içerik betiğine hesap gelmiyor.
  - Listelerde parola ve kod anahtarı yok.
  - Köprüde köken alanı eziliyor, istemci anahtarı sabit zamanda karşılaştırılıyor, Unix soketi 0600 ve özel klasörde.
- **Telefon:**
  - Bekleyen kaydetmeler gerçekten mühürlü, açık metin diske yazılmıyor.
  - İmza denetimi öneri, liste, bağlama ve kaydetme yollarının hepsinde var.
  - iPhone uzantısında ortak kapsayıcıdan sızıntı yolu yok; iPhone'da pano ve gizlilik kapağı sağlam.
  - Geçiş anahtarının özel anahtarı dışarı çıkmıyor; doğrulama kodu anahtarı uzantıda kalıyor.
- **Eşitleme:**
  - Zarfta `sid` ve `ct` bağlı, karma mühürde `kct` düşürülemiyor.
  - Eşleştirme oturumu tek kullanımlık; kanıt iki cihazın kimliğine bağlı.
  - `DeviceRegistry` imza ve opId denetliyor; G6 penceresi yerinde.
  - Ağ sırları zarfları açmaya yetmiyor.
  - Yedeğin biçimi sağlam: rastgele tuz ve IV, başlık AAD'de.
- **Masaüstü:**
  - `contextIsolation`, `sandbox`, gezinme ve yeni pencere kapalı; CSP ve `app://` yol denetimi var.
  - IPC'de gönderen ve girdi denetimleri yerinde.
  - Sigortalar (RunAsNode, NODE_OPTIONS, `--inspect`, asar bütünlüğü, `onlyLoadAppFromAsar`) yerinde.
  - Dosya izinleri 0700/0600; Drive girişinde PKCE ve `state`.

### Çözüm sırası (ikinci inceleme)
1. **H2, H3:** yapıldı (27 Kasım 2026). **H17:** yapıldı (29 Kasım 2026; dağıtılan paket yalnız mağaza eklentisi). **H23** (Mac ve Windows), **H18** ve **H20**'nin başlatma kısıtı kısmı da yapıldı (27 Kasım 2026). **H20**'nin kalanı (yalnız çekirdeğin adları, geliştirme derlemesi iCloud'un geliştirme ortamında) ve G8'in Apple ayağı yapıldı (29 Kasım 2026).
2. **H1:** cihaz eklerken kimlik ve diğer cihazlarda bildirim. Yapıldı (27 Kasım 2026).
3. **H4, H5:** telefonda doğrulanmamış uygulamaya ve siteye uymayan hesaba onay. Yapıldı (27 Kasım 2026).
4. **H6:** pano, üç platformda birlikte. Yapıldı (27 Kasım 2026).
5. **H7, H8:** teslim yalnız doğrulanmış onayla; cihaz çıkarma ulaşana kadar yeniden gönderilsin.
6. **H9, H10:** yedek parolasının alt sınırı; Mac'te anahtarın yedekten dışlanması.
7. **H11, H12, H13–H16:** kaydetmede bağlama ve ezme; eklentinin tıklatma, form hedefi ve ikinci adım kuralları.
8. **H18–H22 ve kabul edilmiş risklerin ifadeleri:** sertleştirme ve belge düzeltmeleri. Yapıldı: H18 (H23 ile, 27 Kasım 2026); H19, H20'nin kalanı, H21, H22 ve kabul edilmiş risklerin ifadeleri (29 Kasım 2026). Cihaz denemeleri bölüm 13'te.

## Üçüncü inceleme: eşitleme (10 Aralık 2026)

Soru: eşitlemede gereksiz, eksik ya da kusurlu bir şey var mı? Dört ayrı salt okunur inceleme:
- eşitleme motoru ve birleştirme (HLC, son yazan kazanır, turlar);
- posta ve koordinatör (mektuplar, aktarma, giden ve gelen kutusu, durum göstergeleri);
- taşıma (mDNS, TCP, iCloud, Google Drive);
- güvenlik (imzalı cihaz listesi, mühür ve imza, eşleştirme).

İncelemeler depoya dokunmadı; S1, S4 ve S9 depo dışında geçici testlerle gerçek çekirdekte denendi. Yüksek önemli bulgular ve orta önemlilerin çoğu kodda ayrıca doğrulandı. İnceleme, kullanıcının sorusuyla başladı: iPhone'un değişikliği Mac'e, Mac'ten Windows'a geçince Windows onu iPhone'a geri göndermeye çalışıyor (S6).

Sonuç: zarf, karma mühür, eşleştirmenin taahhüdü, ML-DSA sabitleme ve son yazan kazanır çekirdeği sağlam. Kusurlar üç yerde toplanıyor:
- cihaz listesinde çıkarma kuralları (S1, S8, S9, S10): anahtarları elinde olan çıkarılmış cihaz listede kalabiliyordu;
- bulut postasının hatalara dayanıklılığı (S2, S5, S12–S14): tek bir hata ya da büyük bir mektup o bulutun bütün postasını durdurabiliyor;
- uyku, saat ve kilit gibi kenar durumları (S3, S4, S11).

| No | Önem | Bulgu | Güven | Durum |
|---|---|---|---|---|
| S1 | Yüksek | Çıkarılan cihaz, kendisini çıkaranı geriye tarihli bir çıkarmayla düşürüp listede kalabiliyor | doğrulandı (test) | çözüldü |
| S2 | Yüksek | Bulut kutusuna gönderim hata verince aynı buluttan alım da duruyor | doğrulandı | çözüldü |
| S3 | Yüksek | Mac uykudan sonra ağda kaybolabiliyor: düşen dinleyici yeniden kurulmuyor, masaüstü uyanmayı dinlemiyor | kod yolu doğrulandı (bölüm 13'teki uyku hatasıyla bağı olası) | çözüldü (cihazda denenecek) |
| S4 | Orta | Saati 24 saatten fazla kayan cihaz: ileri gittiyse değişiklikleri sessizce reddediliyor, geride kaldıysa hiçbir şey alamıyor | doğrulandı (test) | çözüldü |
| S5 | Orta | Büyük değişiklik tek mektup; iCloud'un 1 MB sınırını aşan mektup o eşin iCloud postasını tıkıyor | kod yolu doğrulandı (CloudKit'in reddi olası) | çözüldü |
| S6 | Orta | Değişiklik onu yazan cihaza geri aktarılıyor; turla gelen değişiklik "yolda" listesi olmadan herkese aktarılıyor | doğrulandı | çözüldü (yazana geri; turla gelenin aktarması kalan bölümde) |
| S7 | Orta | Aynı anda düzenlemede kaybeden değişiklik iz bırakmadan gidiyor | doğrulandı | çözüldü (b: kaybeden hal saklanır, bir kez bildirilir) |
| S8 | Orta | Başka bir cihazı listeden çıkarmak kimliği yeniden sormuyor | doğrulandı | çözüldü |
| S9 | Orta | Listedeki herhangi bir cihaz başka bir cihazın adını ve türünü değiştirebiliyor | doğrulandı (test) | çözüldü |
| S10 | Orta | Çıkarmayı henüz duymamış cihaz, çıkarılan cihaza iki yönde köprü oluyor | doğrulandı (aktarma yolu) | çözüldü (bir yönde; kalan bölümde) |
| S11 | Orta | Kilitten sonra eski eşitleme motoru çalışmayı sürdürüyor | kod yolu doğrulandı (düzenleme kaybı olası) | çözüldü |
| S12 | Orta | Telefonların arka plan alıcılarına verilen mektuplar "bırakıldı" sayılmıyor | doğrulandı | çözüldü |
| S13 | Orta | Budanan mektuplar bulut kutusunda yetim kalıyor | kod yolu doğrulandı | çözüldü |
| S14 | Orta | Google Drive'a gönderim tekrarlanabilir değil, kopyalar birikiyor; bulut çağrılarında zaman sınırı yok | doğrulandı (takılma olası) | çözüldü |
| S15 | Orta | Küçük doğruluk sorunları: geçici hatada mektup alındı sayılıyor, geç gelen eski kayıtta "eşitlendi" yanlış, saat farkı ölçülmüyor | doğrulandı | çözüldü |
| S16 | Düşük | Yeni cihazın mektubu, onu listeye ekleyen işlemden önce gelirse düşüyor | olası | çözüldü |
| S17 | Düşük | Okunamayan kayıt kullanıcıya gösterilmiyor | doğrulandı | çözüldü |
| S18 | Düşük | Mühürlemeden önce kapanan uygulamanın değişikliği mektuba girmiyor | olası | çözüldü |
| S19 | Düşük | Android keşfinde üst sınır, unutma ve yeniden deneme yok | doğrulandı | çözüldü |
| S20 | Düşük | iCloud'da silinen bölge unutulmuyor | kod doğrulandı | çözüldü |
| S21 | Düşük | Masaüstünde Drive belirtecinin geçici çözme hatası "bağlı değil" görünüyor | doğrulandı | çözüldü |
| S22 | Düşük | Yakalanan `birak` isteği tekrar oynatılabiliyor | kod doğrulandı | çözüldü |
| S23 | Düşük | Eşleştirme iletilerindeki ML-DSA imzaları doğrulanmıyor | doğrulandı | çözüldü |
| S24 | Düşük | Üye olmayanların ve çıkarılanların işlemleri budanmıyor | olası | çözüldü |
| S25 | Düşük | Liste değerlendirmesinde iç içe sabit noktalar; yakınsamazsa sessiz kesme | olası | çözüldü |
| S26 | Belge | Drive'da gönderen ve alıcı açık; gizlilik metni yalnız alıcıyı söylüyor | doğrulandı | çözüldü (metinler düzeltildi) |
| S27 | Belge | "İlanlar dönemler arasında birbirine bağlanamaz" doğru değil | doğrulandı | çözüldü (metinler düzeltildi) |
| S28 | Gereksiz | `cleanLegacyFavicons`: kayıt yazan son arka plan yolu | doğrulandı | çözüldü |
| S29 | Gereksiz | İstemcideki eski posta yolları (`fetchLetters`, `legacy` dalları) | doğrulandı | çözüldü |
| S30 | Gereksiz | Eski QR biçiminin ayrıştırıcısı | doğrulandı | çözüldü |
| S31 | Gereksiz | 30 saniyede bir mDNS sorgusu; iCloud kutusunun bildirim varken de 2 dakikada bir baştan okunması | doğrulandı | çözüldü |
| S32 | Gereksiz | `mergeInto` yalnız testlerde kullanılıyor | doğrulandı | çözüldü |

#### S1. Çıkarılan cihaz, kendisini çıkaranı geriye tarihli bir çıkarmayla düşürüp listede kalabiliyor
- **Güven:** doğrulandı (kod ve depo dışında gerçek çekirdekle test)
- **Yer:** `src/core/sync/DeviceRegistry.ts` › `computeRemovals`: çıkarmalar damga sırasıyla işlenir, önce çıkarılanın sonraki çıkarması sayılmaz. `SyncEngine.applyOps` yalnız ileri kaymayı (24 saat) denetler, geçmiş tarih sınırsızdır. Var olan test bu davranışı doğru kabul ediyordu.
- **Sorun:**
  - Mac, iPhone'u 100'de çıkarır. İmza anahtarları elinde olan iPhone (çalıntı ya da ele geçmiş) "Mac'i çıkar" işlemini 99 damgasıyla imzalar. Bunu iPhone'a hâlâ güvenen tek bir cihaza vermesi yeter: çevrimdışı tablet, yalnız buluttan eşitlenen cihaz.
  - İşlemler herkese aktarılır, aynı küme her cihazda aynı sonucu verir: Mac düşer, Mac'in çıkarması sayılmaz, iPhone güvenilir kalır ve yeni parolaları almaya devam eder.
  - Yeni cihaz eklenmediği için H1'in bildirimi çıkmaz. ML-DSA korumaz: iPhone kendi sabitlenmiş anahtarıyla imzalar. Belgelerdeki geriye tarihli ekleme sınırından (G3) ayrı ve daha güçlü bir sonuç.
- **Öneri:** karşılıklı çıkarmada ikisi de çıksın. Biçim değişmez. Kalıcı çözüm nedensel bağlama (mimari bölüm 12).
- **Çözüm (10 Aralık 2026; mimari bölüm 6, KASA_VE_ANAHTARLAR.md 3.17):**
  - Önce çıkarılan cihazın sonraki çıkarması yine sayılmaz; tek istisna onu çıkaran cihaz. X'i çıkaran Y'nin işlemi, X'in Y'yi hedefleyen bir çıkarmasıyla, damgası ne olursa olsun düşmez. Başkası X'i daha önce çıkardıysa X'in çıkarması sayılmaz.
  - Hangi tarafın dürüst olduğu damgadan anlaşılamaz: kural yalnız "ikisi de çıkar" olabilir. Bedeli, saldırganın kendisini çıkaran cihazı yanında düşürebilmesi (o cihaz yeniden eşleşir). Ele geçmiş cihaz bunu zaten her zaman yapabiliyordu (her üye her üyeyi çıkarabilir); listede kalamaz.
  - Önceki sürüm eski kuralı uygular: saldırı altında iki sürümün listesi ayrışabilir, saldırı yokken ayrışmaz.
  - Güvenlik sayfasının tehdit tablosuna eklendi (12.8).
  - Testler: `core/DeviceRegistry.test.ts` › "karşılıklı çıkarma" (geriye tarihli karşı çıkarma, her cihazda aynı sonuç; sonradan karşı çıkarma; başkası önce çıkardıysa istisna yok; kendini çıkaran cihaz sonra kimseyi çıkaramaz; ML-DSA kurallarıyla da). Önceki "önce çıkarılan cihaz kimseyi çıkaramaz" testi üçüncü bir cihazla yeniden yazıldı.

#### S2. Bulut kutusuna gönderim hata verince aynı buluttan alım da duruyor
- **Güven:** doğrulandı
- **Yer:** `src/app/SyncCoordinator.ts` › `pumpOne`: `cloud.send` hatası yakalanmıyor, `pumpCloud`'daki `.catch` yutuyor. Sonuç: diğer eşlere gönderim, `expired` temizliği, `checkTaken` ve cihazın kendi kutusuna bakması atlanıyor. Belge (`CloudPostService`, 3.9) "depolama dolu okumayı engellemez" diyor; test (`VaultApp.test.ts` › dolu) alımı denetlemiyor.
- **Sorun:** iCloud dolu, Mac'te iPhone'a giden bir mektup bekliyor. Mac kendi kutusuna bakmıyor, uzaktaki iPhone'un değişiklikleri gelmiyor. Kutulardaki mektuplar silinmediği için yer de açılmıyor: durum kendini kilitliyor. Aynı tıkanmayı eşe özgü kalıcı bir hata da yaratır (S5, S20). En çok yerel arka plan alıcısı olmayan masaüstünü vurur.
- **Öneri:** her eşin gönderimi ayrı denensin; cihazın kendi kutusuna bakması her durumda çalışsın; teste "doluyken gelen mektup alınır" eklensin.
- **Çözüm (10 Aralık 2026; POSTA_VE_BULUT.md 3.9):** `pumpOne`'da her eşin gönderimi ayrı denenir; bırakamamak o eşin kalan partilerini bu turda durdurur, diğer eşleri, silinecekleri silmeyi, alındı denetimini ve kendi kutusuna bakmayı durdurmaz. Abone olamamak da kutuya bakmayı durdurmaz. "Depolama dolu" uyarısı mektup bırakılana kadar durur.
- Testler: `app/VaultApp.test.ts` › "iCloud doluyken de kendi kutusundaki mektuplar alınmalı" (iCloud dolu, Mac'in iPhone'a mektubu bırakılamıyor: Mac kutusundaki iPhone mektubunu yine alır ve siler, uyarı durur; düzeltme olmadan Mac kutusuna bakmıyordu).

#### S3. Mac uykudan sonra ağda kaybolabiliyor
- **Güven:** kod yolu doğrulandı; bölüm 13'teki "kilitli Mac uykudan sonra değişikliğini vermedi" hatasıyla bağı olası
- **Yer:**
  - `apple/Sources/CodeyzerAg/PeerNetwork.swift`: `.failed`'a düşen dinleyici `nil` yapılıyor, yeniden kurulmuyor; sonra `publish` sessizce bir şey yapmıyor. Tarama `retry`'la yeniden kuruluyor, dinleyici kurulmuyor.
  - `desktop/src/main.ts`: `powerMonitor` yalnız `suspend` ve `lock-screen`'i dinliyor, `resume` yok.
  - `desktop/src/mdns.ts` (Windows, Linux): arayüzler yalnız adres değişince yeniden açılıyor; çok noktaya yayın üyeliği yenilenmiyor.
  - Koordinatör: uyanınca ilk `tick` saat ilerlediği için yakındaki eşleri düşürüyor; onlar yalnız yeni bir "bulundu" olayıyla ya da eşten gelen istekle geri geliyor. İlan yalnız 10 dakikalık keşif dönemi değişince yenileniyor. Kasa kilitliyken öne gelme bir şey yapmıyor (`onForeground`).
  - Uygulama App Nap'ten çıkmıyor (etkinlik bildirimi ya da `powerSaveBlocker` yok).
- **Sorun:** uyanan Mac ağda görünmez kalabilir, Windows onu bulamaz. App Nap'te zamanlayıcılar ertelenirse kilitli Mac mektubunu bırakmaz. Kasa elle açılınca öne gelme her şeyi yeniler: bildirilen "açınca hemen gitti" buna uyuyor.
- **Öneri:** yardımcıda uyanınca (`NSWorkspace.didWakeNotification`) dinleyiciyi ve taramayı yeniden kurmak; `.failed` dinleyiciyi aralıkla yeniden denemek; Electron'da `resume` olayında koordinatöre "uyandı" haberi (ilanı ve taramayı yenile, düşen eşleri yeniden dene, bulut kutusuna bak); Node mDNS'inde üyelikleri yenilemek; gerekirse App Nap'ten çıkmak.
- **Çözüm (10 Aralık 2026; MASAUSTU_UYGULAMASI.md 7.4, mimari 13.4):** ana süreç `powerMonitor`'ın `resume` olayında ağı yeniler (`DesktopNetwork.wake`) ve arayüze haber verir (`sistem:uyandi` › `LockSignalService.onWake` › `VaultApp.onWake`). Mac'te ağ yardımcısı (`uyandi` komutu, `PeerNetwork.refresh`) dinleyiciyi ilanıyla ve taramaları yeniden kurar; Screen'in bulduğu ölü Bonjour kaydı (dinleyici `.ready` görünür, `.failed` gelmez) da böyle düzelir. `.failed`'a düşen dinleyici 15 sn sonra yeniden kurulur. Windows ve Linux'ta mDNS (`Mdns.wake`) arayüzlerin soketlerini yeniden açar: çok noktaya yayın üyeliği yenilenir, ilan yeniden yapılır ve sorulur. Koordinatör (`SyncCoordinator.wake`) bir tur atar (keşif dönemi, süresi dolan eşler), taramayı yeniden kurar (ağ katmanı bildiği eşleri yeniden bildirir, bekleyen mektup gider) ve bulut kutusuna bakar; kasa kilitliyken de. Kasa kilitliyken öne gelme de bulut kutusuna bakar (`VaultApp.onForeground`).
- **Kalan:** App Nap'e dokunulmadı: zamanlayıcıların App Nap yüzünden geciktiği gösterilmedi; uyanma olayı zaten hemen bir tur attırır. `powerSaveBlocker`'ın `prevent-app-suspension`'ı Mac'te sistemin uykusunu da engeller, seçilmez; gerekirse `NSAppSleepDisabled`. Bölüm 13'teki hata cihazda (uzun uyku, uyanınca gizli ve kilitli bekleme) yeniden denenecek.
- Testler: `app/VaultApp.test.ts` › "uykudan uyanınca eşler yeniden bulunmalı: kilitli Mac bekleyen mektubunu vermeli" (uykuda ağ yok, iki taraf birbirini düşürür; ağ gelince kimse yeniden duyulmaz, uyanınca mektup gider), "kasa kilitliyken öne gelince de bulut kutusuna bakılmalı"; `desktop/mdns.test.ts` › "uykudan uyanınca soketler yeniden açılır"; Swift `PeerNetworkTests` › `testUyanınca_dinleyiciVeTaramaYenidenKurulmalı_eşlerYenidenBildirilmeli`.

#### S4. Saati 24 saatten fazla kayan cihaz
- **Güven:** doğrulandı (depo dışında test)
- **Yer:** `src/core/hlc.ts` › `isWithinDrift` (fiziksel saate göre); `SyncEngine.open` (cihazın kendi damgaları kayma sınırına bakılmadan saate işlenir); `applyRecords` ve `applyOps` (sınırı aşan sessizce atılır); `SyncCoordinator.syncRounds` (ilerleme denetimi yok).
- **Sorun:**
  - İleri giden saat: iPhone'un tarihi oyun için iki gün ileri alınıp bir kayıt yazılıyor, saat düzeltiliyor. Saat ileri damgada kalıyor (yeniden başlatmada da); sonraki her yazma iki gün ileri damga taşıyor. Eşler iki gün boyunca bunları turda da mektupta da sessizce atıyor, mektup tüketiliyor. İki gün sonra kabul edilince arada başka cihazda yapılan, gerçekte daha yeni düzenlemeyi eziyor.
  - Geride kalan saat: saati iki gün geride kalan cihaz eşlerin hiçbir kaydını alamıyor. 500'den fazla fark varsa tur ilerlemeden 50 kez dönüyor; özetler farklı kaldığı için her alışverişte.
- **Öneri:** kendi damgası saat artı kayma sınırını aşıyorsa saat ondan devam etmesin, kaydın yeni damgası o kaydın damgasından büyük olsun (son yazan kazanır için kayıt başına tekdüzelik yeter); reddedilen kayıt sayısı eş başına tutulup yalnız o durumda saat uyarısı çıksın; `syncRounds` bir şey taşımayan turdan sonra dursun.
- **Çözüm (10 Aralık 2026; mimari 5.1 › HLC ve 5.2 › Turlar):**
  - **Saat:** saat kayma sınırından daha ileride kaldıysa fiziksel saatten yeniden başlar (`HybridLogicalClock.now`). Açılışta bu cihazın damgaları da yalnız sınır içindeyse saate işlenir.
  - **Kayıt başına sıra:** kaydın yeni damgası o kaydın damgasını geçer (`nowAfter`: düzenleme, silme, okunamayan kaydın silinmesi). Saat o damgaya çekilmez.
  - **Cihaz listesi:** duyuru önceki duyuruyu, çıkarma çıkarılan cihazın bilinen işlemlerini geçer (geriye dönük olmaz). Bu cihazın kendi işlemi kayma sınırına bakılmadan saklanır: önceden ileri tarihli duyuru bu cihazda da düşerdi.
  - **Gösterge:** saat farkı yüzünden alınmayan girdiler, damgayı atan cihaza göre sayılır (`SyncEngine.clockRejectionsFrom`). Cihazlar ekranı bundan ya da ölçülen saat farkından (bir günü aşan) bir not çıkarır (`src/ui/clockNotice.ts`): hangi yönün beklediğini ve iki cihazda da tarihin ve saatin otomatik ayarlandığının denetlenmesini söyler. Fark bir günü aşınca günle gösterilir ("3 gün ileri").
  - **Turlar:** bir şey taşımayan tur (başlatan hiçbir şey almadı, eşin istekleri değişmedi) yenisini açmaz.
- **Kalan:**
  - Saati ileriyken yazılan kayıt eşlerde ancak damgası sınıra girince alınır. Alınınca arada başka cihazda yapılmış düzenlemeyi ezer; S7'den beri ezilen düzenleme onu yapan cihazda saklanır ve bildirilir.
  - Saati bir günden çok geride kalan cihaz eşlerinin değişikliklerini saati düzelene kadar alamaz (not bunu söyler).
  - Bir günden çok geri giden saatle yazılan yeni kayıt eski tarihli damga taşır. "N cihazda eşitlendi" göstergesi onu, ulaşılan damgaya bakarak, eşe ulaşmış sayabilir (S15'in ikinci maddesi; çözümü 5. grupta).
  - Gösterge bellektedir: kasa yeniden açılınca, o cihazdan alınamayan bir girdi yeniden gelene kadar not çıkmaz (yerel ağda tur 5 dakikada bir, bulutta yeniden bırakma 12 saatte bir). Ölçülen saat farkı (yerel ağ) kilitte de sürer.
- Testler:
  - `core/SyncEngine.test.ts` › "Saat kayması" (yedi test): saati düzelen cihazın yeni değişikliği eşte hemen alınır, ileri tarihlisi saatler uyuşunca; açılışta sınır içindeki bütün damgalar geçilir; ileri tarihli kaydın düzenlemesi ve silinmesi; saati geride kalan cihazın düzenlemesi kaybolmaz; çıkarma geriye dönük olmaz; ad değişikliği öncekini geçer ve eşe ulaşır; ilerlemeyen tur 2'de durur (önceden 50). Ayrıca "yeniden açılınca veriler ve saat sırası korunmalı" bir günden çok geri giden saati de dener.
  - `core/hlc.test.ts`: yeniden başlama, `nowAfter`, on beş hane sınırı.
  - `app/VaultApp.test.ts` › "saati bir günden çok ileri eşin değişikliği alınmamalı…".
  - `ui/clockNotice.test.ts`, `ui/format.test.ts`.
  - Her biri düzeltme olmadan düşüyor.

#### S5. Büyük değişiklik tek mektup; iCloud'un 1 MB sınırını aşan mektup o eşin postasını tıkıyor
- **Güven:** kod yolu doğrulandı; CloudKit'in kayıt başına 1 MB sınırına göre reddi olası
- **Yer:** `SyncCoordinator.queueLetters` (değişiklik bölünmez); `PostOffice` (tek mektubun boyutuna sınır yok, 8 MB kuralı yalnız birden çok mektupta); `apple/Sources/CodeyzerBulut/IcloudPosta.swift` › `send` (eşin bekleyen bütün mektupları tek, atomik işlemde).
- **Ölçüm:** kayıt başına mektupta yaklaşık 470 karakter; 2 000 kayıt yaklaşık 1 MB.
- **Sorun:** yedekten geri yükleme ya da toplu içe aktarma tek değişiklik üretir (`saveMany`). 1 MB'ı aşan mektup iCloud'a hiç bırakılamaz; atomik işlem yüzünden o eşin sonraki küçük mektupları da gitmez; S2 yüzünden alım da durur. Hatanın kodu yok, uyarı çıkmaz.
- **Öneri:** `queueLetters` büyük değişikliği parçalara bölsün (birden çok güncelleme mektubu bugünkü biçimde geçerli); iCloud'a atomik olmayan, partili gönderim; sığmayan mektuba ayrı hata.
- **Çözüm (10 Aralık 2026; mimari 13.6, POSTA_VE_BULUT.md 3.9):** `queueLetters` değişikliği en çok 256 KB'lık parçalara böler (`splitChange`, `src/app/letterBatches.ts`; yaklaşık 550 kayıt; işlemler önce, cihaz çıkarmaları her parçada); her parça ayrı güncelleme mektubudur, biçim değişmedi (önceki sürüm her mektubu ayrı birleştirir). Buluta partiyle bırakılır (`cloudBatches`, `CLOUD_SEND_LIMITS`: iCloud'da tek işlemde en çok 50 mektup ve 900 KB, Drive'da 20 mektup); bırakılan parti hemen işaretlenir. Bulutun tek mektup sınırını aşan mektup (çok büyük tek kayıt ya da güncellemeden önce kurulmuş büyük mektup) buluta gitmez, ötekileri tıkamaz, yerel ağdan gider; ayrı hata gösterilmedi (kendi mektuplarımız artık o boyuta ulaşmıyor). Swift'te değişiklik gerekmedi: iCloud'a yeniden gönderim zaten zararsız (kaydın adı mektubun kimliği).
- **Kalan:** giden kutusunun eş başına 8 MB'ı sürer: yaklaşık 17 000 kayıttan büyük bir değişikliğin taşan ilk mektuplarını o eşle etkileşimli tur tamamlar (önceden böyle bir mektup buluta hiç gidemiyordu).
- Testler: `app/letterBatches.test.ts` (bölme, partiler, sınırı aşan mektubun atlanması), `app/VaultApp.test.ts` › "büyük değişiklik mektuplara bölünmeli" (1 500 kayıtlık aktarma, ~1,5 MB: her mektup iCloud'un kaydına sığar, hepsi iCloud'dan gelir; düzeltme olmadan tek mektuptu).

#### S6. Değişiklik onu yazan cihaza geri aktarılıyor
- **Güven:** doğrulandı
- **Yer:** `SyncCoordinator.queueLetters`: atlananlar bu cihaz, değişikliği getiren (`change.from`) ve "yolda" listesi (`change.covered`). Etkileşimli turla gelen kayıt "yolda" listesi olmadan uygulanır (`SyncEngine` › `receive` › `applyRecords`).
- **Sorun:**
  - iPhone'un değişikliği Mac'e mektupla, Mac'ten Windows'a turla geçerse Windows onu iPhone'a yeniden mühürler. Cihaz listesi işlemlerinde de aynısı: cihazın kendi duyurusu ona geri döner. Mektup yolunda sorun yok: yazan kendini "yolda" listesine koyar.
  - Bedeli: fazladan mühür; aynı ağdayken 30 sn'de bir `birak`; uzaktaysa buluta yükleme. iPhone'da bir şey değişmediği için onay gelmez, mektup 12 saatte bir yeniden yüklenir; iki cihaz özetlerini karşılaştırana kadar.
  - Arayüzde çelişki: "Mektuplar" satırı bu mektubu sayar, iPhone'a kendi değişikliğini "başka cihazdan" diye gösterir; durum "gidecek değişiklik yok" der.
  - Turla gelen kayıtlar (ör. yeni cihazın ilk eşitlemesindeki 500'lük farklar), onlara zaten sahip eşlere de mektupla aktarılır.
- **Öneri:** mektuplar eş başına süzülsün: o eşin yazdığı kayıtlar (HLC'nin düğüm kimliği cihaz kimliğidir) ve yaptığı işlemler ona gitmesin; etiketler süzülenden kurulsun. Biçim değişmez. Tur için fark mesajına isteğe bağlı "yolda" listesi.
- **Yazanı atlamak güvenli:** cihaz kimliği anahtarlardan hesaplanır; kasasını silip yeniden katılan cihaz yeni kimlikle gelir; yedekten geri yükleme yeni damgayla yazar. Tek uç durum, anahtarları yerinde kalıp kayıt deposu eski bir kopyaya dönen cihaz: onu bugün de mektup değil, özet farkının açtığı tur onarır.
- **Çözüm (10 Aralık 2026; mimari 13.4):** mektuplar eş başına süzülür (`changeFor`, `src/app/letterBatches.ts`): eşin yazdığı kayıtlar (damganın düğüm kimliği) ve yaptığı işlemler ona gitmez; süzülen boşsa o eşe mektup kurulmaz. Etiketler süzülenden kurulur: "Mektuplar" satırı iPhone'a kendi değişikliğini göstermez. Biçim değişmedi.
- **Kalan:** turla gelen değişiklik "yolda" listesi olmadan aktarılmaya devam eder: uzun süre uzakta kalıp turla çok kayıt alan cihaz onları, zaten sahip olan eşlere de mektupla gönderir (fazladan mühür ve yükleme; alıcı eldekinden yeni olmayanı yazmaz). Tur için "yolda" listesi kurulmadı: turu veren cihaz hangi eşin neye sahip olduğunu ancak ulaşılan damgadan bilir, o da geç gelen eski kayıtta güvenilmezdir (S15); aktarma onarım yoludur, eksik liste kaybettirmez, fazla liste kaybettirirdi. Yeni cihazın ilk eşitlemesi aktarılmaz (katılırken motoru izleyen koordinatör yoktur).
- Testler: `app/letterBatches.test.ts` › "eşin yazdığı kayıtlar ve yaptığı işlemler ona gitmemeli; başkalarınınki ve ona yapılan işlemler gitmeli"; `app/VaultApp.test.ts` › aktarma testleri (değişmeden geçiyor).

#### S7. Aynı anda düzenlemede kaybeden değişiklik iz bırakmadan gidiyor
- **Güven:** doğrulandı (tasarım)
- **Yer:** `src/core/sync/merge.ts`: birleştirme kayıt düzeyinde, son yazan kazanır. `VaultApp` › `applyPendingLogins` ve `applyPendingPasskeys`: kilitliyken kaydedilenler kilidin açıldığı anın damgasını alır.
- **Sorun:** telefon çevrimdışıyken sitede yeni parola belirlenip kaydediliyor; Mac'te sonra aynı kayda doğrulama kodu ekleniyor. Mac'in sürümü kazanıyor, yeni parola her yerde kayboluyor. Gelen sürüm için geri alma yok. Ertelenen yazmalar bunu büyütüyor.
- **Seçenekler (kullanıcının kararı):** (a) alan düzeyinde birleştirme: parola ve kod ayrı alanlar sayılır, ikisi de kalır; (b) kaybeden hal şifreli saklanır ve bir kez "Bu kayıt iki cihazda aynı anda değişti" bildirilir (isteğe bağlı `base` alanıyla gerçek çakışma tanınır); (c) böyle kalır.
- **Karar (kullanıcı, 10 Aralık 2026):** (b).
- **Çözüm (10 Aralık 2026; mimari 4.2 ve 5.1 › Aynı anda düzenleme, KASA_VE_ANAHTARLAR.md 3.6 › Aynı anda düzenleme):**
  - **Geçmiş:** önerideki tek `base` alanı yerine her hal isteğe bağlı bir geçmiş taşır (`history`: değişiklik yapan her cihazın en son değişikliğinin damgası; damgalı sürüm vektörü, `src/core/sync/history.ts`). Tek önceki damga, turun atladığı ara halleri görmeyen cihazda sıralı düzenlemeyi çakışma sanardı. Mesajlarda kayıtla gider, diskte ayrı şifreli durur (`historyIv`, `history`); tam içerik ve özet değişmedi.
  - **Saklama:** gelen hal kazanınca, bu cihazdaki hal bu cihazın değişikliğiyse ve gelen halin geçmişinde yoksa, şifreli hal üstüne yazılmadan önce ayrı depoya konur (`ConflictStore`, `codeyzer.cakismalar`). Yalnız değişikliği yapan cihaz saklar, bildirim bir kez çıkar. Silmeyle ezilen düzenleme de saklanır.
  - **Arayüz:** kasanın listesinde ve kaydın ayrıntısında not; "Karşılaştır" farklı alanları yan yana gösterir, parolalar istenince çözülür. "Kasadakini koru" ya da "Bu cihazdakini geri yükle" (kullanıcının yeni değişikliği olarak; her cihaza gider, birkaç dakika geri alınabilir); silinen kayıtta "Geri getir". İçeriği aynı olan çakışma gösterilmeden atılır.
  - **Ertelenen yazmalar** (kilitliyken kaydedilen parolalar ve geçiş anahtarları kilidin açıldığı anın damgasını alır) da yerel yazmadır, geçmiş taşır: başka cihazın arada yaptığı değişikliği ezerlerse o cihaz saklar ve bildirir, kendileri ezilirse bu cihaz.
  - **Önceki sürümle:** geçmişi olmayan hal "bilinmiyor" sayılır, çakışma bildirilmez. 4.0.5 gelen kayıttaki bilinmeyen alanı kabul eder, saklarken düşürür (kodunda denetlendi, iki sürüm yan yana gerçek uygulamalarla denendi). Biçimin sürümü artmadı.
- **Kalan:** mimari 5.1 › Aynı anda düzenleme › Kalan: karışık dönemde kaçan ya da nadiren yanlış çakışma, ezilen değişikliği yapan cihaz kaybolursa bildirimin çıkmaması, saklanan halin yalnız o cihazda olması. İki sürüm gerçek uygulamalarla yan yana denendi (10 Aralık 2026, TEST_STRATEJISI.md 9.6 › İki sürüm kipi; 4.0.5'ten Mac, Windows, iPhone simülatörü ve Android emülatörü): karışık dönemde eşitleme iki yönde sürdü, geçmişli hal 4.0.5'e, geçmişsiz hal yeni sürüme kazandı ve kimse bildirmedi; hepsi yükselince üç cihazın aynı anda düzenlemesinde kazanmayan iki cihaz birer kez bildirdi, arayüzden geri yüklenen hal her cihaza ulaştı, yeni çakışma doğmadı.
- Testler: `core/history.test.ts`; `core/SyncEngine.conflicts.test.ts` › "iki cihaz birbirini görmeden değiştirince ezilen hal, değişikliği yapan cihazda saklanmalı ve bildirilmeli", "art arda yapılan değişikliklerde çakışma olmamalı (ara halleri görmeyen cihazda da)", "üç cihazda yalnız değişikliği ezilen cihaz bildirmeli; aktaran bildirmemeli", "önceki sürümden yerinde yükseltilen cihazlar geçmişsiz kayıtta da çakışmayı tanımalı", "halin damgasından yeni girdi kapsamaz: geleceğe damgalı girdiyle bu cihazın değişikliği gizlenemez" ve diğerleri; `core/LocalCipher.test.ts` › "Halin ayrı şifreli geçmişi"; ortak örnek `test-verileri/yerel-kasa/` (geçmişli kayıt; TypeScript, Swift ve Kotlin okur); `app/recordConflicts.test.ts` (iki gerçek `VaultApp`). Korumalar tek tek bozularak denendi: tanıma, saklama, silme işaretinin ayrımı, geçmişsiz halin kendi damgasıyla sayılması, aynı içeriğin atılması, kasadakini koruma, kilit, açılış ve kasanın silinmesi bozulunca testler kırılıyor. Arayüz başsız Chromium'da iki sekmeyle (`?profil=`) gerçek eşleşme ve çakışmayla denetlendi: macOS ve iOS görünümü, Türkçe ve İngilizce; not, karşılaştırma, parolalar, geri yükleme, geri getirme. Deneme bir hata da yakaladı: son çakışma çözülünce notun pencere durumu açık kalıyordu, sonra gelen çakışmada karşılaştırma penceresi kendiliğinden açılıyordu (düzeltildi, yeniden denendi).

#### S8. Başka bir cihazı listeden çıkarmak kimliği yeniden sormuyor
- **Güven:** doğrulandı
- **Yer:** `VaultApp.removeDevice`; kimliği yeniden doğrulama (`confirmIdentity`) yedekte ve eşleştirmede var.
- **Sorun:** kasası açık telefona kısa süre erişen biri diğer cihazları çıkarır. Çıkarma geri alınamaz: çıkarılan cihaz aynı kimlikle eklenemez, kasasını silip yeniden katılması gerekir. AGENTS.md'nin "geri dönüşü olmayan iş kimliği yeniden doğrular" kuralına aykırı.
- **Öneri:** `removeDevice` kimliği yeniden sorsun; reddedilirse bir şey olmasın.
- **Çözüm (10 Aralık 2026; KASA_VE_ANAHTARLAR.md 3.17):** `removeDevice`, kasa açıkken de anahtar deposunu okuyarak kimliği yeniden sorar ("Cihazı listeden çıkarmak için kimliğini doğrula"); reddedilirse cihaz listede kalır. Test: `app/VaultApp.test.ts` › "başka cihazı listeden çıkarmadan önce kimlik yeniden doğrulanmalı".

#### S9. Listedeki herhangi bir cihaz başka bir cihazın adını ve türünü değiştirebiliyor
- **Güven:** doğrulandı (depo dışında test)
- **Yer:** `DeviceRegistry` › `computeMembers`: hedef bilgisi, kim yapmış olursa olsun en yeni eklemeden alınıyor. KASA_VE_ANAHTARLAR.md 3.17 "Ad ve tür cihazın kendi beyanıdır" diyor.
- **Sorun:** ele geçmiş bir üye, sahibinin dizüstüsüne ileri damgalı yeni bir ekleme yaparak onu "Eski telefon / Android" gösterir; kullanıcı yanlış cihazı çıkarır. Çelişki notu ya da bildirim çıkmaz.
- **Öneri:** ad ve tür cihazın kendi en son duyurusundan, duyurusu yoksa onu ilk ekleyen işlemden alınsın. Biçim değişmez; önceki sürümle fark yalnız görünümde.
- **Çözüm (10 Aralık 2026; KASA_VE_ANAHTARLAR.md 3.17, mimari bölüm 6):** öneriden geniş: her işlem yapanın kendi bilgisini (ad, tür) taşır ve onun imzasıyla imzalıdır. Ad ve tür, cihazın imzaladığı en son geçerli eklemedeki kendi bilgisinden alınır (eşleşmede karşı tarafı eklemesi ya da duyurusu); duyurusu olmayan eski cihaz da eşleşme işlemiyle kendini bildirmiştir. Kendi işlemi henüz gelmemiş cihaz onu ekleyen en son işlemdekiyle görünür. Önceki sürüm en son eklemedekini gösterir; saldırı yokken ikisi aynıdır. Testler: `core/DeviceRegistry.test.ts` › "ad ve tür cihazın kendi beyanı".

#### S10. Çıkarmayı henüz duymamış cihaz, çıkarılan cihaza köprü oluyor
- **Güven:** aktarma yolu doğrulandı; bulut kutusundan mektup silmek H7'nin kabul edilmiş yeteneği
- **Yer:** `SyncCoordinator.queueLetters`: aktarma hedefi güvenilen eşler eksi gönderen ve "yolda" listesi. Çıkarma işlemi ayrı bir mektupta gider; sonraki değişiklik mektupları onu taşımaz.
- **Sorun:** Mac, R'yi çıkarır. Bulut hesabına erişen R, tabletin kutusundan yalnız çıkarma mektubunu siler (mektup yeniden bırakılır, R her seferinde siler). Mac'in sonraki parolaları tablete ulaşır, tablet onları R'ye aktarır. Ters yönde R'nin kayıtları tablet üzerinden herkese yayılır (kayıtların cihaz başına imzası yok). Belirti yalnız Mac'te: "Cihaz çıkarma bu cihaza henüz ulaşmadı".
- **Öneri:** eşin henüz onaylamadığı çıkarma işlemleri o eşe giden her mektuba eklensin; bu cihazın çıkardığı ve eşin henüz bilmediği cihazlar "yolda" listesine yazılsın (önceki sürüm de bu listeye uyar).
- **Çözüm (10 Aralık 2026; mimari 13.4, POSTA_VE_BULUT.md 3.8):** eşin henüz bildiğini söylemediği çıkarma işlemleri (giden kutusunda o eşe duran mektupların etiketlerinden, `PostOffice.pendingRemovals`) o eşe giden sonraki her mektuba da konur, çıkarılan cihazlar "yolda" listesine yazılır. Eş işlemleri kayıtlardan önce uygular: çıkarılan cihaz listeden düşer, değişiklik ona aktarılmaz. Önceki sürüm de işlemleri önce uygular ve listeye uyar; biçim değişmedi. Güvenlik sayfasının tehdit tablosuna eklendi.
- **Kalan:** ters yön. Çıkarmayı henüz duymamış cihaz, çıkarılan cihazın kayıtlarını alıp aktarabilir (kayıtların cihaz başına imzası yok). Eş çıkarmayı ilk mektupla öğrendiğinde bu da kapanır; bulut hesabına giren çıkarılmış cihaz bütün mektupları silerse eş yeni parola da almaz.
- Testler: `app/VaultApp.test.ts` › "çıkarma mektubu bulut kutusundan silinse de sonraki mektup çıkarmayı taşımalı" (üç cihaz: çıkarma mektubu iPhone'un iCloud kutusundan silinir, sonraki kayıtla gelen çıkarma uygulanır, iPhone tablete aktarmaz; düzeltme olmadan iPhone tablete güvenmeye devam ediyordu), `app/postOffice.test.ts` › "eşin henüz bildiğini söylemediği cihaz çıkarmaları".

#### S11. Kilitten sonra eski eşitleme motoru çalışmayı sürdürüyor
- **Güven:** kod yolu doğrulandı; düzenleme kaybı olası
- **Yer:** `VaultApp.lock` motorun sırasını beklemiyor; `SyncCoordinator.detach` yalnız mühürlemeyi bekliyor; `syncRounds` ve gelen mektubun işlenmesi (`accept`) kasanın değişip değişmediğine bakmıyor.
- **Sorun:** tur sürerken kasa kilitlenirse eski motor 50 tura kadar kayıt çözmeye ve diske yazmaya devam eder (1.4'e aykırı); bu kayıtlar başka cihazlara aktarılmaz. Kasa hemen yeniden açılırsa yeni motorun saati bu kayıtları görmemiş olabilir: kullanıcının düzenlemesi depodakinden küçük damga alır, eşler onu reddeder, sonraki turda düzenleme sessizce ezilir.
- **Öneri:** motora kapanma: sırayı boşaltsın, sonraki işleri reddetsin; kilit ya da sonraki açılış bunu beklesin; turlar her adımda kasanın aynı olduğuna baksın.
- **Çözüm (10 Aralık 2026; mimari 5.2):**
  - Motorun kapanışı (`SyncEngine.close`): kilitte çağrılır, bundan sonra başlayan iş `EngineClosedError`'la reddedilir (kullanıcıya "Kasa kilitli."), sürmekte olan iş biter. Mektup mühürlemek kapanınca da sürer: diske yazılmış değişikliklerin mektupları kilitte tamamlanır.
  - Koordinatör kilitte önce kasayı bırakır (gelen mektup gelen kutusuna gider, tur başlamaz), motorun kapanmasını bekler, sonra izlemeyi bırakır ve mühürlemeyi bekler (`detach`): sürmekte olan işin getirdiği değişiklik de aktarılır. Önceden izleme hemen bırakılıyordu, o kayıtlar aktarılmıyordu. Bu sürerken kasa yeniden açılırsa yeni kasanın izlenmesi durmaz.
  - Sonraki açılış eski motorun kapanmasını bekler (`VaultApp.engineClosing`): yeni motor eskisinin son yazdığını görür.
  - Turlar her adımda motora gider: kapanan motorun adımı reddedilir, tur biter; eş ulaşılamaz sayılmaz. Gelen mektup kapanış yüzünden işlenemezse alınmamış sayılır (S15): gönderen yeniden bırakır, bulutta kalan kilitliyken gelen kutusuna alınır.
  - Ağ (otomatik eşitleme kapalıysa) motorun kapanmasını beklemeden durur: beklese kilitli cihaz birkaç an daha mektup kabul ederdi (bir test bunu yakaladı).
- Testler: `core/SyncEngine.test.ts` › "kapanınca yeni iş reddedilmeli, sürmekte olan iş bitmeli; diske yazılanın mektubu yine mühürlenmeli"; `app/VaultApp.test.ts` › "kilitlenen kasanın motoru yazarken kasa hemen açılırsa yeni motor onun yazdığını görmeli" (düzeltme olmadan yeni motorun listesinde yoktu).

#### S12. Telefonların arka plan alıcılarına verilen mektuplar "bırakıldı" sayılmıyor
- **Güven:** doğrulandı
- **Yer:** Android'in arka plan işi (`PostaFetcher.kt`) ve iPhone'un arka plan alıcısı (`ios/App/Shared/PostaFetcher.swift`) kısa özetsiz `getir` gönderiyor. Karşı taraf bunu `PostOffice.collect` ile karşılıyor: gelen kutusunda duran mektupları (`have`) yalnız atlıyor, bırakılmış saymıyor. Kısa özetli yol (`collectUndelivered`) sayıyor; mimari 13.4 de öyle diyor.
- **Sorun:** Mac'in telefona bıraktığı mektup telefonun gelen kutusunda dururken Mac'te "bırakılmamış" kalır: kart "N değişiklik bu cihazda bekliyor" der, aynı mektup buluta da yüklenir, telefon aynı ağdaysa 30 sn'de bir `birak` denenir. Telefonun kasası açılıp özetler karşılaştırılana kadar sürer.
- **Öneri:** `collect`'te gelen kutusundaki mektuplar bırakılmış sayılsın (istek posta anahtarıyla doğrulanmış; H8 kuralıyla uyumlu).
- **Çözüm (10 Aralık 2026; mimari 13.4):** `PostOffice.collect` de `have`'deki mektupları bırakılmış sayar (`collectUndelivered` gibi; istek eşin kendisinden, posta anahtarıyla).
- Testler: `app/postOffice.test.ts` › "eşin özetinde aynı ya da daha yeni sürümü olan mektup silinmeli, gelen kutusundakiler atlanmalı" (gelen kutusundaki mektup artık "here" değil "inbox").

#### S13. Budanan mektuplar bulut kutusunda yetim kalıyor
- **Güven:** kod yolu doğrulandı
- **Yer:** `PostOffice` › `prune`, `clear` ve `collect`'in eskimiş mektupları atması: buluta bırakılmış ama alınmamış mektubu bulut kutusundan silinecekler listesine (`expired`) koymadan siliyor; yalnız taşma ve `keepOnly` koyuyor. `expired` yalnız etkin bulutlar için işleniyor.
- **Sorun:** iki Apple cihazı arasında rota eşin ayarına bakmadan iCloud'u seçiyor. iCloud eşitlemesini kapatmış cihazın kutusuna bırakılan mektuplar aynı ağda eşitlenince giden kutusundan atılıyor, buluttaki kopyası sonsuza dek kalıyor. "Gönderen başına en çok 200 mektup" sınırı tutmuyor; iCloud dolarsa hesaptaki bütün cihazların yazması reddediliyor.
- **Öneri:** üç silme yolu da bulut kopyasını silinecekler listesine koysun; bağlantısı kesilen bulutun listesi temizlensin.
- **Çözüm (10 Aralık 2026; mimari 13.6):** `prune`, `clear` ve `collect`'in eskimiş mektupları atması da bulut kopyasını silinecekler listesine koyar (`dropLetters`). Bulutta sayılan mektup artık "buluta bırakılmış ve kutudan alındığı görülmemiş"tir (`takenAt` yok): yerel ağdan da bırakılan mektubun kutudaki kopyası da silinir (önceden "bırakıldı" işareti onu da alınmış sayıyordu). Google Drive'ın bağlantısı kesilince Drive'dan silinecekler unutulur (`PostOffice.forgetCloud`; belirteç olmadan silinemezler). iCloud'u kapatan cihazın listesi kalır: açınca silinir.
- Testler: `app/postOffice.test.ts` › "eşin artık bildiği ya da turla aldığı mektuplar bulut kutusundan da silinmek üzere işaretlenmeli", "Google Drive bağlantısı kesilince Drive'dan silinecekler unutulmalı", "giden kutusu taşınca ya da eş güvenilmez olunca…" (yerel ağdan da bırakılan mektup).

#### S14. Google Drive'a gönderim tekrarlanabilir değil; bulut çağrılarında zaman sınırı yok
- **Güven:** doğrulandı (takılma olası)
- **Yer:**
  - `DriveCloudPostService.send` mektupları tek tek yüklüyor; koordinatör hepsi bitince işaretliyor (`markUploaded`); alıcı mektup kimliği başına tek dosya tutuyor.
  - Android'de `CapacitorHttp` süre vermiyor (Capacitor süre verilmezse sonsuza kadar bekler); Mac'te `nativeNetwork.ts` › `call()` bulut işlemlerinde süresiz; `pumpCloud`'un "çalışıyor" bayrağı için bekçi yok.
- **Sorun:** beş mektubun üçüncüsünde ağ koparsa ilk ikisi her turda yeniden yüklenir, kopyalar birikir; alıcı her bakışta yalnız birini siler, gönderen kalan kopyayı görüp mektubun alınmadığını sanır. Wi-Fi'dan mobil veriye geçerken takılan tek istek, uygulama yeniden başlayana kadar o bulutun gönderimini ve alımını durdurur.
- **Öneri:** gönderim başarılı kimlikleri dönsün ya da her mektuptan sonra işaretlensin; yüklemeden önce kutuda aynı kimliğe bakılsın; alıcı bir kimliği birden çok dosyaya eşlesin; Android'de 30 sn'lik süreler, `call()`'a işlem başına süre, `pumpCloud`'a üst süre.
- **Çözüm (10 Aralık 2026; POSTA_VE_BULUT.md 3.9, 3.12):** buluta partiyle gönderilir, bırakılan parti hemen işaretlenir (S5 ile). Drive'a gönderimde parti başına alıcının kutusuna bir kez bakılır, zaten orada olan mektup yeniden yüklenmez. Alıcı bir mektup kimliğini birden çok dosyaya eşler: kopya bir kez indirilir, silinirken hepsi silinir. Süreler: telefonda Drive isteklerine 30 sn bağlantı ve okuma süresi (`driveTransportFactory.ts`); Mac'in ağ yardımcısının iCloud işlemlerine 2 dakika (`nativeNetwork.ts` › `call`, geç gelen cevap atılır); bir bulutla tura 5 dakika (`SyncCoordinator.pumpCloud` › `within`; geç biten tur zararsız). iPhone'un iCloud eklentisine ayrı süre konmadı, tur süresi onu da kapsar.
- Testler: `services/driveCloudPost.test.ts` › "yarıda kesilen gönderim tekrarlanınca kutuda olan yeniden yüklenmemeli", "aynı mektubun kopyaları bir kez alınmalı, silinince hepsi silinmeli"; `app/VaultApp.test.ts` › "takılan bulut isteği o bulutu durdurmamalı" (Mac'in kutusuna bakışı hiç bitmiyor: 5 dakika sonra sonraki bakış mektubu alır; düzeltme olmadan bulut kalıcı olarak duruyordu).

#### S15. Küçük doğruluk sorunları
- **Geçici hatada mektup "alındı" sayılıp atılıyor:** açık kasada gelen mektubun işlenmesi (`accept`), `DsaUnavailableError` dışındaki her hatayı yutup mektubu alınmış sayıyor; gönderen onu bir daha göndermiyor. Kilitliyken gelen kutusu da aynı hatada mektubu atıyor (`openInbox`). Öneri: yalnız kalıcı hatalar (güvenilmeyen gönderen, protokol hatası, açılamayan zarf) atılsın.
  - **Çözüm (10 Aralık 2026; mimari 13.4):** kalıcı hata yalnız `EnvelopeError`, `UntrustedDeviceError` ve `SyncProtocolError`'dır (`isPermanent`): mektup bir daha denense de açılmaz. Gerisi geçicidir (imza doğrulayıcısı, kasa kilitlendi, depo yazılamadı): `accept`'te o mektup ve gönderenin sonraki mektupları alınmamış sayılır (gönderen yeniden bırakır, bulutta kalır), `openInbox`'ta mektup gelen kutusunda kalır.
  - **Kalan:** bilinmeyen bir hata hep aynı mektupta çıkarsa (bir hata, kötü niyet değil: göndericinin imzası doğrulanmıştır) o göndericinin sonraki mektupları da beklemede kalır; özetler farklı kaldığı için iki kasa aynı ağda açıkken tur onarır, özetler aynı olunca mektup giden kutusundan atılır. Cihaz listesi işlemi bellekte uygulanıp diske yazılamazsa yeniden denemede yazılmaz (işlem artık bilinir): önceki gibi, açılışta tur onarır.
  - Testler: `app/VaultApp.test.ts` › "buluttan gelen mektup geçici hatada kutuda kalmalı, sonraki bakışta birleşmeli", "kilitliyken gelen mektup açılışta geçici hatada gelen kutusunda kalmalı, sonraki bakışta birleşmeli" (ikisi de düzeltme olmadan düşüyordu).
- **Geç gelen eski kayıtta "eşitlendi" yanlış:** ulaşılan damga (`through`) özetler aynıyken en yeni damgadır ve `reachOf` önce ona bakıyor. Bu cihaza sonradan eski damgalı bir kayıt gelirse eşte yokken "eşitlendi" görünür; o kaydı eşe aktaran mektup giden kutusundayken de. Öneri: giden kutusu ve bulut denetimi ulaşılan damgadan önce.
  - **Çözüm (10 Aralık 2026; mimari 13.5):** `reachOf` önce bulutu ve giden kutusunu, sonra ulaşılan damgayı, en son gelen kutusunu denetler (ikisi de "eşte" demek). Ulaşılan damgayı ilerleten her yol eşin bildiği mektupları giden kutusundan atar: yeni kayıtta ikisi çatışmaz.
  - **Kalan:** eski damgalı kaydı bu cihaz aktarmıyorsa (yazan cihaz eşe kendisi ulaşıyor) mektubu yoktur; ulaşılan damganın içinde kaldığı için "eşitlendi" görünür, eşe ulaşana kadar yanlıştır.
  - Testler: `app/reach.test.ts` › "sınırın içindeki eski damgalı kayıt, mektubu bulutta ya da giden kutusundaysa ulaştı sayılmamalı".
- **Saat farkı uyarısı pratikte ölçülmüyor:** ölçüm yalnız etkileşimli turun mesajlarından geliyor ve bellekte duruyor; E2'den beri tur seyrek. Öneri: posta çerçevelerine isteğe bağlı gönderim anı (yalnız gösterim).
  - **Çözüm (10 Aralık 2026; mimari 5.2, POSTA_VE_BULUT.md 3.8):**
    - Posta cevabı cevaplayanın saatini taşır (`at`, isteğe bağlı; önceki sürüm yazmaz, okumaz). İsteyen farkı cevabın geldiği anla ölçer.
    - Ölçümü koordinatör tutar (`SyncCoordinator.clockOffsetWith`): kasa kilitliyken de ölçülür, kilitte kaybolmaz. Cihazlar ekranı önce bunu, yoksa turun ölçtüğünü gösterir.
    - İstek değil cevap kullanılır: cevap isteğe bağlıdır, yeniden oynatılamaz.
    - Mektuptan ölçülmez: bulutta yolda geçen süre bilinmez.
  - Testler: `core/post.test.ts` › "cevap cevaplayanın saatini taşıyabilmeli"; `app/VaultApp.test.ts` › "saat farkı yerel ağdaki posta alışverişinden ölçülmeli" (tur olmadan; düzeltme olmadan ölçülmüyordu).

#### S16. Yeni cihazın mektubu, onu listeye ekleyen işlemden önce gelirse düşüyor
- **Güven:** olası
- Bulut kutusundaki mektuplar gönderene göre gruplanıp ilk görünüş sırasıyla işleniyor. Yeni cihazın mektubu, onu ekleyen işlemi taşıyan mektuptan önce işlenirse "güvenilmeyen gönderen" diye atılıp buluttan siliniyor; bekleme 12 saatlik yeniden bırakmaya ya da tura kalıyor.
- **Öneri:** partide cihaz listesi değiştiyse bu yüzden düşen mektuplar partinin sonunda bir kez daha denensin.
- **Çözüm (10 Aralık 2026; mimari 13.4):** bulut partisinde listede olan göndericilerin mektupları önce açılır (gönderen bilgisi buluttan, yalnız sıra için; zarf ayrıca doğrulanır): yeni cihazın mektubu onu ekleyen işlemden sonra gelir. Kilitliyken ayrı bakışlarda gelen mektuplar gelen kutusunda geliş sırasıyla durur: kasa açılınca güvenilmeyen göndericinin mektupları, başka bir mektup kasayı değiştirdiyse bir kez daha denenir.
- **Kalan:** açık kasa, yeni cihazın mektubunu onu ekleyen mektuptan önceki bir bakışta alırsa mektup yine düşer; gönderen alındığını görür, alıcı bildiğini söylemeyince 12 saat sonra yeniden bırakır (H7).
- Testler: `app/VaultApp.test.ts` › "yeni cihazın mektubu, onu listeye ekleyen mektuptan önce kutuda olsa da alınmalı", "kilitliyken ayrı bakışlarda gelen mektuplar: yeni cihazınki onu ekleyenden önce gelse de kasa açılınca alınmalı" (ikisi de düzeltme olmadan düşüyordu).

#### S17. Okunamayan kayıt kullanıcıya gösterilmiyor
- **Güven:** doğrulandı
- `SyncEngine.unreadableRecordIds()` uygulamada kullanılmıyor. Mimari 5.2 "kullanıcı isterse silebilir" diyor ama arayüzde yolu yok; tek cihazlı kasada bozulan kayıt listeden sessizce düşer.
- **Öneri:** kasa ekranında yalnız böyle bir kayıt varken görünen bir satır.
- **Çözüm (10 Aralık 2026; mimari 5.2):** durumda okunamayan kayıtların kimlikleri (`AppState.unreadable`); kasa ekranı (telefonda ve masaüstünde) yalnız böyle kayıt varken bir satır gösterir. Kasada başka cihaz varsa "kopyası varsa eşitlenince onarılır", yoksa "başka bir cihazda kopyası yok" der; ikisinde de "Sil" vardır (onarım gelmezse satır kalkmalı). Silmeden önce sorulur: eşli kasada diğer cihazlardaki kopyanın da silineceği, tek cihazda geri alınamayacağı söylenir. `deleteUnreadable` her biri için silme işareti yazar (damgası bozuk kopyanınkini geçer). Ekran görüntüsüyle denetlendi (başsız Chromium, iPhone ve Mac görünümü).
- Testler: `app/VaultApp.test.ts` › "diskte bozulan kayıt durumda gösterilmeli, silinebilmeli; silme işareti yazılmalı".

#### S18. Mühürlemeden önce kapanan uygulamanın değişikliği mektuba girmiyor
- **Güven:** olası
- Diske yazma ile mektubun mühürlenmesi arasında boşluk var (iOS'ta kaydedip hemen uygulamayı kapatmak). Değişiklik, yalnız buluttan eşitlenen eşe iki kasa aynı ağda açıkken karşılaşana kadar gitmez.
- **Öneri:** kasa açılınca, bu cihazın yazdığı ve eşin bilinen ulaşılan damgasından yeni olup giden kutusunda bulunmayan kayıtlar için mektup yeniden kurulsun.
- **Çözüm (10 Aralık 2026; mimari 13.2, 13.4):** öneri değiştirildi. Ulaşılan damga bir önek sınırıdır: eşte tek bir kayıt eksikse takılır, giden kutusu ise eşin bildiği mektupları tek tek atar; öneri o sınırdan yeni, eşin zaten aldığı kendi kayıtlarını her açılışta yeniden mühürlerdi. Bunun yerine giden kutusu, mektupları kurulan son kendi değişikliğinin damgasını taşır (`sealedThrough`, isteğe bağlı alan): mektuplarla aynı yazmada ilerler, eş yoksa da. Kasa açılınca bu damgadan yeni kendi kayıtları (silmeler dahil) ve işlemleri yeni yapılmış gibi mühürlenir (`SyncCoordinator.resealOwn`). Mektuplar yazılamadıysa damga da ilerlemez: o değişiklik de yeniden kurulur. Önceki sürümün kutusunda damga yoktur: ilk açılışta bugünkü en yeni kendi damgası yazılır, mektup kurulmaz.
- **Kalan:** saati bir günden çok ileri kalıp fiziksel saate dönen cihazın (S4) yeni damgaları önceki damgadan küçük olabilir; o arada mühürlenmeden kalan değişiklik yeniden kurulmaz. Aktarılan (başka cihazın) değişiklik kapsanmaz: onu yazan cihaz kendi eşlerine gönderir.
- Testler: `app/postOffice.test.ts` › "mektupları kurulan son kendi değişikliğinin damgası mektuplarla aynı yazmada ilerlemeli, geri gitmemeli, korunmalı"; `app/VaultApp.test.ts` › "diske yazılıp mektubu kurulmadan kalan değişiklik kasa açılınca mektupla gitmeli; olağan açılış yeniden kurmamalı", "önceki sürümün giden kutusunda damga yok: kasa açılınca bugünkü yazılmalı, eski değişiklikler yeniden mühürlenmemeli" (ikisi de düzeltme olmadan düşüyordu).

#### S19. Android keşfinde üst sınır, unutma ve yeniden deneme yok
- **Güven:** doğrulandı
- `PeerNetwork.kt`: bulunan servislere üst sınır yok; çözümleme kuyruğu sınırsız ve sıralı (her takılan 5 sn); kaybolan servis unutulmuyor (her keşif döneminde ad birikiyor); başlamayan keşif ve başarısız kayıt yeniden denenmiyor.
- **Öneri:** Apple'daki `FoundServices`'in aynısı (en çok 256, kaybolanı unut); kuyrukta tekrar yok ve sınırlı; aralıkla yeniden deneme.
- **Çözüm (10 Aralık 2026; ANDROID_UYGULAMASI.md 14.1):** öneri uygulandı. `net/FoundServices.kt` Apple'dakinin karşılığı (en çok 256 servis, birden çok tarama, kaybolanı ve duran taramanın gördüklerini unutur); bildirim ve uç nokta ondan, yalnız durum iş parçacığında (bağlantı oradan okur). Unutulanın adresi son 16'sı içinde bilinmeye devam eder: arka plandaki posta turu (`PostaFetcher`) taramayı bırakıp sonraki isteklerini aynı `nsd:` adresiyle yapar, arka planda sistemin çözümlemesi cevap alamaz. `net/ResolveQueue.kt`: ada göre tekrarsız, en çok 256 ad; kaybolan ve taraması duran ad çözülmeden atılır, bağlanmak için adı çözen isteğe sonuçsuz kalırsa haber verilir. Başlamayan tarama ve kaydedilemeyen ilan 30 sn sonra yeniden denenir (o anki ilanla; durmuş ya da askıdaysa denenmez).
- **Kalan:** NSD'ye dokunan kısım (tarama, çözümleme, yeniden deneme) birim testinde değil; cihazda denenmedi (tablet o gün kullanılmadı). Çözümlemesi başarısız olan servis yeniden çözülmez (önceki gibi; kaybolup yeniden bulununca ya da başka tarama bulunca çözülür).
- Testler: Android `net/FoundServicesTest.kt` (Swift'teki üç testin karşılığı ve unutulanın adresi), `net/ResolveQueueTest.kt` (tekrarsızlık, sınır, sahte ilan seli, bekleyeni kalmayan ad).

#### S20. iCloud'da silinen bölge unutulmuyor
- **Güven:** kod doğrulandı
- `IcloudPosta.swift` hatanın kodunun `.zoneNotFound` olduğuna bakıyor; toplu işlemin hatası `.partialFailure`, `.userDeletedZone` ele alınmıyor. Kullanıcı Ayarlar'dan uygulamanın iCloud verisini silerse o eşe gönderim uygulama yeniden başlayana kadar başarısız olur (S2 ile alım da durur).
- **Öneri:** kısmi hatayı da kapsayan denetim; bildirim aboneliği yeniden kurulsun.
- **Çözüm (10 Aralık 2026; POSTA_VE_BULUT.md 3.9):** gönderim, kendi kutusuna bakış ve abonelik silinen bölgeyi `isMissingZone` ile tanır (kısmi hata ve `userDeletedZone` dahil) ve unutur: sonraki denemede bölge yeniden oluşturulur. Koordinatör bildirim aboneliğini 6 saatte bir yeniden kurar (tekrarı zararsız).
- Testler: Swift `IcloudPostaTests` › `testSilinenBölgeKısmiHatadaVeKullanıcıSilinceDeTanınmalı`; `app/VaultApp.test.ts` › "bildirim aboneliği aralıkla yeniden kurulmalı" (düzeltme olmadan abonelik bir kez kuruluyordu).

#### S21. Masaüstünde Drive belirtecinin geçici çözme hatası "bağlı değil" görünüyor
- **Güven:** doğrulandı
- `desktop/src/googleDrive.ts` › `load()` her hatada boş dönüyor, belirteç isteyen yol bunu "bağlı değil"e çeviriyor (E11'deki kurala aykırı). Linux'ta anahtarlık kilitliyken olur.
- **Öneri:** dosyanın olmaması ile çözme hatası ayrılsın; çözme hatası geçici sayılsın.
- **Çözüm (10 Aralık 2026; POSTA_VE_BULUT.md 3.12):** `load()` dosya yoksa "bağlı değil", çözülemiyorsa (ya da güvenli depo o an yoksa) geçici hata verir. Bağlantıyı kesmek çözülemeyen belirteci de siler.
- Testler: `desktop/googleDrive.test.ts` › "belirteç dosyası yoksa bağlı değil; çözülemiyorsa (anahtarlık kilitli) geçici hata".

#### S22. Yakalanan `birak` isteği tekrar oynatılabiliyor
- **Güven:** kod doğrulandı; etkinin boyutu olası
- `src/core/post.ts`: isteğin tazeliği yok; tekrar yalnız o anki gelen kutusuna karşı ayıklanıyor. Aynı ağda mektupları kaydeden biri, kilitli cihazın 500'lük kutusunu eski ama gerçek mektuplarla doldurabilir; kasa açıkken her tekrar 500'e kadar ML-KEM çözme ve ML-DSA doğrulama yaptırır. H8 durum tarafını çözdü, bu tarafını değil.
- **Öneri:** isteğe bağlı gönderim anıyla pencere (G6 gibi) ya da işlenen son mektupların kimlik listesi.
- **Çözüm (10 Aralık 2026; mimari 13.4):** ikinci öneriye yakın, mektup yerine isteğin kimliğiyle: sunucu eş başına cevapladığı son 256 posta isteğinin kimliğini tutar, aynı kimlikli istek (`getir` de) reddedilir (`SyncCoordinator.firstAnswer`). İstek kimliği zaten her istekte rastgele 128 bit ve mühürlü; JS, Swift ve Kotlin istemcileri her isteği yeni kimlikle mühürler ve aynı çerçeveyi yeniden göndermez (masaüstü, iPhone ve Android'in taşıması tek denemedir): biçim değişmedi, önceki sürümlerin istekleri de korunur. Gönderim anıyla pencere seçilmedi: G6'daki gibi gönderenin saatine bağlı olurdu, saati geri alınan eşin mektupları da dururdu (G6'da posta bu yüzden pencereden muaf). Mektup kimliği listesi de seçilmedi: aynı korumayı isteği açtıktan sonra, mektupları açmadan sağlamak için istek kimliği yetiyor.
- **Kalan:** liste bellektedir ve sınırlıdır: denetim aralığıyla (5–7 dk) 256 istek yaklaşık bir gün; daha eski bir istek ve uygulama yeniden başladıktan sonra her istek bir kez daha cevaplanabilir (G6'nın kalanıyla aynı).
- Testler: `app/VaultApp.test.ts` › "aynı ağda kaydedilen posta istekleri yeniden gönderilince reddedilmeli: kilitli kutu eski mektuplarla dolmamalı" (düzeltme olmadan tekrar kabul ediliyor, kilitli kutu yeniden doluyordu).

#### S23. Eşleştirme iletilerindeki ML-DSA imzaları doğrulanmıyor
- **Güven:** doğrulandı
- `src/core/pairing.ts` › `openRequest`, `openPairingHelloReply`, `openPairingRevealAck` ML-DSA anahtarı olmayan cihaz bilgisiyle açıyor; zarfın imza döngüsü boş geçiyor. KARMA_MUHUR.md 3.14 "eşleştirme iletileri imzalı" diyor: imza var ama korumuyor.
- **Öneri:** QR özetiyle doğrulanan cihazın ML-DSA anahtarıyla doğrulansın (QR'ı görmüş, kuantum bilgisayarlı ve araya giren saldırganın milyonda bir şansı da kalkar) ya da eşleştirmede imza atılmasın ve belge düzeltilsin.
- **Çözüm (10 Aralık 2026; KARMA_MUHUR.md 3.14 › İletilerin imzası):** ilk öneri. Anahtarlar QR'daki özetle ya da QR'ın sırrıyla doğrulandıktan sonra zarf onlarla yeniden açılır, imza döngüsü onların imzasını ister (`pairing.ts` › `signedBy`): kasası açık cihaz selamı, açmayı ve isteği (durumu değiştirmeden önce; reddedilen ileti oturumu tüketmez), yeni cihaz selamın cevabını böyle denetler; açmanın alındısı doğrudan cevapta doğrulanan anahtarlarla açılır (`openPairingRevealAck` cevabı da alır). Biçim değişmedi: imzalanan metin göndericinin anahtarlarını içermez, önceki sürümlerin imzası da tutar. Yalnız sırla kanıtlanan anahtarın imzası QR'ı gören saldırgana karşı bir şey katmaz (anahtarı kendisi seçer); orada taahhütlü kod korur.
- Testler: `core/pairing.quantum.test.ts` › "eşleştirme iletilerinin ML-DSA imzası doğrulanan anahtarla denetlenir" (bugünkü yönde QR sahibi adına üretilen ve imzası silinen selam cevabı; ters yönde yeni bilgisayar adına üretilen ve imzası silinen selam, açma ve istek, oturum tükenmeden; okutan cihaz adına üretilen ve imzası silinen alındı). Saldırgan: aynı klasik anahtarlar (Shor), kendi ML-DSA anahtarı, iletinin içeriği gerçek. Üçü de düzeltme olmadan düşüyordu.

#### S24. Üye olmayanların ve çıkarılanların işlemleri budanmıyor
- **Güven:** olası
- `DeviceRegistry`: yalnız imza değerlendirmesinde geçersiz çıkan işlem siliniyor; biçim sınırları işlem başına yaklaşık 2 MB'a izin veriyor. Kötü niyetli bir üye listeyi şişirebilir; her cihaz bunu sonsuza dek saklar ve yeni cihaza taşır, cihaz çıkarılsa da kalır.
- **Öneri:** üye olmayanın ve çıkarılma anından sonraki işlemler için saklama ve aktarma sınırı ya da işlem başına daha dar boyut sınırı.
- **Çözüm (10 Aralık 2026; KARMA_MUHUR.md 3.14, SUNUCUSUZ_SENKRON_MIMARISI.md › Boyut ve yakınsama):** ikisi birden. İşlem bütünüyle (JSON'u, bilinmeyen alanlarıyla) en çok 256 KiB (`MAX_OP_BYTES`, `verifyOp`): bugünkü en büyük işlem ~13 KB, alanların izin verdiği en uzun önceki işlem listesi (~190 KB) ve SLH-DSA-256f gibi büyük imzalar sığar; ad ve bilinmeyen alanlar önceden sınırsızdı. Başkasından gelen, listede olmayanın işlemlerinden saklananların toplamı en çok 2 MiB (`MAX_OUTSIDER_BYTES`, `outsidersOverLimit`): fazlası alınmaz ve aktarılmaz; etkisiz oldukları için değerlendirme değişmez, sahibi üye olunca aynı ağdaki turun özetinden istenir. Depodakiler açılışta atılmaz (önceki sürümün sakladıkları kalır).
- **Kalan:** çıkarılan cihazın çıkarılma anından sonraki işlemleri sınırlanmadı: karşılıklı çıkarma (S1) ve anahtar sabitleme onlara bakar, damgasını geriye alan saldırgana karşı da işe yaramazdı. Ele geçmiş üye kendi adına ya da eklediği cihazlar adına (görünür biçimde) çok sayıda geçerli işlem üretebilir; onları çıkarmak işlemlerini silmez. Önceki sürüm sınırı aşan işlemi alır ve aktarır: ondan gelen böyle işlem yeni sürümde her turda yeniden istenip reddedilir (yalnız saldırıda).
- Testler: `core/DeviceRegistry.test.ts` › "boyut sınırları" (uzun adlı ve sonradan doldurulmuş işlemin reddi, küçük bilinmeyen alanın korunması, en uzun önceki işlem listesinin geçmesi; on iki ~200 KB'lık yabancı işlemden onunun alınması, üyenin işleminin etkilenmemesi, üye olunca alınma, açılışta atılmama). İkisi de değişiklik olmadan düşüyordu.

#### S25. Liste değerlendirmesinde iç içe sabit noktalar
- **Güven:** olası
- `DeviceRegistry` › `assess`: dört turdan sonra yakınsamasa da sonuç dönüyor; iç döngü her geçersiz grupta yeniden değerlendiriyor; en kötü durumda O(n²) (belge "doğrusal" diyor). Yalnız saldırı altında önemli.
- **Öneri:** yakınsamazsa en kısıtlayıcı sonuç; beş tur isteyen bir zincirle test.
- **Çözüm (10 Aralık 2026; KARMA_MUHUR.md 3.14 › Yakınsamayan değerlendirme):** ilk değerlendirme ve dört yinelemede (`MAX_ASSESS_ROUNDS`) yakınsamazsa çıkarmalar birleştirilir (en erken an) ve değerlendirme onları taban alarak sürer (`evaluate`'in `floor`'u): küme yalnız büyüdüğü için en çok çıkarma işlemi sayısı kadar turda durur, sonuçta imzalar raporlanan çıkarmalarla değerlendirilmiştir. Sonuç tabansız da sabit noktaysa geçersiz işlemler bugünkü gibi silinir, değilse hiçbir işlem silinmez: gidip gelen örnekte uydurma çıkarmayı silmek, sonraki açılışta kefili geri getirip cihazı saldırganın anahtarına bırakıyordu (denemede görüldü). "Doğrusal" iddiası düzeltildi (geçiş doğrusal, saldırıda en kötü durumda karesel), kodda da (`assess`).
- **Kalan:** en kısıtlayıcı sonuç her saldırıda dürüst tarafı kayırmaz: çıkarılan kefilin yerine sabitlemeyi kalan kaynaklar yapar, sonraki kaynak saldırganın kanıtlı duyurusuysa cihaz onun anahtarına sabitlenir. Bu, kefil başka bir cihazdan çıkarıldığında da böyledir (3.14 › Sonraki kaynak); çelişki Cihazlar ekranında görünür. İç döngünün karesel en kötü durumu duruyor; S24'ün sınırları onu besleyen işlem sayısını kısıtlar.
- Testler: `core/DeviceRegistry.test.ts` › "uzun ve yakınsamayan değerlendirme" (beş tur isteyen kefil zinciri: her cihaz gerçek anahtarıyla, çelişki yok; gidip gelen değerlendirme: kefil çıkarılmış, cihaz gerçek anahtarıyla, uydurma saklı ve açılışta aynı sonuç). İkisi de düzeltme olmadan düşüyordu (cihaz saldırganın anahtarına sabitli); silmeme kuralı olmadan ikincisi düşüyor.

#### S26. Drive'da gönderen ve alıcı açık
- **Güven:** doğrulandı
- `DriveCloudPostService`: dosyanın açık özelliklerinde (`appProperties`) alıcı, gönderen ve mektup kimliği; okur işaretinde cihaz. Google ve hesaba giren biri kimden kime, ne zaman, ne boyutta mektup gittiğini görür. Sitedeki gizlilik metni yalnız alıcıyı söylüyor. iCloud'da gönderen şifreli alanda. İkinci incelemenin küçüklerinde bu alana yalnız "kullanılmıyor" açısından bakılmıştı.
- **Öneri:** gönderen yerine anlamsız bir değer (posta anahtarıyla HMAC; önceki sürüm boş göndereni atladığı için alan dolu kalmalı) ya da site metni düzeltilsin (12.3).
- **Çözüm (10 Aralık 2026; POSTA_VE_BULUT.md 3.12):** metinler düzeltildi. Gizlilik metninin Google bölümü (her mesajın üstünde alıcı ve gönderen cihazın kimliği açık durur, adı değil), güvenlik sayfasının "kim ne görür" tablosu, sık sorulanlar ve eşitleme sayfası Google'ın gönderen cihazı da gördüğünü söyler; iki dilde, gizlilik ve içerik tarihleri güncellendi. Anlamsız değer seçilmedi: çift başına sabit kalacağı için Google yine aynı çiftin mektuplarını birbirine bağlardı; alıcı onu bütün eşleri için hesaplayıp çözmek zorunda kalırdı, kilitliyken gelen kutusu ve S16'nın sırası göndereni buradan okur, önceki sürüm tanımadığı göndereni atlar.

#### S27. "İlanlar dönemler arasında birbirine bağlanamaz" doğru değil
- **Güven:** doğrulandı
- Mimari 7'nin tehdit tablosu böyle diyor. Oysa dinleme portu değişmiyor: masaüstünde süreç boyunca, Apple'da dinleyici yeniden kurulana kadar, Android'de arka plana geçene kadar. IP adresi ve SRV kaydındaki makine adı da bağlıyor; Node eski adın vedasının hemen ardından yenisini aynı adresten duyuruyor.
- **Öneri:** mimari 7 ve güvenlik sayfası (12.8) düzeltilsin.
- **Çözüm (10 Aralık 2026):** mimari 7'nin tehdit tablosu ilanların birbirine bağlanabildiğini ve nedenlerini söyler. Güvenlik sayfasının "Ağda kimlik yok" kartı ve "kim ne görür" tablosu ile eşitleme sayfası, ilanın adı değişse de aynı ağdaki birinin cihazı ağdaki adresinden ve ağ adından izleyebileceğini söyler (iki dilde). Değişen ad yalnız ilanın içinde kimlik olmamasını sağlar; portu ve adresi değiştirmek eşleri de şaşırtırdı, yapılmadı.

#### S28. `cleanLegacyFavicons`: kayıt yazan son arka plan yolu
- **Güven:** doğrulandı
- `VaultApp.cleanLegacyFavicons`, v3'ten gelen simge alanını kilit açılışında kayda yazarak siliyor: "kayıt yalnız kullanıcının değişikliğiyle yazılır" kuralına aykırı, başka cihazdaki eşitlenmemiş düzenlemeyi ezebilir. v3 taşıması bitti.
- **Öneri:** silinsin; alan okurken atılsın (`normalizeParolaPayload`).
- **Çözüm (10 Aralık 2026; KASA_VE_ANAHTARLAR.md 3.7):** `cleanLegacyFavicons` ve `withoutLegacyFavicons` silindi. Alan okurken atılır (`withoutLegacyFavicon`): kaydın içeriğinde (`normalizeParolaPayload`), yeni özette (`summarizeRecord`) ve diskteki eski özette (`readRecordInfo`); kullanıcı kaydı değiştirince diskten de gider (yazan yollar alanı zaten atıyordu).
- Testler: `utils/parolaBicimi.test.ts` › "v3'ün simge alanı okurken atılmalı; girdi ve diğer alanlar değişmemeli", `app/recordSummary.test.ts` › "v3'ün simge alanı özete girmemeli, eski özetten de okurken atılmalı" (ikisi de düzeltme olmadan düşüyordu).

#### S29. İstemcideki eski posta yolları
- **Güven:** doğrulandı
- `SyncCoordinator` › `exchange`'deki `legacy` dalı, kısa özetsiz cevap dalları ve `fetchLetters`: yayımlanmış her sürüm (4.0.0–4.0.5) kısa özetle cevap veriyor. Karşı taraftaki `collect` ve `noteReached` kalmalı: telefonların arka plan alıcıları onları kullanıyor (S12).
- **Çözüm (10 Aralık 2026; mimari 13.4 › Uyum):** üçü de silindi, onları deneyen test (önceki sürümü taklit eden ağ) da. Özetsiz cevap eşitlenmemiş sayılır: bu kasa açıksa etkileşimli tur denenir. Sunucunun özetsiz isteğe cevabı ve kısa özetsiz durum mektubunun yolu kaldı.

#### S30. Eski QR biçiminin ayrıştırıcısı
- **Güven:** doğrulandı
- `src/core/pairing.ts`: `codeyzer-pair:` ve JSON biçimini yayımlanmış hiçbir sürüm üretmiyor (`git show v4.0.0`); bu yol anahtar özetini de atıyor.
- **Öneri:** kaldırılsın.
- **Çözüm (10 Aralık 2026; mimari 8):** kaldırıldı; önekli kodu okuyan test ret testine çevrildi (`core/pairing.test.ts` › "geliştirmedeki ilk biçimi (önek ve JSON) okumamalı").

#### S31. Sık sorgular
- **Güven:** doğrulandı
- Node mDNS'i 30 sn'de bir, bilinen cevapları koymadan ve aralığı uzatmadan soruyor (RFC 6762 5.2 aralığın 60 dakikaya kadar ikiye katlanmasını ister): ağdaki her yanıtlayıcı günde binlerce kez cevap veriyor. Mac'te iCloud kutusu bildirim çalışırken de 2 dakikada bir baştan okunuyor (günde 720).
- **Öneri:** aralıklar uzasın.
- **Çözüm (10 Aralık 2026; MASAUSTU_WINDOWS.md 7.9, POSTA_VE_BULUT.md 3.9):**
  - mDNS (Windows, Linux): sürekli sorgu RFC 6762 5.2'deki gibi (hemen, 1. ve 3. saniyede, sonra aralık her seferinde iki katı, en çok bir saat). Habersiz kaybolan cihazı 30 sn'lik sorgu buluyordu; onun yerine önbellek bakımı: bilinen ilan ömrünün %80, 85, 90 ve 95'inde sorulur (PTR ve SRV), cevap gelmezse ömrü (en çok iki dakika) dolunca düşer. Cevap veren eşle soru yaklaşık 100 sn'de bir (saatte ~40, önceden 120); tek başına tarayan cihaz altı saatte 16 soru sorar (önceden 720). Habersiz kaybolan cihaz iki buçuk yerine en geç iki dakikada düşer. Bilinen cevaplar soruya konmadı: Apple'ın 75 dakikalık PTR'si cevabı bastırırdı, iki dakikalık SRV tazelenmezdi.
  - iCloud: yedek bakış Drive'daki gibi etkinliğe bağlı: son etkinlikten sonraki bir saatte 2, sonra 10 dakikada bir (boştaki Mac günde 720 yerine ~150 bakış). Bildirim kaçarsa mektup boşta en geç 10 dakikada gelir; kullanıcı dokununca aralık yeniden 2 dakikadır.
- Testler: `desktop/mdns.test.ts` › "sorgu aralığı her seferinde en az iki katına çıkmalı, bir saati geçmemeli", "bilinen ilan ömrünün sonuna doğru sorulmalı: cevap veren listede kalmalı, soru eskisinin yarısından az olmalı", "sorgulara cevap vermeyen ilan kaybolur, cevap veren kalır" (artık 125 sn'de); `app/VaultApp.test.ts` › "iCloud kutusuna boşta seyrek bakılmalı: etkinlikten sonraki bir saatte 2, sonra 10 dakikada bir; kullanıcının dokunuşu yeniden sıklaştırmalı" (hepsi düzeltme olmadan düşüyordu).

#### S32. `mergeInto` yalnız testlerde kullanılıyor
- **Güven:** doğrulandı
- `src/core/sync/merge.ts` ve `core/index.ts`'teki dışa aktarımı. Öneri: kaldırılsın.
- **Çözüm (10 Aralık 2026):** kaldırıldı; `core/merge.test.ts` aynı özellikleri `selectNewer` üzerinden, testteki küçük bir yardımcıyla dener.

### Baktık, sağlam (üçüncü inceleme)
- **Motor:** HLC (tekdüze artış, sayaç taşması, uzak damganın gözlenmesi, sabit genişlikle karşılaştırma, yeniden başlatmada sürmesi); son yazan kazanır (sıra ve tekrardan bağımsız; silmeden sonraki düzenleme kaydı geri getiriyor, eski sürüm silmeyi geri getirmiyor); motorun sırası (tur sırasında yapılan yerel yazma kaybolmuyor); sayfalama (iki taraf da kendi sınırına uyuyor; 500 kayıt yaklaşık 235 KB); turun ortasında hata (yarım durum kalmıyor); bozuk kayıt (özetten çıkarılıp karşı cihazdan onarılıyor). Mezar taşları sınırsız büyüyor ama bedeli küçük; temizlik önerilmedi: uzun süre kapalı kalmış cihaz silinen kaydı geri getirirdi.
- **Posta:** giden kutusunun eş başına sınırı, cihaz çıkarmayı taşıyan mektubun korunması; gelen kutusunun 500 mektup ve 16 MB sınırı, kimliğe göre tekilleştirme; `birak`'ta yalnız kabul edilenin bırakılmış sayılması ve H8 kuralı; iki kasa kilitliyken ya da biri kilitliyken alışverişin yönleri; durum mektubunun sıklık sınırı; yeniden bırakma; kilit ve açılışta koordinatöre bağlanma ve ayrılma.
- **Taşıma:** çerçeveleme (4 bayt uzunluk, 17 MB sınırı, parça parça okuma, ilk çerçeveye 15 sn, bağlantı yuvaları); Node mDNS'i (arayüz başına soket, alt ağ süzmesi, 256 ilan sınırı, veda paketi); Swift'te `FoundServices`, komut denetimleri ve süreler; Android'in mDNS ayrıştırıcısının sınır denetimleri; iCloud'un okuma sınırları ve şifreli alanları; Drive'ın yalnız `drive.appdata` izni, izinli adresler, PKCE ve `state`; keşif etiketleri.
- **Güvenlik:** zarf (`sid` ve `ct` bağlı, KEM özetleri bağlamda ve AAD'de, imza iki kimliği, alıcının anahtarlarını ve içeriğin özetini bağlıyor, imza şifreli; sabitlenmiş algoritmanın imzası zorunlu); kimlik doğrulamadan önceki maliyet sınırlı; eşleştirmenin taahhüdü, QR özetinin sabitlemesi, HMAC kanıtları, ters yönün tek kullanımlık oturumu; ML-DSA sabitleme (anahtar değiştirilemiyor ve kaldırılamıyor, daha çok imzalı kopya kuralı); posta çerçevesi (yansıtma reddi, cevabın isteğe bağlanması); etkileşimli turun oturumları ve G6 penceresi.

### Çözüm sırası (üçüncü inceleme)
1. **Güvenlik:** S1, S8, S9 ve S10 (yapıldı, 10 Aralık 2026).
2. **Bulut dayanıklılığı:** S2, S5, S12, S13, S14 (S20, S21 ile) (yapıldı, 10 Aralık 2026).
3. **Uyku ve uyanma:** S3; bölüm 13'teki hatanın denemesiyle doğrulanır (kod yapıldı, 10 Aralık 2026; cihazda denenecek).
4. **Saat kayması:** S4 (S15'in saat farkı ile; yapıldı, 10 Aralık 2026).
5. **Aktarma ve kilit:** S6, S11 (S15'in kalanı, S16, S18 ile; yapıldı, 10 Aralık 2026).
6. **Temizlik ve belgeler:** S26–S32; S17, S19, S22–S25.

S7 kullanıcının kararıyla (b) 10 Aralık 2026'da çözüldü.
