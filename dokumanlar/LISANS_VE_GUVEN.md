# Lisans ve Kullanıcı Güveni

Ekim 2026 kararı: uygulama yayına çıkarken kullanıcı güveniyle ticari gelir arasındaki denge. Kasım 2026'da sahiplik, marka ve dışarıdan katkı kararlaştırıldı (bölüm 9, 10); lisans, katkı, marka ve güvenlik dosyalarının taslakları yazıldı, sitede güvenlik sayfası yayına hazır (bölüm 6.2), diğer adımlar yapılmadı (bölüm 6–8). "Bölüm 6" gibi göndermeler bu belgenin, "3.13" gibi noktalı olanlar AGENTS.md'nin bölümleridir; özet AGENTS.md bölüm 15'te.

## 1. Sorun

- Sunucunun olmaması güçlü bir söz, ama kodu kapalı bir parola yöneticisine insanlar güvenmeyebilir.
- Tam açık kaynak (MIT, Apache, AGPL) uygulamanın klonlanıp satılmasını engellemez, ticari geliri zorlaştırır.
- Kodun açılmasının kasaları kırılabilir kılacağı endişesi.

## 2. Karar

| Konu | Karar |
|---|---|
| Lisans | **FSL-1.1-ALv2** (Functional Source License, Sentry): kod okunur, denetlenir, kendi kullanımı için derlenir, düzeltme gönderilir; rakip ticari kullanım (klonlayıp mağazaya koymak, adını değiştirip satmak) yasaktır. Her sürüm iki yıl sonra kendiliğinden Apache 2.0 olur. |
| Adı | "Kaynak kodu açık, herkes inceleyebilir". "Açık kaynak" denmez: FSL OSI onaylı değildir, yanlış etiket güveni kazanmak istenen teknik kitlede ters teper. |
| Marka | **Codeyzer** (ürün grubu) adı TÜRKPATENT'te kelime markası olarak tescil edilir, Codeyzer Pass'i ve Codeyzer Screen'i de kapsar; 19 Kasım 2026'da başvuruldu (bölüm 9; logo başvurusu yapılmaz). Lisans kodu korur, marka kopyanın bu adla yayımlanmasını engeller (mağazalar marka şikâyetini hızlı işler). |
| Sahip | Şahıs: telif, lisans, marka ve mağaza hesapları aynı kişide. En erken bir yıl sonra şahıs şirketi; şahıs şirketi ayrı tüzel kişi olmadığı için devir gerekmez (bölüm 9). |
| Katkı | Dışarıdan PR kabul edilir: `CONTRIBUTING.md`'deki standarda göre yazılır, `dev` dalına açılır, ilk PR'da katkı sözleşmesi (`CLA.md`) onaylanır (bölüm 10). |
| Gelir | Kod değil hazır uygulama satılır: imzalı, mağazada, kendiliğinden güncellenen, platformlar arasında eşitlenen (bölüm 5). |
| Güven | Kodun açık olması tek başına yetmez: kullanıcının kendisinin sınayabileceği iddialar (bölüm 6). |
| Zaman | Kod site yayınından hemen sonra, mağaza incelemelerinden önce açılır (2 Aralık 2026; önceki plan mağaza çıkışıyla aynı gündü; bölüm 8). |
| Depo | Ayrı, herkese açık depo `turbulence6th/codeyzer-pass`; tek temiz commit'le başlar (bölüm 7). |

## 3. Gerekçe: açık kod kasayı zayıflatmaz

- Algoritmalar zaten açık standartlardır (AES-256-GCM, ECDH ve ECDSA P-256, ML-KEM-1024, ML-DSA-87, PBKDF2, HKDF). Kasayı algoritmanın gizliliği değil anahtar korur (Kerckhoffs ilkesi); anahtar işletim sisteminin güvenli deposunda, doğrulamanın arkasındadır (bölüm 1.2, 4.1). Kodu okuyan anahtarı öğrenmez.
- Kod bugün de gizli değildir: masaüstünde çekirdeğin tamamı `app.asar` içinde JS'tir (`npx asar extract`), Chrome eklentisi kullanıcının profilinde açıkça durur, mobil paketlerde arayüz düz dosyadır (Android `assets/public`, iPhone `App/public`). Küçültülmüş kod kolayca okunur hale getirilir. Kapalı tutmak saldırganı değil, iyi niyetli araştırmacıyı ve kullanıcıyı dışarıda bırakır.
- Asıl risk algoritmada değil kodlama hatasındadır (yanlış bağlanmış AAD, atlanan doğrulama); onu daha çok göz bulur.
- Örnekler: Bitwarden, KeePassXC, Proton Pass ve Signal'in kodu açıktır. Kodu kapalı 1Password güveni bağımsız denetimlerle ve ayrıntılı güvenlik belgesiyle kazanır.

## 4. Değerlendirilen lisanslar

| Seçenek | Güven | Klona karşı | Neden seçilmedi |
|---|---|---|---|
| Kapalı | Düşük | Yok denecek kadar (kod zaten okunabiliyor) | Güven vermez, korumaz da |
| MIT / Apache | En yüksek | Yok | Klon serbestçe satılır |
| AGPL | Yüksek | Zayıf | Kaynağını açan klon satılabilir; GPL'in App Store'la uyumu tartışmalı |
| BSL | Yüksek | Güçlü | Dönüşüm süresi ve ek kullanım izni ürün başına yazılır; FSL aynı fikrin hazır ve kısa hali |
| **FSL** | Yüksek | Güçlü | Seçildi |

Bedeli: Avrupa'daki açık kaynak fonları (NLnet gibi, ücretsiz güvenlik denetimi de sağlarlar) genelde OSI onaylı lisans arar; FSL'yle bu yol kapanır. Gelir öncelikli olduğu için kabul edildi.

## 5. Kod açıkken gelir

