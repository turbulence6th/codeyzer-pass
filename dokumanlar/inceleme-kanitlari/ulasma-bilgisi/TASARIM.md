# Ulaşma bilgisi: baştan inceleme ve sade tasarım (26 Aralık 2026)

Taban: `local-dev` 3284ff7. Kod yazılmadı; bu belge uygulayacak ajana yetecek kadar somut bir tasarımdır. Bölüm göndermeleri
(3.8, 13.6, 9.5) AGENTS.md'nin haritasındaki belgelere gider. Kullanıcıya görünen metinler değişmez; yeni metin önerilmez.

## Özet

- **Hüküm:** bugünkü yapının çekirdeği (geliş sırası, eşin sırası, kısa özet çapaları, geçişli iddia) doğru ve yeterince
  sadedir: bu, gözlemcinin kendi sayacıyla yazılmış bir **bilgi matrisidir** (matrix clock'un "son yazan kazanır" kayıtlara
  uyan biçimi). Bugün bulunan altı hatanın hiçbiri bu çekirdekten çıkmadı. Dördü **zamanlamadan** (iki ayrı durum mektubu
  zamanlayıcısı, yutulan zamanlayıcı, tükenen iz, beş dakikalık aralık), biri **gelen kutusu kanalının yanlış cebirinden**
  (değiştir-sil anlamlı rapor; damga, kaynak, aktaran, boş rapor hilesi ve bir saatlik süre bunu yamamak için), biri
  **sınıflandırmadan** (bulutta alınan = kilitli sanıldı; düzeldi) çıktı.
