# Sunucusuz Senkronizasyon Mimarisi

Bu doküman, CodeyzerPass'in uzak sunucu olmadan cihazlar arası eşitleme yapan yeni mimarisini anlatır.
İşletim sisteminden bağımsız çekirdek `src/core/` altında, testleri `src/__tests__/core/` altındadır.
Platform entegrasyonu (iOS, Android, Electron, Chrome eklentisi) henüz yapılmadı; yapılacaklar 10. bölümdedir.

## 1. Temel Kararlar

| Konu | Karar |
|---|---|
| Sunucu | Yok. Ne uzak sunucu ne de evde 7/24 açık bir merkez. Apple cihazlarında mühürlü mektuplar ayrıca kullanıcının kendi iCloud alanından taşınabilir (bölüm 13.8); kasa orada durmaz. |
| Ana parola | Yok. Tüm anahtarlar otomatik üretilir; kilidi işletim sisteminin doğrulaması açar (Face ID, parmak izi, cihaz parolası). |
| Şifreleme | Her cihaz kendi kasasını kendi anahtarıyla şifreler. Ortak bir kasa anahtarı yok. |
| Aktarım | Veri, alıcı cihazın açık anahtarına mühürlenerek gönderilir; gönderen de doğrulanır. |
| Keşif | Aynı ağda mDNS/Bonjour, gizliliği koruyan etiketlerle. Evden uzakta: kullanıcının kendi bulutundaki posta kutusu (Apple cihazlarında iCloud, Android ve Windows'ta isteğe bağlı Google Drive; 13.8). |
| Eşleştirme | QR ile. Kullanıcı IP girmez. |
| Platformlar | Android ve iOS (Capacitor), masaüstü (Electron). Chrome eklentisi Electron uygulamasına native messaging ile bağlanır. |
| Veri kaybı | Hiçbir cihaza ulaşmamış bir değişiklik, cihaz kaybolursa onunla birlikte gider. Bu bilinçli olarak kabul edildi. |

## 2. Katmanlar

```
┌──────────────────── Platform katmanı (her platformda ayrı) ────────────────────┐
│ Anahtar saklama : iOS Keychain/Secure Enclave · Android Keystore · Electron     │
│                   safeStorage                                                   │
│ Ağ              : mDNS ilanı ve arama · TCP dinleyici · bulut posta kutusu     │
│ QR              : kamerayla okuma (telefon) / ekranda gösterme                  │
│ Depolar         : RecordStore ve RegistryStore uygulamaları                     │
│ Chrome eklentisi: native messaging köprüsü (Electron)                           │
└─────────────────────────────────────┬──────────────────────────────────────────┘
                                      │  sadece şifreli kayıt, mühürlü zarf ve
                                      │  imzalı işlem geçer
┌──────────────────── Çekirdek: src/core (WebCrypto, DOM yok) ──────────────────┐
│ DeviceIdentity · LocalCipher · envelope · HLC · merge · DeviceRegistry          │
│ SyncEngine · PeerDiscovery · PairingSession                                     │
└────────────────────────────────────────────────────────────────────────────────┘
```

Çekirdek sadece `crypto.subtle`, `TextEncoder`/`TextDecoder` ve `atob`/`btoa` kullanır. Testler DOM'suz `node`
ortamında koşar; aynı kod Capacitor WebView'da ve Electron'da değişmeden çalışır.

## 3. Çekirdek Modülleri

| Dosya | Sorumluluk |
|---|---|
| `encoding.ts` | base64url, UTF-8, deterministik JSON (`canonicalJson`) |
| `hlc.ts` | Hibrit mantıksal saat (`HybridLogicalClock`) |
| `crypto/primitives.ts` | AES-256-GCM, ECDH ve ECDSA (P-256), HKDF, HMAC, SHA-256 |
| `crypto/DeviceIdentity.ts` | Cihaz anahtar çiftleri, cihaz kimliği, imza |
| `crypto/LocalCipher.ts` | Cihaz içi kayıt şifrelemesi |
| `crypto/envelope.ts` | Alıcıya mühürlü, göndereni doğrulanan mesaj |
| `crypto/kem.ts`, `crypto/dsa.ts` | Kuantuma dayanıklı ML-KEM-1024 (karma mühür) ve ML-DSA-87 (karma imza): WebCrypto ya da platformun arka ucu (AGENTS.md 3.14) |
| `sync/merge.ts` | "Son yazan kazanır" birleştirmesi |
| `sync/DeviceRegistry.ts` | İmzalı güvenilir cihaz listesi |
| `sync/SyncEngine.ts` | Yerel işlemler ve eşitleme protokolü |
| `discovery.ts` | mDNS ilanı üretme ve tanıma (`PeerDiscovery`) |
| `pairing.ts` | QR eşleştirme (`PairingSession`; ters yön: `JoinerCode`) |
| `ports.ts`, `memoryStores.ts` | Platformun uygulayacağı depo arayüzleri ve bellek içi uygulamaları |
| `errors.ts`, `types.ts`, `index.ts` | Hata türleri, veri tipleri, dışa açılan API |

### Kullanım özeti

```ts
import { DeviceIdentity, LocalCipher, SyncEngine } from '@/core';

// İlk açılış: anahtarlar üretilir, platform katmanı ikisini de işletim sistemi deposunda saklar
const { identity, exported } = await DeviceIdentity.create('iPhone', 'ios');
const { cipher, rawKey } = await LocalCipher.create();

// Sonraki açılışlar: DeviceIdentity.restore(exported) ve LocalCipher.fromRawKey(rawKey)
const engine = await SyncEngine.open({ identity, cipher, records, registryStore });

await engine.save({ data: { kullaniciAdi, sifre }, metadata: { serviceName, url } }); // önce yerele yazar
const ilkMesaj = await engine.startSync(karsiCihazId);  // taşıma katmanı zarfı karşı cihaza iletir
const cevap = await engine.receive(gelenZarf);          // null dönerse oturum bitmiştir
```

## 4. Anahtarlar ve Şifreleme

### 4.1. Cihaz kimliği (`DeviceIdentity`)
- Her cihaz ilk açılışta iki P-256 anahtar çifti üretir: ECDH (anahtar anlaşması) ve ECDSA (imza).
- `deviceId` = SHA-256(ECDH açık anahtarı ‖ imza açık anahtarı) değerinin ilk 16 baytı (base64url, 22 karakter).
  Anahtarlar değişmeden kimlik değiştirilemez; açık bilgisi değiştirilmiş bir cihaz doğrulamadan geçemez.
- `create()` dışa aktarılmış hali bir kez döner. Platform katmanı bunu işletim sistemi deposuyla sarar.
  Bellekteki özel anahtarlar dışa aktarılamaz.
- Geri yüklemede özel ve açık anahtarların birbirine ait olduğu doğrulanır.
- base64url verisi sadece standart yazılışıyla kabul edilir. Normalde aynı anahtar, son karakterdeki kullanılmayan
  bitler yüzünden birden fazla metinle yazılabilir; bu yazılışlar reddedildiği için metin üzerinden yapılan kimlik
  karşılaştırmaları atlatılamaz.
- P-256 seçildi, çünkü WebCrypto, Android Keystore ve iOS Secure Enclave'in hepsi destekliyor.
- Çalışma ortamı destekliyorsa kimlik ayrıca ML-KEM-1024 (karma mühür) ve ML-DSA-87 (karma imza) anahtarları taşır
  (AGENTS.md 3.14). İkisi de cihaz kimliğine katılmaz, cihaz listesinde cihazın kendi duyurusuyla yayılır. ML-DSA tohumu
  saklanmaz, kasa anahtarından türer: kasa anahtarlarıyla aynı yerde ve korumadadır, ayrıca kaybolamaz.
- Cihazın açık bilgisi beş temel alandır (kimlik, ad, platform, ECDH ve ECDSA açık anahtarları); kuantuma dayanıklı
  anahtarlar algoritmanın adıyla `algKeys` listesinde (`[{ alg, key }]`), cihazın kendi duyurusunda ayrıca `priorOps`
  (algoritma başına, o algoritmanın imzası olmadan imzaladığı kendi işlemlerinin özetleri) durur. Listeler sıralı ve
  tekrarsızdır, bu sürümün bilmediği algoritmalar korunur: yeni bir algoritma tabloya satır eklenerek gelir
  (AGENTS.md 3.14 › "Algoritma çevikliği").

### 4.2. Yerel kasa şifrelemesi (`LocalCipher`)
- Cihaza özel, rastgele 256 bitlik bir AES-GCM anahtarı kullanılır. Platform katmanı ham anahtarı işletim sistemi deposunda saklar.
- Saklanan kayıt: `{ v, id, hlc, deleted, iv, ciphertext, summaryIv?, summary?, historyIv?, history?, n? }`.
  - `id`, `hlc` ve `deleted` eşitleme özeti için açıkta durur.
  - Bu alanlar AAD ile şifreli içeriğe bağlıdır (`["codeyzer-local-v1", id, hlc, deleted]`); biri değiştirilirse çözme başarısız olur.
  - `ciphertext` tam içeriktir (önceki sürüm, iPhone ve Android okumaya devam eder).
  - `summary` kaydın liste bilgisidir (özet, gizli alan taşımaz; KASA_VE_ANAHTARLAR.md 3.6), aynı anahtarla ayrı şifreli: AAD `["codeyzer-local-summary-v1", id, hlc, deleted, iv]` (`iv` tam içeriğinki). Başka kayda, başka damgaya ya da başka şifreli içeriğe taşınan özet açılmaz. İsteğe bağlıdır: önceki sürüm yazmaz, okuyan yoksa tam içerikten çıkarır; silme işaretinde yoktur. Özette parolanın yerel izi de durur (`iz`; aynı parolalı kayıtları parolaları çözmeden bulmak için, KASA_VE_ANAHTARLAR.md 3.6 › "Tekrar eden parolalar"): HMAC-SHA256, anahtarı kasa anahtarından HKDF'yle ayrı bağlamda (`["codeyzer-local-fingerprint-v1", "parola"]`) türer (`LocalFingerprint`); özetle şifreli durur, eşitlenmez, her cihaz kendininkini hesaplar. Özet kuralı eşzamansız olabilir (`RecordSummarizer.summarize`: iz WebCrypto'yla hesaplanır).
  - `history` halin geçmişidir (5.1 › Aynı anda düzenleme; damgaların JSON dizisi), aynı anahtarla ayrı şifreli: AAD `["codeyzer-local-history-v1", id, hlc, deleted, iv]`. Başka kayda, başka damgaya ya da başka şifreli içeriğe taşınan geçmiş açılmaz; açılmayan geçmiş yok sayılır (hal geçmişsiz sayılır, çakışma bildirilmez). İsteğe bağlıdır: önceki sürüm yazmaz ve sakladığı kayıtta düşürür, iPhone ve Android okumaz; tam içerik ve özet değişmedi. Silme işaretinde de vardır. Özet sonradan yazılınca (geri doldurma) geçmiş korunur.
  - `n` kaydın bu cihazdaki geliş sırasıdır (25 Aralık 2026; POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor): açıkta ve şifreli içeriğe bağlı değil (yalnız gösterimi etkiler, değiştirilirse en çok bir kayıt "Ulaştığı bilinmiyor" ya da yanlışlıkla eşte görünür; mektup attırmaz, mektuba girmez). İsteğe bağlıdır: önceki sürüm yazmaz, kaydı yeniden yazınca düşürür; iPhone ve Android okumaz.
  - Ortak örnekler: `test-verileri/yerel-kasa/` (üreteci node:crypto; TypeScript, Swift ve Kotlin testleri okur; geçmişli örnek dahil).