- İnsanlar kodu değil hazır uygulamayı alır. iPhone'da kaynaktan kurmak Xcode ve geliştirici hesabı ister (ücretsiz hesapta 7 günde bir yeniden imza); bunu yapan kitle zaten ödemezdi.
- Kendi derlemenin önünde doğal engeller vardır: iCloud kapsayıcısı, App Group, otomatik doldurma yetkileri ve Google istemcileri takım kimliğine bağlıdır (7.7, 8.1, 3.12). Kaynaktan derleyen bunları kendi hesabıyla yeniden kurar; o sürüm resmi uygulamayla iCloud'dan konuşamaz.
- Kayıtlara erişim ve dışa aktarma hiçbir sürümde kısıtlanmaz: kullanıcı kendi parolalarından kilitlenmez.
- Lisans denetiminin kırılmaz olması gerekmez: kaynaktan derleyip kilidi söken müşteri değildi, FSL bunu dağıtmasını yasaklar.
- **Erken erişim ve fiyat (kullanıcının kararı, 20 Aralık 2026: "yön uygun"):** erken erişim boyunca bütün özellikler ücretsizdir; tam sürümde bazı özellikler ücretli olur. **Erken erişimde kasasını kuranlar için tam sürüm de ücretsiz kalır** (sitede SSS `price`, mağazalarda "Bilmen gerekenler"): verilmiş bir özelliği sonradan ücretli yapmak parola uygulamasında güveni bozar, bu söz aynı zamanda şimdi katılmak için bir sebeptir. Tanıma yerel olur (sunucu yok): kasanın kurulduğu tarih ya da cihaz listesindeki ilk kayıt; kırılmaz olması gerekmez (yukarıda). Sitede ve mağazalarda koşulsuz "ücretsiz" yazılmaz, "erken erişim boyunca ücretsiz" yazılır. Ücretsiz sürümün sınırı için iki düzeltme önerildi ve yönle birlikte kabul edildi: eşitleme bütünüyle kapatılmaz (aynı ağda iki cihaz ücretsiz kalır; eşitlemesiz kasa Google'ın ve Apple'ın eşitleyen ücretsiz yöneticisiyle yarışamaz) ve doğrulama kodları ücretsiz tarafta kalır (site ve tanıtım onları kanca olarak kullanır). Tam sürümün tarihi ve tutarı kararlaştırılmadı.
- Kararlaştırılacak: fiyat modeli. Yön: sunucu masrafı olmadığı için abonelik değil tek seferlik ödeme ya da bir yıl güncellemeli lisans (süre bitince uygulama çalışmaya devam eder, yenilemek isteğe bağlı): "sunucu yok, abonelik yok". Ücretsiz ve ücretli sürümün sınırı da açık (örnek: ücretsizde sınırsız kayıt ve aynı ağda iki cihaz; ücretlide sınırsız cihaz, iCloud ve Drive ile her yerden eşitleme, doğrulama kodları, geçiş anahtarları).

## 6. Güven: doğrulanabilir iddialar

1. ~~Bağımsız güvenlik denetimi~~: kaldırıldı (kullanıcının kararı, 30 Kasım 2026). Denetim yaptırılmıyor, sözü de verilmiyor: sitede, README'de ve mağaza metinlerinde "planlıyoruz" da yazılmaz. Numara, başka belgelerdeki göndermeler (6.4) kaymasın diye boş tutulur.
2. **Güvenlik sayfası** (tanıtım sitesi): mimari (`SUNUCUSUZ_SENKRON_MIMARISI.md` ve AGENTS.md bölüm 1 ve 3'ten), tehdit modeli ve korunamayanlar: kilidi açık ve ele geçirilmiş cihaz, aynı kullanıcı hesabındaki kötü amaçlı programın eklenti anahtarını okuyabilmesi (6.8), kuantuma karşı korumanın bugünkü durumu (3.14). **Yapıldı** (27 Kasım 2026, yayına site yüklenince girer): `/tr/guvenlik/`, `/en/security/` (TANITIM_SITESI.md 12.8). Korur, kısmen ve korumaz tablosunda bunlara ek olarak: cihaz ve kilidi birlikte ele geçerse, kilitsiz telefon (G4), oltalamanın sınırı (elle yapıştırılan parola, doğrulama kodları; http denetimi yalnız eklentide ve Android'de, C2), Linux'ta anahtarlığın oturum boyunca açık olması (G2), diske yazabilen (G9), şifreli yedeğin çalınması, bütün cihazların birlikte kaybı, kötü niyetli güncelleme. Mesaj çerçevesi, ton kuralları ve duyuru taslakları: `magaza/guven.md`.
3. **"Sunucumuz yok" sınanabilir olmalı:** uygulamanın bağlandığı adreslerin tam listesi (iCloud; açıksa Google Drive; site simgeleri için sitelerin kendisi, 3.11; yeni sürümü denetlemek için GitHub: masaüstünde 7.11, telefonda mağazadaki sürümü yazan ortak dosya, bölüm 17; 30 Kasım'da eklenen Android duyuru bildirimleri (Google'ın FCM'i, Huawei'nin Push Kit'i) 2 Aralık 2026'da kaldırıldı) ve telemetri, analitik, çökme raporu olmadığı. Liste gizlilik politikasında (`#connections`), güvenlik sayfası ona bağlanır. Little Snitch ya da LuLu ile herkes sınar; App Store'da "Veri Toplanmıyor" (Android'de ML Kit'in kullanım ölçümü yüzünden aynı söz bir karara bağlı: bölüm 17.9). Tanıtım sitesinin yalnız onayla çalışan ziyaret ölçümü (Google Analytics) uygulamayı kapsamaz ve bu iddiayı değiştirmez (12.7). Site simgeleri kasa açılınca kasadaki sitelere istek atar: listede açıkça yazılır ve simgeleri kapatma ayarı eklenir (bugün yok).
4. **Kilitlememe sözü:** yedek dosyası biçimi belgelidir (3.13); MIT lisanslı tek dosyalık bir yedek açıcı yayımlanır: uygulama olmasa da parolalar kullanıcıda kalır (yapıldı, 30 Kasım 2026: `yedek-acici/yedek-acici.html`; uygulama onu yedeğin yanına kaydeder, sitede yayımlanmaz: site kapanabilir, yüklü uygulama silinemez; tarayıcı sayfası, ağa bağlanmaz, yalnız görüntüler; YEDEK_VE_KURTARMA.md 3.13). Şifresiz dışa aktarma (CSV) yoktur: kullanıcının kararı (30 Kasım 2026), bütün kasayı şifresiz bir dosyaya çıkaran yol açılmaz (YEDEK_VE_KURTARMA.md 3.13). Başka bir yöneticiye geçen, kayıtlarını uygulamada ya da yedek açıcıda görüp taşır.
5. **Sorumlu açıklama:** `SECURITY.md`, sitede `/.well-known/security.txt` (yapıldı, 30 Kasım 2026; TANITIM_SITESI.md 12.9), güvenlik e-postası, teşekkür listesi; gelir gelince küçük ödüllü hata avı programı.
6. **Doğrulanabilir derleme** (uzun vade): masaüstünün `app.asar`'ı ve Android paketi kaynaktan yeniden üretilip karşılaştırılır; iPhone'da App Store'un şifrelemesi yüzünden zor.