- **Öneri: baştan yazma yok; üç sadeleştirme.**
  1. **Gelen kutusu bilgisi büyüyen olgu kümesi olur** (F2): "Q, `id` kaydının en az `hlc` sürümünü aldı (belki açmadı)".
     Birleştirme kayıt başına en büyük hlc'dir (yarı-kafes). Kendi raporu ile aktarılan rapor ayrımı, damgalar (`t`), kaynaklar
     (`via`), `inboxT/inboxFrom/inboxAt`, boş rapor ve `RELAY_EMPTY_MS` silinir. Yankı tanım gereği zararsızdır. Olgu, eşin
     sırası onu kapsayınca yerelde budanır.
  2. **Bütün "söyleme" işi tek kuyruğa toplanır** (`TellQueue`, SyncCoordinator'da): ulaştı durum mektubu ile geçişli bilgi
     durum mektubu zaten aynı zarftır (`sealStatus` + tablo); iki ayrı zamanlayıcı (0 sn ve 5 dk) tek kurala iner. Eş başına
     bir giriş (`due`, `urgent`, `via`), tek zamanlayıcı, tur tıkında yedek bakış. Yutulan zamanlayıcı sınıfı yapısal olarak
     ortadan kalkar.
  3. **Aciliyet tek ve kalıcı bir kuraldan:** "P'nin değişikliğini P'nin ulaşamadığı Q'ya ben götürdüm" (borç, `owed[P][Q] = n`).
     Q'nun durumu değişince P'ye söylemek aciliyettir: aynı ağda konuşma 1,5 sn'de, bulutta durum mektubu 10 sn toplanıp
     (`SETTLE_MS`) gider, beş dakikalık aralık yok. Borç süreyle değil, Q'nun sırası n'yi geçip bu P'ye söylenince kapanır
     (tükenen iz hatasının sınıfı kalkar). Acil olmayan bilgi bir sonraki mektupla ya da konuşmayla, yoksa bugünkü gibi en geç
     beş dakikada gider.
- **Silinecek:** `inboxRelay` ve zinciri (seen.ts `relayedReports`, `inboxKey`, `mergeInboxBy`, `RELAY_EMPTY_MS`; table.ts
  `InboxRelay`, `parseInboxRelay`, `listedInboxRelay`; VaultApp `inboxStamp`, `inboxSent`, `noteInbox`'un damga dalı),
  VaultApp'in `seenChanged/seenTimer/seenRetry/postSeenStatuses/seenPostedAt/seenNewSince/SEEN_STATUS_MS/SEEN_SETTLE_MS`'i,
  SyncCoordinator'ın `postSeen/sealSeen/seenToPost/tableLazy/tableDue/shareTable/dropTable/relayedFrom/RELAY_SHARE_MS/
  statusDue/lastStatus/STATUS_MS/sendStatuses`'u ve ikiye bölünmüş "gönderildi" izleri (`tableSent`, `inboxTableSent`,
  `inboxSent`). Tahmin: üretim kodunda yaklaşık −630 / +230 satır (net ≈ −400; temkinli −320), testlerde ≈ −300 / +250.
- **W11 gözlemi** (D–Drive–C–B–A: D'nin A ve B kartı A ve B aldıktan sonra dakikalarca "Değişiklikler yolda"): kök neden C'nin
  D'ye geçişli bilgi durum mektubunun beş dakikalık aralığı (`SEEN_STATUS_MS`; yalnız ilk bilgi 10 sn toplanıyor, sonrakiler
  son mektuptan beş dakika bekliyor; ulaştı durum mektubunun aralığı aynı gün 0'a indi, bunun kalmıştı). 1. adım bunu kapatır.
- **Kullanıcının kararı gerekenler** (bölüm 9): K1 bulutta acil bilginin toplama süresi (öneri 10 sn) ve Drive izi; K2 acil
  olmayan bilginin bulut aralığı (öneri bugünkü 5 dk); K3 yankı korumasının (`origin`) kalması (öneri: kalsın); K4 yayımlanmamış
  zincir raporunun (`inboxRelay`) okunmaması (öneri: okunmasın); K5 önceki sürüm taşıyanda kalan "Son eşitleme: {when}" metni.

---

## 1. Problem tanımı

### 1.1. Cevaplanan sorular

Bir cihaz (X, "bu cihaz") dört soruyu cevaplar; hepsi **X'in o an elindeki bilgiyle**, Q'yla hiç konuşmadan da:

| # | Soru | Nerede | Kesinlik |
|---|---|---|---|
| S1 | Bu kaydın X'teki sürümü Q'da var mı, Q'nun gelen kutusunda mı, yolda mı (bulutta, X'te), bilinmiyor mu? | Kaydın satırı (`reachOf`), "{count} cihazda eşitlendi" | Gösterge: doğrudan + geçişli |
| S2 | X'ten Q'ya gidecek bir şey var mı; yoksa X'in değişiklikleri Q'ya nerede? | Cihaz kartı (`peerStatus`) | Gösterge: doğrudan + geçişli |
| S3 | X kaybolursa kaybolacak değişiklik var mı? | "Sadece bu cihazda", silmeden önceki uyarılar, "Önce eşitle", ayrılışın beklemesi, onaylanmamış ekleme/çıkarma | **Yalnız doğrudan** |
| S4 | X'in Q'ya mektubu atılabilir mi (iptal/budama)? | `pruneArrived`, `pruneRelayed` | Doğrudan; ya da verisi doğrudan bilinen taşıyıcının iddiası ("B ulaştırdıysa A iptal edebilir") |

"Bağlı" (son 60 sn canlı alışveriş, `liveAt`, yoklama) ayrı bir sorudur ("şu an anında gider mi?") ve bu tasarımın dışında
kalır; yalnız kartın en alttaki "Eşitlendi" dalı ona bakar.

### 1.2. Bilginin türleri

- **Doğrudan (kesin):** Q'nun kendi doğrulanmış sözü ya da X'in kendi gözlemi. (a) Kısa özetlerin aynı çıkması (posta
  cevabı, durum mektubu) ya da özetin X'in özet halkasında bulunması → eşin sırası `seq`; (b) Q'nun mektubundaki kendi geçişli
  iddiası (gönderenin kendisi için doğrudandır); (c) sürümü X'e Q'nun getirmesi (`StoredRecord.src`); (d) Q'nun `birak`
  cevabı "kilitliyim, şu mektupları gelen kutuma aldım" (X'in `InTransit.inbox`'u); (e) önceki sürüm için damga sınırı
  `through`.
- **Geçişli (gösterge):** başka bir cihazın Q hakkında sözü: geçişli sıra `seqVia` ve gelen kutusu olgusu (bugün `inboxBy`).
  Yalnız S1 ve S2'yi değiştirir; S4'ü yalnız taşıyıcının doğrudan sırası kapsadığı kadar; S3'ü hiç.
- **İpucu (kesin değil, olgu sayılmaz):** bulut kutusundan kaybolan mektup (`takenAt`): alındı ama işlendi mi, gelen kutusunda
  mı bilinmez. S1/S2'de "ulaştığı bilinmiyor" (gösterge), S3'te gelen kutusu gibi (doğrudan kipte "bu cihazdan çıktı").

### 1.3. Topoloji ve kısıtlar

Keyfi bağlı çizge: aynı ağda doğrudan (çerçeve + tablo), uzakta bulut kutusu (bildirimsiz, aralıkla bakılır; Drive'da her
mektup bir dosyadır ve sayısı ile zamanı görünür, içeriği görünmez). Kilitli cihaz mektup alır, açmaz; kilitliyken
kayıtlarının kısa özetini depodan hesaplar ama geçişli bilgi işlemez (`lockedTables`). Kayıtlar "son yazan kazanır"
(HLC); bir sürüm sonra gelenle örtülür, mektuplar sırasız ve birden çok yoldan gelir. Biçim sürümü artmaz; 4.0.x ile bir
arada çalışmak zorunludur (bölüm 6).

---

## 2. Bugünkü envanter ve sorunlar

### 2.1. Bilgi mekanizmaları

| Kod | Mekanizma | Yer | Ne yapar, neden | Hüküm |
|---|---|---|---|---|
| M1 | Geliş sırası, özet halkası, eşin sırası (`n`, `ring`, `seq`, `anchors`, `legacyN`) | `core/sync/arrival.ts`, `app/arrivals.ts` | Q'nun X'in hangi önekini tuttuğu, X'in kendi sayacıyla. Damga sınırının Redmi/Fedora/Samsung hatasını kapattı (25 Ara). | **Kalır** (çekirdek) |
| M2 | Damga sınırı `through` | `PeerSyncInfo`, `reach.ts` | Sırası olmayan (4.0.x) eş için. | **Kalır** |
| M3 | Kaynak `src` | `StoredRecord.src` | Q'nun getirdiği sürüm Q'dadır (Z5). | **Kalır** |
| M4 | Geçişli iddia `seen: [{d, by}]`, `deriveSeen`, `receiveSeen`, `seqVia/viaDevice/viaAt` | `seen.ts`, `table.ts`, VaultApp `noteSeen` | B, "Q senin `d` özetli halini tutuyor" der; A özeti halkasında bulup kendi sayacına çevirir. | **Kalır** |
| M5 | Yankı koruması `origin`, `viaOrigin`, `echoOf` | `seen.ts`, VaultApp | Bilgi kaynağına ya da aracısına geri yazılmaz (yalancı B'nin sözü dönüp onarımını budamasın). | **Kalır** (K3) |
| M6 | Gelen kutusu raporu `inbox`, `inboxBy`, `mergeInboxBy`, `relayedInboxOf`, `inboxReport` | `seen.ts`, VaultApp `noteInbox` | "Q'nun gelen kutusuna bıraktıklarım"; bildiren başına **değiştir-sil**. | **Değişir** → F2 olgu kümesi |
| M7 | Zincir raporu `inboxRelay {t, via}`, `inboxT/inboxFrom/inboxAt`, `inboxStamp`, `relayedReports`, `inboxKey`, `RELAY_EMPTY_MS`, boş raporda "damga + 1" | `seen.ts`, `table.ts`, VaultApp | M6'yı çok adımlı yapmak için: değiştir-sil anlamı yankıda ve dolanan bayat kopyada yanlış olduğu için kaynak başına damga, aktaranı geri yazmama, boş raporun özel yolu, bir saatlik süre. | **Silinir** |
| M8 | Bulutta alınan `InTransit.taken` | `postOffice.ts`, `reach.ts` | İpucu; gösterge "ulaştığı bilinmiyor", doğrudan kipte gelen kutusu. | **Kalır** |
| M9 | Sayılmayan mektuplar (`shown`, `inRelayedInbox`) | `postOffice.inTransit` | Geçişli sıranın ya da bildirilen gelen kutusunun kapsadığı mektup göstergede sayılmaz, teslim sürer. | **Kalır** (girdi F2'den) |
| M10 | Budama `pruneArrived`, `pruneRelayed`, `pruneVia` | `postOffice.ts`, VaultApp | S4. | **Kalır** |
| M11 | Taşıyıcı `withCarriers`, `behind.carried`, `carrier.legacy` | VaultApp | "Değişiklikler yolda". | **Kalır** |

### 2.2. Zamanlama mekanizmaları

| Kod | Mekanizma | Yer | Aralık | Hüküm |
|---|---|---|---|---|
| Z1 | Geçişli bilgiye bakış: `seenChanged` (`seenTimer` 0 sn), `seenRetry`, `postSeenStatuses(tableOnly)`, `seenPostedAt`, `seenNewSince`, `seenKey`, `inboxSent` | VaultApp | `SEEN_STATUS_MS` 5 dk, `SEEN_SETTLE_MS` 10 sn | **Silinir** → `TellQueue` |
| Z2 | Tablo yolu: `postSeen` ('shared'/'posted'/'later'/false), `sealSeen`, `seenToPost`, `sharesTable`, `shareTable` (`tableDue`), `tableLazy`, `dropTable`, `relayedFrom` | SyncCoordinator | `CHANGE_DEBOUNCE_MS` 1,5 sn, `RELAY_SHARE_MS` 5 dk | **Silinir** → `TellQueue` (`sharesTable` kalır) |
| Z3 | Ulaştı durum mektubu: `confirm`, `statusDue`, `lastStatus`, `sendStatuses`, `lanConfirms` | SyncCoordinator | `STATUS_MS` 0 | **Birleşir** → `TellQueue` (`lanConfirms` kalır: aynı ağda konuşmadır) |
| Z4 | "Gönderildi" izleri: `tableSent`, `inboxTableSent` (`TABLE_REFRESH_MS` 30 dk), `seenKey` (diskte), `inboxSent`, `seenLetterAt` | ikisi | — | **Tek ize iner** |
| Z5 | Aktarma `relaySoon`, `relayDue` | SyncCoordinator | 1,5 sn | **Kalır** (veri akışı) |
| Z6 | Gönderenin kutusuna sık bakması `STATUS_WATCH_MS`, `TAKEN_CHECK_STEPS`, `fetchInterval` | SyncCoordinator | 2 dk, basamaklı | **Kalır** (alan taraf gecikmesi) |
| Z7 | Kilitliyken gelen tablo `lockedTables` | SyncCoordinator | — | **Kalır**, sadeleşir (F2 birleşimi) |
| Z8 | "Bağlı": `probe`, `liveAt`, `PROBE_MS`, `LIVE_MS` | SyncCoordinator | 30 sn / 60 sn | **Kalır** (ayrı soru) |

Sayım: **yedi bilgi kanalı** (M1–M8, M5 hariç tutulursa) ve **dört ayrı söyleme yolu** (Z1–Z4), aralarında **yedi sabit**
(`SEEN_STATUS_MS`, `SEEN_SETTLE_MS`, `STATUS_MS`, `RELAY_SHARE_MS`, `TABLE_REFRESH_MS`, `RELAY_EMPTY_MS`,
`CHANGE_DEBOUNCE_MS`) ve **dört "gönderildi mi" izi**.

### 2.3. Çakışmalar

1. **Aynı zarfın iki zamanlayıcısı.** `sendStatus` (Z3) ve `sealSeen` (Z2) ikisi de `sealStatus(peer, letterTable(...))`
   mühürler: aynı tür mektup, aynı içerik (kısa özet + tablo). Biri 0 sn, öbürü 5 dk aralıkla, birbirinin anını
   (`seenLetterAt`) sayarak. W11'deki "yolda" böyle kaldı: C, D'nin değişikliğini alır almaz ulaştı mektubunu yolladı
   (içinde "C'de"), B ve A saniyeler sonra aldı; "A'da, B'de" bilgisi ilk mektuptan beş dakika sonrasını bekledi.
2. **Aciliyet iki yerde.** VaultApp `urgent`'i yalnız gelen kutusu değişince verir; SyncCoordinator `relayedFrom`'a bakar,
   yalnız aynı ağdaki tablo yolunda. Bulut yolunda aciliyet hiç yok: her şey 5 dk aralıkta.
3. **Dört iz, dört anlam.** `seenKey` (diskte, iddia + rapor izinin özeti, durum mektubu ve tablo), `tableSent` (yalnız
   iddialar, 30 dk), `inboxTableSent` (yalnız rapor, 30 dk), `inboxSent` (yalnız rapor, `urgent` için). Biri güncellenip
   öbürü güncellenmeyince bilgi ya iki kez gider ya hiç gitmez (tablosuz istek kuralı bunun yamasıdır).
4. **İddialar yarı-kafes, rapor değil.** Geçişli sıra yalnız ilerler (max): sırası, tekrarı, yankısı zararsız. Gelen kutusu
   raporu ise "bildirenin son sözü" (değiştir-sil): bu yüzden zincirde kaynak başına damga, aktaranın kimliği, geri yazmama,
   boş rapor için "damga + 1" ve bayat boş raporun bir saat sonra susması gerekti. Yamaların hepsi bu cebir uyuşmazlığının
   sonucu.
5. **`'later'` kuralı.** Eşe kayıt taşıyan mektup bekliyorsa durum mektubu yazılmaz: bekleyen mektubun tablosu **mühürlendiği
   anın** tablosudur, sonraki bilgi onunla gitmez; 5 dk sonra yeniden bakılır.

### 2.4. Bugün bulunan hatalar ve sınıfı

| Hata (commit) | Belirti | Sınıf |
|---|---|---|
| Yutulan zamanlayıcı (a2fd430) | Uzaktaki eşin 5 dk'lık yeniden denemesi beklerken aynı ağdaki eşlere tablo gitmedi; A'nın C kartı 91 sn–15 dk "yolda" | Zamanlama (tek `if (timer) return`) |
| Tek adımlı durum mektubu (a2fd430) | İlk adımdan sonrası 5 dk bekledi | Zamanlama (aralık) |
| Tükenen iz (fedafa0) | Alıcının eski hali için gelen söz `relayedFrom`'u tüketti, tablo sonraki konuşmaya kaldı, o konuşma olmadı | Zamanlama (süreli/tüketilen iz) |
| 5 dk ulaştı aralığı (46b0c57) | D açıkken C'nin D kartı 5 dk "kasası açılınca eklenecek" | Zamanlama (aralık) |
| Bulutta alınan "kilitli" (46b0c57) | `taken` gelen kutusu sayıldı | Sınıflandırma (düzeldi) |
| Tek adımlı rapor (3284ff7) | "Kasası açılınca eklenecek" B'ye geldi, A'ya gelmedi | Kanal (M6 değiştir-sil, yayılmıyordu) |
| W11, bu akşam | D'nin A/B kartı dakikalarca "yolda" | Zamanlama (geçişli durum mektubunun 5 dk aralığı) |

Hiçbiri M1–M4'ten çıkmadı. Sonuç: **model kalır, kanal ve zamanlama sadeleşir.**

---

## 3. Önerilen algoritma

### 3.1. Model: gözlemci çerçevesinde bilgi matrisi

Her cihaz X'in yalnız ilerleyen bir geliş sayacı `n_X` vardır; `S_X(n)` = X'in sayacı n iken tuttuğu sürümler kümesi (her
kayıt için en yeni hlc). Kayıtlar "son yazan kazanır" olduğu için "tutmak" örtüyle tanımlanır: `Q ⊒ S_X(n)` ⇔ `S_X(n)`'deki her
`(id, h)` için Q'da `h' ≥ h` olan bir `(id, h')` var.

X her Q için iki tamsayı tutar (bugünkü alanlar):

- `d_X[Q]` = `seq`: doğrudan bilinen en büyük n, `Q ⊒ S_X(n)`.
- `g_X[Q]` = `seqVia`: geçişli bilinen en büyük n (aracısı `viaDevice`, anı `viaAt`, kaynağı `viaOrigin`).

`K_X[Q] = max(d, g)` matrisin X satırıdır, X'in kendi sütun ölçüsüyle. Sıradan matris saatinden (Wuu–Bernstein 1984,
"two-dimensional time table"; Sarin–Lynch 1987) farkı: satırlar yazar başına sayaçla değil gözlemcinin geliş sırasıyla
yazılır, çeviri **çapalarla** yapılır: X, Y'nin bildirdiği kısa özet `d`'yi halkasında n'de bulduysa `S_Y(o an) = S_X(n)`
eşitliği bir çeviri noktasıdır (`anchors`). Y, "Q ⊒ S_Y(m)" bilgisini X'e "Q ⊒ (özeti `d` olan hal)" diye yazar
(`deriveSeen`), X onu n'ye çevirir (`receiveSeen`).

**Neden yazar başına sürüm vektörü (version vector, Parker vd. 1983) değil:** (1) Kayıtlar örtülür: Q, A'nın `r@h1`'ini hiç
görmeden `r@h5`'i alabilir; yazar başına önek "h1'i aldı" diyemez, istisnalı vektör (VVwE, Malkhi–Terry 2005) ya da noktalı
bağlam (DVV, Preguiça vd. 2010; δ-CRDT causal context, Almeida vd. 2018) ve her mektupta örtülen noktaların taşınması
gerekir. (2) Mektuplar sırasız ve çok yoldan gelir: önek varsayımı tutmaz, istisna kümesi büyür. (3) Yeni alanlar kayda ve
mektuba girmeli; 4.0.x kaydı yeniden yazınca bilmediği alanı düşürür (3.6), vektör delinir. Gözlemci çerçevesi bunların
hiçbirini istemez: özet eşitliği kümenin eşitliğidir, önek kendiliğinden doğrudur. **Bu yüzden M1/M4 korunur.**

### 3.2. Olgular ve birleştirme kuralı (iki yarı-kafes)

Ağda dolaşan bilgi iki tür olgudur; ikisi de **monoton doğrudur** (bir kez doğruysa hep doğrudur) ve birleştirmesi değişmeli,
birleşmeli, eşgüçlüdür (join-semilattice):

- **F1 (işledi):** "Q ⊒ S_X(n)". X'te `K_X[Q]` olarak, birleştirme `max`. Q'nun kümesi yalnız büyür (LWW'de örtü yalnız
  ilerler; kasa silinip yeniden katılan cihazın kimliği yenidir), bu yüzden doğruluk kalıcıdır. Telde: `seen` (bugünkü biçim).
- **F2 (aldı, belki açmadı):** "Q, `id`'nin en az `h` sürümünü aldı". X'te `H_X[Q]: id → hlc`, birleştirme kayıt başına
  `max(hlc)` (HLC karşılaştırması). Telde: `inbox: { Q: [[id, hlc], …] }` (bugünkü alan, **yeni anlam**: gönderenin
  bildiği bütün olgular, kendi bıraktıkları ve başkalarından duydukları ayrımsız).

F2'nin kaynağı yalnız doğrudan gözlemdir: X'in yerel ağda kilitli Q'ya bıraktığı ve Q'nun `birak` cevabında aldığını
söylediği mektuplar (bugünkü `InTransit.inbox`). Bulutta alınan (`taken`) F2'ye **girmez** (ipucu; 46b0c57'nin kararı).
Başkasından gelen F2 olgusu birleştirilip olduğu gibi aktarılır; F1'den farkı, çeviri gerekmemesidir (kayıt kimliği ve hlc
evrenseldir).

Göstergede öncelik (bugünkü `reachOf` sırası korunur): `wrote` > `src`/`d` kapsıyor (`reached`) > `g` kapsıyor (`reached`) >
F2 kapsıyor (`inbox`) > bu cihazın bulut kutusundaki mektubu (`icloud`/`drive`) > giden kutusu (`missing`) > damga sınırı >
doğrudan gelen kutusu > `taken` (`elsewhere`, doğrudan kipte `inbox`) > yazan bu cihaz ise `missing`, değilse `elsewhere`.

### 3.3. F2'nin ayrıntıları

- **Tutulduğu yer:** `PeerSyncInfo[Q].inboxHas?: Array<[id, hlc]>` (isteğe bağlı, sıralı). Bugünkü `inboxBy` (bildiren →
  çiftler) kalkar: kimin söylediği önemsizdir, olgu doğrudur ya da değildir.
- **Kendi olguları:** her çizimde `InTransit.inbox` → `H_X[Q]`'ya `max` ile girer (bugünkü `noteInboxes`, damgasız).
- **Gelen olgu:** `noteInbox(sender, inbox)`: alıcı kendisini ve listede olmayan cihazları atar (bugünkü `listedInbox`),
  her `(Q, id, hlc)` için `max`. Göndericinin kendisi hakkındaki olgu da alınır (zararsız; dürüst gönderici yazmaz).
- **Budama (yerel, tek yönlü):** X, `(Q, id, h)`'yi şu durumlarda siler: (a) Q'nun X'teki doğrudan ya da geçişli sırası,
  X'teki `id` sürümünü kapsıyor ve o sürüm `≥ h` (F1, F2'yi örttü); (b) Q listeden çıktı; (c) `id` X'te artık yok (kayıt
  silinse de silme işareti kalır; yalnız depodan tamamen düşen kayıt). Silmek yalnız "artık söylemem" demektir; alıcılar
  kendi F1'leriyle ayrıca budar. Doğru bilgi silindiği için hiçbir yanlış gösterilmez: F1 F2'den önce gelir.
- **Boyut:** bütün Q'larda en çok `MAX_INBOX_RECORDS` (512) çift (bugünkü sınır). Sığmazsa X en eski kayıtlardan değil,
  **kayıt kimliğine göre sıralı ilk 512**'yi yazar (belirlenimci; alıcıda hiçbir şey silinmez, en çok bazı kayıtlar bugünkü
  gibi "Ulaştığı bilinmiyor" görünür). Evde (kilitli eş yokken) alan hiç yazılmaz: boyut değişmez (syncLoad).
- **Boş rapor yok:** boş küme bilgi değildir, yazılmaz. Q açınca olgular F1'le örtülür.

### 3.4. Yankı

- **F2:** birleştirme eşgüçlü olduğu için yankı doğruluğu bozmaz; trafiği de bozmaz, çünkü söyleme yalnız iz değişince olur
  (bölüm 4) ve yankı izi değiştirmez. Kaynak, aktaran, damga gereksizdir.
- **F1:** dürüst cihazlar arasında yankı da zararsızdır (doğru olgu). Yankı koruması (`origin`, `echoOf`) yalnız **yalancı**
  bir üyenin sözünün dönüp kendisinin ya da başkasının budamasını tetiklemesini keser (zincir testi "yalancı B", "iki adımda
  dönen söz"). Budama geçişli iddiaya dayandıkça bu koruma değerlidir; ~40 satırdır ve sınanmıştır. **Öneri: kalsın** (K3).
  İzin (bölüm 4.2) hesaplanmasında da bugünkü gibi dışarıda bırakılan cihazlar sayılmaz.

### 3.5. Bayat bilgi ve saat

F1'de bayatlık yoktur (eski özet daha küçük n verir, `max` yok sayar). F2'de "bayat" = Q açtı ama X henüz F1 almadı: X
"Ulaştı · kasası açılınca eklenecek" der. Metin geçmiş için doğrudur ("ulaştı"), "kasası açılınca" kısmı Q'nun F1'i gelene
kadar gecikir; bu bugünkü değiştir-sil yolunun da sınırıdır (boş raporun zincirden gelmesi gerekiyordu). Saat kullanılmaz:
F2 kaydın kendi HLC'siyle karşılaştırılır; damga kalkınca "saati geri giden cihazın raporu alınmaz" sınırı da kalkar.

### 3.6. Neden doğru: değişmezler ve kanıt taslağı

- **D1 (doğruluk):** Dürüst cihazlarda her F1 ve F2 olgusu doğrudur. *Taslak:* F1 kaynağı özet eşitliği ya da gönderenin
  kendi iddiasıdır; çeviri `S_Y(t) = S_X(n)` eşitliğine dayanır, `Q ⊒ S_Y(m) ⊒ S_Y(t)` (m ≥ çapa sayacı) ⇒ `Q ⊒ S_X(n)`.
  F2 kaynağı Q'nun `birak` cevabıdır; olgular monoton olduğu için aktarma doğruluğu korur.
- **D2 (monotonluk):** `K_X[Q]` ve `H_X[Q]` yalnız büyür (budama F2'den yalnız F1'in örttüğünü siler; gösterge açısından
  `reached ⊐ inbox` olduğu için kullanıcının gördüğü durum geri gitmez: "Eşitlendi"den "kasası açılınca"ya dönmez).
- **D3 (yakınsama):** Çizge bağlıysa ve her cihaz bir eşe söyleyeceği iz değişince (ve en geç `TABLE_REFRESH_MS`'te) söylüyorsa,
  her olgu sonlu sürede her cihaza varır (anti-entropi/epidemik yayılım, Demers vd. 1987; zaman damgalı anti-entropi,
  Golding 1992). F2 için doğrudan; F1 için ek koşul: çeviri noktası (alıcının bir halinin gönderende bilinmesi). Her mektup
  gönderenin kendi son özetini de taşır (`deriveSeen`'in `own` girdisi), alıcı o hale bir kez eşit olduysa çeviri vardır;
  hiç eşit olmadıysa F1 yayılmaz, gösterge temkinli kalır ("Ulaştığı bilinmiyor"; bugünkü sınır, güvenli yön).
- **D4 (sonlanma, ping-pong yok):** Söyleme yalnız alıcıya özel iz değiştiğinde olur; iz sonlu yükseklikli yarı-kafesin bir
  fonksiyonudur ve yalnız gerçek bir değişiklik (yeni sürüm ya da bir cihazın onu alması) onu yükseltir. Bir değişiklik
  başına söyleme sayısı ≤ (cihaz sayısı × iletişim kenarı), pratikte toplama süresiyle 1–2.
- **D5 (kesin/gösterge ayrımı):** S3 yalnız `d`, `src`, `through` ve doğrudan gelen kutusuna bakar (`reachOf(…, direct=true)`;
  değişmez). S4 bugünkü kural: geçişli iddia yalnız taşıyıcının `d`'si kadar budar. F2 hiçbir zaman budamaz, S3'ü
  kapatmaz.
- **D6 (güvenlik):** Yalancı üye en çok göstergeyi yanıltır (F2: yanlış "kasası açılınca eklenecek"; F1: yanlış "Eşitlendi"
  ve bugünkü gibi budatma, onarımla düzelir; 13.6). Yeni yetki yoktur: tablo zaten mühürlü/doğrulanmış kanaldadır.

---

## 4. Zamanlama: tek söyleme kuyruğu

### 4.1. Yapı

SyncCoordinator'da `TellQueue`: eş başına en çok bir giriş `{ due: number; urgent: boolean; via?: CloudKind; lazyLan?: true }`,
tek `setTimeout` (en erken `due`'ya), ayrıca her tur tıkında (`TICK_MS`) yedek bakış. Zamanlamak `due = min(eski, yeni)`
demektir; "zamanlayıcı varsa dön" yoktur (yutulan zamanlayıcı sınıfı yapısal olarak kalkar). Ateşleme sırayla çalışır
(tek söz zinciri); kasa kilitliyken girişler bekler, `attach`'ta ateşlenir.

VaultApp yalnız iki şey verir: `tableFor(peerId)` (F1 iddiaları + F2 olguları, yankı süzülmüş) ve bilgi değişince
`coordinator.knowledgeChanged()` (bugün `seenChanged`'i çağıran yerler: `recordSync`'te `seq/seqVia/anchors` değişimi,
F2 değişimi, `noteInboxes`).

### 4.2. Tetikler ve iz

- **İz:** `key(P) = claimsKey(iddialar, self, echoOf(P)) + '|' + F2 olgularının (P hariç) sıralı izi`. Eş başına tek "son
  söylenen": bellekte `{ key, at }`, diskte bugünkü `seenKey` (kısa iz). `tableSent`, `inboxTableSent`, `inboxSent`,
  `seenLetterAt` kalkar. Söyleme kanalı ne olursa olsun (tablo, durum mektubu, güncelleme mektubunun tablosu) söylenince
  güncellenir; tablosuz isteğin cevabı söylenmiş sayılmaz (bugünkü kural).
- **`knowledgeChanged()`:** listedeki her P için `key(P) ≠ son söylenen` ise P kuyruğa girer; aciliyeti bölüm 4.3.
- **Ulaştı (bugünkü `confirm`):** P'nin değişikliği bu cihaza geldi → P kuyruğa `urgent` girer (`via` = mektubun geldiği
  bulut). Aynı ağda bugünkü gibi `lanConfirms` → konuşma (kısa özet onu taşır); bu yol değişmez.

### 4.3. Aciliyet: borç

`owed: Map<P, Map<Q, n>>` (bellekte; isteğe bağlı olarak `PeerSyncInfo`'ya yazılabilir, bkz. risk R3): P'nin değişikliğini
(sırası n) Q'ya bu cihaz götürdüyse girer. "Götürdü" = aktarma mektubu yazıldı (bugün `relayedFrom`'un yazıldığı yer,
SyncCoordinator ~2550: `change.from = P`, alıcı Q değişikliğin `covered` listesinde değil). Kapanış: P'ye giden bir söyleme,
Q'yu `K[Q] ≥ n` ile ya da Q için F2'de o sürümlerle taşıdığında (aktarılan değişikliğin sürümlerinin hepsi Q'da "reached"
ya da "inbox"); ya da 24 saat sonra. **Süreyle tükenmez, eski halle tükenmez** (fedafa0'ın sınıfı), ilgisiz bir değişiklikte
açılmaz (syncLoad'ın kuantum testi: kapanmış borç yoktur).

`urgent(P)` ⇔ ulaştı tetiği **ya da** `key(P)`'deki değişen cihazlardan biri `owed[P]`'de. Değişen cihazlar bellekteki son
söylenen izle karşılaştırılarak bulunur; uygulama yeniden açıldıysa (yalnız disk izi var) izde geçen bütün cihazlar değişmiş
sayılır.

Örnek (W11 zinciri D–Drive–C–B–A): D'nin `covered`'ı `{D, C}`; C aktarırken B'ye ve A'ya mektup yazar → `owed[D] = {B: n, A: n}`.
B alınca, sonra A alınca C'nin `key(D)` değişir, değişen B ve A borçlu → acil. Evde dört cihaz: `covered` hepsini içerir,
aktarma yok, borç yok → acil yok, syncLoad değişmez.

### 4.4. Kanal seçimi (ateşlemede)

| Eşin durumu | Acil | Acil değil |
|---|---|---|
| Aynı ağda, tablo konuşan (`sharesTable`) | `due = now + CHANGE_DEBOUNCE_MS` (1,5 sn), konuşma (`syncWith`), tablo istekte | `lazyLan`: bir sonraki konuşmanın tablosuyla gider; eş konuşulmadan yakından düşerse giriş bulut kuralına geçer |
| Uzakta ya da tablo konuşmuyor (4.0.x, bugünkü tek adımlı) | Durum mektubu, `due = ilk tetik + SETTLE_MS` (10 sn; K1) | Bir sonraki güncelleme mektubunun tablosuyla gider; o yoksa durum mektubu `due = son söyleme + LAZY_MS` (5 dk, bugünkü aralık; K2) |

Durum mektubu: giden kutusunda eş başına tek (`postStatus` bugünkü gibi öncekinin yerine geçer, bulut kopyası silinir).
**`'later'` kuralı kalkar:** bekleyen güncelleme mektubu varken de durum mektubu yazılır; ikisi aynı yolla gider, durum
mektubu en çok bir küçük dosyadır. Tablo konuşan eşle konuşulunca durum mektubu atılır (bugünkü `dropStatus`).

### 4.5. Yük ve Drive izi

| Senaryo | Bugün | Öneri |
|---|---|---|
| Evde dört cihaz, bir değişiklik (syncLoad E5) | 3 mektup, ≤3 posta isteği, durum yok | Aynı (borç yok, tablo bir sonraki konuşmada) |
| Herkes uzakta, iCloud, ikinci değişiklik | 3 güncelleme, ≤3 durum | Aynı: 3 ulaştı (acil); üçüncü cihaz bilgileri acil değil, 5 dk ya da sonraki mektupla |
| D–Drive–C–B–A, D'de değişiklik, B ve A birkaç sn içinde alır | C→D: ulaştı (1 dosya) + geçişli (5 dk sonra, 1 dosya) | C→D: 1 dosya (10 sn toplanır, "C, B, A'da") |
| Aynı, A bir saat sonra alır | 2–3 dosya, A'nınki 5 dk aralığa takılır | 2 dosya, A'nınki A alınca 10 sn içinde |
| En kötü (sürekli değişiklik, uzun zincir) | eş başına ≤ 12/saat geçişli + ulaştı başına 1 | Acil: değişiklik başına eş başına ≤ (borçlu cihaz + 1), toplama süresiyle pratikte 1–2; acil değil ≤ 12/saat |

Gecikme: D'nin kartı, A aldıktan sonra en çok `SETTLE_MS` (10 sn) + Drive'a yükleme + D'nin kutuya bakma aralığı (öndeyken
yarım dakika; `STATUS_WATCH_MS` sürerken yarım dakikada bir) içinde düzelir. Kullanıcının istediği "en çok kutuya bakma
aralıkları kadar" budur; 10 sn bedeli birden çok adımın bilgisini tek dosyada toplamaktır.

E5 sınırları (`src/__tests__/app/syncLoad.test.ts`) değişmeden geçmeli: boşta 0 tur, ≤12 posta, ≤12 KB; değişiklik evde 3
mektup, ≤3 posta, ≤8 KB, durum 0; kilitli iki cihaz evde: durum ve bulut 0; uzakta: ≤3 durum, ≤6 bulut mektubu, ≤10 KB;
eşitleme bilgisi yazmaları; kuantum testi.

---

## 5. Kullanıcı durumlarının türetilmesi (saf fonksiyonlar)

Girdiler (çizimde, saf): `K[Q] = {d, g}`, `late` listeleri, `H[Q]` (F2), `InTransit` (bu cihazın mektupları: `outbox`,
`cloud`, `inbox`, `taken`, `letters*`, `removals`, `adds`), `through`, `src`, `connected`, `syncing`, `nearby`, `lastSyncAt`,
`viaAt`, duyuru bilgisi, taşıyıcı.

### 5.1. Kaydın satırı (`reachOf(peer, record, direct)`)

| Sıra | Koşul | Durum | Satır metni |
|---|---|---|---|
| 1 | yazan Q | `wrote` | eşte var |
| 2 | `src = Q` ya da `d` kapsıyor | `reached` | ulaştı ("Eşitlendi") |
| 3 | `!direct` ve `g` kapsıyor | `reached` | ulaştı |
| 4 | `!direct` ve `H[Q][id] ≥ hlc` | `inbox` (damga sınırı kapsıyorsa `reached`) | «Ulaştı · kasası açılınca eklenecek» |
| 5 | bu cihazın mektubu bulut kutusunda | `icloud`/`drive` | bulutta |
| 6 | bu cihazın giden kutusunda | `missing` | bu cihazda bekliyor |
| 7 | sıra yok ya da kendi değişikliği ve `through` kapsıyor | `reached` | ulaştı |
| 8 | doğrudan gelen kutusunda (`InTransit.inbox`) | `inbox` | gelen kutusunda |
| 9 | `taken` | gösterge `elsewhere`, doğrudan `inbox` | ulaştığı bilinmiyor |
| 10 | yazan bu cihaz | `missing` | bu cihazda bekliyor |
| 11 | diğer | `elsewhere` | ulaştığı bilinmiyor |

Bugünkünden tek fark 4. satırın girdisi (`relayedInbox` yerine `H[Q]`); sıra ve metinler aynı.

### 5.2. Kart (`peerStatus`, öncelik sırasıyla; değişmez)

| Koşul | Metin |
|---|---|
| takılan yeni cihaz / öğrenmedi | «Seni henüz tanımıyor» |
| `waiting.removals` | cihaz çıkarma uyarısı |
| duyurulmamış yeni cihaz | yeni cihaz duyurusu |
| `syncing` | «Eşitleniyor…» |
| `missing > 0` ve taşıyıcı hepsini tutuyor | «Değişiklikler yolda» (taşıyıcı önceki sürümse «Son eşitleme: {when}», K5) |
| `missing > 0` | «… değişiklik gönderilmeyi bekliyor» |
| `cloud > 0` | «… değişiklik Google Drive'da / iCloud'da bekliyor» |
| `lettersHere > 0` / `lettersInCloud > 0` | «Gidecek değişiklik var» / «Gidecek değişiklik … bekliyor» |
| doğrudan gelen kutusu dolu ya da (`behind.inbox > 0` ve `elsewhere = 0`) | «Ulaştı · kasası açılınca eklenecek» |
| hiç bilgi yok, yakında değil | «Henüz eşitlenmedi» |
| `elsewhere > 0` | «Gidecek değişiklik yok · {an}» |
| `connected` | «Eşitlendi» |
| diğer | «Gidecek değişiklik yok · {an}» (an yoksa ansız) |

`behind`, `carrier`, `carried` bugünkü gibi `reachOf`'tan sayılır. "{count} cihazda eşitlendi" = `1 + |{Q: peerHas}|`. S3
türevleri (`onlyHere`, `unacknowledged`, ayrılış, "Önce eşitle") `direct=true` ile; F2'yi görmez.

---

## 6. Biçim ve uyum

### 6.1. Tel biçimi

| Alan | Bugün (3284ff7) | Öneri |
|---|---|---|
| `seen` (mektup, çerçeve) | iddialar + `origin` | Aynı |
| `boxes` | okunan kutular | Aynı |
| `inbox` | gönderenin kendi bıraktıkları; boş nesne = "bekleyen yok" | Gönderenin bildiği bütün F2 olguları (kendi + duyduğu), alıcı ve gönderen hariç; boşsa **yazılmaz** |
| `inboxRelay` | `{t, via}` | **Yazılmaz**; okurken yok sayılır (K4) |

Yeni alan yok, ileti türü yok, sürüm artmaz.

### 6.2. Sürüm sürüm bir arada çalışma

| Karşıdaki | Ondan gelen | Ona giden | Sonuç |
|---|---|---|---|
| 4.0.5 / 4.0.6 (yayında) | `seen`, `inbox` yok | Bilmediği alanları atar (`parseLetter`, `parseRequest`) | Bugünkü gibi: geçişli bilgi yok, kalıcı uyarı yok; tablo konuşmaz → bulut kuralı |
| local-dev 25 Ara (`seen`) | iddialar | `inbox` atılır | Aynı |
| local-dev 26 Ara (`boxes`, `inbox` tek adım; 75ca137) | Kendi raporu: olgu olarak `max`'la alınır; boş raporu yok sayılır (olgu F1'le örtülür) | Olguların tamamı, o onu "gönderenin kendi raporu" sayar, gönderen girdisini değiştirir | Gösterge doğru: olgu doğrudur; budama yok |
| 3284ff7 (`inboxRelay`) | `inbox` olgu olarak alınır, `inboxRelay` yok sayılır | `inboxRelay` yok: onun için damgasız rapor = tek adım, aktarmaz | Zincir o cihazda tek adım kalır (yalnız gösterge) |

Bu ara biçimler **yayımlanmadı** (yalnız kullanıcının deneme cihazlarında; 4.1.0 henüz çıkmadı). Zorunlu uyum 4.0.x iledir;
ara sürümlerde yalnız "bozulmasın, gösterge temkinli kalsın" aranır.

### 6.3. Depo

- `PeerSyncInfo`: yeni isteğe bağlı `inboxHas?: Array<[string, string]>`. Kalkanlar: `inboxBy`, `inboxT`, `inboxFrom`,
  `inboxAt`. Açılışta okunmaz, `recordSync` bir sonraki yazmada atar (yalnız gösterge; ara sürümlerin yazdığı).
  4.0.x `{...önceki, ...yeni}` birleştirdiği için bilmediği alanı korur: zararsız.
- `seenKey` kalır (tek iz).

### 6.4. Donmuş örnekler (9.5)

`test-verileri/onceki-surumler/2026-12-26-gelenkutusu/` okunmaya devam eder (mektuplar boş `inbox` taşır: alıcı yok sayar).
Yeni alan olmadığı için yeni donmuş örnek gerekmez; `inboxRelay` taşıyan mektubun yeni sürümce açılması (yok sayılması)
`oncekiSurumler.test.ts`'te, testte üretilen bir mektupla sınanır. Swift ve Kotlin tabloyu okumaz: değişiklik yok.

---

## 7. Silinecek ve korunacak kod

### 7.1. Silinecek (tahmini üretim satırı)

| Dosya | Silinen | ≈ satır |
|---|---|---|
| `src/app/seen.ts` | `RELAY_EMPTY_MS`, `relayedReports`, `inboxKey`, `mergeInboxBy`, `relayedInboxOf` (yerine 10 satırlık `inboxFactsOf`), `TransitiveEvidence`'ın `inboxBy/inboxT/inboxFrom/inboxAt` alanları ve başlık yorumunun zincir paragrafı; `inboxReport` → `inboxFactsFor` (aynı boy) | −140 / +25 |
| `src/core/sync/table.ts` | `InboxRelay`, `parseInboxRelay`, `listedInboxRelay`, `MAX_RELAY_ORIGINS`, `stampOf`, `tableFields`'ın dördüncü alanı | −70 |
| `src/core/sync/SyncEngine.ts` | `LetterTable`'ın `inboxRelay`'i, `listedInboxRelay` çağrıları, ayrıştırmadaki alan | −15 |
| `src/app/VaultApp.ts` | `SEEN_STATUS_MS`, `SEEN_SETTLE_MS`, `seenPostedAt`, `seenNewSince`, `seenTimer`, `seenRetry`, `seenRunning`, `seenChanged`, `postSeenStatuses`, `inboxStamp`, `inboxSent`, `inboxFor`'un zinciri, `noteInbox`'un damga ve aktarma dalları (→ 15 satırlık `max` birleşimi), `recordSync`'teki `inboxBy` birleşimi | −190 / +45 |
| `src/app/SyncCoordinator.ts` | `postSeen`, `sealSeen`, `seenToPost`, `dropTable`, `shareTable`, `tableDue`, `tableLazy`, `tableTimer`, `relayedFrom`, `RELAY_SHARE_MS`, `seenLetterAt`/`seenLetterSentAt`, `statusDue`, `lastStatus`, `STATUS_MS`, `sendStatuses`, `tableSent`+`inboxTableSent` ikiliği, `noteTableInbox`'un zinciri, `lockedTables`'ın zincir alanı | −220 / +160 (`TellQueue`, `owed`, kanal seçimi) |
| **Toplam** | | **≈ −635 / +230 (net ≈ −400; temkinli tahmin −320)** |

Testler: `seen.test.ts` (zincir/rapor/iz testleri, ≈ −120), `core/SyncEngine.seen.test.ts` (`inboxRelay` taşınması, ≈ −50),
`VaultApp.gelenKutusu.test.ts` › "gelen kutusu raporunun damgası" (≈ −70), `post.test.ts`/`table` sınırları (≈ −30),
zamanlama iç ayrıntısını sınayanlar (`seenRetry`, `relayedFrom` tükenmesi; davranışları senaryo testinde kalır). Eklenecek:
`TellQueue` birimi, F2 yarı-kafes birimi, zincir senaryoları (bölüm 8.2) ≈ +250.

### 7.2. Korunacak

M1–M5, M8–M11; `relaySoon`, `lanConfirms`, `STATUS_WATCH_MS`/`TAKEN_CHECK_STEPS`, `TABLE_REFRESH_MS` (yalnız tek izle),
`probe/liveAt`, `lockedTables` (sade), onarım (`repair.ts`), `postStatus`'un "eş başına tek durum mektubu" kuralı,
`takeStatus`, `dropStatus`, `PeerStatus.tsx` ve metinler (yalnız `relayedInbox` alanının adı `inboxHas`'a göre değişebilir).

---

## 8. Uygulama planı ve testler

Her adım ayrı commit, sonunda bir tam `npm run test:run` (ajan başına bir tam koşu; düşen dosya tek başına yeniden), masaüstü
tip kontrolü, belgeler aynı adımda.

### 8.1. Adımlar

1. **Tek kuyruk ve borç (W11 hatası).** SyncCoordinator'a `TellQueue` ve `owed`; `confirm`'un bulut dalı ve
   `postSeen/sealSeen/dropTable/shareTable/tableLazy/tableDue/relayedFrom/statusDue/sendStatuses` kuyruğa taşınır; VaultApp'in
   `seenChanged/postSeenStatuses/seenRetry/...`'ı `coordinator.knowledgeChanged()` çağrısına iner; `'later'` kalkar; dört iz
   tek ize iner. Biçim değişmez. *Önce kırmızı test:* D–Drive–C–B–A'da (a) saat ileri alınmadan (önceki durum mektubunun
   aralığı dolmamışken) ve (b) A, B'den 15 sn sonra alırken D'nin A kartı A aldıktan sonra `SETTLE_MS + bakma aralığı` içinde
   "Gidecek değişiklik yok" demeli; C→D durum dosyası sayısı ≤ 2. Bugünkü kod (a)/(b)'de beş dakika bekler.
2. **F2 yarı-kafes.** `inboxHas` + `max` birleşimi + F1 ile yerel budama; `inbox` alanının yeni anlamı; `inboxRelay` ve
   zinciri silinir. *Testler:* birleştirmenin değişmeli/eşgüçlü olduğu (birim, rastgele sıra ve tekrar), A–B–C–D aynı ağda D
   kilitli (bugünkü `gelenKutusu` senaryosu, damga iç ayrıntısı olmadan), D açınca olguların zincirde kalkması, yankının
   (aynı olgunun geri gelmesi) hiçbir şey değiştirmemesi, arada 3284ff7 ve 75ca137 gibi davranan cihaz.
3. **Temizlik ve belgeler.** POSTA_VE_BULUT.md 3.8'in "Bilgi tablosu › Tetik", "Zincirde gecikme", "Gelen kutusu, geçişli ›
   Zincir boyunca" alt maddeleri tek "Söyleme kuyruğu" maddesine iner (kararlar ve kullanıcı alıntıları gerekçe olarak kalır);
   mimari 13.6'nın `inbox` cümlesi; TEST_STRATEJISI.md 9.5 notu. Güvenlik sayfası değişmez (koruma değişmiyor).
4. **Cihazlarda deneme** (kullanıcıyla; deneme kasası, 9.6): W11'de D–Drive–C–B–A ve A–B–C (C kilitli); sahte Drive
   (`CZ_SAHTE_DRIVE`) ile dosya sayısı ölçülür.

### 8.2. Test planı

- **Birim:** `TellQueue` (`due = min`, ateşleme sırası, kilitliyken bekleme, tik yedeği, yakından düşen tembel giriş),
  `owed` (açılma, Q'nun eski haliyle kapanmama, `K ≥ n` ile kapanma, 24 saat), F2 (`max`, budama, sınır, listede olmayan),
  `reachOf` 4. satırın yeni girdisi.
- **VaultApp zincirleri (gerçek tur aralığıyla, saat ileri alınmadan):** A–B–C aynı ağ (her cihazın değişikliği, kart
  saniyeler içinde); A–B–C, C kilitli ("kasası açılınca eklenecek" A'da; mektup budanmaz; C açınca kalkar); D–Drive–C–B–A
  (yukarıdaki kırmızı test); önceki sürüm ortada (4.0.6 gibi davranan B: veri akar, kalıcı uyarı yok); saat sapması (D'nin
  saati 7 dk geri: F2 saatten bağımsız, F1 çapalarla); cihaz çıkarma (çıkarılan Q'nun olguları ve borçları düşer, "Çıkardığın
  cihazı henüz bilmiyor" yalnız doğrudan bilgiyle kalkar); yalancı B (yankı koruması).
- **Davranış sözleşmesi (aynen geçmeli, değiştirilmez):** `syncLoad.test.ts` (bütün E5 sınırları); `VaultApp.zincir.test.ts`
  bütün senaryoları (özellikle "zincirde kart … saniyeler içinde", "yankı", "onarım", "bilgi tablosu", "kilitli eşin gelen
  kutusu, geçişli", "önceki sürüm ve kilitli eş", okunan kutular); `VaultApp.gelenKutusu.test.ts`'in ilk üç `describe`'ı
  (bulutta alınan; zincir boyunca; tek adımlı sürüm ortada); `VaultApp.reachUnknown.test.ts`; `VaultApp.seen.test.ts`;
  `reach.test.ts`; `postOffice.test.ts` (`pruneRelayed`, `takeStatus`, sayılmayan mektup); `peerStatus.test.ts`;
  `connected.test.ts`; `oncekiSurumler.test.ts` (bütün donmuş örnekler); `repair*.test.ts`.
- **Silinecek/yeniden yazılacak:** `gelenKutusu` › "raporun damgası: bayat rapor ve yankı" (yerine yarı-kafes testi),
  `seen.test.ts`'in `relayedReports/inboxKey/mergeInboxBy` testleri, `SyncEngine.seen.test.ts`'in `inboxRelay` taşınması,
  zamanlama iç ayrıntısı (`seenRetry` beklerken `tableOnly`).

---

## 9. Riskler ve açık sorular

### 9.1. Kullanıcının kararı

- **K1 — Bulutta acil bilginin toplama süresi.** Öneri `SETTLE_MS = 10 sn`: zincirin birkaç adımı tek Drive dosyasında, gecikme
  bakma aralığının içinde. 0 sn: her adım ayrı dosya (D–Drive–C–B–A'da değişiklik başına 3 dosya), kart birkaç saniye erken.
  30 sn: daha az dosya, gecikme yarım dakika artar. (Drive'da dosya sayısı ve zamanı görünür, içerik görünmez.)
- **K2 — Acil olmayan bilginin bulut aralığı.** Acil olmayan = alıcının kendi değişikliğiyle ilgisiz, başkalarının
  değişikliklerinin başka cihazlara ulaştığı; kartı değiştirmez (yalnız "Gidecek değişiklik yok · {an}"in anı ve kaydın
  satırındaki "Ulaştığı bilinmiyor" → "Eşitlendi"). Öneri: bugünkü 5 dk (Drive izi bugünkünden artmaz). Seçenekler: 30 dk
  (daha az iz) ya da yalnız sonraki mektupla (en az iz, kaydın satırı bir sonraki değişikliğe kadar temkinli).
- **K3 — Yankı koruması (`origin`).** Öneri: kalsın (yalancı üyenin geçişli budamayı büyütmesini keser, ~40 satır). Kaldırmak
  sadeleştirir ama "yalancı B" ve "iki adımda dönen söz" testleri düşer; ancak geçişli iddiayla budama da kaldırılırsa
  (kullanıcının "B ulaştırdıysa A iptal edebilir" kararına aykırı) güvenle kalkar.
- **K4 — Yayımlanmamış zincir raporu.** 3284ff7'nin `inboxRelay`'i yeni sürümce okunmasın (öneri; yalnız deneme cihazlarında
  var, gösterge bilgisi). Okunsun derseniz `via`'daki raporlar da `max`'la olgu olarak alınır (~10 satır).
- **K5 — Önceki sürüm taşıyıcıda «Son eşitleme: {when}».** "Son eşitleme" başka her yerden kalktı; burada kaldı (taşıyıcı 4.0.x
  ise ulaştırdığı hiç öğrenilmez). Bu tasarım değiştirmez; «Gidecek değişiklik yok · {an}»e çevirmek tutarlı olur, metin
  kararı sizin.

### 9.2. Riskler

- **R1 — F2'nin bayat kalması:** Q açtıktan sonra F1 X'e ulaşmazsa (zincir koptu) X "Ulaştı · kasası açılınca eklenecek" demeye
  devam eder. Bugünkü yolun da sınırıdır (boş rapor aynı zincirden gelmeli); "ulaştı" kısmı doğrudur, uyarı değildir.
- **R2 — F1 çevirisinin olmaması:** alıcının hiçbir hali göndericide bilinmiyorsa geçişli sıra yayılmaz; değişmeyen bugünkü
  sınır (güvenli yön).
- **R3 — Borcun bellekte olması:** uygulama yeniden açılınca borçlar unutulur, o bilgi "acil değil" kuralına (en geç 5 dk) düşer.
  Kabul edilebilir; gerekirse `PeerSyncInfo.owed?: Record<Q, n>` (isteğe bağlı) ile kalıcı yapılır (+15 satır).
- **R4 — Acil durum mektubunun fazlalığı:** alıcı sık sık değişiklik yapıyor ve zincir uzunsa acil mektup değişiklik başına
  1–2'dir; sınırsız döngü yoktur (D4). syncLoad'a "D–Drive–C–B–A, beş değişiklik art arda" yük testi eklenmeli.
- **R5 — Ara sürümlerle karışık kasa:** 75ca137 cihazı yeni sürümün olgu kümesini "gönderenin raporu" diye saklar; olgular
  doğru olduğu için yanlış gösterge çıkmaz, yalnız o cihaz eskiyi F1 gelene kadar tutar.
- **R6 — Değişikliğin genişliği:** 1. adım SyncCoordinator'ın en karışık bölgesine dokunur; syncLoad ve zincir testleri sözleşme
  olarak korunmalı, adım 2 ayrı commit olmalı ki 1. adım tek başına geri alınabilsin.

### 9.3. Kaynaklar

- G. T. J. Wuu, A. J. Bernstein, "Efficient Solutions to the Replicated Log and Dictionary Problems", PODC 1984 (iki boyutlu
  zaman tablosu: her düğümün başkalarının ne bildiğini bilmesi).
- S. K. Sarin, N. A. Lynch, "Discarding Obsolete Information in a Replicated Database System", IEEE TSE 1987 (matris saatle
  budama).
- A. Demers vd., "Epidemic Algorithms for Replicated Database Maintenance", PODC 1987 (anti-entropi, dedikodu).
- R. A. Golding, "Weak-Consistency Group Communication and Membership", 1992 (zaman damgalı anti-entropi, alındı vektörleri).
- D. S. Parker vd., "Detection of Mutual Inconsistency in Distributed Systems", IEEE TSE 1983 (sürüm vektörleri).
- D. Malkhi, D. Terry, "Concise Version Vectors in WinFS", DISC 2005 (istisnalı vektörler).
- N. Preguiça vd., "Dotted Version Vectors", 2010; P. S. Almeida vd., "Delta State Replicated Data Types", JPDC 2018 (noktalı
  nedensel bağlam).
- M. Shapiro vd., "Conflict-free Replicated Data Types", SSS 2011 (yarı-kafes birleşimi, yakınsama).
