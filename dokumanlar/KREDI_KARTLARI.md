# Kredi Kartları

AGENTS.md'nin 3. bölümünden: 3.18. Başka bölümlere göndermeler (3.6, 6.12, bölüm 13) AGENTS.md'deki haritadan bulunur.

3.18. **Kredi kartları** (yapılmadı; analiz 21 Aralık 2026, kullanıcının isteği: "Bana kredi kartı ekleme otomatik doldurma falan da gerekiyor bu işi ajanlara analiz ettirsene"). Üç ajan ayrı ayrı baktı: kayıt modeli ve biçimler, platformlarda otomatik doldurma, güvenlik, gizlilik, mağaza ve kapsam. Yalnız okudular, kod değişmedi. Aşağıdaki satır numaraları o günkü `local-dev`'e göredir. Kaynakla doğrulanamayan yerler "doğrulanmadı" diye işaretli.

## Bekleyen kararlar

Kullanıcıya soruldu, cevap yok (21 Aralık 2026):
1. **CVV:** isteğe bağlı alan olarak saklansın mı, hiç saklanmasın mı? Analizin önerisi isteğe bağlı alan (aşağıda Güvenlik).
2. **Kapsam:** ilk sürümde Android ve Chrome'da doldurma da olsun mu, yoksa önce yalnız saklama ve kopyalama mı?
3. **Zamanlama:** hemen mi, yoksa Google Ads denemesinin ilk verisinden (24–25 Aralık 2026, `magaza/google-ads.md`) sonra mı?
4. **Geçiş örnekleri:** kart, TEST_STRATEJISI.md 9.5'e göre "biçim değişikliği" sayılıp yeni tarihli bir `test-verileri/onceki-surumler/` klasörü gerektirir mi? Analiz kesin bir şey diyemedi.

## Kayıt modeli