- Silme işaretleri de şifrelenir ve doğrulanır.
- Açılışta (`SyncEngine.open`) tam içerik okunmadan doğrulanır (çözülen baytlar sıfırlanır), yalnız özetler çözülür; özeti olmayan ya da eski kuralla (özetin sürümü `v`; güç kuralı ya da alanlar değişince artar) yazılmış kaydın özeti bir kez aynı damgayla yazılır (geri doldurma; mektup ve olay yok). Tam içerik kullanılacağı an yalnız o kayıt için çözülür (`get`, `update`). Özet mektup ve eşitleme biçimini değiştirmedi: kayıtlar mesajlarda tam içerikleriyle gider (S7'den beri yanlarında isteğe bağlı geçmişleriyle, 5.1).

### 4.3. Zarf (`envelope`)
Noise protokolünün "X" tek yönlü desenine benzer:

1. Gönderen tek kullanımlık bir geçici anahtar (`e`) üretir: `es = ECDH(e, alıcı)`.
2. `sid` = AES-GCM(HKDF(es), gönderenin açık bilgisi). Mesajı kimin gönderdiği şifreli taşınır.
3. `ss = ECDH(gönderen, alıcı)`.
   - `ct` = AES-GCM(HKDF(es ‖ ss, bağlam), mesaj).
   - AAD olarak `epk` (geçici açık anahtar) ve `sid` kullanılır.
4. Alıcı önce `sid`'i açar ve göndereni kendi güvenilir listesinde arar; anahtarlar birebir eşleşmelidir.
   Gönderen güvenilirse `ct`'yi açar.

Karma mühür (AGENTS.md 3.14): alıcı ML-KEM-1024 açık anahtarını imzalı cihaz listesinde duyurduysa ve gönderenin
çalışma ortamı ML-KEM'i destekliyorsa gönderen ayrıca `kss, şifreli metin = ML-KEM.Encaps(alıcı)` yapar ve şifreli
metni zarfın `kem` listesine algoritmanın adıyla yazar (`[{ alg, ct }]`; iki tarafın ortak KEM algoritmalarından en
yüksek sıralısı). `kss` hem `sid`'in hem `ct`'nin anahtarına katılır (HKDF(es ‖ kss), HKDF(es ‖ ss ‖ kss)); şifreli
metin ile alıcının ML-KEM açık anahtarı bağlamaya algoritmanın adıyla ve SHA-256 özetleriyle girer. Bugün kopyalanan mektup, ECDH ileride kuantum bilgisayarla kırılsa da ML-KEM kırılmadıkça
açılmaz. Biri desteklemiyorsa bugünkü mühür kullanılır; her cihaz ikisini de açar.

Karma imza (AGENTS.md 3.14): göndereni ML-DSA-87 anahtarı olan zarf ayrıca onun imzasını taşır (`sg` listesi,
`[{ alg, sig }]`; gönderen sahip olduğu her imza algoritmasıyla imzalar). İmzalanan metin algoritmanın adını,
zarfın açık parçalarını (`epk`, KEM şifreli metninin özeti), iki cihazın kimliğini, alıcının anahtarlarını ve içeriğin SHA-256'sını bağlar;
imza içeriğin anahtarıyla şifrelidir (açık imza göndereni ele verirdi). Göndericinin ML-DSA anahtarını bilen ve ML-DSA'yı
doğrulayabilen alıcı imzası olmayan, bozuk ya da başka anahtarla atılmış zarfı reddeder: `ss` kuantum bilgisayarla
taklit edilse de imza edilemez, imzayı silmek klasik doğrulamaya düşürmez. Anahtarı bilmeyen ya da doğrulayamayan alıcı
(desteklemeyen cihaz) `ss`'e güvenir. Alıcı bilmediği algoritmanın imzasını yok sayar; bilmediği KEM'le mühürlü zarfı
açamaz. Baytları ve listelerin biçim kuralları: AGENTS.md 3.14 › "Algoritma çevikliği" › Zarf.

Sonuçlar:
- Zarf sadece `{ v, epk, sid, ct }` içerir (karma mühürde ayrıca `kem`, kuantuma dayanıklı imza anahtarı olan gönderende `sg`). Üzerinde cihaz kimliği, adı veya anahtarı yoktur ve her mesajda değişir.
- Zarfı sadece alıcı açabilir. Başka bir cihaz, gönderen adına geçerli zarf üretemez.
- Bir zarfın parçaları başka bir zarfa taşınamaz.
- Sınır: alıcının özel anahtarı ele geçirilirse eski mesajlar açılabilir, yani tam ileri gizlilik yoktur (bkz. 12).

## 5. Eşitleme

### 5.1. Veri modeli
- Kayıt yapısı: `{ id, hlc, deleted, payload, history? }`. `hlc` son değişikliğin damgasıdır ve değişikliği yapan cihazın kimliğini içerir; `history` halin geçmişidir (aşağıda Aynı anda düzenleme).
- **Birleştirme kuralı:** her kayıt için son yazan kazanır (HLC sırası).
  - Mesajlar hangi sırayla ve kaç kez gelirse gelsin sonuç aynıdır.
  - Bu özellik tohumlu rastgele testle doğrulanıyor.
- **Silme:** kayıt silinmez, silme işareti konur; böylece silinen kayıt başka bir cihazdan geri gelmez.
  Silmeden sonra yapılan bir düzenleme ise kaydı geri getirir.
- **HLC:**
  - Cihaz saati geri gitse bile damgalar artmaya devam eder (bir günden az geri gittiyse; aşağıya bakın).
  - Yeniden açılışta kasadaki damgalardan devam edilir: bu cihazınkiler de başka cihazlarınki gibi yalnız kayma sınırı (24 saat) içindeyse saate işlenir.
  - Başka cihazdan gelen, 24 saatten fazla ileri tarihli kayıt veya cihaz listesi işlemi kabul edilmez ve saklanmaz; saatler uyuşunca yeniden gelir (giden kutusundaki mektup yeniden bırakılır, tur yeniden verir). Bu cihazın kendi işlemi her zaman saklanır.
  - Sayaç dolarsa hata verilmez, bir sonraki milisaniyeye geçilir.
  - **Saati kayan cihaz** (inceleme bulgusu S4, 10 Aralık 2026). Saat kayma sınırından daha ileride kaldıysa fiziksel saatten yeniden başlar (`HybridLogicalClock.now`). Bu iki durumda olur: cihazın saati ileriyken yazdığı kendi damgaları, ya da saat çalışırken bir günden fazla geri alındı. Önceden saat bu damgalardan devam ediyordu: tarihi oyun için iki gün ileri alınan telefonun, saati düzeltildikten sonraki her değişikliği de iki gün ileri damga taşıyor, eşler hepsini iki gün sessizce reddediyordu.
    - Son yazan kazanır kuralı için kayıt başına sıra yeter. Kaydın yeni damgası, o kaydın bu cihazdaki damgasını geçer (`nowAfter`; düzenleme, silme, okunamayan kaydın silinmesi). Saat o damgaya çekilmez.
    - Böylece saati geride kalan cihazın düzenlemesi eşlerde kaybolmaz; önceden, kaydın eşteki damgasından küçük kalıp sessizce düşüyordu.
    - Cihaz listesinde de iki sıra korunur. Cihazın duyurusu (ad, anahtarlar) kendi önceki duyurusunu geçer. Çıkarma, çıkarılan cihazın bilinen işlemlerini geçer: geriye dönük olmaz, o cihazın eklediği cihazlar listede kalır.
    - Bir günden çok geri giden saatle yazılan yeni kayıt fiziksel saati izler (eski tarihli damga): son yazan kazanır kuralını bozmaz.
    - **Kalan:** saati ileriyken yazılan kayıt eşlerde ancak damgası kayma sınırına girince alınır. Alınınca, arada başka cihazda o kayda yapılmış (ileri tarihli hali görülmeden) düzenlemeyi ezer; ezilen düzenleme onu yapan cihazda saklanır ve bildirilir (aşağıda Aynı anda düzenleme, S7).
    - **Gösterge:** eşin, saat farkı yüzünden alınamayan girdileri sayılır (`clockRejectionsFrom`). Sayım girdinin damgasını atan cihaza göredir (aktaran başka olsa da) ve o cihazın girdilerini taşıyan son mesaja göredir. Cihazlar ekranı bu sayıdan ya da ölçülen saat farkından (bir günü aşan) bir not çıkarır: hangi yönün beklediğini ve iki cihazda da tarihin ve saatin otomatik ayarlandığının denetlenmesini söyler (`src/ui/clockNotice.ts`). Saatler ölçülüp uyuşuyorsa not çıkmaz: eski ileri tarihli değişikliklerin beklemesi için yapılacak bir şey yoktur.
- **Aynı anda düzenleme** (inceleme bulgusu S7, 10 Aralık 2026; kullanıcının kararı: kaybeden hal saklanır, bir kez bildirilir). Birleştirme kuralı değişmedi: son yazan kazanır. Kazanan hal kaybeden değişikliği görmeden yapıldıysa, kaybeden değişikliği yapan cihaz onu saklar ve kullanıcıya gösterir (KASA_VE_ANAHTARLAR.md 3.6 › Aynı anda düzenleme). Önceden kaybeden değişiklik iz bırakmadan gidiyordu.
  - **Geçmiş** (`history`, isteğe bağlı; `src/core/sync/history.ts`): her hal, üstüne kurulduğu değişiklikleri taşır: değişiklik yapan her cihazın en son değişikliğinin damgası, halin kendi damgası dahil (damgalı sürüm vektörü; en yeniden eskiye, en çok 16 cihaz). Yerel yazma (kaydetme, silme) üstüne yazdığı halin geçmişini alır, kendi girdisini yeni damgayla değiştirir (`nextHistory`). Kayıtla eşitlenir (tur ve mektup), diskte ayrı şifreli durur (4.2).
  - **Tanıma:** gelen hal kazanınca, bu cihazdaki hal bu cihazın değişikliğiyse (damganın düğüm kimliği) ve gelen halin geçmişinde o değişiklik yoksa (o cihazın aynı ya da daha yeni damgası; `covers`), iki değişiklik birbirini görmeden yapılmıştır. Bu cihazdaki şifreli hal üstüne yazılmadan önce ayrı depoya konur (`ConflictStore`: ezilen hal, onu ezen damga, an; arada kapanan uygulama onu kaybettirmez), değişiklik olayı çakışan kayıtları taşır (`EngineChange.conflicts`). Silme işaretiyle ezilen düzenleme de saklanır; ezilen silme saklanmaz (geri getirilecek içerik yok).
  - **Bir kez:** yalnız ezilen değişikliği yapan cihaz saklar ve bildirir; aktaran cihaz bildirmez. Değişikliği yapan onu kesin bilir, diğerleri hiç görmemiş olabilir; üç cihazlı kasada aynı çakışma iki yerde çıkmaz.
  - **Neden tek önceki damga değil** (incelemenin önerisi `base` alanıydı): tur her kaydın yalnız son halini verir, aradaki haller görülmez. Araya üçüncü bir cihazın düzenlemesi girince tek önceki damga sıralı değişikliği çakışma sanardı; geçmiş, aradakileri görmeyen cihaza da kendi değişikliğinin içerildiğini söyler.
  - **Doğrulama** (`historyOf`; gelen ve diskten okunan): halin kendi damgası yoksa geçmiş geçersizdir (başka hale ait ya da bozuk), hal geçmişsiz sayılır. Halin damgasından yeni girdiler atılır: sonraki değişiklik geçmişte olamaz, ileri tarihli girdiyle çakışma gizlenemez. 256'dan uzun liste geçersizdir; cihaz başına en yenisi kalır.
  - **Önceki sürümle:** önceki sürüm geçmişi yazmaz, gelen kayıtta kabul eder ama saklarken düşürür (4.0.5'in `isVaultRecord`'u bilmediği alana bakmaz), göndermez. Geçmişi olmayan gelen hal "bilinmiyor" sayılır, çakışma bildirilmez (önceki davranış). Geçmişi olmayan halin üstüne yazan cihaz onu yalnız kendi damgasıyla sayar (`baseHistory`): yerinde yükseltilen cihazlar önceki sürümün yazdığı kayıtta da gerçek çakışmayı tanır, sırayla düzenlemeyi çakışma saymaz. İki sürüm yan yana gerçek uygulamalarla denendi (10 Aralık 2026, TEST_STRATEJISI.md 9.6 › İki sürüm kipi): karışık dönemde iki yön de görüldü (geçmişli hal 4.0.5'e, geçmişsiz hal yeni sürüme kazandı), kimse bildirmedi; hepsi yükselince kazanmayan düzenleyenler birer kez bildirdi.
  - **Kalan:**
    - Karışık dönemde önceki sürümden geçen hal geçmişini kaybeder: gerçek çakışma kaçabilir (önceki davranış: sessizce ezilir). Nadiren yanlış bildirim de çıkar: bu cihazın değişikliğinin üstüne önceki sürüm yazdıysa ve bu cihaz o hali görmeden onun üstüne kurulan yeni hali aldıysa, yeni halin geçmişinde bu cihazın değişikliği görünmez. Yanlış bildirim veri kaybettirmez: "Kasadakini koru" saklanan hali siler, içerik aynıysa bildirim hiç çıkmaz.
    - Ezilen değişikliği yapan cihaz kazanan hali almadan kaybolursa ya da kasası silinirse çakışmayı kimse bildirmez.
    - Saklanan hal yalnız o cihazdadır: eşitlenmez, başka cihazdan görülmez.
    - Kaydı 16'dan çok cihaz değiştirirse en eskisinin girdisi düşer: o cihaz kendi eski değişikliğini tutarken yeni hali alırsa yanlış bildirim görür.

### 5.2. Protokol

```
A (başlatan)                                         B (cevaplayan)
startSync(B) ── özet (oturum: a) ─────────────────►  receive: farkları hesaplar,
                                                              yeni oturum b açar
             ◄── delta (oturum: a, sonraki: b, istekler) ──
receive: a'yı tüketir, birleştirir
             ── delta (oturum: b, istenenler) ────►  receive: b'yi tüketir, birleştirir, null döner
```

- **Özet:** her kayıt için `[kayıtId, hlc]` ve cihaz listesindeki işlemlerin kimlikleri.
- **Delta:** karşı tarafta eksik ya da daha eski olan kayıtlar (zarfın içinde açık halleriyle ve isteğe bağlı geçmişleriyle, 5.1) ve eksik imzalı işlemler.
- **Oturum değerleri (tekrar koruması):**
  - Her oturum değeri rastgele 128 bittir, tek kullanımlıktır ve sadece açıldığı cihazla geçerlidir; 2 dakika içinde kullanılmazsa düşer.
  - Bu değerler bellekte tutulur. Yeniden başlatmadan sonra eski oturumlara ait mesajlar zaten tanınmaz.
  - Koruma cihaz saatine bağlı değildir: saatleri farklı cihazlar da eşitlenir.
  - Turu açan özet bir oturuma bağlı olamaz (inceleme bulgusu G6). Tekrarı gönderenin kendi saatiyle tanınır: o eşin en yeni özetinden 10 dakika önce gönderilmiş özet ve penceredeki bir özetin oturum değerini taşıyan özet reddedilir (eş başına en çok 256 hatırlanır). İki cihazın saati karşılaştırılmaz. Pencere bellektedir: yeniden başlatılan cihaz yakalanmış bir özeti bir kez daha cevaplayabilir; cevap gerçek eşe mühürlüdür, oturumu bilinmez.
  - Saati 10 dakikadan fazla geri alınan eşin başlattığı etkileşimli turlar reddedilir; mektuplar yine gider (posta alışverişi bu pencereden geçmez). Bu cihazın başlattığı tur iki yöne de veri taşır ve eşin bugünkü saatini oturuma bağlı cevaptan öğretir: ret orada biter.
- **Turlar:** fark mesaj başına kayıt sınırını (varsayılan 500) aşarsa `needsAnotherRound(B)` true olur ve başlatan yeni tur açar.
  - Kayıtlar eskiden yeniye sıralı gönderilir.
  - Tur bir şey taşımadıysa yenisi açılmaz (inceleme bulgusu S4): başlatan hiçbir şey almadı ve eşin istekleri bir önceki turdakiyle aynı (gönderdikleri alınmadı; örneğin saat farkı yüzünden). Önceden aynı fark her eşitlemede 50 kez gidip geliyordu.
  - Her iki taraf da kendi sınırına uyar: cevaplayan, bir turda sınırından fazla kayıt istemez; başlatan, sığmayanlar için yeni tur ister.
- **Saat farkı bildirimi:** her mesaj gönderenin saatini taşır; fark yalnız oturuma bağlı mesajdan ölçülür (özet yeniden gönderilebilir, G6). `clockOffsetWith(cihazId)` iki cihaz arasındaki farkı verir. Arayüz iki dakikayı aşan farkı gösterir ("Saati 7 dk ileri"), bir günü aşanı günle. Bu değer güvenlik kararlarında kullanılmaz.
  - Yerel ağdaki posta alışverişi de ölçer (inceleme bulgusu S15, 10 Aralık 2026). Posta cevabı cevaplayanın saatini taşır (`at`, isteğe bağlı, POSTA_VE_BULUT.md 3.8). Cevap isteğe bağlıdır, yeniden oynatılamaz. Ölçümü koordinatör tutar (`SyncCoordinator.clockOffsetWith`), kasa kilitliyken de.
  - Önceden fark yalnız etkileşimli turdan ölçülüyordu; E2'den beri tur seyrek olduğu için gösterge pratikte boştu.
  - Mektuptan ölçülmez: bulut yolunda mektubun yolda geçen süresi bilinmez.
- **Bozuk kayıt:**
  - Kayıtlar açılışta doğrulanır. Çözülemeyen kayıt listeden ve özetten çıkar (`unreadableRecordIds()`).
  - Özette görünmediği için karşı cihaz sağlam kopyasını gönderir ve kayıt kendiliğinden onarılır; kullanıcı isterse silebilir. Kasa ekranı böyle kayıt varken bir satırla söyler (`AppState.unreadable`, inceleme bulgusu S17, 10 Aralık 2026: tek cihazlı kasada kayıt listeden sessizce düşüyordu): kasada başka cihaz varsa kopyası olan kaydın eşitlenince onarılacağını, yoksa onarılamayacağını; "Sil" sorduktan sonra silme işareti yazar (`deleteUnreadable`), işaret diğer cihazlardaki kopyayı da siler.
  - Uygulama açıkken bozulan kayıt da aynı şekilde ele alınır.
- **Yerel yazmalar:** önce cihaza yazılır, ağ yokken de çalışır. Motor tüm işlemleri sıraya alır, böylece eşitleme sırasında yapılan yazmalar kaybolmaz.
  - Geçersiz kayıt kimliği (boş ya da 200 karakterden uzun) veya nesne olmayan içerik kaydedilemez.
- **Kapanış** (kasa kilitlendi; inceleme bulgusu S11, 10 Aralık 2026): `SyncEngine.close` sonraki işleri reddeder (`EngineClosedError`, "Kasa kilitli."), sürmekte olan iş biter; sıra boşalınca çözülür. Mektup mühürlemek kapanınca da sürer: diske yazılmış değişikliklerin mektupları kilitte tamamlanır. Koordinatör kilitte önce kasayı bırakır (gelen mektup gelen kutusuna, tur başlamaz), motorun kapanmasını bekler, sonra izlemeyi bırakır ve mühürlemeyi bekler: sürmekte olan işin getirdiği değişiklik de aktarılır. Sonraki açılış eski motorun kapanmasını bekler: yeni motor eskisinin son yazdığını görür. Tur her adımda motora gider; kapanan motorun adımı reddedilir, tur biter, eş ulaşılamaz sayılmaz. Önceden eski motor kilitten sonra 50 tura kadar kayıt çözüp diske yazabiliyordu; hemen açılan kasanın motoru bu kayıtları ne listesinde ne saatinde görüyordu.
- **Taşıma:** motor taşıma katmanından bağımsızdır; zarflar JSON olarak yerel ağdan ya da bulut posta kutusundan iletilebilir.
- **Ne zaman:** tur ancak posta alışverişinden (13.4) sonra iki cihazın kısa özeti hâlâ farklıysa ve iki kasa da açıksa
  açılır: kaybolan ya da taşan mektup, onarılacak kayıt. Değişiklikler mektupla gider; boşta tur yapılmaz.

### 5.3. Mesaj güvenliği

| Kontrol | Varsayılan | Amaç |
|---|---|---|
| Boyut sınırı (kimlik doğrulamadan önce) | 16 MB | Kaynak tüketmeye yönelik saldırı |
| Gönderen güvenilir listede mi | - | Yabancı ve çıkarılmış cihazlar |
| Tek kullanımlık oturum değeri | 2 dk zaman aşımı | Yakalanıp yeniden gönderilen veya geç ulaşan mesaj (yeniden başlatmadan sonra da) |
| Oturum, açıldığı cihaza bağlı | - | Güvenilir başka bir cihazın araya mesaj sokması |
| Kayıt sınırı | 500 kayıt/mesaj | Büyük kasada mesajın boyut sınırını aşması |
| Girdi doğrulaması | - | Mesaj çerçevesi bozuksa reddedilir; tek tek geçersiz kayıtlar atlanır, böylece tek bir bozuk kayıt eşitlemeyi durdurmaz |
| Saat kayması | 24 saat | Gelecek tarihli kaydın her çatışmayı kazanması; gelecek tarihli işlemin saati ileri atması |
| Kendisinin çıkarıldığını öğrenme | - | Çıkarılan cihaz, öğrendiği anda o turu keser |

## 6. Güvenilir Cihaz Listesi (`DeviceRegistry`)

- **İşlemler:** iki tür işlem var: `add` (eklenen cihazın açık bilgisiyle birlikte) ve `remove`.
  - Her işlem, işlemi yapan cihazın ECDSA imzasını taşır; ML-DSA-87 anahtarı olan cihazınki aynı gövdenin ML-DSA imzasını
    da (`algSignatures`: algoritma başına bir öğe, `[{ alg, sig }]`; işlem kimliğine ve ECDSA'nın gövdesine girmez,
    algoritmayı bilmeyen sürüm işlemi klasik imzasıyla doğrular, imzayı saklayıp aktarır; AGENTS.md 3.14 › "Algoritma
    çevikliği" › İşlem imzaları).
  - `opId` imzalanan gövdenin özetidir; işlemin herhangi bir alanı değiştirilirse doğrulamadan geçemez.
- **ML-DSA kuralları** (AGENTS.md 3.14; yalnız ML-DSA'yı doğrulayabilen cihazda; cihazın doğrulayabildiği her imza
  algoritmasına ayrı ayrı uygulanır, bilmediği algoritma hiçbir şey istemez): bir cihazın anahtarı ilk kaynağından
  sabitlenir. Kaynaklar: bu cihazın kendi eşleşme işlemi (eşleşmede doğrulanan anahtarlar; her zaman önce), ya da kabul
  sırasıyla hangisi önce geldiyse, bir **kefilin** eşleşme işlemi ya da cihazın kendi imzaladığı ve anahtarla da imzalı
  (kanıtlı) duyurusu. Kefil listede, anahtarı sabitlenmiş ve çıkarılmamış bir cihazdır; işlem onun anahtarıyla imzalı
  olmalı (kefilin anahtarı sonra sabitlenirse kefalet o an sayılır; kefil çıkarılınca kefaleti sayılmaz, sabitleme kalan
  kaynaklardan yeniden hesaplanır). Ondan sonra o cihazın her işlemi o anahtarla da imzalı olmalı, ya da duyurusunun
  önceki işlem listesinde (`priorOps`'ta o algoritmanın listesi: ML-DSA'dan önce imzaladıkları) olmalı; anahtarı kaldıran duyuru, imzası silinmiş
  ya da başka anahtarla imzalı işlem, kanıtsız duyuru geçersizdir. Anahtar gelince geçersiz kalan işlem atılır ve depodan
  silinir (geçiş anında klasik anahtarla uydurulmuş işlem). Cihaz başkasından gelen, kendi adına olup elinde olmayan
  işlemi almaz.
  - **Sonraki kaynak sabitlemeyi değiştirmez** (inceleme, Kasım 2026): başka anahtar bildiren kefalet ya da kanıtlı duyuru
    çelişki olarak kaydedilir (`keyConflicts`; Cihazlar ekranında "Bu cihaz için başka bir anahtar bildirildi" ve bildiren
    cihazlar). Çelişen kanıtlı duyuru depoda kalır ama sayılmaz: kefil çıkarılınca cihazın kendi duyurusu anahtarı
    sabitleyebilsin. Önceden kefil önceliklidir ve sabitlemeler her birleştirmede kabul sırasından bağımsız baştan
    kuruluyordu: listede olmayan bir "kefil" ya da ele geçmiş eşleşmiş cihaz, kanıtlı duyuruyla sabitlenmiş anahtarı
    değiştirip cihazın gerçek işlemlerini sildirebiliyordu.
  - **Listede olmayanın işlemi etkisizdir:** saklanır ve aktarılır (işlem kümesi her cihazda aynı kalır, sırasız gelen
    mektup yeniden istenmez), ama sabitlemeye, çelişkiye ve geçerliliğe girmez; ML-DSA'sı doğrulanmaz. Cihaz üye olunca
    (geçerli bir ekleme gelince) işlemi o anda gelmiş sayılır (etkin sıra): önceden gelmiş sahte duyuru onu ekleyen
    kefaletten önce sayılmaz. Başkasından gelenlerin saklanan toplamı en çok 2 MiB'tır, fazlası alınmaz (inceleme bulgusu
    S24). Değerlendirmenin her geçişi işlem sayısıyla doğrusaldır (sıralama hariç); geçersiz çıkan işlem geçişi, değişen
    çıkarmalar turu yineler, saldırıda en kötü durumda karesel (S25). Önceden her sabitlemede bütün işlemler taranıyordu,
    üye olmayanın duyurularıyla açılış yavaşlatılabiliyordu.
  - **Boyut ve yakınsama** (inceleme bulguları S24, S25; 10 Aralık 2026): işlem bütünüyle en çok 256 KiB. İlk değerlendirme
    ve dört yinelemede yakınsamayan değerlendirmede (yalnız saldırıda: kefili çıkarılınca anahtarı değişen cihazın çıkarması kendini geçersiz
    kılar) çıkarmalar birleştirilerek sürer, bir turda çıkarılan cihaz çıkarılmış kalır; böyle bir sonuçta işlem silinmez
    (KARMA_MUHUR.md 3.14 › Yakınsamayan değerlendirme). Çıkarılan cihazın çıkarılma anından sonraki işlemleri sınırlanmaz:
    karşılıklı çıkarma ve anahtar sabitleme onlara bakar, damgasını geriye alan saldırgana karşı da işe yaramazdı.
  - **Aynı işlemin iki kopyası:** ML-DSA imzası işlem kimliğine girmez; saklananın bütün imzalarını taşıyıp en az bir
    fazlası olan kopya saklananın yerini alır (doğrulamayan aktarıcıda da): imzası silinmiş kopya önce gelse de işlem imzalı yayılır.
  - **Doğrulayıcının hatası** (iPhone'da köprünün reddi) geçersiz imza sayılmaz (`DsaUnavailableError`): birleştirme ve
    açılış iptal edilir, hiçbir şey silinmez; mektup gelen kutusunda, bulutta ya da eşte kalır.
- **Kurallar:**
  - Cihaz kendine her zaman güvenir. QR eşleşmesinde iki taraf birbirini imzalı olarak ekler.
  - Güven geçişlidir: güvenilen bir cihazın eklediği cihaza da güvenilir. Örneğin Android, iPhone ile hiç
    eşleşmese de Mac'in imzaladığı ekleme sayesinde ona güvenir. Eklemelerin hangi sırayla geldiği önemsizdir.
  - Çıkarma kalıcıdır ve çıkarma anından itibaren geçerlidir. Çıkarılan cihazın o andan sonraki işlemleri
    geçersiz sayılır, önceki işlemleri geçerli kalır.
  - Çıkarılan cihaz yeniden eklenemez; tekrar katılmak için yeni bir kimlikle eşleşmesi gerekir.
  - Önce çıkarılan bir cihaz, sonradan yaptığı bir çıkarma işlemiyle kimseyi çıkaramaz. Tek istisna onu çıkaran cihaz:
    karşılıklı çıkarmada ikisi de çıkar, damgalar ne olursa olsun (inceleme bulgusu S1, 10 Aralık 2026). Damga
    imzalayanın beyanı olduğundan istisna olmasa anahtarı elde kalan çıkarılmış cihaz, kendisini çıkaranı geriye
    tarihli bir işlemle "önce" çıkarıp listede kalırdı; hangi tarafın dürüst olduğu damgadan anlaşılamaz. Bedeli:
    saldırgan, kendisini çıkaran cihazı yanında düşürebilir (o cihaz yeniden eşleşir); listede kalamaz. Önceki sürüm
    eski kuralı uygular: saldırı altında iki sürümün listesi ayrışabilir, saldırı yokken ayrışmaz.
  - **Kendini çıkarma** (KASA_VE_ANAHTARLAR.md 3.16, 30 Kasım 2026): kasasını silen cihaz, yapan ve hedefi kendisi olan
    olağan çıkarma işlemini imzalar (`SyncEngine.sealLeave`); yeni kural ya da yeni alan yoktur. Çıkarılma anı işlemin
    kendi anıdır: o andaki ve sonraki işlemleri geçersiz, öncekiler geçerlidir; eklediği cihazlar listede kalır (G3'ün
    davranışı aynı). Başkası adına uydurulamaz: imza yapanın anahtarıyla doğrulanır, hedef değiştirilirse işlem kimliği
    tutmaz; anahtarı sabitlenmiş cihazın ayrılışı ML-DSA ile de imzalı olmalıdır (klasik anahtarı kırılmış cihaz adına
    "ayrıldı" uydurulamaz). Başkası onu daha önce çıkardıysa çıkarılma anı ilkidir. Kefilse kefaleti sayılmaz, eklediği
    cihazın anahtarı kendi duyurusundan sabitlenir. İşlem ayrılan cihazda uygulanmaz (uygulansaydı kendini çıkarılmış
    sayıp eşlere mühürleyemezdi); mektupta "yolda" listesi olmadığından alan her eş diğerlerine aktarır.
    Önceki sürüm: işlem bugünkü biçimdedir (v1, `remove`), önceki sürüm de onu olağan çıkarma olarak kabul edip aktarır;
    biçimin sürümü artmadı.
  - Bir cihazın listedeki adı ve türü kendi beyanıdır: imzaladığı en son geçerli eklemedeki kendi bilgisi (işlemin yapanı
    alanı; eşleşme ya da duyuru), kendi işlemi henüz gelmediyse onu ekleyen en son işlemdeki (inceleme bulgusu S9).
  - Aynı işlem kümesine sahip her cihaz aynı listeye ulaşır.
- **Bilinen sınır:** zaman damgaları, işlemi imzalayan cihazın kendi beyanıdır. Ele geçirilmiş ama henüz
  listeden çıkarılmamış bir cihaz geriye tarihli işlem imzalayabilir; imza anahtarı elde kaldıkça çıkarıldıktan sonra
  da, çıkarılma anından eski tarihli bir eklemeyi çıkarmayı henüz duymamış bir cihaza verebilir. Çıkarma geriye dönük
  olmadığından çıkarılan cihazın eklediği cihaz (saldırganın cihazı) listede kalır.
  - Önlem (inceleme bulgusu G3): arayüz bir cihazı çıkarırken bu cihazın listede yalnız onun üzerinden tanıdığı
    cihazları gösterir (`dependentsOf()`: o cihazın eklemeleri sayılmasa listeden düşecek olanlar; onun ekledikleri,
    onların ekledikleri; başka bir yoldan da eklenen sayılmaz) ve seçilenleri onunla birlikte, tek değişiklikle
    çıkarır (`SyncEngine.removeDevices`). Pencere yalnız çıkarma anında bilinen işlemleri görür.
  - Kesin çözüm bölüm 12'de.

## 7. Keşif (mDNS) Güvenliği (`PeerDiscovery`)

- **Servis türü:** `_codeyzer._tcp`.
- **Örnek adı:** her 10 dakikalık dönemde değişen, rastgele görünen bir değer. Uygulama cihaz adını yayınlamaz. SRV kaydının gösterdiği ağ adını (host adı) ise işletim sistemi verir: Mac'te çoğunlukla bilgisayarın adıdır ("Ali's MacBook" gibi), iPhone ve Android'de sistemin kendi adı. İşletim sistemi bu adı kendi Bonjour hizmetlerinde de zaten yayınlar. Değiştirmek Apple'da dns_sd ile kendi ad kaydını kurmayı, Android'de NSD'nin dışına çıkmayı isterdi; kazancı küçük olduğu için yapılmadı, metinler daraltıldı (kullanıcının kararı, 30 Kasım 2026).
- **TXT kaydı:** `v=1` ve `t0`, `t1`, ... alanlarında etiketler.
  - Her eşleşmiş çiftin ortak keşif anahtarı vardır: `K = HKDF(ECDH(A, B))`.
  - Her eş için etiket, `HMAC(K, dönem)` değerinin ilk 8 baytıdır.
- **Sahte etiketler:** etiket sayısı sahte etiketlerle 4'ün katına tamamlanır. Böylece eş sayısı dışarıdan anlaşılmaz. Sahte etiket `HMAC(örnek sırrı, [dönem, gerçek etiketler, sıra])` değerinin ilk 8 baytıdır, etiketler sıralanır (hepsi rastgele görünür, sıra bir şey söylemez).
- **Kararlı ilan:** aynı dönemde aynı eşlerle ilan hep aynıdır; yalnız dönem, eş listesi ya da eşleştirme daveti değişince değişir. Ağ katmanları aynı ilanı yeniden yayınlamaz: her eşitlemeden sonra değişen ilan Windows ve Linux'ta duyuru dizisi, Android'de NSD kaydının silinip yeniden yapılması demekti (eşler bunu kaybolup bulunma diye duyup yeni bir tur başlatıyordu). Eş listesi değişince sahte etiketlerin hepsi değişir: hangi etiketin gerçek olduğu anlaşılmaz. Eşleştirme davetinin TXT alanları da oturum boyunca aynıdır.
- **Tanıma:** saat kaymasına karşı bir önceki ve bir sonraki dönemin etiketleri de kabul edilir; daha eskileri kabul edilmez.
- **Keşfin rolü:** keşif sadece "bu adreste olabilir" ipucudur. Güvenlik zarf katmanındadır.
- **Düşen eşi yeniden deneme** (25 Aralık 2026; `src/app/peerRetry.ts`, `SyncCoordinator`): eşitlenemeyen eş "yakında"dan düşer, son adresi dönemiyle saklanır. İlan dönem boyunca değişmediği için ağ katmanı onu yeniden bildirmez (Android aynı adı yeniden "bulundu" demez); önceden yalnız eş bu cihaza ulaşınca (posta isteği) geri geliyordu. İki cihaz birbirini aynı anda düşürünce ikisi de bekliyordu: iki Android tablet yeni kurulumdan sonra, ikisi de öndeyken dakikalarca eşitlenmedi, ancak dönem değişince buldular. Şimdi düşen eş aynı dönemde son adresiyle yeniden denenir: 30 sn, 1, 2 dakika, sonra 5 dakikada bir (`RETRY_STEPS_MS`); ona bekleyen mektup varsa en çok dakikada bir; en çok 5 deneme (gerçekten giden eş durmadan trafik yapmasın). Sayaç eş yeniden duyulunca, bu cihaza ulaşınca, ulaşılınca, ilanını geri çekince ve dönem değişince sıfırlanır; önceki dönemin adresi denenmez (ilanın adı değişti). Kilit açılışı ve elle eşitleme bu dönemde düşen eşleri beklemeden dener; yerel değişiklikten sonraki eşitleme denemez (buluta bırakmayı geciktirmesin, sıradaki yoklamada denenir). Ulaşılan eş yine "Aynı ağda" sayılır. Kendini çıkarma da (`leave`) bu dönemde düşen eşe ayrılışı son adresiyle dener ve denenebildikçe onu ulaşılamaz saymaz. Elle eşitlemenin (`syncNow`, "Önce eşitle") "hiçbirine ulaşılamıyor" kararı eşitlemeden sonra verilir: yeniden denenip ulaşılan eş sayılır (önceden önce bakılıyordu, ulaşılsa da bildirim çıkıyordu). Dönem değişince önceki dönemde düşenler unutulur; yakında ve bu dönemde düşen eş yoksa yoklama giden kutusunu okumaz (önceden tek bir düşüşten sonra öndeki kilitli telefon yarım dakikada bir okuyordu). Deneme sürerken eşin kaydı değiştiyse (yeni ilanı duyuldu, ilanını geri çekti, listeden çıkarıldı) eski denemenin hatası eskidir: yeni kayıt silinmez, eski adres düşenlere girmez (çıkarılan eş yeniden denenmez), eşin yeni adresi hemen denenir. Kural yeni değil, zamanlamadır: protokol, ilan ve biçimler değişmedi. Android'in ağ katmanı da çözümlemeyi ve bağlantıyı yeniden dener (ANDROID_UYGULAMASI.md 14.2).
- **Adresi değişen eş** (canlı deneme, 27 Aralık 2026; `SyncCoordinator.staleAddress`): iPhone'un Wi-Fi'ı kapalıyken Mac'teki uygulama kaldırılıp yeniden kuruldu. Yeni süreç yeni portta dinler, yeni örnek adıyla ilan verir; iPhone eski ilanın kalkmasını da yenisini de duymadı (Wi-Fi kapanıp açılırken taraması ilan değişikliğini kaçırdı ya da Mac'i düşenlerde eski adresiyle tutuyordu). Wi-Fi açılınca iPhone ile Windows "Eşitlendi" oldu (Windows'un adresi değişmemişti), iPhone ile Mac dakikalarca olmadı; yine de değişiklik Mac'ten iPhone'a yerel ağdan gidiyordu, Mac'in penceresine tıklanınca (öne gelince yokladı) ikisi de hemen "Eşitlendi" oldu. Sebep: eşin tek adresi vardır ve onu yalnız ağ katmanının "bulundu"su yeniler. Önde olan iPhone'un eski adrese giden yoklamaları sessizce düşüyordu (yoklama yakınlığa dokunmaz); Mac'in istekleri eski kaydı taze tutuyordu (`markSeen` görülme anını yeniler, düşenlerden geri getirirken de son adresi koyar), güvenlik yoklaması da Mac'in konuşması yüzünden hiç gelmiyordu. Kendiliğinden düzelen bir şey yoktu; iPhone'un "bağlı"sı yalnız Mac ona ulaşınca bir dakikalığına geliyordu. Şimdi eşin adresi cevap vermeyince (yoklama) ya da bu cihazın düşürdüğü eş kendisi ulaşınca tarama yeniden kurulur (uyanıştaki gibi, `rescan`): ağ katmanı gördüğü ilanları yeniden bildirir, eşin yeni adresi `onFound`'la eskisinin yerine geçer, sonraki yoklama yeni adrese gider. Yeni kurulan tarayıcı takılan tarayıcının kaçırdığını da bildirir (Apple'da yeni `NWBrowser`, Android'de yeni NSD taraması, Windows ve Linux'ta önbellekten ve yeni sorguyla). Aynı adres için bir kez, eşe yeniden ulaşılana dek: gerçekten susan eş (uyuyan tablet) taramayı durmadan yenilemez. Yenilenen tarama önbellekteki ilanları da yeniden bildirir: düşen eşin bilinen ilanı (adres ve ilan metni aynı) yeniden bildirilince yok sayılır, yeniden deneme aralığı sıfırlanmaz, hemen denenmez (27 Aralık 2026 incelemesi: uyuyan tabletin önbellekte kalan ilanı, başka bir eşin her cevapsız yoklamasında tableti yakına geri getirip aralığını sıfırlıyor, boşuna deneniyor, kartı değiştiriyordu); yalnız değişen ilan ya da ilk kez duyulan eş sayılır. Bu yüzden ilanı tanınırken (keşif anahtarlarıyla çözülürken) kaybolan eş geç biten tanımayla yakına konmaz (`identifying`): konsaydı ilk denemede aynı adresle düşenlere girer, döndüğünde aynı ilanı yok sayılırdı (yük altında `VaultApp.seen.test.ts`'te görüldü; `connected.test.ts` › tanınırken kaybolursa). Uyanışta (`wake`) düşen eşlerin aralıkları sıfırlanır, eşler son adresleriyle hemen denenir: uyku öncesinin aralığı anlamsızdır, aynı ilan onları artık geri getirmez; keşif dönemi değiştiyse ilan metni de değişmiştir, yeni ilan sayılır (`recordConflicts.test.ts` aynı dönemde uyanır). Bütün platformlarda aynı (ortak `SyncCoordinator`); protokol, ilan ve biçimler değişmedi. Test: `connected.test.ts` › eskiyen adres (sahte ağda `NetworkHub.stall` takılan tarama, `restart` yeni adreste yeniden başlayan eş; önbellekte kalan ilanıyla uyuyan tablet).

| Saldırı | Sonuç |
|---|---|
| Pasif dinleme (ör. kafe Wi-Fi'ı) | Cihaz kimliği, adı ve eş sayısı görünmez. İlanın adı dönemden döneme değişir ama ilanlar birbirine bağlanabilir (inceleme bulgusu S27, 10 Aralık 2026; önceden "bağlanamaz" yazıyordu): dinleme portu değişmez (masaüstünde süreç boyunca, Apple'da dinleyici yeniden kurulana kadar, Android'de arka plana geçene kadar), IP adresi ve SRV kaydındaki makine adı da aynı kalır; Node eski adın vedasının hemen ardından yenisini aynı adresten duyurur. Değişen ad aynı ağdaki birinden cihazı gizlemez, yalnız ilanın içinde kimlik olmamasını sağlar; güvenlik sayfası da böyle söyler. Görünenler: ağda bir CodeyzerPass cihazı olduğu (servis türünden) ve aynı dönemde aynı etiketi ilan eden cihazların eşleşmiş olduğu (bir çiftin etiketi iki yönde aynıdır; ikinci inceleme). Etiketin ilan eden cihaza bağlanması bekleyen işlerde (bölüm 13). |
| Sahte ilan ya da yakalanan etiketin tekrar yayınlanması | Bağlantı saldırgana gider, ama saldırgan zarfı açamaz ve geçerli cevap üretemez. Sonuç sadece boşa giden bir deneme olur. |
| Port taraması | Dinleyici sadece doğrulanan zarfları işler; boyut sınırı ve gönderen kontrolü kimlik doğrulamadan önce uygulanır. |
| Yakalanan mesajın tekrar gönderilmesi | Tek kullanımlık oturum değeriyle reddedilir. Özet mesajı tekrar gönderilirse cevap üretilir ama o cevabı başlatan cihaz kabul etmez. |

Platform katmanının ek sorumlulukları:
- Dinleyiciyi sadece uygulama açıkken açmak.
- IP başına hız sınırı koymak.

## 8. QR Eşleştirme (`PairingSession`)

Örnek akış (Mac QR gösterir, iPhone okur):

1. Mac `PairingSession.create()` çağırır. QR'da Mac'in açık bilgisi, tek kullanımlık 256 bitlik bir sır ve son geçerlilik zamanı (varsayılan 5 dk) bulunur.
2. Mac, mDNS ilanına `p` etiketini ekler (`advertisementTxt()`). Bu etiket QR'daki sırdan türetilir.
3. iPhone QR'ı okur (`parseInvitation`) ve Mac'in açık anahtarına güvenir (`pairWith`).
   Ardından mDNS'te `p` etiketine bakarak Mac'i IP girmeden bulur (`matchesPairingAdvertisement`).
   QR kuantuma dayanıklı anahtarların özetini taşıyorsa iPhone önce selam verir, Mac'in anahtarlarını cevaptan alıp
   özetle doğrular, Mac'e ancak sonra güvenir (8.2).
4. iPhone bir eşleştirme isteği oluşturur (`createPairingRequest`). İstek Mac'in anahtarına mühürlenir ve QR sırrını bildiğini kanıtlayan bir HMAC içerir.
5. Mac isteği doğrular (`acceptRequest`). Sonra:
   - İki ekranda aynı 6 haneli güvenlik kodu (`safetyCode`) gösterilir.
   - Kullanıcı onaylarsa Mac de iPhone'u ekler (`pairWith`).
6. Normal eşitleme başlar.

QR'ın içeriği (`qrPayload`) sadece rakamdır: QR rakamları en sıkı kipte yazar (3 rakam 10 bit), kod seyrek olur ve odağı zayıf kameralar (tabletler) de uzaktan okur. Davetiye ikili yazılıp tek bir büyük sayıya çevrilir; baytlar: biçim (2), ECDH anahtarı (33, sıkıştırılmış nokta), imza anahtarı (33), sır (32), son geçerlilik (saniye, 4), platform (1; üst biti 0x80: anahtar özeti var), kuantuma dayanıklı anahtarların özeti (32, yalnız bit varsa; 8.2), ad (UTF-8, kalanı). Cihaz kimliği anahtarlardan türediği için taşınmaz; sıkıştırılmış nokta okunurken eğri denkleminden açılır (`crypto/p256Point.ts`, WebCrypto sıkıştırılmış noktayı her tarayıcıda almaz). Tipik bir adla 300 rakam kadardır: hata düzeltmesi M ile 45–49 modül (önceki `codeyzer-pair:` + JSON biçiminde 81–89); anahtar özetiyle ~77 rakam fazla, 49–53 modül (8.2). Geliştirmedeki ilk biçimi (önek ve JSON) yayımlanmış hiçbir sürüm üretmedi, okunmaz (inceleme bulgusu S30, 10 Aralık 2026; anahtar özetini de taşımıyordu); araya giren boşluklar atılır.

Güvenlik özellikleri:
- **Güvenin kaynağı QR'dır.** Ağdaki bir saldırgan sırrı bilmediği için kanıt üretemez.
- **Oturum kısa ömürlü ve tek kullanımlıktır.** Başarısız denemeler oturumu tüketmez; sır tahmin edilemeyecek kadar uzundur.
  İstekler sırayla işlenir, bu yüzden aynı anda gelen iki geçerli istekten sadece ilki kabul edilir.
- **Güvenlik kodu,** QR'ı başkası da görmüşse onun cihazının sessizce eklenmesini engeller.

### 8.1. Ters yön: yeni cihaz QR gösterir (`JoinerCode`)

Yeni bilgisayar QR'ı kendisi gösterir, kasası açık telefon okur (WhatsApp Web ve Signal Desktop'taki gibi). Bilgisayar QR okumaz: kamerası kullanılmaz (kullanıcının kararı, 30 Kasım 2026; MASAUSTU_UYGULAMASI.md 7.3). Masaüstünde (ve kamerası olmayan cihazda) katılma ekranı bu yolu kullanır, telefonda bugünkü yön. Bilgisayarın Cihaz ekle ekranı yeni bilgisayarın kodunu telefonla okutmayı söyler: iki bilgisayar telefonsuz eşleşemez, araya kasası açık bir telefon girer (bilerek seçildi). Kod kopyalanıp yapıştırılmaz: elle taşınamayacak kadar uzundur, panolar da cihazlar arasında (Windows'a) geçmez.

1. Windows `JoinerCode.create()` çağırır. QR biçim 3'tür, içeriği bugünkünün aynısı: Windows'un açık bilgisi, tek kullanımlık sır, son geçerlilik; destekliyorsa kuantuma dayanıklı anahtarlarının özeti (8.2: Windows'un anahtarları selamda ve istekte gelir, iPhone onları özetle doğrular; iPhone'unkiler selamın cevabında, sırla kanıtlı). Windows dinleme açmaz, sadece tarar.
2. iPhone Cihazlar › Yeni cihaz ekle (açılırken kimlik yeniden sorulur, inceleme bulgusu H1) › "Yeni bilgisayarın ekranındaki kodu okut" ile QR'ı okur (`parseJoinerCode`; iki yönün kodu karışırsa ne yapılacağı söylenir) ve Windows'un anahtarına güvenir. `PairingSession.forJoiner` oturumu QR'ın sırrını ve süresini kullanır. iPhone'da güvenlik kodu henüz yoktur, ekran Windows'un bu cihazı bulmasını beklediğini söyler (5. adım).
3. iPhone mDNS ilanına `p` etiketini ve kendi açık bilgisini ekler: bilgi QR'daki sırdan türeyen anahtarla şifrelidir (HKDF + AES-256-GCM, TXT parçaları `o0`, `o1`, ...; bir TXT dizesi en çok 255 bayt). İlan cihazın kimliğini, adını ve anahtarını açık taşımaz.
4. Windows ilanı etiketten bulur, bilgiyi çözer (`readAdvertisement`) ve taramayı bırakır: ilk uyan teklif seçilir. Teklifi seçtikten sonra 16 baytlık rastgele bir sayı (nonce) üretir ve teklif sahibine selam verir (`createPairingHello`, ileti türü `pair-hello`): selam teklif sahibine mühürlüdür, sayıyı ve QR'ın sırrını bildiğini kanıtlayan HMAC'i taşır (isteğinkinden ayrı bağlam). iPhone selamı yalnız QR'daki cihazdan kabul eder (zarfın göndereni ve HMAC), sayıyı saklar ve kendi mühürlü kısa cevabını verir (`pair-hello-reply`, aynı sayıyla). Windows cevabı teklif sahibinin anahtarıyla doğrular (`openPairingHelloReply`); cevap gelmezse ya da doğrulanmazsa kod göstermez, hata verir. Aynı sayıyla tekrar gelen selam yine cevaplanır (cevap kaybolmuş olabilir); başka sayıyla ikinci selam reddedilir, gösterilen kod değişmez.
5. Güvenlik kodu sayıyı da içerir (`safetyCode(a, b, nonce)`; sayı verilmezse kod bugünkü yönün kodudur, değişmedi). iPhone kodu selam gelince gösterir. QR anahtar özeti taşıyorsa (8.2) kod taahhütlüdür: selam Windows'un değerinin taahhüdünü, cevap iPhone'un değerini taşır, Windows değerini ayrı bir iletiyle açar (`pair-reveal`); iPhone kodu açma gelince gösterir, Windows onaydan önce. Anahtar ağdan geldiği için kod Windows'ta onaylanır ("iPhone bu cihazı kasasına eklemek istiyor").
6. Onaylanınca istek bugünkü yöndeki gibi gider (`createPairingRequest`), ama kanıtı selamın sayısına bağlıdır: iPhone isteği ancak selamdan sonra ve yalnız QR'ını okuduğu cihazdan kabul eder. İstek gelince iPhone da Windows'un adını ve aynı güvenlik kodunu gösterip onay ister (inceleme bulgusu H1: okutmak tek başına onay sayılmaz, kasası açık telefona kısa süre erişen biri bir şey okutup cihaz ekleyemesin). Eşitleme bugünkü gibi başlar.

Güven bugünkü yönle aynı yerden gelir: QR'ı okuyan taraf karşısına QR'dan güvenir, anahtarı ağdan öğrenen taraf güvenlik kodunu onaylar; kasayı veren telefon ayrıca onay ister. QR'ı gören biri iPhone'a selam ya da istek gönderemez: ikisinin de göndereni QR'daki cihazın anahtarıyla doğrulanır.

QR'ı gören ve aynı ağda olan biri Windows'u kendi kasasına çağırmayı deneyebilir (inceleme bulgusu H19). Sırrı bildiği için iPhone'un ilanını çözer, aynı sırla kendi teklifini ilan eder; Windows ilk uyan teklifi seçer, saldırgan iPhone'un ilanını mDNS'te bastırırsa onunkini. Sayı olmasaydı bu tutardı: kod 6 hanedir (20 bit). Saldırgan iPhone'un anahtarını ilanından öğrenir, iPhone'un göstereceği kodu hesaplar ve aynı kodu veren bir anahtarı saniyeler içinde öğütür (on çekirdekte 9 saniye; böyle bulunmuş üç anahtar `pairing.test.ts`'te). İki ekranda aynı kod çıkar, Windows saldırganın kasasına katılır, o bilgisayarda kaydedilen parolalar ona gider (gerçek kasa sızmaz). Sayı bunu kapatır:
- Sayıyı Windows, teklifi seçtikten sonra üretir: saldırganın anahtarı o anda ilanında sabittir, koda uyan anahtar önceden öğütülemez. Bir eşleşmede tek denemesi olur, tutma olasılığı milyonda bir.
- iPhone kodu yalnız kendisine gelen selamın sayısıyla gösterir. Windows saldırganın teklifini seçtiyse selam ona gider: iPhone'da kod hiç çıkmaz. Windows'un onay penceresi "kodlar farklıysa ya da iPhone ekranında kod yoksa reddet" der.
- İstek ancak selamdan sonra ve sayıya bağlı kanıtla kabul edilir: kanıtı başka sayıyla ya da sayı olmadan üretilen istek geçmez.

Bugünkü yönde klasik eşleşmede sayıya gerek yok. QR'ı gören biri yeni cihazın anahtarını göremez (QR'da yoktur, istekteki gönderen bilgisi QR sahibine şifreli), bu yüzden yeni cihazın göstereceği kodu hesaplayıp ona uyan bir anahtar öğütemez; oturum tek isteği kabul ettiği için tek denemesi olur. Bu, QR sahibinin ECDH'si kırılmadıkça doğrudur: kuantum bilgisayarlı saldırgan selamı açıp yeni cihazın anahtarlarını öğrenir. QR anahtar özeti taşıyorsa kod bu yüzden iki yönde de taahhütlüdür (8.2). Ters yönde iki anahtar da saldırganın elindedir (biri QR'da, öbürü sırla çözülen ilanda): sayı bu yüzden gerekir.

Kalan: iki ekranı karşılaştırmadan Windows'ta onaylayan kullanıcı korunmaz (her güvenlik kodunda olduğu gibi). Önceki sürümle ters yön eşleşmesi kurulmaz: önceki sürüm selamı tanımaz, yeni sürüm de selamsız isteği kabul etmez; ikisi de "Diğer cihaza ulaşılamadı." der. Sayı olmadan hesaplanan koda geri dönülmez (uygulama henüz yayında değil). Biçimin sürümü artırılmadı: yeni ileti türleri eklendi, bugünkü yön değişmedi.

### 8.2. Eşleştirme ve kuantuma dayanıklı anahtarlar

Ayrıntı ve gerekçe: AGENTS.md 3.14 › "Eşleştirme: katılma anı" ve "Taahhütlü güvenlik kodu" (`dokumanlar/KARMA_MUHUR.md`;
30 Kasım 2026). Özet: QR'ın sahibi (bugünkü yönde kasası açık cihaz, ters yönde yeni bilgisayar) ML-KEM-1024 ve ML-DSA-87'yi
destekliyorsa QR kuantuma dayanıklı açık anahtar listesinin (`algKeys`, bilinmeyen öğeler dahil) SHA-256 özetini (32 bayt; platform baytının üst biti işaretler) taşır. Öyleyse iki
taraf anahtarlarını eşleşme iletilerinde verir: QR sahibininki QR'daki özetle, diğerininki QR'ın sırrıyla (iletinin HMAC
kanıtı) doğrulanır. Bugünkü yönde yeni cihaz bunun için önce selam verir (cevabı Mac'in anahtarlarını taşır, özete uymayan
reddedilir). Güvenlik kodu taahhütlüdür (Bluetooth LE Secure Connections'ın sayısal karşılaştırması gibi): yeni cihaz
selamda 32 baytlık rastgele değerinin taahhüdünü verir, kasası açık cihaz kendi değerini ancak ondan sonra gönderir, yeni
cihaz değerini sonra açar; kod iki tarafın anahtarlarına ve iki değere bağlıdır (`committedCode`). QR'ı görmüş, kuantum
bilgisayarlı ve araya girmiş biri de kodu seçemez: tutma olasılığı milyonda bir. Önceden QR'ı göstermeyen tarafın
anahtarları koda girse de saldırgan kodun bütün girdilerini bildiği için koda uyan sahte anahtarı öğütebiliyordu. Doğrulanan anahtarlar eşleşme işlemine girer:
ilk tur (kasanın tamamı) karma mühürle gider, iki taraf karşının ML-DSA imzasını ilk zarftan denetler; kasadaki diğer
cihazlar yeni cihazın anahtarlarını onu ekleyenin ML-DSA imzalı eşleşme işleminden öğrenir. QR özetsizse (önceki sürüm,
desteklemeyen cihaz) eşleşme bugünkü gibi klasiktir. Önceki sürüm özetli QR'ı okuyamaz ("Geçersiz eşleştirme kodu").

## 9. Tehdit Modeli Özeti

| Durum | Korunuyor mu | Not |
|---|---|---|
| Kilitli veya kapalı telefon çalındı | Evet | Anahtarlar donanımda; kilidi işletim sistemi açar. |
| Kilitli bilgisayar çalındı | Kısmen | safeStorage işletim sistemi hesabına bağlı; disk şifrelemesi açık olmalı. Windows'ta kasa anahtarları ayrıca Windows Hello'nun TPM'deki anahtarıyla sarılı: hesabın parolasını bilen de Windows Hello'suz (PIN, yüz, parmak izi) açamaz. |
| Aynı kullanıcı hesabındaki kötü amaçlı program (bilgisayar) | Kısmen | Windows'ta kasa anahtarları Windows Hello'ya bağlı: sorusuz açılmaz, ama program kendi adına Windows Hello penceresi açtırabilir, kasa açıkken belleği okuyabilir. macOS'ta anahtar zinciri öğesi uygulamaya bağlı. Linux'ta anahtarlık oturum boyunca açık: kasa kilitliyken de sorusuz çözülür (AGENTS.md 7.9, 7.10; inceleme bulgusu G2). |
| Cihazın diskine yazabilen saldırgan (kasa anahtarı olmadan) | Kısmen | Kayıtları okuyamaz, sahte kayıt ekleyemez; tek bir kaydı eski şifreli kopyasına döndürebilir ya da silebilir (zaman damgası kaydın kendisine bağlı, kasanın bütününe değil). Eski kopya eşitlemede kaybeder, başka cihazdan yenisi gelir; tek cihazlı kasada ve yalnız buluttan eşitlenen cihazlarda kayıt yeniden değişene kadar kalır. Cihaz listesi de böyledir: işlemleri imzalı olduğu için cihaz uyduramaz, ama bir işlemi (ör. bir cihazın çıkarılmasını) dosyadan silebilir ya da listeyi eski haline döndürebilir; işlem eşitlemede başka cihazdan yeniden gelir (ikinci inceleme). Ağ sırları sızarsa sahte kısa özetle bir eşin giden kutusu budanabilir (mektuplar mühürlü kalır). Bilinçli kabul (inceleme bulgusu G9). |
| Ağ dinleme | Evet | İçerik, cihaz kimlikleri ve eş sayısı görünmez. |
| Bulut hesabı ele geçirildi (iCloud ya da Google hesabı) | Kısmen | Mektupları okuyamaz, sahte mektup sokamaz (mühürlü ve imzalı). Silebilir, kutuyu doldurabilir: teslim gecikir. Kaybolan mektup yalnız ipucudur, alıcı bildiğini söyleyene kadar yeniden bırakılır (12 saatte bir, cihaz çıkarma saatte bir). Dolu gelen kutusunda bulut mektubu bulutta kalır, eskisi atılmaz. Ulaşmayan cihaz çıkarma o cihazın satırında görünür. Bir bakışta en çok 500 mektup ve 16 MB indirilir. Drive'daki okur işareti imzasızdır: silinirse cihaz yeniden koyar, sahtesi yalnız yolu değiştirir (gecikme, görünür) (inceleme bulgusu H7). |
| Aynı ağdan hizmet aksatma | Kısmen | İstek ilk 15 sn içinde gelmeli, adres başına 4 yuva (toplam 16), gövde gelen kadar okunur, mDNS önbelleği ve soruları sınırlı, posta isteği doğrulanmadan önce her anahtarla yalnız 16 bayt çözülür (inceleme bulgusu G8). Çok adresten gelen sel ve ağın kendisini tıkamak önlenemez. |
| Eşleşmemiş sahte cihaz | Evet | Zarf yetkilendirmesi ve imzalı cihaz listesiyle engellenir. |
| Yakalanan mesajın tekrar gönderilmesi | Evet | Tek kullanımlık oturum değerleri, yeniden başlatmadan sonra da geçerli. Turu açan özetin tekrarı gönderenin saatiyle tanınır (yeniden başlatılan cihaz bir kez daha cevaplayabilir, cevap gerçek eşe mühürlü). |
| Saati yanlış ayarlı cihaz | Evet | Eşitleme sürer; 24 saati aşan kayma kabul edilmez, saatler uyuşunca gelir. Saati düzelen cihazın yeni değişiklikleri hemen gider. Cihazlar ekranı hangi yönün beklediğini ve saatlerin denetlenmesini söyler (S4). |
| Kilidi açık cihaz ele geçirildi | Hayır | Hiçbir tasarım önleyemez. Yapılacaklar: cihazı listeden çıkarmak ve sitelerdeki parolaları değiştirmek. |
| Kasası açık cihaza kısa süre erişip kendi cihazını eklemek | Kısmen | Cihaz eklemek kimliği yeniden sorar; eklenen cihaz ekleyen dahil her cihazda "Tamam" denene kadar bildirilir, ekleyeni ve tarihi görünür (inceleme bulgusu H1). Cihazın parolasını bilen biri yine ekleyebilir; o zaman bildirimi gören sahibi cihazı çıkarır. |
| Ele geçmiş güvenilir cihazın geriye tarihli işlemleri | Kısmen | Bilinen sınır (bkz. 6 ve 12). Çıkarırken yalnız onun üzerinden tanınan cihazlar gösterilir, birlikte çıkarılabilir. Çıkarılınca, kendisini çıkaranı geriye tarihli çıkarıp listede kalamaz: karşılıklı çıkarmada ikisi de çıkar (S1). |
| Eşitlenmemiş değişiklik ve ardından cihaz kaybı | Hayır | Bilinçli kabul. Arayüz eşitlenmemiş değişiklikleri göstermeli. |
| Ağ sırları ele geçirildi (cihazın kilidi açıldıktan sonra alınan adli kopya) | Kasa içeriği evet | Ağ sırları kasa anahtarı değildir: saldırgan cihazları ağda tanıyabilir, mühürlü mektupları alabilir ama açamaz; sahte mektup bırakabilir ama açılırken reddedilir (bölüm 13.6). |
| Mektupları bugün kopyalayıp ileride kuantum bilgisayarla açmak | Karma mühürde evet | İki cihaz da ML-KEM-1024'ü destekliyorsa ECDH kırılsa da mektup açılmaz; desteklemeyen cihaza giden ya da ondan gelen mektup klasik (AGENTS.md 3.14). |
| Kuantum bilgisayarı olan etkin saldırgan (klasik özel anahtarları açık anahtardan bulur, mektup ve işlem uydurur) | Kısmen | Kasadaki bütün cihazlar ML-DSA-87'yi destekliyor ve birbirinin anahtarını biliyorsa sahte mektup ve cihaz listesi işlemi geçmez: imza silinemez, başka anahtarla atılamaz, anahtar değiştirilemez, ML-KEM anahtarı araya sokulamaz; eşleşmede güvenlik kodu taahhütlüdür. Kasada desteklemeyen bir cihaz varsa o cihaz adına uydurulan mektup ve işlem her cihazda geçer: sahte cihaz eklenebilir, kayıtlar değiştirilebilir (kayıtların cihaz başına imzası yok). Açık kalanlar ayrıca: bir cihazın anahtarını ilk duyurduğu an, iki ekranı karşılaştırmadan onaylanan eşleşme, anahtar duyurmadan listeden çıkarılmış cihaz adına geriye tarihli ekleme (AGENTS.md 3.14, bölüm 8.2). |

## 10. Platform Entegrasyonu: Yapılacaklar

### Ortak
- [ ] `RecordStore` ve `RegistryStore` uygulamaları (Capacitor Preferences, Electron dosya sistemi)
- [ ] Dışa aktarılmış kimliğin ve yerel ham anahtarın işletim sistemi deposunda saklanması
- [ ] Bugünkü "önce API, sonra Redux" yazma akışının `SyncEngine`'e taşınması (`DashboardPage`, içe aktarma ekranları)
- [ ] Ana parola ekranlarının kaldırılması, biyometrik kilit
- [ ] Mevcut sunucu kullanıcıları için tek seferlik taşıma
- [x] Parolayla şifreli yedek dosyası, elle, ve ondan geri yükleme (kurulum ekranında yeni kasa, Ayarlar'da açık kasaya katma; AGENTS.md 3.13)
- [ ] Kurtarma anahtarıyla bulut yedeği (biçimi: AGENTS.md 3.13)
- [x] Mektup mührüne kuantuma karşı karma anahtar değişimi: ECDH P-256 ve ML-KEM-1024 (AGENTS.md 3.14; çalışma ortamlarının WebCrypto desteği bekleniyor)
- [x] Kuantuma dayanıklı karma imza: mektupların göndereni ve cihaz listesinin işlemleri ML-DSA-87'yle de imzalı, düşürmeye karşı kurallarla (AGENTS.md 3.14; 30 Kasım 2026)
- [x] Cihazlar ekranı (son eşitleme zamanı; çıkarırken yalnız o cihaz üzerinden tanınanlar: `dependentsOf()`) ve eşitlenmemiş değişiklik göstergesi

### iOS
- [ ] `Info.plist`: `NSLocalNetworkUsageDescription`, `NSBonjourServices` (`_codeyzer._tcp`), `NSCameraUsageDescription`
- [ ] `NWListener` + `NWBrowser` eklentisi; sadece uygulama ön plandayken dinleme
- [x] Anahtarlar Keychain'de, `.userPresence` ile (`.biometryCurrentSet` değil, yoksa yeni yüz veya parmak izi eklenince anahtar kaybolur); kasa cihaz parolası yokken kurulduysa parola kurulunca ilk kilit açılışında öğe doğrulamaya bağlanır (inceleme bulgusu G4, AGENTS.md 8.2)
- [ ] AutoFill extension'ın yeni kayıt biçimini okuması

### Android
- [ ] `NsdManager` eklentisi ve dinleyici
- [ ] Şifresiz HTTP kısıtı (`usesCleartextTraffic="false"`): LAN için dar bir istisna ya da ham soket (mesajlar zaten şifreli)
- [x] Keystore, `setInvalidatedByBiometricEnrollment(false)` ile; kasa kilit ekranı yokken kurulduysa kilit ekranı kurulunca ilk kilit açılışında sır doğrulamaya bağlı yeni anahtarla mühürlenir (inceleme bulgusu G4, AGENTS.md 14.2)
- [ ] Autofill servisinin yeni kayıt biçimini okuması

### Electron
- [x] `safeStorage` ile anahtar saklama; Windows'ta kasa anahtarları Windows Hello'nun TPM'deki anahtarıyla sarılı, anahtarı silinen kasa kilit ekranından kimlik sorulmadan silinir (inceleme bulgusu G2, AGENTS.md 7.9, 3.16); safeStorage'ın anahtarı değişince de (Mac'te giriş parolası sıfırlanıp yeni anahtar zinciri açıldı, Windows'ta hesabın parolası sıfırlandı, Linux'ta anahtarlık sıfırlandı) aynı yol: depo kullanılabilirken açılmayan dosya kayıp sayılır (AGENTS.md 7.2); Linux'ta henüz doğrulamaya bağlı değil
- [ ] mDNS kütüphanesi ve dinleyici
- [ ] Chrome eklentisi için native messaging host ve yerel soket köprüsü

### Chrome eklentisi
- [ ] Kasayı ve anahtarları tutmayan ince istemci; parolaları native messaging ile Electron'dan ister

## 11. Testler

- **Konum:** `src/__tests__/core/`, 21 dosyada 390 test (30 Kasım 2026). `// @vitest-environment node` ile DOM olmadan koşar.
- **Çalıştırma:** `npx vitest run src/__tests__/core`
- **Kapsam:**
  - Bilinen test vektörleri: HKDF (RFC 5869), HMAC (RFC 4231), SHA-256.
  - Kurcalama testleri: her alanın değiştirilmesi denenir.
  - Gönderen doğrulaması ve güvenilmeyen cihazın reddi.
  - Tekrar oynatma (yeniden başlatma sonrası dahil; turu açan özetin penceresi, G6), oturum zaman aşımı, saat farkı ve boyut sınırı.
  - Parçalı aktarım, bozuk kaydın onarılması, geçersiz girdilerin atlanması.
  - Çok cihazlı eşitleme, çatışma, silme ve geçişli güven.
  - Aynı anda düzenleme (5.1, S7): geçmişin kuralları (`history.test.ts`), diskte ayrı şifreli geçmiş ve taşınmaması (`LocalCipher.test.ts`), çakışmanın yalnız değişikliği yapan cihazda bir kez saklanması; sıralı ve aradakileri görmeyen düzenlemede, aktaran cihazda ve aynı içerikte bildirilmemesi; silmeyle ezilen düzenleme; önceki sürümle yan yana, ondan aktarma ve yerinde yükseltme; geçersiz ve ileri tarihli geçmiş (`SyncEngine.conflicts.test.ts`). Uygulama katmanında iki gerçek `VaultApp`: bildirim, karşılaştırma, geri yükleme ve geri alma, silinen kaydı geri getirme, kilit ve kasanın silinmesi (`app/recordConflicts.test.ts`).
  - Cihaz çıkarma.
  - QR eşleştirmesinin uçtan uca akışı.
  - mDNS gizliliği.
  - Mektup ve posta çerçevesi (bölüm 13): tekrar gelen ve eski mektup, güvenilmeyen gönderen, mektup ile oturumlu mesajın
    karışmaması, yansıtılan istek, cevabın isteğe bağlılığı. Uygulama katmanında (`src/__tests__/app/VaultApp.test.ts`)
    kilitli cihazdan alma, kilitli cihaza bırakma ve kilitli yeniden başlatma; gerçek Mac uygulaması ile iPhone
    simülatörü arasında da denendi.
  - Kısa özet (13.2, 13.4): sıradan bağımsızlık, kilitli cihazın depodan hesapladığı özetin açık kasanınkiyle aynı
    olması, okunamayan kaydın ve kayıt kimliği olmayan girdinin sayılmaması, kısa durum mektubu (önceki sürümün bütün
    listeli mektubu da açılır), çerçevede kısa özet, kasa ve bekleyen mektup bilgisi (geçersiz özet atılır, önceki sürümün
    alansız istek ve cevabı açılır). Uygulama katmanında: eşinden mektup çeken cihazın göndericiye bildirmesi ve kısa
    özeti tanımayan (önceki sürüm) eşle alışveriş (`VaultApp.test.ts`; önceki sürümün posta tarafı testte taklit edilir),
    eşitlemenin yükü (`syncLoad.test.ts`: dört cihaz, 50 kayıt; boşta, değişiklikte, kilitli cihazlarla ve yalnız iCloud'la
    tur, mektup, istek, trafik, bütün kasayı çözme, arayüz bildirimi ve disk yazması sınırları).
  - Aktarma (13.4): mektubun yolda listesini taşıması (cihaz listesi işlemlerinde de), önceki sürümün mektubunda ve yerel
    değişiklikte olmaması, bozuk listenin atılması. Uygulama katmanında: evden uzaktaki iPhone'un değişikliğinin bulutu
    olmayan tablete Mac üzerinden gitmesi ve tabletin onu geri aktarmaması, herkes evdeyken alanların aktarmaması ve
    kartlarda "bu cihazda bekliyor" görünmemesi (`VaultApp.test.ts`); "Ulaştığı bilinmiyor" durumu (önceki adı "Başka
    cihazdan gidiyor"; `reach.test.ts`, `VaultApp.reachUnknown.test.ts`).
- **Mutasyon kontrolü:**
  - 13 güvenlik kontrolü tek tek bozuldu; 12'sinde testler kırıldı.
  - Kaçan tek mutasyon gerçek bir zayıflık değil: keşif anahtarı türetilirken cihaz kimlikleri bağlamdan çıkarıldı, ama anahtar ECDH sırrından geldiği için her çift için zaten farklı kalıyor.
  - Review düzeltmelerinden sonra 21 koruma daha tek tek bozuldu. Hepsi testlerce yakalandı (ilk denemede kaçan
    ikisi için test eklendi; bunlardan biri gerçek bir hatayı da ortaya çıkardı).

## 12. Bilinen Sınırlar ve Sonraki Adımlar

- [ ] Cihaz listesinde nedensel (hash zinciriyle bağlı) doğrulama, geriye tarihli işlemlere karşı
- [ ] İleri gizlilik için oturum tabanlı el sıkışma (Noise KK/IK)
- [ ] Kayıt sayısı sızmasın diye mesaj boyutunu dolgu ile sabitleme
- [ ] Kurtarma anahtarıyla bulut yedeği (AGENTS.md 3.13)
- [ ] Çıkarılan cihaza "çıkarıldın" bildirimi gönderilmesi; cihaz bunu alınca yerel veriyi silebilsin
- [x] Kasa kilitliyken eşitleme: mühürlü mektuplar (bölüm 13)
- [x] Aynı anda düzenlemede kaybeden hal saklanır ve bildirilir (5.1, inceleme bulgusu S7)
- [x] iPhone: otomatik doldurma uzantısının bekleyen mektupları o an çekmesi, arka plan yenilemesinde önceden çekmesi (bölüm 13.8)
- [x] Evden uzakta eşitleme: bulut posta kutusu (iCloud; Android ve Windows'ta isteğe bağlı Google Drive)
- [x] Sağlamlaştırma: iCloud posta kutusu ve bildirimiyle her yerde teslim (bölüm 13.8)
- [ ] Android: arka planda eşitleme (WorkManager / ön plan servisi)

## 13. Posta: Kasa Kilitliyken Eşitleme

### 13.1. Sorun
Eşitleme protokolü (bölüm 5) iki tarafın da kasasının açık olmasını ister: zarfları açmak ve kayıtları şifrelemek
için Face ID / Touch ID arkasındaki anahtarlar gerekir. Oysa masaüstü kasayı birkaç dakika hareketsizlikte, ekran
kilitlenince ve uykuda kilitler; telefon da çoğu zaman kilitlidir. Chrome'dan kaydedilen parola, iki cihaz bir daha
aynı anda açık olana kadar telefona gitmezdi.

### 13.2. Kavramlar
- **Mektup:** tek yönlü, alıcıya mühürlü güncelleme. Biçimi bölüm 4.3'teki zarftır; içinde
  `{ type: 'update', records, ops, sentAt, covered?, seen?, boxes?, inbox? }` vardır, oturum değeri yoktur. `covered`: değişikliğin mektubu
  yolda olan cihazlar (aktarma, 13.4). `seen` (25 Aralık 2026; durum ve ayrılış mektubunda da): `[{ d, by }]`, `by`'daki
  cihazlar alıcının kısa özeti `d` olan halini taşıyor (geçişli bilgi, 13.5; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi). `inbox`
  (26 Aralık 2026; durum ve ayrılış mektubunda da): `{ <eş>: [[kimlik, hlc], …] }`, eşlerin gelen kutusunda olduğu bilinen,
  henüz açılmayan kayıtlar: gönderenin kendi bıraktıkları ve başkalarından duydukları (27 Aralık 2026'dan beri; alan
  birleştirir, yalnız büyür, doğrudan bilgi düşürür); yalnız göstergeler (POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli).
  26 Aralık'ın ara sürümündeki `inboxRelay` (damgalı zincir) kalktı, okunmaz.
- **Giden kutusu** (`codeyzer.giden`): bir cihazda kayıt ya da cihaz listesi değişince, kasa açıkken mektuplar mühürlenir
  ve buraya konur: yerel değişiklik her güvenilir eşe, başka cihazdan gelen yalnız mektubu yolda olmayan eşlere (aktarma,
  13.4). Mektupla birlikte içindeki kayıtların `[kimlik, hlc]` listesi ve işlem kimlikleri açık durur; bunlar kayıt
  deposunda zaten açıktır. Kutu, mektupları kurulan son kendi değişikliğinin damgasını da taşır (`sealedThrough`,
  isteğe bağlı; inceleme bulgusu S18): mektuplarla aynı yazmada ilerler, eş yoksa da (13.4 › Mühürlenmeden kalan
  değişiklik).
- **Gelen kutusu** (`codeyzer.gelen`): kasa kilitliyken gelen mektuplar açılmadan burada bekler; kasa açılınca
  açılıp birleştirilir ve silinir. Kutuya uygulamanın yanında yerel kod da yazar (iPhone'da otomatik doldurma
  uzantısı, iCloud bildirimi ve arka plan yenilemesi; Android'de arka plan işi): yerel kod okuma ve yazmayı kilitle tek
  işte yapar (iPhone'da süreçler arası kilit dosyası, `apple/Sources/CodeyzerKasa/GelenKutusu.swift`; Android'de
  süreç içi kilit), uygulama kutuyu karşılaştırarak yazar (`StorageService.replaceItem`: okuduğundan beri değişen
  dosyaya yazmaz, yeniden okur). Böylece biri ötekinin eklediği mektubu ezmez; buluttan yalnız yazmadan sonra kutuda
  duranlar silinir (inceleme bulgusu O3). Kutu yazılamasa da kasa açılır: birleşen mektuplar kutuda kalır, kutu bir sonraki
  işlenişinde yeniden açılır (değişiklikler zaten kasadadır, aynı mektubu ikinci kez birleştirmek bir şey değiştirmez).
- **Ağ sırları** (`codeyzer.ag-sirlari`): her güvenilir eş için açık bilgisi, keşif anahtarı ve posta anahtarı.
  Kasa açıkken türetilir, cihaz listesi değişince yenilenir. Kullanıcı doğrulaması istemeyen depoda durur
  (`SecretStore.saveBackground`; iOS'ta cihazın ilk kilit açılışından sonra erişilen Anahtar Zinciri öğesi,
  masaüstünde Touch ID sorulmadan okunan safeStorage dosyası). Kasa anahtarları buraya hiçbir zaman yazılmaz.
- **Posta çerçevesi:** taşıma katmanında zarfın yanındaki ikinci mesaj türü: `{ v: 1, posta: iv ‖ şifreli metin }`.
  Yerel katmanlar (Swift, Electron) JSON'u yorumlamadan taşıdığı için onlarda değişiklik gerekmez.
- **Kısa özet** (`knowledgeDigest`, `src/core/sync/knowledge.ts`): bir cihazın bildiklerinin, yani kayıtların sıralı
  `[kimlik, hlc]` listesinin ve cihaz listesi işlemlerinin kimliklerinin SHA-256'sı (bağlam `codeyzer-ozet-v1`,
  base64url, 43 karakter). İki cihazın kısa özeti aynıysa ikisi de aynı kayıtları aynı sürümleriyle ve aynı işlemleri
  bilir: taşınacak bir şey yoktur. Kilitli cihaz özeti depodan hesaplar (`storedKnowledge`; kimlikler ve HLC'ler açıkta
  durur), açık cihaz motorun dizininden (`SyncEngine.knowledge`); kayıt kimliği olmayan girdi ikisinde de sayılmaz.
  Okunamayan kayıt açık cihazın özetine girmez: özet farklı çıkar, etkileşimli tur kaydı onarır (5.2).

### 13.3. Örnek akış: Chrome'dan kaydedilen parola telefona
1. Mac'te kasa açıkken parola kaydedilir. Mac kaydı iPhone'a mühürleyip giden kutusuna koyar.
2. Mac birkaç dakika sonra kilitlenir. Ağ tarafı çalışmaya devam eder: ilanı önbellekteki keşif anahtarlarıyla yapar.
3. iPhone aynı ağda Mac'i bulunca (uygulama açılınca; sonraki adımda otomatik doldurma ve arka plan yenilemesi,
   13.8) posta anahtarıyla kısa bir `getir` der: kısa özetini ve gelen kutusunda zaten duran mektupların kimliklerini
   gönderir.
4. Mac iki özeti karşılaştırır. Farklıysa iPhone'a bırakılmamış mektuplarından gelen kutusunda olmayanları ve kendi kısa
   özetini döner, verdiklerini bırakılmış sayar. Bunun için anahtara gerek yoktur: mektuplar zaten mühürlüdür.
5. iPhone'un kasası açıksa mektubu hemen açar; kilitliyse gelen kutusuna koyar ve kasa açılınca işler.
6. Mektup birleşince iki özet aynı olur. iPhone bunu Mac'e bir kısa `getir` daha ile söyler (kasası kilitliyse kasa
   açılınca); Mac değişikliğin ulaştığını öğrenir ve o eşe giden mektupları siler.

### 13.4. Protokol
- **Posta anahtarı:** `HKDF(ECDH(A, B), ["codeyzer-posta-v1", "key", ...sıralı kimlikler])`; iki taraf da aynı
  anahtarı türetir (keşif anahtarıyla aynı yöntem, farklı bağlam).
- **Çerçeve:** AES-256-GCM. İstek `{ id, from, type, ... }` taşır; `id` rastgele 128 bittir. İstek AAD'si
  `["codeyzer-posta-v1", 1, "istek"]`, cevabınki `["codeyzer-posta-v1", 1, "cevap", id]`: cevap isteğe bağlıdır,
  eski bir cevap yeni isteğe yapıştırılamaz. Sunucu, çerçeveyi açan anahtarın eşi ile `from` aynı değilse ya da
  `from` kendisiyse reddeder (yansıtma). Aynı kimlikli istek ikinci kez cevaplanmaz: sunucu eş başına cevapladığı son 256
  isteğin kimliğini bellekte tutar (inceleme bulgusu S22, 10 Aralık 2026). Aynı ağda kaydedilen bir `birak` yeniden
  gönderilince kilitli cihazın gelen kutusu eski mektuplarla doluyor, açık cihaz her seferinde 500'e kadar mektubu yeniden
  çözüyordu. Her istemci her isteği yeni kimlikle mühürler, aynı çerçeveyi yeniden göndermez; biçim değişmedi. Denetim
  aralığıyla 256 istek yaklaşık bir gündür: daha eski bir istek ve uygulama yeniden başlayınca her istek bir kez daha
  cevaplanabilir. Gönderim anına bağlı pencere seçilmedi: saati geri alınan eşin mektuplarını da durdururdu (G6).
- **Alışveriş** (`SyncCoordinator.exchange`): önce bu cihazın bırakılmamış mektupları `birak` ile gider, gerekirse
  ardından kısa `getir`. İki istek de bu cihazın kısa özetini (`digest`) taşır, cevaplar karşı tarafınkini. Özetler aynı
  olunca iki taraf da eşitlenmiş sayar: o eşe giden mektuplar silinir, kayıtların hepsi ulaşmıştır. Değişiklik yokken
  alışveriş iki küçük mesajdır; kasanın özeti taşınmaz.
- **`birak`:** isteyen, bırakılmamış mektuplarını bırakır (bir istekte en çok 100); sunucu kasası açıksa hemen
  birleştirir, kilitliyse gelen kutusuna koyar. Cevap kabul edilen mektup sayısını, sunucunun mektuplardan sonraki kısa
  özetini, kasasının açık olup olmadığını (`unlocked`) ve isteyene bırakılmamış mektubu olup olmadığını (`pending`)
  taşır. Bırakılan mektup bırakılmış sayılır, bir daha bırakılmaz. Sunucunun verecek mektubu yoksa alışveriş tek istektir.
- **`getir`:** isteyen, kısa özetini ve gelen kutusunda zaten duran mektupların kimliklerini (`epk`, `have`) gönderir;
  `records` ve `ops` boştur. Sunucu özetler aynıysa bir şey vermez. Farklıysa bırakılmamış mektuplarından `have`'de
  olmayanları (en fazla 200 mektup / 4 MB, fazlası için `more`) verir ve onları ve `have`'dekileri bırakılmış sayar. Cevap
  sunucunun kısa özetini ve kasasının açık olup olmadığını taşır. Verilen mektuplar birleşince özetler aynı olduysa isteyen
  bir kısa `getir` daha gönderir: sunucu da eşitlendiğini öğrenir.
- **Bilgi tablosu** (26 Aralık 2026; POSTA_VE_BULUT.md 3.8 › Bilgi tablosu, 3.12 › Okunan kutular): her istek ve cevap,
  isteğe bağlı olarak gönderenin tablosunu taşır: eşler hakkındaki geçişli iddialar (`seen`, mektuptakiyle aynı biçim,
  değiştiyse), gönderenin okuduğu bulut kutuları (`boxes`) ve kilitli eşlerin gelen kutusunda olduğu bilinen kayıtlar
  (`inbox`, değiştiyse). Ne zaman söyleneceğini eş başına tek söyleme kuyruğu belirler (27 Aralık 2026; `src/app/tellQueue.ts`,
  POSTA_VE_BULUT.md 3.8 › Tetik): ulaştı bilgisi hemen; acil bilgi (borç: eşin ulaşamadığı cihaza onun değişikliğini götüren
  cihaz, o cihaz alınca; ya da kendi gelen kutusu gözlemi) aynı ağda hemen konuşmayla, bulutta 10 sn toplanıp durum
  mektubuyla; acil olmayan bilgi aynı ağda bir sonraki konuşmanın tablosunda, bulutta en çok beş dakikada bir. Aynı ağda
  geçişli bilgi ayrı durum mektubuyla gitmez. Önceki sürüm alanları tanımaz, ona durum mektubu gider.
- **Aktarma** (`SyncCoordinator.queueLetters`): değişikliği yapan cihaz her eşe bir mektup mühürler ve mektuba o an
  ulaşabildiği eşleri yazar (`covered`; kendisi dahil): aynı ağda olanlar (otomatik eşitleme açıksa) ve sorunsuz bir bulut
  kutusu olanlar (iki Apple cihazı arasında iCloud, Drive'dan okuyan eşe Drive; depolama dolu ya da hesap sorunu yoksa).
  Mektubu alan cihaz değişikliği yalnız gönderen ve listedekiler dışındaki eşlere aktarır, kendi mektubuna listeyi ve
  kendi ulaşabildiklerini ekler: sonraki cihaz onlara aktarmaz. Böylece N cihazda bir değişiklik N−1 mektupla gider
  (önceden alan her cihaz herkese aktarıyordu: (N−1)²). Aktarma çok adımlı yol içindir: evden uzaktaki iPhone'un
  değişikliği bulutu olmayan tablete iCloud'dan Mac'e, oradan yerel ağdan gider; tableti Mac yazar, tablet de kimseye
  aktarmaz. Kimsenin ulaşamadığı eşin mektubu değişikliği alan her cihazın giden kutusunda bekler, ilk karşılaşan götürür.
  Önceki sürümün mektubunda liste yoktur (önceki sürüm de listeyi okumaz): öyle gelen değişiklik eskisi gibi gönderen
  dışındaki herkese aktarılır; etkileşimli turla gelen de öyle (turlar onarım içindir, seyrektir).
  Değişiklik onu yazan cihaza geri gitmez (inceleme bulgusu S6, 10 Aralık 2026): mektuplar eş başına süzülür
  (`changeFor`), eşin yazdığı kayıtlar (damganın düğüm kimliği cihaz kimliğidir) ve yaptığı işlemler ona gitmez; süzülen
  boşsa o eşe mektup kurulmaz. Önceden iPhone'un değişikliği Mac'e mektupla, Mac'ten Windows'a turla geçince Windows onu
  iPhone'a yeniden mühürlüyordu. Güvenli: cihaz kimliği anahtarlardan hesaplanır, kasasını silip yeniden katılan cihaz yeni
  kimlikle gelir, yedekten geri yükleme yeni damgayla yazar. Turla gelen değişiklik için "yolda" listesi kurulmadı: turu
  veren cihaz hangi eşin neye sahip olduğunu ancak ulaşılan damgadan bilir, o da geç gelen eski kayıtta güvenilmezdir;
  eksik liste fazladan mektup demektir, fazla liste kayıp. Uzun süre uzakta kalıp turla çok kayıt alan cihaz onları zaten
  sahip olan eşlere de gönderir (alıcı eldekinden yeni olmayanı yazmaz).
- **Açılamayan ve işlenemeyen mektup** (inceleme bulgusu S15, 10 Aralık 2026): bir daha denense de açılmayan mektup
  (zarf bozuk ya da başkasına, gönderen listede değil, içerik beklenen yapıda değil: `EnvelopeError`,
  `UntrustedDeviceError`, `SyncProtocolError`) alınmış sayılıp atılır. Gerisi geçicidir (imza doğrulayıcısı çalışmadı,
  kasa kilitlendi, depo yazılamadı): o mektup ve göndericinin sonraki mektupları alınmamış sayılır (`birak`'ın cevabındaki
  sayı, buluttan silinenler), gelen kutusundaki mektup kutuda kalır; sonra yeniden denenir. Önceden yalnız imza
  doğrulayıcısının hatası böyleydi; gerisinde mektup atılıyor, gönderen onu bir daha göndermiyordu.
- **Yeni cihazın mektubu** (inceleme bulgusu S16, 10 Aralık 2026): bulut kutusundan bir bakışta gelen mektuplarda,
  listede olan göndericilerinki önce açılır (gönderen bilgisi buluttan, yalnız sıra için): yeni cihazın mektubu onu listeye
  ekleyen işlemden sonra gelir, "güvenilmeyen gönderen" diye düşmez. Kilitliyken ayrı bakışlarda gelen mektuplar gelen
  kutusunda geliş sırasıyla durur: kasa açılınca güvenilmeyen göndericinin mektupları, başka bir mektup kasayı
  değiştirdiyse bir kez daha denenir.
- **Mühürlenmeden kalan değişiklik** (inceleme bulgusu S18, 10 Aralık 2026): kayıt diske yazılır, mektubu sonra
  mühürlenir; arada uygulama kapanırsa (iOS'ta kaydedip hemen kapatmak) değişiklik buluttan eşitlenen eşe ancak iki kasa
  aynı ağda açıkken karşılaşınca gidiyordu. Kasa açılınca, giden kutusundaki damgadan (`sealedThrough`, 13.2) yeni kendi
  kayıtları (silmeler dahil) ve işlemleri yeni yapılmış gibi mühürlenir (`SyncCoordinator.resealOwn`); ağ başlamadan
  giden kutusundadırlar. Mektuplar yazılamadıysa damga da ilerlemez, o değişiklik de yeniden kurulur. Önceki sürümün
  kutusunda damga yoktur: ilk açılışta bugünkü en yeni kendi damgası yazılır, mektup kurulmaz. Eşin ulaşılan damgasına
  göre kurmak (bulgunun önerisi) seçilmedi: o bir önek sınırıdır, eşte tek kayıt eksikse takılır; giden kutusu eşin
  bildiği mektupları tek tek attığı için eşin zaten aldığı kayıtlar her açılışta yeniden mühürlenirdi.
- **Cihaz çıkarma her mektupla** (inceleme bulgusu S10, 10 Aralık 2026): eşin henüz bildiğini söylemediği çıkarma
  işlemleri (giden kutusunda o eşe duran mektupların `removals` etiketleri, `PostOffice.pendingRemovals`) o eşe giden
  sonraki her mektuba da konur, çıkarılan cihazlar `covered`'a yazılır. Çıkarma mektubu bulut kutusundan silinse de
  (bulut hesabına giren çıkarılmış cihaz, H7) eş çıkarmayı bu cihazın sonraki mektubuyla öğrenir: işlemler kayıtlardan önce
  uygulanır, değişiklik çıkarılan cihaza aktarılmaz. Önceki sürüm de işlemleri önce uygular ve `covered`'a uyar. Biçim
  değişmedi.
- **Etkileşimli eşitlemeyle birlikte:** alışverişten sonra özetler hâlâ farklıysa ve iki taraf da açıksa bölüm 5.2'deki
  tur yapılır; başarılı turdan sonra o eşin giden kutusundan turdan önce yazılmış mektuplar atılır (`PostOffice.clear`;
  geçişli bilginin durum mektubu kalır). Cevaptaki "açık" bilgisi, karşı taraf kilitliyken
  boşuna tur açılmamasını sağlar. Posta anahtarı olmayan (çok eski sürüm) eşle eskisi gibi doğrudan tur denenir.
- **Ulaştı bilgisi:** iki özet aynı olunca bu cihazdaki kayıtların hepsi o eşe ulaşmıştır; kasa kilitliyken de
  güncellenir. 25 Aralık 2026'dan beri ölçü geliş sırasıdır (`seq`: özetten önce okunan sayaç; özet bu cihazın daha eski
  bir haliyse o anın sayacı): sırası eşinkinin içindeki her sürüm ondadır, damgası ne olursa olsun (POSTA_VE_BULUT.md 3.8 ›
  Ulaştığı bilinmiyor). Damga sınırı (`through`) yalnız sırası olmayan eşte (önceki sürümün eşitleme bilgisi) geçerlidir.
  Kilitli eşin gelen kutusuna bırakılan mektup "ulaştı, kasası açılınca işlenecek" sayılır.
- **Zamanlama:** değişiklikten sonra beklemeden yakındaki eşlerle (aynı olay turundaki değişiklikler tek konuşmada; konuşma sürüyorsa bitince bir kez daha, arada gelenlerin hepsiyle; 26 Aralık 2026, önceden 1,5 sn); kilit açılınca, eş bulununca, bilgisayar uykudan uyanınca (tarama yeniden kurulur, bulut kutusuna bakılır; kasa kilitliyken de, inceleme bulgusu S3) ve elle eşitlemede hemen.
  Bırakılmamış mektubu olan eşle her turda (30 sn). Değişiklik yokken güvenlik yoklaması: bir çiftte cihaz kimliği küçük
  olan 5 dakikada bir, öteki 7 dakika boyunca eşinden ses çıkmazsa (gelen istekler de sayılır). Eş son temastan 10 dakika
  sonra yakında sayılmaz. Gelen kutusundan birleşen mektubun göndericisi aynı ağdaysa ona kısa yoklama yapılır, değilse
  durum mektubu gider (13.8). Yakında sayılan gönderici haber vermeden ağdan çıkmış olabilir (Wi-Fi kapandı): yoklama
  ulaşmazsa ulaştı bilgisi durum mektubuyla buluttan gider (inceleme bulgusu E9).
- **Uyum:** kısa özet ve cevaplardaki yeni alanlar isteğe bağlıdır, çerçevenin sürümü değişmez; geçersiz özet yok
  sayılır. Kısa özetsiz istek bütün özetle (`records`, `ops`) karşılanır: telefonların arka plan alıcıları böyle sorar.
  Bu yolda da `have`'deki mektuplar bırakılmış sayılır (inceleme bulgusu S12, 10 Aralık 2026): önceden yalnız
  atlanıyordu, telefonun gelen kutusunda duran mektup gönderende "bekliyor" kalıyor, buluta da yükleniyordu.
  Yayımlanmış her sürüm (4.0.0'dan beri) kısa özetle sorar ve cevap verir: istemcinin özetsiz cevaba bütün özetle yeniden
  sorduğu yol kaldırıldı (inceleme bulgusu S29, 10 Aralık 2026). Öyle bir cevap eşitlenmemiş sayılır: bu kasa açıksa
  etkileşimli tur denenir, değilse sonraki yoklama yeniden sorar.

### 13.5. Durumlar

| Bu cihaz | Karşı cihaz | Ne olur |
|---|---|---|
| Açık | Açık | `birak` (bizimkiler hemen birleşir), gerekirse kısa `getir` (onunkiler hemen açılır); özetler hâlâ farklıysa etkileşimli tur |
| Açık | Kilitli | `birak` (bizimkiler onun gelen kutusuna), gerekirse kısa `getir` (onunkiler hemen açılır) |
| Kilitli | Açık | `birak` (o hemen birleştirir), gerekirse kısa `getir` (onunkiler gelen kutusuna) |
| Kilitli | Kilitli | İki taraf da mektup alıp verir; her biri kasası açılınca işler |

Değişiklik yokken her satırda alışveriş aynı özetlerle biter: bir kısa `getir` ve cevabı.

Ayardaki "aynı ağda otomatik eşitleme" kapalıysa kasa kilitliyken ağ hiç açılmaz; kasa açıkken eskisi gibi
sadece başkalarının başlattığı eşitlemeye cevap verilir.

"Henüz sadece bu cihazda" göstergesi bu cihazda yapılıp başka hiçbir yere geçmemiş değişiklikleri sayar: soru "bu
cihaz kaybolursa değişiklik de gider mi?". Bir eşe ulaşan (etkileşimli tur, aynı kısa özet ya da durum mektubu), kilitli
eşin gelen kutusuna `birak` ile ya da bir eşin iCloud kutusuna bırakılan değişiklik sayılmaz; eş mektubu henüz açmamış
olabilir ama değişiklik artık başka bir yerde de durur. Kayıt ekranı aynı hesapla (`src/app/reach.ts`) kaydın bu
sürümünün hangi cihazlarda olduğunu gösterir: kaydı yazan cihaz, ulaştığı bilinen cihazlar ve gelen kutusuna bırakılanlar;
sadece iCloud kutusundaysa "iCloud'da bekliyor". Yolda olan (bulut kutusunda, giden kutusunda) ulaşılan damgadan önce
denetlenir (inceleme bulgusu S15, 10 Aralık 2026): damga ölçüldüğü andaki en yenidir, bu cihaza sonradan eski damgalı bir
kayıt gelirse (başka cihazın çevrimdışı yaptığı değişiklik) damganın içinde kalır ama eşe henüz gitmemiştir. Damgayı
ilerleten her yol eşin bildiği mektupları giden kutusundan atar: yeni kayıtta ikisi çatışmaz.

Damga sınırı başka cihazın değişikliğinde de yanılıyordu (25 Aralık 2026, gerçek cihazlarda): Redmi'nin değişikliği
Samsung'un Drive kutusunda beklerken Fedora onu Redmi'den, Samsung'la son eşitlemesinden sonra aldı; damgası Fedora'nın
Samsung için ölçtüğü sınırın içindeydi, Fedora Samsung'u "Eşitlendi" gösterdi. O günden beri eşte olan, geliş sırasıyla
ölçülür (her sürüm bu cihazda saklandığı yazmanın sırasını taşır, eşin sırası özetlerin aynı çıktığı anın sayacıdır;
POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor). Başka cihazın değişikliği eşin sırasından sonra geldiyse ve bu cihazın o eşe
mektubu yoksa eşte "Ulaştığı bilinmiyor" görünür (önceki adı "Başka cihazdan gidiyor"): bu cihaz göndermedi, ulaştığını da
bilmiyor (iki cihaz bir sonraki alışverişte özetlerini karşılaştırınca "Eşitlendi" olur). Cihaz kartı onu bu cihazda
bekleyen saymaz: gidecek bir şey yoksa gri saatle "Gidecek değişiklik yok" der (26 Aralık 2026'ya kadar "Son eşitleme").
İki cihaz hiç doğrudan konuşmuyorsa aradaki cihaz birinin değişikliğinin ötekine ulaştığını, aynı gün eklenen geçişli
bilgiyle öğrenir (2. aşama): mektuplar isteğe bağlı `seen` taşır, "şu cihazlar senin şu halini taşıyor"; alan cihaz onu
yalnız kendi özetleri üzerinden okur, ham iddia aktarılmaz. Geçişli bilgi göstergeyi değiştirir (kaydın satırı,
"{count} cihazda eşitlendi", cihaz kartı: "Eşitlendi"); mektubu yalnız veriyi tuttuğu doğrudan bilinen bir taşıyıcının
iddiasıyla budar. "Sadece bu cihazda", silmeden önceki uyarılar ve kendini çıkarırken bekleme yalnız doğrudan bilgiye bakar
(POSTA_VE_BULUT.md 3.8 › Geçişli bilgi). Zincir (aynı gün; A–B ve B–C konuşur, A ile C hiç): bulut yolu yalnız eş o kutudan
okuduysa "yolda" sayılır, eşin getirdiği sürüm onda sayılır (kaynak), eşin hali doğrudan öğrenilip özetler tutmayınca onda
olmayan onarılır (POSTA_VE_BULUT.md 3.8 › Zincir). Önceki açık (değişikliği yapan cihaz eşin okumadığı bulut kutusunu
`covered`'a yazıyordu, aradaki cihaz aktarmıyordu) böylece kapandı.

### 13.6. Güvenlik
- Mektup bölüm 4.3'teki zarftır: içeriği yalnızca alıcı, kasası açıkken okuyabilir; gönderen açılırken doğrulanır
  ve güvenilir listede olmalıdır (ML-DSA anahtarı biliniyorsa imzası da tutmalı, AGENTS.md 3.14). Çıkarılmış bir cihazın
  eski mektupları reddedilir.
- Mektupta oturum değeri yoktur, tekrar gönderilebilir. Bu zararsızdır: kayıtlar "son yazan kazanır" kuralıyla
  birleşir (aynı ya da eski kayıt hiçbir şeyi değiştirmez), işlemler imzalı ve etkisizdir, 24 saat kayma sınırı
  burada da uygulanır. Mektup ile etkileşimli mesajlar birbirinin yerine kullanılamaz: `receive` oturumsuz mesajı,
  `receiveUpdate` oturumlu mesajı reddeder.
- Ağ sırları kasa anahtarı değildir. Ele geçirilirlerse (ör. telefonun kilidi bir kez açıldıktan sonra alınan adli
  kopya): saldırgan cihazları ağda tanıyabilir, bir eş adına `getir` diyerek o eşe mühürlü mektupları alabilir ama
  açamaz, sahte mektup bırakabilir ama açılırken reddedilir. Kasa içeriği ve bütünlüğü korunur.
- Gelen kutusu sınırlıdır (500 mektup / 16 MB, en eskisi düşer); mektuplar kimliğine (`epk`) göre tekilleştirilir.
  Giden kutusu eş başına 200 mektup / 8 MB'tır; taşarsa en eskisi düşer ve o eşle bir sonraki etkileşimli tur
  farkı kapatır. Bulut kutuları da bu sınırla kalır: giden kutusundan atılan mektup (taşma, eşin listeden çıkması, eşin
  artık bildiği ya da etkileşimli turla aldığı mektup) eşin iCloud ya da Drive kutusuna bırakılmışsa ve kutudan alındığı
  görülmediyse gönderen onu oradan da siler (giden kutusunda `expired` listesi; inceleme bulgusu S13: eşin bildiği
  mektuplar önceden yalnız giden kutusundan atılıyordu, iCloud eşitlemesini kapatmış eşin kutusunda sonsuza dek
  kalıyordu). Google Drive'ın bağlantısı kesilince Drive'dan silinecekler unutulur (belirteç olmadan silinemez). Kutusuna
  hiç bakmayan cihazın (kaybolmuş telefon) kutusu her gönderenden en çok 200 mektup tutar. Listeden çıkarılan cihazın
  Drive kutusu ve okur işareti silinir; iCloud'da her gönderen o cihazın kutusuna bıraktığı mektupları siler (boş bölge
  kalır).
- Büyük değişiklik (yedekten geri yükleme, toplu aktarma) birden çok güncelleme mektubudur (inceleme bulgusu S5,
  `src/app/letterBatches.ts`): bir mektubun içeriği en çok 256 KB, yaklaşık 550 kayıt; işlemler önce gelir, cihaz
  çıkarmaları her mektupta. Önceden tek mektuptu: iCloud'un 1 MB'lık kaydına sığmayan mektup o eşin iCloud postasını
  tıkıyordu. Mektuplar buluta partiyle bırakılır (iCloud: tek işlemde en çok 50 mektup ve 900 KB; Drive: en çok 20
  mektup, her biri ayrı dosya); parti bırakılınca hemen işaretlenir. Bulutun tek mektup sınırını aşan mektup (çok büyük
  tek kayıt) buluta gitmez, ötekileri tıkamaz: yerel ağdan gider. Giden kutusunun 8 MB'ı sürer: yaklaşık 17 000 kayıttan
  büyük bir değişikliğin taşan ilk mektuplarını o eşle etkileşimli tur tamamlar. Biçim değişmedi: önceki sürüm her mektubu
  ayrı birleştirir.
- Pasif dinleyen biri çerçevelerin içini (özet, mektup sayısı) göremez; görünen, iki cihazın konuştuğudur.
- Mektuptaki yolda listesi (`covered`) mühürlü içeriktedir: yalnız alıcı okur, güvenilir bir cihazın imzasıyla gelir.
  Listede sadece cihaz kimlikleri vardır (güvenilir cihazlar zaten bilir), en çok 256 kimlik, metin olmayanlar atılır.
  Kötü niyetli güvenilir bir cihaz listeyi doldurup aktarmayı durdurabilir; zaten kasanın tamamına sahiptir, bu yeni bir
  yetki değildir. Değişiklik yine kaybolmaz: iki kasa açıkken etkileşimli tur farkı kapatır, uzaktan da onarım kapatır
  (aşağıda; POSTA_VE_BULUT.md 3.8 › Zincir).
- Geçişli bilgi (`seen`) de mühürlü içeriktedir, aynı sınırlarla (en çok 5 girdi, girdi başına 256 kimlik); aynı ağda posta
  çerçevesinin tablosunda da gider (iki eşin posta anahtarıyla şifreli ve doğrulanmış; bozuk girdi atlanır, fazlası kırpılır,
  çerçeve açılır). İddia olduğu gibi aktarılmaz: her cihaz alıcının özetlerinden ve cihazların (doğrudan ya da geçişli)
  sırasından kurar. Yalnız geçişli sırayla yazılan cihazın kaynağı (`origin`: bilgiyi ilk söyleyen) da yazılır; aracısı ya da
  kaynağı alıcı olan bilgi ona, mektupta da tabloda da, geri yazılmaz (birkaç adımda dönen yankı; POSTA_VE_BULUT.md 3.8 ›
  Bilgi tablosu). Kaynak yalnız dışarıda bırakır: uydurulan kaynak bilgiyi azaltır, budamayı artırmaz; kimlik biçiminde
  olmayan ve listede olmayan kaynak atlanır. Gelen kutularında bekleyenler (`inbox`) de mühürlü içeriktedir (en çok 512 çift,
  kimlik biçiminde olmayan eş ve bozuk çift atlanır; olgular birleşerek büyür, alıcının ve gönderenin kendi gelen kutusu
  süzülür): yalnız göstergeyi değiştirir, hiçbir mektubu budamaz ve aktarmayı
  değiştirmez; yalancı bir üye en çok kartı yanıltır. Geçişli bilgi göstergeyi değiştirir; mektubu
  yalnız veriyi tuttuğu doğrudan bilinen bir taşıyıcının iddiasıyla budar. Kayıp uyarılarını ("sadece bu cihazda", silmeden
  önceki uyarılar) yalnız doğrudan bilgi kapatır (25 Aralık 2026, zincir). Kötü niyetli güvenilir bir cihaz (B) yanlış
  iddiayla başka bir eşi (C) "eşitlendi" gösterebilir, bu cihazın C'ye mektuplarını (yeni cihaz ekleyenler dahil) budatabilir,
  "Çıkardığın cihazı henüz bilmiyor" ve yeni cihazın "henüz duyurulmadı" uyarılarını kaldırabilir: C'ye yeniden gönderimi
  durdurur. Yalnız erişilebilirliktir: kayıt kaybettiremez ("sadece
  bu cihazda" ve silmeden önceki uyarılar doğrudan bilgiyle kalır, değişiklik B'de ve bu cihazda durur); C ile ya da dürüst
  bir taşıyıcıyla sonraki doğrudan karşılaşmada onarım farkı kapatır. B zaten kasanın tamamına sahiptir.
- Onarım (`src/app/repair.ts`) yeni bir yetki vermez: yollanan, gönderenin zaten saklayıp aktarabildiği sürüm ve imzalı
  işlemlerdir, sıradan güncelleme mektubuyla (aynı doğrulama). Kötü niyetli cihaz onarımı tetiklemek için özet uydurabilir;
  bulutta eş başına beş dakikada bir, ilerlemeyince bir saatten bir güne beklemeyle sınırlı, mektuplar giden kutusunun
  sınırlarında. Drive'da yazanın mektubunun kutuda beklediğini dosyanın imzasız `gonderen` özelliğinden okur: aynı Google
  hesabına erişen biri onu uydurup o yazanın sürümlerinin onarımını, mektup kutuda durdukça geciktirebilir; yalnız gecikme
  (dosya silinince ya da alınınca onarım yine yollar, iki kasa açıkken etkileşimli tur kapatır).
- Kısa özet yeni bir yetki vermez. Posta anahtarını ele geçiren, bu cihazın özetini uydurup "aynı" dedirtirse o eşe giden
  mektuplar silinir ve eş eşitlenmiş görünür; önceden de bütün özeti uydurarak aynısını yapabiliyordu. Kayıt kaybolmaz:
  gerçek eşin bir sonraki alışverişinde özetler farklı çıkar, iki kasa açıkken etkileşimli tur farkı kapatır. Çerçevedeki
  tablo da yeni bir yetki vermez: posta anahtarını ele geçiren geçişli iddia uydurabilir (kısa özeti uydurmakla aynı etki).
- Okunan kutular (`boxes`) yalnız o cihazın kendi doğrulanmış mesajından alınır (posta çerçevesi ya da mektubun mührü):
  başka bir cihaz, onun adına "bu kutudan okumuyor" diyemez. Kendi adına söyleyen kötü niyetli cihaz yalnız kendine giden
  bulut yolunu kapatır.

### 13.7. Sınırlar
- Mektubu tutan cihaz açık (uyanık) ve aynı ağda olmalıdır. Kapalı bir Windows bilgisayarda kalan değişiklik,
  bilgisayar açılana kadar bekler: "kasa sadece cihazlarda" ilkesinin doğal sonucu.
- Aktarma kararı değişikliği yapan cihazın o anki bilgisine dayanır (13.4). Yanılırsa değişiklik kaybolmaz ama gecikir:
  eş ağdan haber vermeden çıkmışsa (Wi-Fi kapandı; 10 dakika daha yakında sayılır) mektup bağlanılamayınca buluta,
  bulut yolu yoksa değişikliği yapan cihaz eşle buluşana kadar bekler; başka bir cihazın o eşe bulut yolu olsa da aktarmaz.
  Eşinde iCloud ile eşitleme kapalıysa (gönderen bunu bilemez, iki Apple cihazı arasında iCloud'u açık sayar) iCloud'a
  bırakılan mektubu eş almaz; aynı ağdaki bir cihaz da ona aktarmaz. İkisinde de değişiklik, değişikliği yapan cihazla
  buluşunca ya da eşin kasası aynı ağdaki açık bir cihazla etkileşimli tur yapınca (kilit açılışında) gelir. Zincirden
  sonra (25 Aralık 2026; POSTA_VE_BULUT.md 3.8 › Zincir) bu iki yanılgı kalıcı değildir: bulut yolu yalnız eş o kutudan
  son yedi günde okuduysa "yolda" sayılır (kanıt), sayılmayan eşe değişikliği alan cihazlar da aktarır; yine kaçan fark
  eşin hali doğrudan öğrenilince onarılır (beş dakikadan yeni değişiklik beklenir: yazanın mektubu yolda olabilir).
- Telefonun arka planda kendiliğinden çekmesi ve evden uzakta eşitleme sonraki adımlardır (13.8).

### 13.8. Sonraki adımlar
- [x] **iPhone otomatik doldurma:** uzantı Face ID'den sonra aynı ağdaki cihazlardan bekleyen mektupları o an çeker,
  listeye ekler ve gelen kutusuna yazar (`ios/App/Shared/PostaFetcher.swift`; biçimler `apple/Sources/CodeyzerKasa/
  Posta.swift`). Kullanıcı uygulamayı hiç açmadan, Chrome'da kaydettiği parolayı Safari'de bulur. Son dakikada bakılmış
  kutuya (aynı ağ, iCloud, Drive) yeniden bakılmaz: kaynak başına son tamamlanan bakış App Group'ta durur, arka plan
  yenilemesi ve iCloud bildirimi de yazar (`CodeyzerKasa/PostaKisma.swift`). Drive'ın erişim belirteci uygulama ve uzantı
  arasında ortaktır, mektuplar dörder dörder indirilip geldikçe kutuya eklenir (inceleme bulgusu O5).
- [x] **iPhone arka plan yenilemesi:** iOS'un verdiği arka plan zamanında (`BGAppRefreshTask`, gece şarjdayken
  `BGProcessingTask`) mektuplar ağ sırlarıyla önceden çekilir ve açılmadan gelen kutusuna konur
  (`ios/App/App/BackgroundPosta.swift`).
- [x] **Android arka planda:** uygulama kapalıyken WorkManager işi (en sık 15 dakikada bir) aynı ağdaki cihazlardan
  bekleyen mektupları `getir` ile ister, sonra bağlıysa Google Drive kutusuna bakar; mektuplar açılmadan gelen kutusuna
  konur (`android/app/src/main/java/com/codeyzer/pass/posta/`). Android arka plandaki uygulamaya bağlantı kabul ettirmez:
  telefon sadece kendisi sorar, kilitli Mac'in elindekileri alır.
- [x] **Evden uzakta, Android ve Windows: Google Drive posta kutusu** (isteğe bağlı, kullanıcı açar; AGENTS.md 3.12).
  Mektuplar kullanıcının Drive'ındaki gizli uygulama klasöründe dosyadır (izin yalnızca `drive.appdata`); Drive'ı açan
  cihaz bir okur işareti bırakır, gönderen alıcının Drive'dan okuduğunu böyle bilir. Rota: iki Apple cihazı arasında
  iCloud, Drive'dan okuyan eşe Drive. Drive'ın bildirimi bir sunucu adresi ister: kutuya aralıkla bakılır (masaüstü
  yarım dakikada bir, Android açılınca, öne gelince ve uygulama kapalıyken en sık 15 dakikada bir; iPhone'da otomatik
  doldurma ve arka plan yenilemesi). Teslim, durum mektubu ve göstergeler iCloud'daki gibi.
- [x] **Sağlamlaştırma: iCloud posta kutusu.** Mektup aynı zamanda alıcının, kullanıcının özel iCloud alanındaki
  kutusuna bırakılır (CloudKit `iCloud.com.codeyzer.pass`, üretim ortamı, cihaz başına bölge `posta-<cihaz kimliği>`,
  kayıt türü `Mektup`; alanlar CloudKit'in şifreli alanlarında). iCloud değişikliği iPhone'a Apple'ın kendi sessiz
  bildirimiyle haber verir, telefon nerede olursa olsun mektubu alır; otomatik doldurma ve arka plan yenilemesi de
  kutuya bakar; Mac'te ağ yardımcısı bildirimi alır. Alıcı mektubu aldıktan (kasa açıksa birleştirip, kilitliyse gelen
  kutusuna koyup) sonra iCloud'dan siler. Mektup yeni bir şey getirdiyse göndericiye mühürlü bir durum mektubu bırakır:
  içinde yalnız kısa özet vardır (`{ type: 'status', records: [], ops: [], digest }`; önceki sürüm bütün listeyi
  taşıyordu, o mektup hâlâ açılır). Gönderen özet kendisininkiyle aynıysa değişikliklerinin hepsinin ulaştığını öğrenir
  ve o eşe giden mektupları atar; değilse özeti saklar, o eşten yeni değişiklik gelince yeniden karşılaştırır. Durum
  mektubu beklemeden, yeni değişiklik getiren her bakışta eş başına bir gider (26 Aralık 2026; önceden beş dakikada bir,
  ondan önce dakikada bir: ikinci değişikliğin ulaştı bilgisi beş dakika bekliyordu; POSTA_VE_BULUT.md 3.9); gönderici
  aynı ağdaysa onun yerine kısa yoklama yapılır
  (yerel ağda bunu alışverişin kısa özeti söyler). Aynı değişikliğin ikinci kopyası (aktarma) ve durum mektubu
  yanıtlanmaz. Ulaşılan HLC geri gitmez. Önce yerel ağ: eş aynı
  ağdaysa mektup iCloud'a bırakılmaz; yerel ağdan ulaşılamayan eşe (ilanı duruyor ama bağlanılamıyor, ör. telefon arka
  plana geçti) hemen, sürüp giden bir denemede bir dakika sonra bırakılır. Arka plana geçen iPhone uygulaması ilanını
  geri çeker; Mac bunu Bonjour'dan "kayboldu" diye duyar ve iPhone'u yakında saymaz. Bağlantı 5 sn'de kurulamazsa deneme
  düşer (önceden ad çözümü 3 dakika askıda kalabiliyordu). Uygulama öne gelince gelen kutusu ve iCloud kutusu beklemeden
  işlenir (sessiz bildirimleri iOS kısabilir). Kilitli kasa ya da arka plandaki iPhone mektubu gelen kutusuna alıp
  iCloud'dan siler ama durum mektubu gönderemez; gönderen, bıraktığı mektubun alıcının kutusunda hâlâ durup durmadığına
  bakar (kayıt kimliğiyle, alanlar indirilmeden): kaybolan mektup alıcıdadır (işlendiği bilinmez: göstergede "kasası
  açılınca güncellenecek" değil, ulaştığı bilinmiyor; POSTA_VE_BULUT.md 3.8 › Bulut kutusundan alınan). Son eşitlemenin yolu (aynı ağ, iCloud,
  Google Drive) cihaz kartında görünür. Kapalı cihaz açılınca kutusundaki mektupları alır. Bizim sunucumuz ve gömülü
  bildirim anahtarı yoktur; veri yine mühürlüdür. Apple'ın gördüğü: hangi cihaz
  bölgesine ne zaman, ne boyutta şifreli kayıt yazıldığı. Mac'te iCloud'a ağ yardımcısı erişir (kendi Developer ID
  profili olan `Codeyzer Pass Sync.app`). Windows'ta iCloud'a yalnızca web arayüzüyle erişilebildiği (Apple kimliğiyle giriş,
  en geç iki haftada bir yenileme, Gelişmiş Veri Koruması açık hesaplarda çalışmadığı bildiriliyor) için orada yerel
  ağ ve isteğe bağlı Google Drive kutusu kullanılır.