## 7. Depoyu açmadan önce

**Yazılan dosyalar** (Kasım 2026; avukat yerine 2 Aralık 2026'da bir ajan inceledi, bulguları uygulandı: bölüm 8):
- `LICENSE.md`: FSL-1.1-ALv2'nin resmi şablonu (getsentry/fsl.software); yalnız sahip ve yıl satırı dolduruldu. Kök, `desktop/` ve `site/pass.codeyzer.com/` paketlerinin `license` alanı `FSL-1.1-ALv2`, kök paketin adı `codeyzer-pass`. Yedek açıcı ayrı ve MIT lisanslıdır (bölüm 6).
- `CONTRIBUTING.md`, `.github/pull_request_template.md` ve `CLA.md`: bölüm 10.
- `TRADEMARKS.md`: ad ve logo lisansa dahil değildir. Kendi kullanımı için derlemek serbesttir; başkalarına dağıtılan derleme adı, logoyu, simgeleri ve paket kimliklerini değiştirir.
- `SECURITY.md`: GitHub'ın özel açık bildirimi ya da support@codeyzer.com; 7 gün içinde yanıt, düzeltme yayımlanana kadar ayrıntı paylaşılmaz; bilinen sınırlar 6.2'deki korunamayanlardır. Sitedeki `/.well-known/security.txt` hazır (30 Kasım 2026), site yayına girince açılır (bölüm 6).
- README: lisans (FSL, "kaynak kodu açık"), güvenlik bildirimi ve iletişim (support@codeyzer.com; önceden kişisel adres yazıyordu), bağlanılan adresler (önceden "internete hiçbir istek atmaz" diyordu), katkı, "Kendiniz Derlerseniz".

**Temizlenenler** (Kasım 2026): hiçbir yerden anılmayan, çoğu v3'ten kalan dosyalar silindi:
- v3'ün `.env`, `.env.development` ve `.env.production` dosyaları ile `src/vite-env.d.ts`'teki `VITE_API_BASE_URL` bildirimi.
- `splash-screen-generator.html` ve `yatay_splash.png`: Android'in açılış görselini artık `scripts/uygulama-simgeleri.mjs` üretiyor.
- v3 dönemindeki üç plan belgesi (`IOS_GELISTIRME_PLANI.md`, `MULTI_STEP_AUTOFILL_ANALIZI.md`, `MULTI_STEP_LOGIN_ANALIZI.md`): anlattıkları kod ve eklentiler artık yok; bugünkü hali `IOS_UYGULAMASI.md`'de ve `CHROME_EKLENTISI.md`'de.
- Create React App'ten kalan `public/robots.txt`.
- `android/app/release/`: v3'ün (`com.codeyzer.pass.android`) yayın derlemesinin çıktısı.
- `android/.idea/` depodan çıkarıldı; Android Studio onu Gradle'dan yeniden üretir. `android/.gitignore` artık `.idea/`'yı, `app/release/`'i ve anahtar depolarını (`*.jks`, `*.keystore`) yok sayıyor.

`.claude/settings.local.json` özel depoda izlenmeye devam ediyor: `.gitattributes` onu dışa aktarmadan çıkarır, açık depoda da `.gitignore`'dadır.

**Açmadan önce yapılacaklar** (Kasım 2026 taraması; geçmiş açılmayacağı için yalnız bugünkü dosyalar):
- `desktop/src/googleConfig.ts`'teki Desktop istemcinin "gizli" değeri yayımlanabilir: Google yüklenen uygulamalarda bunu gizli saymaz, koruma PKCE'den gelir (3.12). Ama GitHub'ın sır tarayıcısı `GOCSPX-` desenini (`google_oauth_client_secret`) tanır: açık depoda uyarı çıkar, push koruması gönderimi durdurabilir. Yapıldı (29 Kasım 2026): kimlik ve değer depo dışındaki `desktop/google-istemci.json`'da (`.gitignore`'da) ya da ortam değişkenlerinde, derleme koda gömer (3.12); kaynakta değer olmadığını test denetler (`src/__tests__/desktop/googleConfig.test.ts`). README kendi derleyenlerin kendi Google istemcisini kullanmasını söyler. Bu dosya geliştiricinin her derleme makinesinde (Mac, Windows) bulunur, uçtan uca testin uzak makineye taşıdığı kopyaya girmez.
- `dokumanlar/INCELEME_BULGULARI.md` açık güvenlik bulgularını adım adım anlatıyor: C2 (iPhone ve Mac uzantısı), G1, G2 (Linux), G5–G10, O11. Depo herkese açılmadan bunlar düzeltilir ya da belge, düzeltilene kadar `.gitattributes` ile dışa aktarmadan çıkarılır. Düzeltilmeyecek olanlar güvenlik sayfasındaki korunamayanlara yazılır (G2'nin Linux kısmı, C2'nin iPhone ve Mac kısmı ve G9 yazıldı: TANITIM_SITESI.md 12.8).
- Lisans bildirimleri: uygulamanın 208 üretim bağımlılığının hepsi serbest lisanslı (169 MIT, 27 ISC; BSD, Apache 2.0, BlueOak, 0BSD, Unlicense; yazı tiplerinde OFL), FSL'yle çakışan yok. Sitedeki MPL (lightningcss) ve LGPL (sharp'ın libvips'i) yalnız derlemede çalışır. Android'de Google Play hizmetleri Gradle'dan Google'ın koşullarıyla gelir, depoya girmez (ML Kit 2 Aralık 2026'da çıktı, yerine Apache 2.0 lisanslı zxing-cpp). MIT, BSD ve OFL dağıtılan uygulamada bildirim ister ama uygulamada lisanslar ekranı yok: derlemede bir bildirim dosyası üretilir ve Ayarlar'da gösterilir. Yapıldı (29 Kasım 2026; ARAYUZ_KURALLARI.md 5.10, `scripts/lisanslar/`): her derlemede `lisanslar.json` üretilir, Ayarlar › Genel › "Üçüncü taraf lisansları"nda gösterilir. Küme kilit dosyasından, dağıtılan köklerden yürünerek bulunur. 208'lik sayım fazlaydı: typescript, @capacitor/cli ve Babel ağaçları pakete girmiyor. Eksikleri de vardı: esbuild'in masaüstü ana sürecine gömdüğü dns-packet ve @leichtgewicht/ip-codec. Bugünkü küme 75 paket (electron-updater ve bağımlılıkları dahil) ve 8 platform bileşenidir (Electron ve Chromium'un metinleri paketin içinde; AndroidX, Kotlin ve Cordova Apache 2.0; Google Play hizmetleri Google'ın koşullarıyla; 2 Aralık 2026'dan beri ML Kit yerine zxing-cpp, Apache 2.0). Ek bulgu: Public Suffix List MPL-2.0'dır (tldts'in içinde ve Android ile Apple otomatik doldurma uzantılarının kopyasında). MPL dosya düzeyinde bir lisanstır: bildirime MPL'in Exhibit A metni ve kaynağın adresi girdi; listenin değiştirilen ya da başka biçime çevrilen kopyası da MPL'le kalır ve kaynağı açık olmalıdır (depo açık olduğu için karşılanır). Açık kalan: Gradle'ın geçişli bağımlılıkları (Guava, Dagger, Firebase'in ortak parçaları) tek tek listelenmiyor; eksiksiz liste için Google'ın oss-licenses Gradle eklentisi gerekir.
- README'nin kalanı: özellik listesi ve kurulum Windows'u, Linux'u, Android'i, geçiş anahtarlarını, Google Drive'ı ve yedeği anmıyor; algoritma tablosunda ML-KEM-768 ve PBKDF2 yok; eklenti için "Mac uygulamasına bağlanır" diyor. Yapıldı (29 Kasım 2026).
- Tanıtım sitesi dışarıya giden bağlantıyı yasaklıyor (12.2). Depo bağlantısı eklenirken `src/content/content.test.ts` ve `scripts/check-rendered.mjs` buna göre güncellenir.
- Küçükler (29 Kasım 2026'da yapıldı):
  - Testlerdeki bilgisayar ve kullanıcı adları (`MacBook-Oguz`, `Oguz-MacBook-Air.local`, "Oğuz'un MacBook'u" gibi; TypeScript ve Swift testleri, `deviceName.ts`'in yorumu) örnek kişi Deniz'e çevrildi.
  - `scripts/magaza/appStore.test.mjs`'teki issuer_id açıkça sahte bir değerle değiştirildi.
  - AGENTS.md'nin girişindeki "git geçmişinden bakılabilir" cümlesi arşivlenen özel depoyu gösteriyor.
- 29 Kasım 2026 taraması (izlenen dosyalar, `git grep`): özel anahtar, belirteç (Google, GitHub, AWS, Slack desenleri), `.env` ve anahtar dosyası (`.p8`, `.p12`, `.pem`, `.jks`, `.keystore`, profil) yok; kişisel e-posta, makinelerin yerel adresi, kullanıcı adı ve ev klasörü yolu yok. Sahibin adı yalnız lisans, CLA, marka ve imza dosyalarında ve sitenin geliştirici adında, bilerek. `googleConfig.ts`'teki `GOCSPX-` değeri de aynı gün depodan çıktı (yukarıda). Dışa aktarmadan önce gitleaks yine çalıştırılır (aşağıda).
- Gizli olmayanlar: takım kimliği (`4JNG5348BY`), imza kimliği (`desktop/package.json` › `build.mac.identity`) ve Google istemci kimlikleri imzalı her pakette okunabilir. Kendi derleyen bunları değiştirir (bölüm 5).

**Dışa aktarma:**
- Depo geçmişiyle açılmaz: geçmiş 2025-05'te v3'le başlıyor, içinde v3'ün kodu ve `.env` dosyaları var. Açık depo, temizlik bitince bugünkü halin tek commit'iyle başlar:
  ```sh
  mkdir ~/Projeler/codeyzer-pass
  git archive HEAD | tar -x -C ~/Projeler/codeyzer-pass   # izlenen dosyalar; export-ignore olanlar hariç
  cd ~/Projeler/codeyzer-pass
  git init -b main
  git config user.email "<GitHub noreply ya da codeyzer.com adresi>"   # açık depoda herkes görür
  git add -A && git commit -m "Codeyzer Pass 4.0.0"
  git branch dev
  gitleaks git -v . && gitleaks dir -v .
  grep -rn -E "$KISISEL_EPOSTA|GOCSPX-" .; find . -name ".env*" -o -name settings.local.json   # ikisi de boş dönmeli; KISISEL_EPOSTA sahibin kişisel adresi, belgeye yazılmaz
  gh repo create turbulence6th/codeyzer-pass --private --source . --push && git push -u origin dev
  gh repo edit turbulence6th/codeyzer-pass --default-branch dev
  ```
- gitleaks yapılandırması depoda (`.gitleaks.toml`): varsayılan kurallar, testlerin ve `test-verileri/`'nin örnek anahtarlarına izin. 29 Kasım 2026 denemesi (gitleaks 8.30.1, `git archive HEAD`'in çıkardığı ağaç): izin listesi olmadan 17 bulgunun hepsi testlerin sabit anahtarlarıydı (`generic-api-key`); izin listesiyle bulgu yok. Koda konan sahte bir `GOCSPX-` değeri yine yakalandı.
- Depo sahibin kendi hesabında açılır: `turbulence6th/codeyzer-pass` (kullanıcının kararı, 29 Kasım 2026; Codeyzer Screen'in sürüm depoları gibi). Önceki plan bir `codeyzer` kuruluşuydu (kişisel hesaptan bağımsızlık, şirkete devrin kolaylığı); açılmadı. Masaüstü sürümleri bu deponun Releases'ında dağıtılır, uygulama oradan güncellenir (MASAUSTU_UYGULAMASI.md 7.11): güncelleme adresi her sürüme gömüldüğü için depo adı ve sahibi sonradan değiştirilmez. Varsayılan dal `dev`'dir, PR'lar kendiliğinden ona açılır; `main`'e yalnız proje sahibi yazar. Proje sahibinin işi açık depoda değil, gizli `local-dev`'de yapılır (aşağıda: Dallar ve iki uzak depo). Depo site yayına girene kadar özel kalır (bölüm 8).
- Commit e-postası açık depoda herkese görünür: kişisel adres yerine GitHub'ın noreply adresi ya da bir codeyzer.com adresi kullanılır.
- **Yapıldı (2 Aralık 2026):** depo özel olarak oluşturuldu (`turbulence6th/codeyzer-pass`, `main` ve `dev` tek commit'te: "Codeyzer Pass 4.0.0", yazar GitHub'ın noreply adresi; varsayılan dal `dev`), yerel kopyası `~/Projeler/codeyzer-pass`. Göndermeden önce gitleaks (geçmiş ve klasör) temiz; kişisel adres, sır ve gizli dosya yok; kullanıcı adı yalnız depo adreslerinde. Taramada bulunan tek şey bu bölümün örnek komutunun aranan kişisel adresi açıkça yazmasıydı, düzeltildi. **Açılana kadar** geliştirme özel v4 deposunda sürer, açık depoya kopyalama yapılmaz; site yayına girince açık depo aynı yöntemle (yukarıdaki komutlar, taramalar dahil) o günkü hâlin tek commit'ine yeniden kurulur (`main` ve `dev` zorla güncellenir: depo kimseyle paylaşılmadı, kaybolan geçmiş yok), sonra herkese açılır; geliştirme v4'ten çıkar, açık deponun geçmişi üzerindeki gizli `local-dev`'e geçer (aşağıda).
- Eski iki özel depo (v3 ve v4) silinmez, GitHub'da arşivlenir: yazarlığın ve tarihlerin kanıtıdır (bölüm 9). Bundan sonra v4'te geliştirme yapılmaz; iki depo arasında kopyalama olmaz.
- **Dallar ve iki uzak depo** (kullanıcının kararı, 2 Aralık 2026: "sadece yayındaki kod main'de kalsın bizim geliştirmelerimiz gizli kalsın", ardından "main ile dev olsun orada da o zaman dev'e açsınlar bizde de local-dev branchi olsun main -> dev -> local-dev sırası ile yapalım geliştirmeleri"):
  - Açık depo (`origin`, `turbulence6th/codeyzer-pass`): `main` yayımlanan sürüm, `dev` dışarıdan gelen PR'ların ve yayına hazırlanan işin dalı. Herkese açık depoda dal gizlenemez, açık deponun fork'u da özel olamaz.
  - Özel depo (`ozel`, `turbulence6th/codeyzer-pass-ozel`): gizli `local-dev`. Proje sahibinin işi orada yapılır, "ittir" oraya gönderir. Geçmişi açık deponunkinin devamıdır; v3 ve v4'ün geçmişi girmez.
  - Akış: dallar `main → dev → local-dev` diye birbirinden çıkar. İş hazır olunca (en geç sürümde) `local-dev` `dev`'e, sürüm yayımlanınca (canlıya çıkınca) `dev` `main`'e ileri sarılır ve `main`'de etiketlenir; ikisi de kullanıcının açık isteğiyle. Paketler `dev`'deki commit'ten derlenir, `main` yalnız yayımlanmış sürümü gösterir (kullanıcının kararı, 9 Aralık 2026: "sadece dev'e yolla canlıya çıkınca main'e alıcaz"; MASAUSTU_UYGULAMASI.md 7.11). `dev`'e giren katkılar `local-dev`'e çekilir (`git merge dev`). `local-dev` `dev`'e tek squash commit'le girer, mesajı o turun işlerini başlık başlık sayar (kullanıcının kararı, 25 Aralık 2026: "tek commit yap o zaman derlensin"; temalara bölünen commit'lerin araları derlenmeyebilirdi); ardından `local-dev` yeni `dev`'e eşitlenir (içerik aynı, özel depoya zorla itilir), ayrıntılı geçmiş özel depoda `arsiv/<sürüm>-oncesi` dalında kalır. İlk kez 4.1.0'da (`arsiv/4.1.0-oncesi`).
  - Tek klasör iki uzak depoyla çalışır (`~/Projeler/CodeyzerPassReactV3`; v4'ün `.git`'i `~/Projeler/arsiv/`'de). Yerel pre-push kancası (`.git/hooks/pre-push`, depoda değil) açık depoya `main`, `dev` ve `v*` etiketleri dışında bir şey gönderilmesini reddeder. Commit e-postası klasörün git ayarında GitHub'ın noreply adresidir (genel ayardaki kişisel adres açık depoda herkese görünürdü).
  - Gizli dalda duran kod yayımlanmamış sayılır, FSL kapsamına girmez; açık `dev`'e gönderildiği gün yayımlanmış olur (iki yıllık Apache süresi o gün başlar).
  - `.claude/settings.local.json` (Claude Code'un yerel izinleri) izlenmez, `.gitignore`'dadır. 2 Aralık 2026'ya kadar izleniyordu, dışa aktarmada `.gitattributes`'taki export-ignore'la dışarıda kalıyordu; ikisi de kaldırıldı, açık depoya artık dışa aktarmayla değil dal göndermeyle gidilir.
- Açıldıktan sonra depoya bir sır girerse commit'i silmek yetmez, sırrın kendisi değiştirilir. İmzalama ve mağaza yüklemesi yerelde kalır; CI'a sır konmaz.

## 8. Sıra

1. Marka başvuruları (bölüm 9): lansmanı beklemez, hak başvuru tarihinden başlar.
2. Depo temizliği ve açık güvenlik bulguları (bölüm 7). Taslakları avukat yerine bir ajan inceler (kullanıcının kararı, 2 Aralık 2026: "tanıdık avukat yok versem de bu site mite işlerinden anlamıyr ajana ver o baksın olduğu kadar"); inceleme yasal görüş yerine geçmez, bariz hataları ve tutarsızlıkları yakalar. Aynı gün yapıldı: `LICENSE.md` resmî FSL-1.1-ALv2 şablonuyla birebir aynı (yalnız yıl ve lisans veren dolduruldu), kişisel adres yok. Bulgular uygulandı: CLA'nın taslak uyarısı kalktı; hukuk, dil, bölünebilirlik, manevi haklar ve kullanma zorunluluğu olmadığı maddeleri eklendi; telif lisansı yalnız sahibe verildi (bölüm 10). SECURITY'ye iyi niyetli araştırmacıya güvence ve kapsam dışı hizmetler, TRADEMARKS'a fork ve "türetildi" demenin serbestliği eklendi; README'de lisansın yasakladığı (ticari ürün ya da hizmet) marka politikasınınkinden (başka adla mağaza) ayrıldı.
3. Temiz depo GitHub'da özel olarak kurulur (`main` ve `dev`), geliştirme için ayrı özel depo (`codeyzer-pass-ozel`, gizli `local-dev`; bölüm 7); CLA Assistant bağlanır, GitHub'ın özel açık bildirimi açılır.
4. Yayın (kullanıcının kararı, 2 Aralık 2026: "site -> açık repo -> inceleme + masaüstü yayınları -> (onaylanınca) duyurusu"; önceki plan depoyu mağaza çıkışıyla aynı gün açmaktı):
   - Site yayına girer; site, mağaza metinleri ve README depoya bağlantı verir.
   - Depo herkese açılır.
   - Mağazalar incelemeye gönderilir; aynı sırada `main`'de `v4.0.0` etiketi ve masaüstü paketleriyle GitHub sürümü çıkar. FSL'nin iki yıllık süresi her sürümün yayımlandığı günden başlar; etiketler bunun kaydıdır.
   - Mağazalar onaylayınca duyurulur.
5. Güvenlik sayfası (yapıldı, 27 Kasım 2026) ve bağlanılan adreslerin listesi (gizlilik politikasında); `security.txt` ve site simgelerini kapatma ayarı da yapıldı (30 Kasım 2026).
6. Yedek açıcı (yapıldı, 30 Kasım 2026; yalnız görüntüler, CSV dışa aktarma yok: 6.4).
7. ~~Bağımsız denetim~~: kaldırıldı (6.1).
8. Türkiye başvurusundan sonraki 6 ay içinde yurt dışı kararı (Madrid; bölüm 9).

## 9. Sahiplik, marka, patent ve telif

Kasım 2026 kararı.

**Sahip:** şahıs. Telif, `LICENSE.md`'deki lisans veren, marka başvuruları, mağaza hesapları ve imza sertifikası aynı kişidedir.
- Şahıs şirketi en erken bir yıl sonra kurulur. Şahıs şirketi ayrı tüzel kişi değildir: marka, telif ve lisans aynı kişide kalır, devir gerekmez.
- Apple tek kişilik işletmeyi bireysel hesap sayar; mağazada satıcı adı kişinin adıdır. Satıcı adının "Codeyzer" olması için tüzel kişilik (limited ya da anonim şirket) ve D-U-N-S numarası gerekir. Böyle bir şirkete geçilirse marka TÜRKPATENT'te devredilir; kodun ve CLA'yla gelen hakların devri sözleşmeyle yapılır (CLA sahibin haleflerini de kapsar, bölüm 10).

**Markalar** (Kasım 2026 kararı: Codeyzer, Codeyzer Pass ve Codeyzer Screen bizimdir; asıl olan ad, logo başvurusu yapılmaz):
1. **CODEYZER** kelime markası, 9. ve 42. sınıfta: **19 Kasım 2026'da EPATS'tan başvuruldu** (sahip şahıs, marka tipi "Sadece Kelime", türü ticaret/hizmet markası, marka örneği düz siyah yazı; başvuru ücreti 5.640 TL). Ayırt edici kısım budur, Codeyzer Pass'i ve Codeyzer Screen'i de kapsar: "PASS" ve "SCREEN" tanımlayıcı sözcüklerdir, tek başına korunmaz; birinin "Codeyzer X" kullanması ya da tescil ettirmesi CODEYZER'le karışıklık yaratır, adın "Codeyzer Pass" diye kullanılması da CODEYZER'in kullanımı sayılır.
2. **CODEYZER SCREEN:** Codeyzer Screen'in ücretli tam sürümünden önce başvurulur (ürün kendi adıyla değer kazanmadan; ayrı satış ya da lisans gerekirse markası temiz olur).
3. **CODEYZER PASS:** şimdilik yapılmaz. Ürün ayrı satılır ya da lisanslanırsa ya da mağaza şikâyetinde tam adla eşleşme gerekirse eklenir; arada başkası başvurursa daha önceki CODEYZER başvurusu önüne çıkar.
- **Bundan sonrası:** inceleme, Resmi Marka Bülteni'nde 2 aylık itiraz süresi, tescil ücreti bildirimi. **Tescil ücreti süresinde ödenir; ödenmezse başvuru geri çekilmiş sayılır ve başvuru tarihi kaybolur.** Bildirimler EPATS'a ve e-postaya gelir, durum TÜRKPATENT'in Dosya Takibi'nden izlenir. Başvuru tarihinden başlayan 6 ay içinde Madrid Protokolü'yle yurt dışı eklenirse onların tarihi de 19 Kasım 2026 sayılır (rüçhan).
- **Logo zorunlu değildir:** kelime markası standart karakterle adın kendisini korur. Logo telifle zaten korunur (`TRADEMARKS.md` kopyalara logoyu ve simgeleri de değiştirtir); şekil markası istenirse sonra ayrı bir başvuruyla, kendi tarihinden eklenir.
- **Mal ve hizmetler** (TÜRKPATENT 2026/2 tebliğinin EK-1'i, Resmî Gazete 26 Şubat 2026, sayı 33180): her başvuruda iki grup bütünüyle seçilir. "Aynı türden" mal ve hizmet EK-1'in gruplarına göre belirlendiği için (tebliğ md. 3/4) grubu daraltmak itirazda bir şey kazandırmaz, yalnız kapsamı daraltır.
  - 9. sınıf (EPATS'ta 09-3): "Manyetik, optik kayıt taşıyıcılar ve bunlara kaydedilmiş bilgisayar programları ve yazılımları; bilgisayar ağları vasıtasıyla indirilebilen ve manyetik ve optik ortamlara kayıt edilebilen elektronik yayınlar, mobil uygulamalar, kripto para birimleri (yazılım), değiştirilemez token (Nitelikli Fikri Tapu); manyetik/optik okuyuculu kartlar, manyetik, optik, ve elektronik ortamlara kaydedilmiş çekilmiş sinema filmleri, diziler ve video müzik klipleri."
  - 42. sınıf (EPATS'ta 42-2): "Bilgisayar hizmetleri: bilgisayar programlama, bilgisayarı virüse karşı koruma, bilgisayar sistem tasarımı, başkaları adına web sitelerinin tasarlanması, bakımı ve güncelleştirilmesi, yazılım tasarımı, kiralanması ve güncelleştirilmesi, internet arama motoru sağlama, hosting, bilgisayar donanımları alanında danışmanlık, bilgisayar donanımlarının kiralanması hizmetleri."

Başvuru adımları:
- **Önce araştırma:** TÜRKPATENT marka araştırması, WIPO Global Brand Database ve EUIPO TMview'de 9. ve 42. sınıfta aynı ya da benzer okunan adlara bakılır (CODEYZER, CODEYZER PASS, CODEYZER SCREEN ve tek harf farklı CODELYZER: 2009'dan kalma bir kod analiz aracı).
  - Kasım 2026'da yapıldı (TÜRKPATENT ve WIPO; TMview otomatik erişimi reddetti). TÜRKPATENT'te CODEYZER ve benzer yazılışları için kayıt yok. Canlı ve benzer tek kayıt "codey rocky" (Makeblock, 9 ve 28, 2018/70728, koruma 2028'e kadar): iki sözcük ve ayrı bir anlam, itiraz riski düşük. Google'ın "codey"i (42) Türkiye'de feragat edildi. Türkiye'yi kapsayan uluslararası markalarda benzer yazılışlı sonuç yok. Dünyada "codeyzer" kaydı yok, CODELYZER (ABD) 2016'da düşmüş.
  - Madrid'le AB ve ABD eklenmeden önce: Google'ın uluslararası CODEY markası (1752827, 42) birçok AB ülkesinde yürürlükte ve CODEYZER'in başına tam oturuyor, ayrıca değerlendirilir. Codeyzer Screen için daha önce başvuru yapıldıysa onun sınıfları da kontrol edilir.
- **Başvuru ve ücret:** başvuru e-Devlet'ten EPATS ile yapılır. 2026 tarifesine göre (ikincil kaynaklardan; ödemeden önce resmi tarifeyle karşılaştırılır) sınıf başına 2.820 TL başvuru ve 7.010 TL tescil ücreti alınır. İki sınıflı bir başvuru yaklaşık 12.650 TL tutar (CODEYZER'de başvuruda 5.640 TL ödendi). 2026 tarifesi 31 Ekim 2026'da değiştirildi; kesin tutarı ödeme ekranında EPATS gösterir. Vekil kullanılırsa onun ücreti ayrıdır.
- **Süreç:** inceleme, Resmi Marka Bülteni'nde 2 aylık itiraz süresi ve tescil; itiraz gelmezse 6–9 ay sürer. Hak başvuru tarihinden başlar, bu yüzden lansman tescili beklemez: o zamana kadar ™, tescilden sonra ® kullanılır. Koruma 10 yıl sürer ve 10'ar yıl yenilenir; 5 yıl kullanılmayan marka iptal edilebilir.
- **Yurt dışı:** ilk başvurudan sonra 6 aylık rüçhan hakkı vardır. Bu sürede TÜRKPATENT üzerinden Madrid Protokolü'yle AB ve ABD eklenebilir; WIPO ücreti İsviçre frangıyla ödenir, tutarı WIPO'nun ücret hesaplayıcısından bakılır.
- **Klon çıkarsa:** Apple'ın ve Google'ın fikri mülkiyet şikâyet formları kullanılır; marka belgesi (ya da başvurusu) ve lisans ihlali birlikte gösterilir.

**Patent alınmaz:**
- Türkiye'de (SMK 82) ve Avrupa'da bilgisayar programı kendi başına buluş sayılmaz. ABD'de mümkün ama pahalı ve sonucu belirsiz. Kullanılan her yöntem açık standarttır.
- İleride patent denenecek olursa başvuru kod yayımlanmadan önce yapılmalıdır: yayımlanan kod yeniliği bozar.
- Açık kod savunma da sağlar: önceki teknik sayılır, aynı yöntem sonradan başkası adına patentlenemez. FSL'nin patent maddesi kodu kullanana patent izni verir, patent davası açanın iznini düşürür; iki yıl sonra Apache 2.0'ın patent maddesi geçerli olur.

**Telif:**
- Telif kendiliğinden doğar, tescil gerekmez. Eski özel depoların tam geçmişi (Mayıs 2025'ten beri 156 commit) yazarlığın ve tarihlerin kanıtıdır: silinmez, arşivlenir.
- 156 commit'in 81'inde Claude ortak yazardır. Yapay zekânın yazdığı kısımların telifle korunup korunmadığı birçok ülkede belirsizdir. Lisansın "rakip kullanım" yasağı telife dayanır, marka ise dayanmaz. Bu yüzden klona karşı asıl sağlam koruma markadır ve marka başvurusu ilk sıradadır.

## 10. Dışarıdan katkı

Kasım 2026 kararı: PR kabul edilir, ama projenin standardına göre yazılmış olmalıdır.

- **Standart:** `CONTRIBUTING.md`'dedir ve katkıcıya ve onun yapay zekâ aracına yazılmıştır. Katkıcıların çoğu kodu bir araçla yazacağı için kurallar doğrudan araca söylenir.
  - Araç `AGENTS.md`'yi kendiliğinden yükler: Claude Code (projede `CLAUDE.md` yokken), Codex, Cursor ve Copilot; Gemini CLI `context.fileName` ayarıyla. Önceden `CLAUDE.md` ve `GEMINI.md` aynı dosyaya bağlantıydı; Kasım 2026'da kaldırıldılar, çünkü Windows'ta bağlantı düz metin olarak iniyordu. "Her İşte Geçerli Kurallar"daki "Dışarıdan katkı" maddesi aracı `CONTRIBUTING.md`'ye yönlendirir.
  - İçeriği: büyük değişiklikte önce onaylı issue; kod kurallarının özeti (çelişkide AGENTS.md geçerlidir); testler ve değişen alanın komutları; belgenin aynı PR'da güncellenmesi; araca sıralı yönergeler.
  - Kurallara iki ek: yeni ağ adresi ve telemetri eklenmez; yeni bağımlılık yalnız serbest lisanslı ve gerekçeli olur, çekirdeğe hiç girmez.
  - PR açıklaması `.github/pull_request_template.md` doldurularak yazılır. Standarda uymayan PR için düzeltme istenir, düzeltilmezse kapatılır.
- **Dil:** issue, PR ve yorumlar Türkçe ya da İngilizce yazılabilir. Depoya giren metin (arayüz, kod yorumu, belge) Türkçedir; Türkçe bilmeyen katkıcının aracı bu metinleri yazar.
- **Dallar:**
  - PR `dev`'e açılır ve squash ile tek commit olarak birleşir; birleşen commit'in mesajını proje sahibi projenin biçiminde ve Türkçe yazar.
  - `dev` cihazlarda denenir; sürümden önce denenmiş hali `main`'e ileri sarılarak alınır. `main`'e doğrudan commit yapılmaz, sürüm etiketi `main`'dedir.
  - Proje sahibinin kendi değişiklikleri gizli `local-dev`'de yapılır, hazır olunca `dev`'e girer (bölüm 7: Dallar ve iki uzak depo).
- **Yapay zekâ:** yapay zekâyla yazılan katkı kabul edilir. Katkıcı her satırı anlamış ve denemiş olmalı, bunu PR'da belirtmelidir; birleşen commit'e `Co-Authored-By:` satırı girer.
- **CLA gerekir:** katkı yalnız FSL'yle gelseydi, katkıcı kendi parçasının lisans veren tarafı olurdu. Satılan uygulama onun açısından "rakip kullanım" sayılabilir, lisans da ileride değiştirilemezdi.
  - `CLA.md`, Apache'nin bireysel katkı sözleşmesinden (ICLA V2.2) uyarlandı. Hak katkıcıda kalır. Sahibe ve haleflerine (ileride kurulacak şirkete) her lisansla (FSL, Apache 2.0, ticari) dağıtma ve alt lisans verme izni, ayrıca patent izni verilir; patent davası açanın izni düşer.
  - Katkıcı katkının özgün olduğunu ve araçla üretilen kısmı gözden geçirdiğini beyan eder.
  - Sözleşme İngilizce ve Türkçe yapılır, çelişkide İngilizce geçerlidir; önce İngilizce metin, sonra Türkçesi gelir, ikisinin başında bağlayıcı olmayan bir özet vardır (sürüm 1.0, 2 Aralık 2026). Türk hukuku uygulanır, yetkili yer Türkiye mahkemeleridir: şehir yazılmadı, çünkü şahıslar arasında yetki sözleşmesi HMK 17'ye göre zaten geçersizdir.
  - Telif lisansı yalnız sahibe verilir, yazılımı ondan alanlar hakkı sahibin seçtiği lisansla alır. Apache ICLA'daki gibi alıcılara doğrudan verilseydi, FSL'nin rakip kullanım yasağı katkı parçalarında delinebilirdi. Patent lisansı alıcılara da verilir. Lisans FSEK md. 21–25'teki hakları tek tek sayar (FSEK 52: haklar ayrı ayrı gösterilir).
  - Manevi haklar (FSEK 14–16) devredilemez: katkıcı onları sahibe ve yazılımı alanlara karşı ileri sürmemeyi kabul eder. Sahip katkıyı kullanmak zorunda değildir. CLA Assistant'ın tuttuğu kayıt (GitHub kullanıcı adı, onay zamanı) sözleşmede yazılıdır.
  - Her PR, şablondaki kutuyla katkıyı CLA'ya göre sunduğunu ayrıca beyan eder: CLA Assistant'taki tıklamanın FSEK 52'deki yazılı şekli karşılayıp karşılamadığı belirsiz.
- **İmza:** depo kurulurken CLA Assistant (GitHub uygulaması) bağlanır ve metin bir gist'e konur. Uygulama ilk PR'da katkıcıdan onay ister; onaysız PR birleşmez.
- **Karar bekleyen öneri:** PR'larda testleri GitHub Actions çalıştırsın. Açık depoda ücretsizdir, sır gerektirmez; tetikleyici `pull_request` olur, `pull_request_target` değil.