- **Ayrı tür değil, gizli alan:** kart yeni bir `tur` olmaz; kaydın `data`sına isteğe bağlı `data.kart` nesnesi olarak girer. Geçiş anahtarının (`data.passkey`, 3.15) ve doğrulama kodunun yolu budur; onlar da yalnız kendilerinden oluşan, parolasız kayıt olabiliyor (`src/types/Parola.ts:4-11`). Kaydın kart olduğunu `data.kart`ın varlığı söyler, kartın adı `metadata.serviceName`'de durur.
- **Alanlar:**
    - Özette (yeni `kart` alanı, `RecordInfo`'da, `passkey` gibi; özet diskte şifreli, kasa açıkken bellekte, bugün kullanıcı adı da öyle): marka, son 4 hane, son kullanma ayı ve yılı ("süresi geçti" notu için), kart üzerindeki ad.
    - Gizli (`data.kart`, yalnız kullanılırken çözülür; 1.4): tam numara, CVV (isteğe bağlıysa).
    - PIN alanı yok.
- **Kartın verisine `kullaniciAdi` ve `parola` yazılmaz:** eski Android boş dizgiyi doldurmaya kalkardı. Bunun bedeli `ParolaData.kullaniciAdi` ve `parola`'nın isteğe bağlı olması ya da ayrı bir tip; kodda ne kadar yayılacağı ölçülmedi. İşin en belirsiz parçası budur.
- **Özet kuralının sürümü:** `SUMMARY_VERSION` 2'den 3'e (`src/app/recordSummary.ts:13`). Eski sürümün yazdığı özette `kart` yok; sürüm artınca açılışta tam içerikten yeniden doldurulur, aynı damgayla yazıldığı için olay ve mektup gitmez. Bu kuralın sürümüdür, depo biçiminin değil (AGENTS.md "Biçimlerin sürümü artırılmaz"a aykırı değil).
- **Bugünkü kodun tek tür varsayımı:** `summarizeRecord` (`recordSummary.ts:63-78`) yalnız kullanıcı adı, parola, kod ve geçiş anahtarı çıkarır; arama (`recordView.ts:142`) başlık, kullanıcı adı ve adrese bakar; zayıf ve tekrar eden parola sayaçları (`recordSummary.ts:99-111`) parolasız kaydı saymaz, kart onlara karışmaz.
- **Luhn ve marka tespiti:** saf işlev olarak `src/utils/kartNumarasi.ts` (`passwordUtils.ts` gibi; çekirdek kripto ve eşitleme içindir). Tipler ve okuyucular (`isKartData`, `kartInfo`) `src/types/Parola.ts`'e, `isPasskeyData` gibi. Marka özete yazılırken TypeScript'te hesaplanır; telefonların okuyucuları onu özetten alır.
- **Aynı kartın iki kez eklenmesi** (isteğe bağlı): `LocalFingerprint` ayrı bir amaçla (`'kart'`) kullanılırsa numaralar çözülmeden bulunur.

## Eski sürümle birlikte çalışma

Bugünkü sürüm (4.0.x) kart kaydını eşitlemeyle alırsa bozulmaz:
- Özet her cihazda yerelde hesaplanır. Eski sürüm kaydı "kullanıcı adı boş, parolası yok" bir hesap olarak kartın adıyla listeler.
- Eski sürümde düzenlenirse `data.kart` korunur: değişiklik tam içeriğin üstüne yayılır (`src/app/VaultApp.ts:1040`, `src/ui/screens/RecordFormDialog.tsx:55`). Yan etkisi: kayda `kullaniciAdi: ''` ve `parola: ''` eklenir.
- Eski Android: liste özetten kurulur, kart elle seçilen listede boş hesap gibi çıkar (`android/.../vault/VaultCrypto.kt:98-114`); seçilince `kullaniciAdi` ve `sifre` okunamaz (`:136-137`), hiçbir şey doldurulmaz.
- Eski iPhone: sistemin önerilerine yalnız parolası olan hesap girer (23 Aralık 2026'dan beri kullanıcı adı yoksa kaydın adıyla: `AutofillSite.password`, `src/app/autofill.ts` › `passwordLabel`); tam içerikte de ikisi yoksa `nil` döner (`apple/Sources/CodeyzerKasa/VaultCrypto.swift:55-56`, `181-182`).
- Yeni sürümün Kotlin ve Swift okuyucuları kartları giriş listesinden açıkça ayırmalı; yoksa yeni sürümde de boş hesap olarak görünürler.

Sürümler arası testler (yayından önce, 9.5 ve 9.6):
1. Bugünkü sürüm kart kaydını alır, listede gösterir, düzenler; `data.kart` korunur.
2. Eski kuralla (v2) yazılmış özetli kart kaydı yeni sürümde yeniden doldurulur.
3. İki sürüm yan yana gerçek uygulamalarla: eski Android'de kart seçilince hiçbir şey doldurulmaz.
4. Aynı anda düzenlemede (`src/app/recordConflicts.ts`) kart farkı en azından "görünmeyen bir ayrıntı farklı" diye bildirilir.

## Yedek ve ortak örnekler

- **Yedek dosyası:** biçim değişmez, içerik olduğu gibi taşınır (`src/app/backup.ts:97`); geri yüklemenin karşılaştırması kartı da kapsar.
- **Yedek açıcı kartı göstermiyor:** `yedek-acici/yedek-acici.html:623-641` `data.kart`ı okumaz, kart boş bir kayıt gibi görünür. "Kayıtlara erişim kısıtlanmaz" sözü (15.2) için kartla aynı işte düzeltilir; paketlerdeki kopyalar derlemeyle yenilenir.
- **`test-verileri/`:** `yedek/ornek.json`'a kart kaydı (`uret.mjs` yeniden); `yerel-kasa/ornekler.json`'a kart kaydı ve `kart`lı özeti, v2 özetli kart kaydı, CVV'siz kart. Swift (`YerelKasaTests`) ve Kotlin (`YerelKasaOrnekleriTest`) kartı giriş listesinden ayırır.

## Otomatik doldurma

| Platform | Durum | İş |
|---|---|---|
| Android | Sistem kart alanlarını destekliyor; Chrome'un "başka hizmet kullan" modu kartları da geçiriyor | Az |
| Chrome eklentisi (Windows, Linux, Mac) | İçerik betiği ödeme sağlayıcılarının çerçevelerine zaten giriyor | Orta-zor |
| iPhone | Üçüncü taraf sağlayıcıya kart API'si yok | Az ama kullanıcı için zahmetli |
| Mac (Safari) | Aynı kısıt; metin ekleme de yok | Yalnız süreli kopyalama |

- **Android:** `AutofillService` kart ipuçlarını alır (`View.AUTOFILL_HINT_CREDIT_CARD_NUMBER`, `..._EXPIRATION_DATE/MONTH/YEAR/DAY`, `..._SECURITY_CODE`; web'de `autocomplete="cc-*"`), kaydetmede `SaveInfo.SAVE_DATA_TYPE_CREDIT_CARD` var (bu oturumda ayrıca doğrulanmadı). Chrome 135'ten beri üçüncü taraf hizmet modunda adres ve ödeme bilgisi de hizmete gelir, Chrome kendi önerisini göstermez (https://android-developers.googleblog.com/2024/10/chrome-3p-autofill-services.html). Google'ın ayrıca kart önerip önermediği doğrulanmadı.
    - Bugünkü `LoginFormParser.parse` (`android/app/src/main/java/com/codeyzer/pass/autofill/LoginForm.kt:101`) yalnız giriş formu arar; CVV/CVC kutusu bilerek `NOT_PASSWORD` sayılır (`:68`, `:88-90`) ve öyle kalır. Ayrı, saf bir `CardForm` ayrıştırıcısı gerekir: ipucu, sonra `autocomplete`, sonra Türkçe ve İngilizce sözcükler.
    - `onFillRequest` (`CodeyzerAutofillService.kt:64-147`) kart formunda site eşleşmesine bakmaz; kart her sitede önerilir, öneride "Visa •••• 1234" yazar. Değer hesaplardaki gibi doğrulamadan sonra gelir (`setAuthentication`, `:113`); `AutofillActivity` kartı tek kayıttan çözer. Öneri dosyasına (`codeyzer.oneriler`) yalnız son 4 hane ve marka girer.
    - Formdan "kartı kaydet" önerisi sonraya kalabilir.
- **iPhone ve Mac:** `ASCredentialProviderViewController` parola, geçiş anahtarı, tek kullanımlık kod, metin ekleme ve iOS 26.2'nin parola üretme ve kaydetme isteklerini tanır; kart için istek türü ya da `Provides…` anahtarı yok (https://developer.apple.com/tutorials/data/documentation/authenticationservices/ascredentialproviderviewcontroller.md). iOS 26'da kart doldurmayı yalnız Apple Cüzdan yapar (https://9to5mac.com/2025/08/21/ios-26-adds-the-fix-ive-always-wanted-for-accessing-credit-cards/). iOS 27 için üçüncü taraf kart duyurusu bulunamadı (doğrulanmadı).
    - iPhone'da geri düşüş metin eklemedir: uzantıda zaten açık (`ios/App/AutoFillExtension/Info.plist:35` `ProvidesTextToInsert`; `CredentialProviderViewController.swift:173`, `:545-560`). Kullanıcı kutuda Otomatik Doldur › Parolalar › Codeyzer Pass'i açar, kartı ve alanı (numara, son kullanma, CVC, ad) seçer. Yeni yetki gerekmez, liste içeriğine (`AutofillListContent`) kart satırları eklenir. Her alan ayrı seçilir.
    - Mac'te metin ekleme sağlayıcılara açık değil (7.8): Safari'de yalnız uygulamadan süreli kopyalama, Chrome'da eklenti.
- **Chrome eklentisi:**
    - Tanıma önce `autocomplete` (`cc-number`, `cc-exp`, `cc-exp-month`, `cc-exp-year`, `cc-csc`, `cc-name`, `cc-type`), sonra ad, yer tutucu ve etiket ("Kart numarası", "Kart üzerindeki isim", "Son kullanma", "SKT", "Ay", "Yıl", "CVV", "CVC", "Güvenlik kodu"; `cardnumber`, `ccnum`, `expiry`, `cvc2`). Sözcükler `src/contentScript/keywords/<dil>.ts`'e yeni `card*` kategorileri olarak; bugün `cvv`/`cvc` yalnız `notPassword` ve `oneTime`'da (`keywords/en.ts:14`, `:22`). Son kullanma biçimi kutudan çıkarılır: `maxlength`, yer tutucu (`AA/YY`), `<select>` seçenekleri (01–12; 2026 ya da 26).
    - Çerçeveler: `all_frames` ve `<all_urls>` (`public/manifest.json`) sayesinde Stripe, Adyen, iyzico ve PayTR çerçevelerinde betik zaten çalışır, yeni izin gerekmez. `about:blank` ve `srcdoc` çerçeveleri için `match_origin_as_fallback` eksik; hangi sağlayıcının böyle çerçeve kullandığı doğrulanmadı.
    - Asıl iş: Stripe Elements ve Adyen numarayı, son kullanmayı ve CVC'yi ayrı kökenli ayrı çerçevelerde tutabiliyor. Bugünkü düzen (6.12; `src/background/frames.ts › rectInTop`, `frameLocator.ts`) bir alanın listesini üst sayfaya taşır, doldurma tek çerçeveye gider. Kartta arka plan sekmenin çerçevelerini tarar (`webNavigation.getAllFrames`) ve her değeri yalnız kendi çerçevesine yollar.
    - Banka 3D Secure sayfaları kart değil SMS kodu ister: orada kart önerilmez.
- **Masaüstü köprüsü** (sözleşme `src/services/desktopLink/protocol.ts:80-125`, doğrulama `:225-260`, işleyici `src/app/extensionGateway.ts:78-194`; isteğe bağlı alanla genişler):
    - `{ type: 'kartlar' }`: yalnız kimlik, ad, marka, son 4 hane, son kullanma.
    - `{ type: 'kart-bilgisi', cardId, fields, origin }`: yalnız istenen kart ve alanlar, doldurma anında.
    - `kopyala` karta genişler; değer panoya masaüstünden yazılır, eklentiye gelmez.
    - Eski masaüstü yeni isteği `gecersiz` diye reddeder; eklenti bunu "uygulamayı güncelle" diye gösterir (bugünkü davranış). Mac'in otomatik doldurma uzantısına kart gitmez.

## Güvenlik

- **Hassasiyet:** çalınan kart doğrudan paraya döner; buna karşılık banka itirazı, 3D Secure ve SMS onayı zararı sınırlar, numara her ödemede zaten başkalarına gider. Parolayla aynı düzeyde korunur: kayıt şifreli, açık veri yalnız bellekte, gizli alan yalnız kullanılırken (1.4, "Gizli olan yerinde kalır"). Sistemin otomatik doldurma önerilerine numara yazılmaz (parolanın kuralı: 7.8, 8.2, 14.2).
- **CVV:** PCI Council, onaydan sonra CVV saklamayı tüketici adına saklayan hizmet sağlayıcılara da (parola kasaları dahil) yasaklıyor, müşteri izni geçersiz (https://www.pcisecuritystandards.org/faq/articles/Frequently_Asked_Question/If-an-organization-provides-software-or-functionality-that-runs-on-a-consumer-s-device-for-example-smartphones-tablets-or-laptops-and-is-used-to-accept-payment-account-data-can-the-organization-store-card-verification-codes-for-those-consumers). Standart veriyi saklayan, işleyen ya da ileten kuruluşlar içindir; Codeyzer veriyi hiç görmez, kişinin kendi kasası kapsamda görünmüyor (bağlayıcı kaynakla doğrulanmadı). Chrome kullanıcı izin verirse saklıyor, ayrı bir "güvenlik kodlarını kaydet" ayarıyla (https://support.google.com/chrome/answer/142893); Bitwarden ve 1Password'ün kart kaydında güvenlik kodu alanı olduğu biliniyor (doğrulanmadı). Öneri: isteğe bağlı alan, ayrıca uyarı yok ("Korumalar normal kullanımda görünmez").
- **Gösterme ve kopyalama:** parolada kasa açıkken yeniden doğrulama yok (`revealRecord` doğrudan çözer); kartta da sorulmaz, sorulursa tutarsız olur. Kayıt başına "göstermeden önce sor" sonraya. Pano bugünkü düzenle: süre sonunda temizlenir (`clipboardClearSeconds`, `src/app/settings.ts`), Android'de hassas işaretlenir (`SecureClipboard.kt`), iPhone'da yalnız bu cihaz ve süreli (`SecureClipboardPlugin.swift`).
- **Eklentide kart için kurallar:**
    - Yalnız kullanıcının odaklandığı formdaki görünür kart alanları dolar (`visibility.ts`); e-Devlet istisnası (gizli kutuya da yazma, 6.4) karta uygulanmaz. Chrome'un kart doldurmasında bilinen istismar gizli kutuların hepsine yazdırmaktır.
    - Kart her sitede önerildiği için site bağı koruması yoktur: tıklatma korumaları (6.9: liste tam görünür, örtülmemiş) ve kullanıcının seçimi şart; liste açılmadan çerçeveye değer gitmez.
    - Kart üst sayfayla aynı sitenin ya da bilinen bir ödeme sağlayıcısının çerçevesine gider; bilinmeyen başka kökenli çerçevede onay o kökenin adını söyler.
    - Ad, adres, e-posta gibi fazladan alan doldurulmaz. `http` sayfasında kart doldurulmaz (uyarı değil, ret).

## Gizlilik, mağazalar ve hukuk

"Gizlilik politikası uygulamayı birebir anlatır" (12.3) gereği kartla aynı işte güncellenir:
- **Play:** veri güvenliği formunda değişiklik yok. "Toplama" verinin cihazdan çıkmasıdır; yalnız cihazda işlenen ve uçtan uca şifreli gönderilen veri beyan dışıdır (https://support.google.com/googleplay/android-developer/answer/10787469). Drive'daki mektuplar mühürlü.
- **App Store:** "Data Not Collected" kalır; yalnız cihazda işlenen veri toplanmış sayılmaz (https://developer.apple.com/app-store/app-privacy-details/). Uçtan uca şifreli eşitlemeyi sayfa açıkça anmıyor; bugünkü parola beyanıyla aynı mantık (doğrulanmadı).
- **Chrome Web Store:** değişir. Kullanıcı verisi politikası yalnız yerelde işlenen veri için de beyan istiyor; "financial and payment information" hassas veri (https://developer.chrome.com/docs/webstore/user_data/). `magaza/chrome-web-store.md` › Veri kullanımı'na "Finansal bilgiler ve ödeme bilgileri" girer, tek amaç metni kartları da anar. Kart doldurmanın tek amaçla çelişmediği resmî metinle doğrulanmadı (Bitwarden gibi eklentiler böyle).
- **AppGallery:** değişir. Huawei cihazda işlenen veriyi de toplanmış sayıyor (`magaza/appgallery.md`): gizlilik etiketinde "Financial information" işaretlenir.
- **Site** (`site/pass.codeyzer.com/src/content/<dil>.ts`): `privacy`'de "kasadaki kayıtlar" kartları da anar, cihazda tutulanlara kart alanları ve CVV'nin isteğe bağlı olduğu, AppGallery paragrafı; `security`'de liste bilgisine kartın son 4 hanesi, tehdit tablosuna "kilidi açık cihazı ele geçiren kart bilgisini de görür (korumaz)" satırı, sayfanın tarihi (12.8). Özellik listesine kart.
- **Hukuk:** KVKK m.28/1-a (kişinin kendisiyle ilgili faaliyet) ve GDPR m.2/2-c (ev içi istisna) kapsam dışı bırakıyor; asıl önemlisi veri bize hiç gelmez, veri sorumlusu değiliz. 6493 sayılı kanun ve BDDK: uygulama ödeme hizmeti vermez. Hukuk metinleriyle doğrulanmadı, avukat görüşü yok (15).
- **Dil:** "banka düzeyinde güvenlik", "PCI uyumlu", "kırılamaz" yazılmaz (`magaza/guven.md`). Önerilen cümle: "Kartların da parolaların gibi yalnızca cihazlarında, şifreli durur."

## Arayüz

- **Ekleme formu:** numara 4'erli gruplarla, `inputMode="numeric"`; marka ilk hanelerden, logo değil yazılı sade rozet (marka logoları izin ister; doğrulanmadı); son kullanma AA/YY; Luhn tutmazsa alanın altında sade ipucu, kaydı engellemez; kart üzerindeki ad, isteğe bağlı CVV, not.
- **Liste:** ayrı sekme değil, aynı listede "Tümü / Parolalar / Kartlar" süzgeci (gezinmeye ve mobil alt menüye dokunmaz). Satırda rozet, kartın adı, "•••• 1234", son kullanma; süresi geçen kart sade bir notla.
- **Kameradan okuma:** masaüstünde yok (1.5). Telefonda ilk sürüme girmez: gömülü OCR modeli gerekir, ML Kit kullanılmaz (17). iPhone klavyesinin "Kartı tara" özelliği koda gerek bırakmayabilir (doğrulanmadı).
- **Dil:** yeni metinler `t('…')` ve `src/i18n/en.ts`; yerel doldurma metinleri Swift `Loc.t` ve Android `values-tr` (16).

## Ürün değerlendirmesi ve önerilen ilk sürüm

İndirmeye katkısı düşük: kart saklama 1Password, Bitwarden, Dashlane, Proton Pass ve Chrome'da standart, Chrome ve Apple bunu kendileri de yapıyor. Eksikliği değerlendiren kullanıcıyı vazgeçirebilir, varlığı kimseyi indirmeye çekmez: eksik kapatma olarak düşünülür, reklam kozu olarak değil (konumlandırma: fayda ve Authenticator önde).

Önerilen ilk sürüm:
1. Kart kaydı: ad, numara, son kullanma, kart üzerindeki ad, isteğe bağlı CVV, not.
2. Listede süzgeç, son 4 hane ve marka rozeti.
3. Gösterme ve süreli kopyalama, bugünkü pano güvenceleriyle.
4. Eşitleme ve yedek, yedek açıcı dahil.
5. Android'de otomatik doldurma (reklamla gelen kullanıcı Android'de, iş en az orada).
6. Chrome eklentisinde `autocomplete="cc-*"` alanları; ayrı çerçeveli ödeme formları ikinci adımda.
7. Mağaza beyanları, gizlilik ve güvenlik sayfası aynı işte.

Sonraya: iPhone'da metin ekleme satırları, formdan "kartı kaydet" önerisi, kameradan okuma, son kullanma hatırlatması, kayıt başına "göstermeden önce sor".

İş sırası (orta-büyük iş):
1. Kararlar (yukarıda).
2. Ortak örnekler ve kırmızı testler: `test-verileri/yerel-kasa/`, `test-verileri/yedek/`; `recordSummary.test.ts`, `LocalCipher.test.ts`; Swift ve Kotlin testleri.
3. Tip ve saf işlevler: `src/types/Parola.ts`, `src/utils/kartNumarasi.ts`.
4. Özet: `src/app/recordSummary.ts` (`kart`, `readRecordInfo`, sürüm 3).
5. `VaultApp`: `RecordEdit`'in `data.kart`ı taşıması, `revealRecord` ve `copyField`'a numara ve CVV, çakışma karşılaştırması.
6. Arayüz: form, liste süzgeci, ayrıntı.
7. Telefonların okuyucuları: kartı giriş listesinden ayırmak (`VaultCrypto.kt`, `VaultCrypto.swift`, `ListeIcerigi.swift`).
8. Yedek açıcı.
9. Android doldurması, sonra eklenti ve köprü.
10. Belgeler (3.6, 3.13, 9.5, bu bölüm), site ve mağaza beyanları; sürümler arası testler yayından önce.
