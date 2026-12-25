# Google Ads: Android uygulama kampanyası (Türkiye)

21 Aralık 2026, kullanıcının kararı: iki Short'tan sonra indirme yok; Play sayfasının izleyiciyi kuruluma çevirip
çevirmediğini ve bir kurulumun kaça mal olduğunu ölçmek için küçük bütçeli bir reklam denemesi. Hesabı, ödemeyi ve bütçeyi
kullanıcı açar; burada metinler, görseller, videolar, ayarlar ve ölçüm planı durur.

Metin `magaza/guven.md`'nin ton kurallarıyla: rakip adı yok, korkutma yok, "ücretsiz" denmez (uygulamanın satılması
düşünülüyor), söz uygulamanın yaptığıyla birebir. Aramada eşleşsin diye başlıklardan birinde "şifre" var (TANITIM_SITESI.md
12.10'daki kararla aynı: başlıkta aranan sözcük, metinde "parola").

## Yayındaki kampanya (21 Aralık 2026)

- Ad: `Pass – TR – Kurulum – Aralık 2026`, durum etkin; 21 Aralık 2026 – 4 Ocak 2027
- Uygulama: Codeyzer Pass Şifre Yöneticisi (Android), dönüşüm: Google Play'de uygulama indirme
- Konum: Türkiye (Varlık: orada bulunan ya da düzenli giden); dil: Türkçe
- Bütçe: **250 ₺/gün** (iki haftada en çok 3.500 ₺); teklif: yükleme hacmi, tüm kullanıcılar, hedef maliyet yok
  (kurulumda Google'ın gösterdiği tipik maliyet 4,52 ₺, başka uygulamaların ortalaması)
- Görüntüleme dönüşümü kapalı (yalnız tıklayıp kuran sayılır; Shorts'tan ve aramadan gelen kurulum reklama yazılmasın)
- Derin bağlantı ve feed yok
- Kitle sinyali, özel segment "Parola yöneticisi arayanlar": arama terimleri parola yöneticisi, password manager, şifre
  kaydetme uygulaması, authenticator uygulaması, şifreleri güvenli saklama, iki adımlı doğrulama uygulaması, şifre saklama
  uygulaması, google authenticator yedekleme, şifre yöneticisi; benzer uygulama kullananlar (yalnız Google'a ipucu, reklamda
  görünmez). Demografi: tümü; daraltma yok.
- Otomatik uygulanan öneriler: kampanyada henüz öneri yoktu; 24–25 Aralık'ta yeniden bakılacak
- İlk değerlendirme: 24–25 Aralık 2026 (gösterim, tıklama, kurulum, kurulum başına maliyet; Play'de dönüşüm ve kaldırma)

## Kampanya ayarları

- Tür: **Uygulama kampanyası** (App promotion › App installs), platform Android, uygulama `com.codeyzer.pass`
- Hedef: **kurulum** (Android installs). Uygulama içi işlem hedeflenmez: ölçmek uygulamaya analitik kütüphanesi eklemeyi
  ister, gizlilik politikası ve mağaza beyanları "uygulamada analitik yok" der (AGENTS.md › Gizlilik politikası).
- Kurulum ölçümü: Google Ads hesabı Play Console'a bağlanır (Ayarlar › Bağlı hesaplar), kurulum dönüşümü Play'den
  kendiliğinden gelir. Firebase ya da başka bir SDK eklenmez; uygulamada bir şey değişmez.
- Konum: **Türkiye** (yalnız orada bulunanlar, "ilgilenenler" değil); dil: Türkçe
- Bütçe: günlük, kullanıcının belirlediği (öneri 150–300 TL), **iki hafta**. Google kurulum hedefli kampanyada günlük
  bütçenin hedef kurulum maliyetinin yaklaşık 50 katı olmasını önerir; bütçe bunun altında kalırsa öğrenme yavaş sürer.
- Teklif: önce hedef maliyet vermeden (kurulum sayısını en üst düzeye çıkar); ilk haftanın kurulum başına maliyeti
  görülünce istenirse hedef kurulum maliyeti verilir.
- İlk 3–4 gün öğrenme aşaması: o günlerin rakamıyla karar verilmez, ayar sık değiştirilmez (her değişiklik öğrenmeyi
  baştan başlatır).
- Google yeni reklamverenden kimlik doğrulaması isteyebilir (birkaç gün sürebilir).

## Başlıklar (en çok 30 karakter, 5 tane)

```text
Ana parola yok, sunucu yok
Kasayı parmak izin açar
Parolaların kendi cihazında
Telefonla bilgisayar eşitlenir
Ana parolasız şifre yöneticisi
```

## Açıklamalar (en çok 90 karakter, 5 tane)

```text
Parolaların bizim sunucumuzda değil, yalnızca kendi telefonunda ve bilgisayarında durur.
Hesap açmazsın, ana parola ezberlemezsin: kasayı parmak izin ya da ekran kilidin açar.
Telefonun ve bilgisayarın aynı Wi-Fi ağında doğrudan, uçtan uca şifreli eşitlenir.
İki adımlı doğrulama kodların da parolalarının hemen yanında durur.
Uygulamada analitik yok, kaynak kodu açık: ne yaptığını herkes okuyabilir.
```

Sözlerin dayanağı: ana parola ve hesap yok, kilit biyometri ya da cihaz parolasıyla (AGENTS.md 1.2); kasa yalnız
cihazlarda, aynı ağda doğrudan eşitleme, mektuplar alıcının anahtarına mühürlü (1.1, 1.3); doğrulama kodları kayıtta
(3.10); analitik yok, kaynak kodu açık (15). "Bizim sunucumuzda değil" denir, "bulut yok" denmez: evden uzaktayken
kullanıcının kendi iCloud'u ya da Google Drive'ı kullanılabilir.

## Görseller (yazısız; Google görselde logo dışında yazı istemiyor)

Türkçe arayüzlü Mac ve telefon, video aracının cihaz çerçeveleriyle; çalışma klasöründe (git'e girmez), kullanıcı yükler:

- `calisma/google-ads/tr-yatay-1200x628.jpg` (1,91:1)
- `calisma/google-ads/tr-kare-1200x1200.jpg` (1:1)
- `calisma/google-ads/tr-dikey-1200x1500.jpg` (4:5)

Ekranlar mağaza görsellerinin Türkçe çekiminden (`calisma/gorseller/ekran/`, 1 Aralık 2026).

## Videolar (YouTube bağlantısıyla)

- **Türkçe reklam videosu** (`reklam-tr`, video-kisalar.mjs › ADS): dikey, Türkçe ekranlar, iri Türkçe yazı, yalnız müzik
  (Türkçe yapay ses yetersiz bulundu; İngilizce ses Türk izleyiciye uymaz). Üretim:
  `node scripts/gorsel/video.mjs cek ses ciz --video reklam-tr --cikti calisma/video-tr`. Kullanıcı YouTube'a liste dışı
  yükler, bağlantısı kampanyaya girer. Yüklendi: `dw7woZboASM` (https://www.youtube.com/shorts/dw7woZboASM), liste dışı,
  21 Aralık 2026; başlık "Codeyzer Pass: ana parola yok, sunucu yok", dil Türkçe, açıklamada Play ve site bağlantısı
  (kampanya adı `reklam-tr`). Codeyzer Pass oynatma listesine girmez (liste herkese açık).
- İngilizce Short'lar Türkiye kampanyasına konmaz.

## Ölçüm ve karar (iki haftanın sonunda)

| Ne | Nereden |
|---|---|
| Gösterim, tıklama, kurulum, kurulum başına maliyet | Google Ads |
| Mağaza sayfası ziyaretçisi ve kuruluma dönüşme oranı | Play Console › Kullanıcı edinme |
| Kaldırma ve bir hafta sonra etkin cihaz | Play Console › İstatistikler (`promo.py play-reports` bir hafta geriden okur) |
| Yorumlar ve destek e-postası | Play Console, support@codeyzer.com |

- Kurulum maliyeti makul ve kurulanların çoğu bir hafta sonra hâlâ kullanıyorsa: bütçe artırılır, ikinci adımda İngilizce
  reklam ve daha geniş ülke listesi denenir.
- Kurulum maliyeti yüksek ama mağaza sayfası iyi dönüşüyorsa: reklam metni ve görsel değiştirilir.
- Mağaza sayfası ziyaretçiyi kuruluma çevirmiyorsa: sorun reklamda değil Play sayfasında (ilk ekran görüntüsü, kısa
  açıklama, hiç değerlendirme olmaması); reklam durdurulur, sayfa düzeltilir.
- Kurulanlar hemen kaldırıyorsa: ilk açılış deneyimine bakılır (kurulum, kilit, boş kasa).

## Gizlilik

Uygulama yeni bir veri işlemez, yeni bir adrese bağlanmaz, yeni izin istemez: gizlilik politikası ve mağaza beyanları
değişmez. Reklamın ölçümü Google Ads ile Play arasındadır, uygulamadan geçmez.
