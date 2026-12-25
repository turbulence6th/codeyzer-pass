# Güven: Araştırma ve Mesaj Çerçevesi

Duyuruda en büyük sorun güven olacak: insanlar "parolalarım çalınır mı?" diye korkuyor. Bu belge o korkuyu anlamak için yapılan araştırmayı (bölüm 1), mesaj çerçevesini (bölüm 2–4, Türkçe ve İngilizce), duyuru ve mağaza taslaklarını (bölüm 5) ve kullanıcının vereceği kararları (bölüm 6) toplar. Kasım 2026'da yazıldı. **Hiçbir metin yayımlanmadı, mağazalara yüklenmedi, sosyal medyaya gönderilmedi.**

**İlke: güven abartıyla değil doğrulukla kazanılır.** Her iddia uygulamanın bugünkü davranışına dayanır; dayanağı bölüm numarasıyla yazılıdır (AGENTS.md'deki haritadan bulunur). Korunamayanlar da söylenir. Yapılmamış olan "açacağız", "henüz yok" diye yazılır (kodun açılması lansmana kadar böyleydi; site ve duyurular ürünün çıkmış hâlini anlatır, kaynak kodu açık depoya bağlanır: kullanıcının kararı, 1 Aralık 2026, TANITIM_SITESI.md 12.2); bağımsız denetim sözü verilmez (kullanıcının kararı, 30 Kasım 2026). Sitedeki karşılığı güvenlik sayfasıdır (`/tr/guvenlik/`, `/en/security/`; TANITIM_SITESI.md 12.8): uygulamanın koruması değişince önce o sayfa, sonra bu belge güncellenir.

Sınırlar:
- Rakiplerin adı mesajlarda geçmez, kimse kötülenmez. Herkesin bildiği tehdit türleri anlatılır: merkezi kasa sızıntısı, şirketin kapanması, tek ana parola, hesabın ele geçirilmesi. Bölüm 1'deki şirket adları yalnız kaynak içindir.
- "Açık kaynak" denmez, "kaynak kodu açık" denir: lisans FSL-1.1-ALv2'dir, OSI onaylı değildir (15.1).
- Bağımsız denetim yapılmadı ve sözü verilmez (kullanıcının kararı, 30 Kasım 2026).
- "Analitik yok" yalnız uygulama için söylenir. Tanıtım sitesi ziyaretleri yalnız onayla ölçer (TANITIM_SITESI.md 12.7); bunu gizlilik sayfası anlatır, güven mesajları anlatmaz ve "hiç veri toplamıyoruz" demez.

## 1. Araştırma: korkular ve güven verenler

**Yöntem** (27 Kasım 2026): web araması; önce birincil kaynaklar (kullanıcı çalışmaları, resmi duyurular), sonra haberler. Alıntılar açılan sayfalardan alındı; köşeli parantezdeki numaralar bölüm 7'deki kaynaklardır. Rakamları belirleyici olan altı kaynak ayrıca yeniden açılıp denetlendi (bölüm 7'de "denetlendi"). Parola yöneticisi şirketlerinin ya da inceleme sitelerinin yaptırdığı anketler "satıcı anketi" diye işaretlidir, temkinle okunur.

### 1.1. Merkezi kasa sızıntısı
- 2022'de bir bulut parola yöneticisinin (LastPass) müşteri kasalarının şifreli yedeği çalındı; site adresleri şifresizdi, şirket ana parolanın kaba kuvvetle denenebileceğini kendisi yazdı [1].
- Zayıf ana parolalı kasalar yıllar sonra da kırılıyor: TRM Labs 35 milyon dolardan fazla çalıntı kriptoyu bu sızıntıya bağladı (Aralık 2025) [3]; ABD'li soruşturmacılar 150 milyon dolarlık bir soygunu da ilişkilendirdi, şirket kesin kanıt olmadığını söylüyor [2].
- İngiltere'nin veri koruma otoritesi (ICO) şirkete 1,2 milyon sterlin ceza verdi (Aralık 2025, 1,6 milyona kadar kullanıcı); aynı açıklamada parola yöneticilerini "güvenli ve etkili" diye önermeyi sürdürdü [4].
- **Bize düşen:** "kasaların toplandığı merkezi bir yer yok" doğru ve güçlü bir cevap. Ama aynı risk bizde şifreli yedek dosyasında var: dosyayı çalan, yedek parolasını çevrimdışı sınırsız dener (3.13). Yedek parolası uyarısı mesajın parçasıdır.

### 1.2. "Bütün yumurtalar bir sepette" ve ana parola
- Kullanmayanlar tek hata noktasından ve ana parolayı unutup her şeyi kaybetmekten korkuyor; kullananlar da aynı korkuyu taşıyor (30 görüşme) [5].
- Yaşlılar buluta ve cihazlar arası eşitlemeye gençlerden daha az güveniyor, kontrolü elde tutmak istiyor (26 kişi, yaş ortalaması 70) [6].
- Acemi kullanıcı için ana parola ilk engel; bilerek dışarıda tutulan hesapların başında banka geliyor (37 kişi, üç ay) [7].
- **Bize düşen:** "ana parola yok" korkuyu azaltır, ama bedelini de söylemek gerekir: kasanın anahtarı cihazın kilidi olur (3.2). "Sepet" bir sunucu değil kullanıcının cihazlarıdır; sepetin kapağı cihaz kilididir.

### 1.3. Bulut ve "kim görebilir"
- İnsanlar parolaların nerede durduğunu ve şirket çalışanlarının onları görüp göremediğini bilmiyor [5].
- Kullanmamanın en sık nedeni güvensizlik (bir üniversitede 65 kullanmayandan 24'ü) [8].
- Kullananlar bile "ciddi bir güvensizlik" yüzünden önemli parolalarını koymuyor (279 kullanıcı) [9].
- ABD'de 2020'de katılımcıların %65'i parola yöneticilerine, %30,5'i onları yapan şirketlere güvenmiyordu (satıcı anketi) [10].
- **Bize düşen:** güvenlik sayfasının "Kim neyi görebilir" tablosu (biz, Apple, Google, aynı ağdaki biri, kayıtlardaki siteler) doğrudan bu soruya cevaptır.

### 1.4. Ürün kapanınca
- Dropbox Passwords 28 Ekim 2025'te kapandı, kayıtlar sunuculardan kalıcı olarak silindi [11]. ESET Password Manager 18 Ekim 2027'de çalışmayı durduracak, veriler silinecek [12]. Microsoft Authenticator'ın parola özelliği Ağustos 2025'te kaldırıldı [13]. Verisini bulutta değil telefonda tutan bir yönetici (Myki) de satın alındıktan sonra kapandı; kullanıcılara dışa aktarma için yaklaşık altı hafta kaldı [14].
- **Bize düşen:** "şirket kapanırsa?" sorusu gerçek ve yakın tarihli. Bugünkü cevap: uygulama bize bağlanmadan çalışır, kayıtlar cihazlarda ve şifreli yedekte durur, cihazlar aynı ağda bizsiz eşitlenir, kaynak kodu açık. 30 Kasım 2026'dan beri "şifreli yedeğini uygulama olmadan da açarsın" denir: MIT lisanslı yedek açıcı yedeği tarayıcıda, ağa bağlanmadan açar ve kayıtları ekranda gösterir (YEDEK_VE_KURTARMA.md 3.13). Açıcıyı uygulama yedeğin yanına kaydeder; sitede yayımlanmaz (aynı gün karar: site kapanabilir, yüklü uygulama silinemez). Güvenlik sayfasının "Codeyzer kapanırsa?" cevabı ve destek sayfasının yedek bölümü onu anar, bağlanmaz. Şifresiz dışa aktarma olmayacak: kullanıcının kararı, 30 Kasım 2026 (LISANS_VE_GUVEN.md 6.4; bölüm 6).

### 1.5. Cihaz kaybı ve kurtarma
- ABD'de katılımcıların %57'si telefonunu kaybederse hesaplarının çoğundan kilitleneceğini düşünüyor (satıcı anketi, 2021) [15].
- Apple uçtan uca şifrelemenin kurtarmadaki bedelini açıkça yazıyor: anahtarlar Apple'da olmadığı için yardım edemez [16].
- **Bize düşen:** bütün cihazlar birlikte kaybolursa ve şifreli yedek yoksa kasa da gider (3.13): saklamadan söylenir, yedek öne çıkarılır.

### 1.6. Doğrulanabilirlik
- Kullanmanın en güçlü öngörücüsü kullanım kolaylığı; parola yöneticisinin nasıl çalıştığını bildiğine inanmak da kullanmayla ilişkili [8]. Benimsemenin ana engeli güven ve şeffaflık eksikliği [19].
- Katılımcılar bağımsız kanıtın, matematiksel doğrulamanın ve tanıdık bir şirketin kullanma isteklerini artıracağını söylüyor (beyan; bir seçenekteki sertifika kurumu hayaliydi) [18].
- Uyarı: mesajlaşma uygulamalarıyla ilgili bir çalışmada sıradan kullanıcıların çoğu gizliliği güvenlik sanıyor, açık kod ve denetim olumsuz algılanabiliyor [17].
- **Bize düşen:** "kaynak kodu açık" rozet gibi değil, neden işe yaradığıyla anlatılır: kasayı algoritmanın gizliliği değil anahtar korur, kodu okuyan anahtarı öğrenmez, daha çok göz hata bulur (LISANS_VE_GUVEN.md 3).

### 1.7. Yeni araştırmalar
- ETH Zürih ve USI, dört bulut parola yöneticisinin "sıfır bilgi" iddiasını sunucu kötü niyetliyken inceledi; saldırıların çoğu parolaları ele geçirmeye yetiyordu (Ocak 2026, USENIX Security 2026) [20].
- DEF CON 33'te (Ağustos 2025) gösterilen DOM tabanlı eklenti tıklatma saldırısı, denenen 11 tarayıcı eklentisinin hepsinde varsayılan ayarla çalıştı [21].
- ABD kurumları "şimdi topla, sonra çöz" riskine karşı kuantuma dayanıklı şifrelemeye geçişi öneriyor; Apple iMessage'da bunu yaptı [22].
- **Bize düşen:** sunucumuz yok, ama bulut posta kutusu var. Oradaki saldırgan mektupları okuyamaz, sahte mektubu cihazlar reddeder, araya sahte anahtar sokamaz: cihaz anahtarları QR'la ve güvenlik koduyla doğrulanır, ML-KEM ve ML-DSA anahtarları cihazın kendi imzasıyla duyurulur; güncel cihazlar arasında mektuplar ve cihaz listesi kuantuma dayanıklı imzayla da korunur (1.5, 3.14, mimari 13.6). Eklentide tıklatma koruması var (6.9), ama "bağışık" denmez.

### 1.8. Benimseme
- ABD'de yetişkinlerin %36'sı parola yöneticisi kullanıyor. Kullanmayanların %37'si gerek görmüyor, %23'ü güvenli olduklarına inanmıyor, %16'sı nasıl çalıştıklarını bilmiyor. Kullananların %89'u, kullanmayanların %56'sı güvenli buluyor (Ekim 2024, 1.000 kişi) [23].
- Güven kullandıkça artıyor; güvenmenin en sık nedeni dolaylı güven (çalışmayı yürüten kuruma ya da tavsiye edene güvenmek). Açıklamasız bir hata penceresi güveni sarsıyor [7].

### 1.9. Türkiye
- 2020'de Türkiye'de her hesaba farklı parola kullananlar %36, parolalarını tarayıcıda saklayanlar %15 (Kaspersky'nin raporundan, haberler üzerinden; raporun kendisi açılmadı) [24]. Güncel, Türkiye'ye özgü bir parola yöneticisi anketi bulunamadı.

### 1.10. Güven verenler
1. Verinin nerede durduğunu ve kimin okuyabildiğini sade dille anlatmak [5][8][19] → güvenlik sayfası, "Kim neyi görebilir".
2. Denemek: kullananlar kullanmayanlardan çok daha fazla güveniyor [23][7] → kolay ilk kurulum, ücretsiz sürüm.
3. Dolaylı güven: tavsiye, tanınmış kurumlar [7]. Resmi kurumlar kategoriye güveniyor: ICO ceza verirken bile parola yöneticilerini önerdi [4] → yeni bir ürünün sicili yok; yerini okunabilir kod, denetim raporu ve tavsiye doldurur.
4. Bağımsız doğrulama [18] → denetim yaptırılmıyor (kullanıcının kararı, 30 Kasım 2026); yerini okunabilir kod ve kullanıcının kendisinin sınayabileceği iddialar tutar, denetim iddia edilmez.
5. Kontrol hissi ve yerel saklama [6] → "kasa yalnızca cihazlarında" doğrudan karşılık.
6. Özenli, hatasız arayüz [7] → hata iletisi kuralı (5.1) zaten var.
7. Kolay kurulum: kullanımın en güçlü öngörücüsü [8].

### 1.11. Mesaj için sonuçlar
1. **Sepeti tarif et, korkuyla satma.** Kasanın bizde kopyası yok; toplu kasa hırsızlığının hedefi yok. Riskin nereye taşındığını da söyle: cihazın kilidi ve yedek dosyasının parolası. Başkalarının sızıntısını malzeme yapma.
2. **Kalıp değil denetlenebilir iddia.** "Sıfır bilgi" yerine "kayıtların bize hiç gelmez" ve bunun nasıl sınanacağı (bağlanılan adresler, ağ izleme aracı).
3. **Kurtarmayı açık yaz.** Ana parola yok, unutulacak parola da yok; ama bütün cihazlar giderse ve yedek yoksa kasa da gider.
4. **Çıkış yolu ancak varsa söylenir.** "Biz kapansak da kayıtların açılır" güçlü bir kanıttır; yedek açıcı yapıldı (30 Kasım 2026), sözün nerede söyleneceği bölüm 6'da.
5. **Doğrulanabilirliği olduğu kadar söyle.** "Kaynak kodu açık" yazılır ve depoya bağlanır (lansmana kadar "kod yayın günü açılacak"tı); denetim sözü verilmez.

## 2. Güven vaadi ve kanıt noktaları

### 2.1. Tek cümle
Önerilen:

```text
Parolaların bizim bir sunucumuzda değil, yalnızca senin cihazlarında durur: bizde olmayan bir şey bizden çalınamaz.
```

```text
Your passwords live only on your devices, never on a server of ours: what we never hold can’t be stolen from us.
```

Kısa seçenekler: "Kasan bizde değil, sende." / "Your vault isn’t with us. It’s with you." Bugünkü site sloganı "Parolaların sadece senin cihazlarında." da aynı sözdür.

Kullanım notu: söz bizim tarafımızla ilgilidir. "Kimse çalamaz" diye genişletilmez: kilidi açık bir cihazı ya da cihazı parolasıyla birlikte ele geçiren biri kasayı açar (bölüm 2.3).

### 2.2. Kanıt noktaları

| Kanıt | Türkçe | English | Dayanak |
|---|---|---|---|
| Sunucu yok | Kasan için bizim sunucumuz yok; uygulama, sen geri bildirim göndermedikçe bize bağlanmaz. Bağlandığı her adres gizlilik politikasında yazılı. | We have no server for your vault; the app connects to us only when you send feedback. Every address it connects to is listed in our privacy policy. | 1.1; gizlilik › `#connections`, `#feedback` (MASAUSTU_UYGULAMASI.md 7.12) |
| Ana parola yok | Kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar; anahtarlar işletim sisteminin güvenli deposunda durur. | Face ID, Touch ID, your fingerprint, Windows Hello or your device password opens the vault; the keys stay in the operating system’s secure storage. | 1.2, 3.2 |
| Cihazda şifreleme | Her cihaz kasasını kendi anahtarıyla şifreler (AES-256-GCM); diske açık metin yazılmaz. | Each device encrypts its vault with its own key (AES-256-GCM); plain text never touches the disk. | 1.3, 1.4 |
| Mühürlü eşitleme | Her değişiklik yalnızca alıcı cihazın açabileceği şekilde mühürlenir, gönderen doğrulanır. Bulut yalnızca posta kutusudur. | Every change is sealed so only the receiving device can open it, and the sender is verified. The cloud is only a mailbox. | 1.3, mimari 4.3, 13.6 |
| Senin onayın | Yeni cihaz yalnızca QR koduyla ve iki ekranda aynı güvenlik kodunu onaylayınca katılır; bulut hesabını ele geçiren kasana cihaz ekleyemez. | A new device joins only with a QR code and your confirmation of the same security code on both screens; someone in your cloud account can’t add a device. | 1.5, mimari 8 |
| Kuantum | Güncel cihazlar arasındaki mektuplar kuantuma dayanıklı karma mühürle gider (ECDH P-256 ve ML-KEM-1024); göndereni ve cihaz listesi karma imzayla korunur (ECDSA P-256 ve ML-DSA-87). | Letters between current devices travel under a quantum-resistant hybrid seal (ECDH P-256 and ML-KEM-1024); their sender and the device list are protected by a hybrid signature (ECDSA P-256 and ML-DSA-87). | 3.14 |
| Doğru siteye doldurma | Otomatik doldurma hesabını adresi farklı bir sahte sayfada önermez. | Autofill doesn’t suggest your account on a fake page with a different address. | 3.6, 6.9 |
| Uygulamada analitik yok | Uygulamada hesap, analitik, reklam ve çökme raporu yok. | The app has no account, analytics, ads or crash reporting. | 15.3; gizlilik |
| App Store'da "Veri Toplanmıyor" | Uygulama hiç veri toplamaz; App Store'un gizlilik bölümünde de böyle yazar: “Veri Toplanmıyor”. | The app collects no data at all; the App Store’s privacy section says so too: “Data Not Collected”. | App Store › App Privacy (`magaza/app-store.md`); kullanıcı uygulamanın App Store sayfasında kendisi görür. Android için de aynı söz geçerli: aşağıdaki satır |
| Google Play'de “Veri toplanmıyor” | Uygulama hiç veri toplamaz; Google Play'in veri güvenliği bölümünde de böyle yazar: “Veri toplanmıyor”. (QR okuyucu 2 Aralık 2026'da Google ML Kit'ten açık kaynak zxing-cpp'ye geçti: ML Kit kullanım ölçümü gönderiyordu.) | The app collects no data at all; Google Play’s data safety section says so too: “No data collected”. | Play › Veri güvenliği (`magaza/google-play.md`); form bu hâliyle gönderildikten sonra kullanıcı Play sayfasında kendisi görür. Form gönderilmeden bu söz Play için kullanılmaz. DUYURU_BILDIRIMLERI.md 17.9 |
| Kaynak kodu açık | Kaynak kodu FSL-1.1-ALv2 ile açık (github.com/turbulence6th/codeyzer-pass); her sürüm iki yıl sonra Apache 2.0 olur. | The source code is public under FSL-1.1-ALv2 (github.com/turbulence6th/codeyzer-pass); each version becomes Apache 2.0 after two years. | 15.1 |
| Korunamayanlar yazılı | Neye karşı korumadığımızı da güvenlik sayfasında tek tek yazdık. | We list what we don’t protect against, one by one, on our security page. | TANITIM_SITESI.md 12.8 |

### 2.3. Dürüstlük cümleleri
Kanıt noktalarının yanında söylenecek sınırlar (güvenlik sayfasının tablosuyla aynı):

| Sınır | Türkçe | English | Dayanak |
|---|---|---|---|
| Kilidi açık cihaz | Kasa açıkken kayıtlar o cihazın belleğindedir; kilidi açık, ele geçirilmiş bir cihazı hiçbir tasarım koruyamaz. | While the vault is open, entries are in that device’s memory; no design can protect an unlocked, compromised device. | mimari 9 |
| Cihaz ve kilidi | Cihazını parolasıyla birlikte ele geçiren kasayı da açar: cihaz parolan güçlü olmalı. | Whoever gets your device together with its passcode opens the vault too: keep your device passcode strong. | 3.2 |
| Bütün cihazlar | Bütün cihazların kaybolursa ve şifreli yedeğin yoksa kasa da gider; biz geri getiremeyiz. | If all your devices are lost and you have no encrypted backup, the vault is gone; we can’t bring it back. | 3.13 |
| Oltalama | Parolayı sahte bir sayfaya elle yapıştırırsan bunu engelleyemeyiz; doğrulama kodları da sahte sayfaya yazılabilir. | If you paste your password into a fake page yourself, we can’t stop that; two-factor codes can be typed into a fake page too. | 6.1, 6.9 |
| Eski cihaz, geçiş anı | Eski bir cihazla yazışma klasik mühür ve imzayla gider; kasada böyle bir cihaz varsa onun adına uydurulan mektup bütün cihazlarda geçer; eşleşmiş bir cihazın kuantuma dayanıklı anahtarını ilk duyurduğu an klasik korunur. Yeni cihazın anahtarları eşleşmede QR koduyla doğrulanır. | Messages with an older device use the classic seal and signature; if your vault includes such a device, a letter forged in its name is accepted on all your devices; the moment a paired device first announces its quantum-resistant key has classic protection. A new device’s keys are verified with the QR code during pairing. | 3.14 |
| Bilgisayardaki zararlı program | Senin hesabınla çalışan zararlı program açık kasadan parola isteyebilir; Linux'ta anahtarlık oturum boyunca açıktır. | Malware running under your account can ask the open vault for passwords; on Linux the keyring stays open for the whole session. | 6.8, inceleme G2 |
| Yedek dosyası | Şifreli yedeğin koruması yedek parolasının gücü kadardır. | An encrypted backup is only as strong as its password. | 3.13 |

## 3. Korkulara cevaplar

Sitenin SSS'si ve güvenlik sayfasıyla aynı söz; burada sosyal medya cevapları, e-postalar ve röportajlar için biraz daha uzun.

**Parolalarım çalınabilir mi?**
> Bizden çalınamaz, çünkü bizde değiller: sunucumuz yok, kasan yalnızca kendi cihazlarında şifreli durur ve cihazlarının kilidiyle açılır. Ama hiçbir yazılım her şeye karşı korumaz: cihazını kilidi açıkken ya da parolasıyla birlikte ele geçiren biri kasayı da açabilir. Neye karşı koruduğumuzu ve korumadığımızı güvenlik sayfasında tek tek yazdık.

> Not from us, because we don’t have them: we have no server, and your vault stays encrypted only on your own devices, opened by your devices’ lock. But no software protects against everything: someone who gets hold of your device while it’s unlocked, or together with its passcode, can open the vault too. Our security page lists what we protect against, and what we don’t, one by one.

**Sunucunuz hacklenirse?**
> Hacklenecek bir sunucumuz yok; kasaların toplandığı bir yer olmadığı için tek bir sızıntıda herkesin kasası birden gitmez. Evden uzaktayken değişiklikler senin iCloud’undan ya da Google Drive’ından geçer: oradaki biri mektupları okuyamaz, bıraktığı sahte mektubu cihazların reddeder, kasana cihaz ekleyemez. Mektupları silebilir; o zaman değişiklikler cihazların aynı ağda buluşunca tamamlanır. Bize güvenmen gereken tek yer uygulamanın kendisi: imza ya da mağaza hesaplarımız ele geçirilirse kötü niyetli bir sürüm yayımlanabilir; herkes fark edebilsin diye kaynak kodu açık.

> There’s no server of ours to hack; with no central place where vaults are collected, a single breach can’t take everyone’s vault. Away from home, changes pass through your own iCloud or Google Drive: someone there can’t read the letters, your devices reject any forged letter they leave, and they can’t add a device to your vault. They can delete letters; the changes then complete when your devices meet on the same network. The one place you do have to trust us is the app itself: if our signing or store accounts were compromised, a malicious version could be published, which is why the source code is public so anyone can spot it.

**Şirket kapanırsa?**
> Uygulama çalışmak için bize bağlanmaz: kasan cihazlarında ve şifreli yedeğinde durur, cihazların aynı ağda bizsiz eşitlenir. Kaynak kodu açık; her sürüm iki yıl sonra Apache 2.0 lisansına geçer. Biz olmazsak uygulamaya güncelleme gelmez, ama kayıtların senin elinde kalır. Şifreli yedeğini uygulama olmadan da açabilirsin: uygulama, MIT lisanslı yedek açıcıyı yedeğin yanına kaydeder; açıcı tarayıcında, ağa bağlanmadan çalışır ve kayıtlarını ekranda gösterir.

> The app doesn’t need us to work: your vault stays on your devices and in your encrypted backup, and your devices sync on the same network without us. We’ll publish the source code on the day the app is released; each version becomes Apache 2.0 two years after its release. Without us the app would get no more updates, but your entries would stay in your hands. You can also open your encrypted backup without the app: the app saves the MIT-licensed backup opener next to your backup, and the opener runs in your browser without connecting to the network and shows your entries on screen.

**Telefonum kaybolursa ya da çalınırsa?**
> Kilitliyse kasası açılmaz: anahtarlar telefonun güvenli deposunda, kilidini işletim sistemi açar. Kasası açık başka bir cihazında onu Cihazlar listesinden çıkar: ona yeni parola gitmez, iCloud’daki ve Google Drive’daki kutusu silinir. Gördüğü parolalar onda kalır; önemli hesaplarının parolalarını değiştir. Kasan diğer cihazlarında durur.

> If it’s locked, its vault won’t open: the keys sit in the phone’s secure storage and the operating system unlocks them. On another device with an open vault, remove it from the Devices list: it stops receiving new passwords, and its box in iCloud and Google Drive is deleted. The passwords it has seen stay on it, so change the passwords of your important accounts. Your vault stays on your other devices.

**Neden size güveneyim?**
> Parolaların bize hiç gelmez; onları korumak için bizim iyi niyetimize değil, cihazlarının kilidine ve şifrelemeye güvenirsin. Uygulamanın kendisine güvenmen gerekir: bu yüzden kaynak kodunu açtık, uygulamanın bağlandığı her adresi yazdık (bir ağ izleme aracıyla kendin görebilirsin) ve korunamayanları saklamadan anlattık.

> Your passwords never reach us; to protect them you rely on your devices’ lock and on encryption, not on our good intentions. You do have to trust the app itself, so its source code is public, we list every address it connects to (you can check with a network monitor), and we state plainly what it can’t protect against.

**Bulutta parolam var mı? Apple ya da Google görebilir mi?**
> Kasan bulutta durmaz. Evden uzaktayken yalnızca değişiklikler, alıcı cihaza mühürlü mektuplar olarak iCloud’undaki ya da Google Drive’ındaki gizli bir kutudan geçer ve alındıkça silinir. Apple ve Google hangi cihazının kutusuna ne zaman, ne boyutta bir mektup bırakıldığını görür, içini göremez; biz de göremeyiz. Google Drive’ı bağlamak isteğe bağlıdır ve uygulama yalnızca kendi gizli klasörünü görür.

> Your vault isn’t stored in the cloud. Away from home, only changes pass through a hidden box in your iCloud or Google Drive, as letters sealed to the receiving device, and they’re deleted once picked up. Apple and Google can see which of your devices’ boxes received a letter, when, and how big it was, not what’s inside; neither can we. Connecting Google Drive is optional, and the app sees only its own hidden folder.

**Ana parola yoksa kasayı ne koruyor? Biri telefonumun parolasını öğrenirse?**
> Her cihaz kendi anahtarlarını üretir ve işletim sisteminin güvenli deposunda saklar; kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar. Unutulacak, sızdırılacak tek bir ana parola yoktur. Bunun bedeli: cihazının kilidi kasanın anahtarı olur. Telefonunu parolasıyla birlikte ele geçiren kasayı da açar; cihaz parolanı güçlü tut ve kimseyle paylaşma.

> Each device generates its own keys and keeps them in the operating system’s secure storage; Face ID, Touch ID, your fingerprint, Windows Hello or your device password opens the vault. There’s no single master password to forget or leak. The trade-off: your device’s lock becomes the key to your vault. Whoever gets your phone together with its passcode opens the vault too, so keep your passcode strong and don’t share it.

**Bütün cihazlarımı kaybedersem?**
> Kasa yalnızca cihazlarında durduğu için şifreli bir yedeğin yoksa kasa da gider; biz geri getiremeyiz. Ara sıra Ayarlar › Yedekleme’den şifreli yedek alıp bir USB bellekte sakla; yeni cihazında ilk açılışta “Yedekten geri yükle”yi seçersin. Yedeği uzun bir parolayla şifrele ve buluta yükleme.

> Your vault lives only on your devices, so without an encrypted backup it’s gone with them; we can’t bring it back. Now and then, create an encrypted backup in Settings › Backup and keep it on a USB drive; on a new device, choose “Restore from backup” on first launch. Use a long password for the backup and don’t upload it to the cloud.

**Bu da bütün yumurtaları bir sepete koymak değil mi?**
> Parola yöneticisi parolaları bir yerde toplar; karşılığında her siteye farklı, güçlü bir parola kullanırsın. Codeyzer Pass’te o yer bir sunucu değil, senin cihazların: kasaların toplandığı merkezi bir kopya yok, her cihaz kendi anahtarıyla şifreler. Sepetin kapağı cihazının kilidi; onu güçlü tut ve kasanın şifreli bir yedeğini al.

> A password manager keeps your passwords in one place; in return, every site gets its own strong password. With Codeyzer Pass that place isn’t a server, it’s your own devices: there’s no central copy of vaults, and each device encrypts with its own key. The lid on the basket is your device’s lock, so keep it strong and keep an encrypted backup of your vault.

**Kaynak kodunu açmak kasamı zayıflatmaz mı?**
> Hayır. Kullandığımız algoritmalar zaten herkesin bildiği standartlar (AES-256-GCM, ECDH, ECDSA, ML-KEM, ML-DSA); kasayı algoritmanın gizliliği değil, cihazındaki anahtar korur. Kodu okuyan anahtarı öğrenmez. Asıl risk kodlama hatasıdır ve onu daha çok göz daha erken bulur.

> No. The algorithms we use are public standards anyway (AES-256-GCM, ECDH, ECDSA, ML-KEM, ML-DSA); what protects your vault is the key on your device, not secrecy about the algorithm. Reading the code doesn’t reveal the key. The real risk is a coding mistake, and more eyes find those sooner.

**Açık kaynak mı?**
> Kaynak kodu açık, ama “açık kaynak” demiyoruz: FSL-1.1-ALv2 lisansı kodu okumaya, denetlemeye ve kendi kullanımın için derlemeye izin verir, kopyalayıp rakip bir ürün olarak satmayı yasaklar. OSI onaylı bir açık kaynak lisansı değildir. Her sürüm yayımlandıktan iki yıl sonra Apache 2.0 lisansıyla da kullanılabilir.

> The source code is available, but we don’t call it “open source”: the FSL-1.1-ALv2 license lets you read it, review it and build it for your own use, and prohibits copying it to sell as a competing product. It isn’t an OSI-approved open-source license. Each version can also be used under the Apache 2.0 license two years after its release.

**Chrome eklentisi parolalarımı okuyabilir mi? Sahte bir sitede doldurur mu?**
> Eklenti kasayı tutmaz; bilgisayarındaki uygulamaya bir kerelik onayla bağlanır ve parolayı yalnızca seçtiğin hesap için alır. Hesapları sayfanın adresine göre önerir: adresi farklı bir sahte sitede liste boş kalır, şifrelenmemiş (http) bir sayfada önce sorar. Sayfa listeyi gizleyip seni farkında olmadan tıklatmaya çalışırsa tıklamayı kabul etmez. Parolayı elle kopyalayıp sahte bir sayfaya yapıştırırsan bunu engelleyemez.

> The extension doesn’t keep the vault; it connects to the app on your computer after a one-time approval and fetches a password only for the account you pick. It suggests accounts by the page’s address: on a fake site with a different address the list stays empty, and on an unencrypted (http) page it asks first. If a page hides the list to trick you into clicking, it refuses the click. If you copy a password yourself and paste it into a fake page, it can’t stop that.

**Doğrulama kodlarını da kasada tutmak riskli mi?**
> Bir ödünleşme. Kasada tutunca kodlar yedeklenir ve cihazların arasında eşitlenir, telefonun kaybolunca kodların da gitmez. Ama kasayı ele geçiren hem parolayı hem kodu alır: iki adımlı doğrulamanın “ayrı cihaz” güvencesi zayıflar. En önemli hesaplarında (e-posta gibi) kodu ayrı tutmayı seçebilirsin; sitede varsa geçiş anahtarı oltalamaya karşı daha güçlüdür.

> It’s a trade-off. In the vault, codes are backed up and synced across your devices, so losing your phone doesn’t lose your codes. But whoever takes over the vault gets both the password and the code, which weakens the “separate device” guarantee of two-step verification. For your most important accounts (such as email) you may prefer to keep the code separately; where a site offers passkeys, they’re stronger against phishing.

**Kuantum bilgisayarlar?**
> Bugün kopyalanan bir mektubun yıllar sonra açılmasına karşı, güncel cihazlar arasındaki eşitleme mektupları karma mühürle gider: ECDH P-256 ile kuantuma dayanıklı ML-KEM-1024 birlikte; ikisi birden kırılmadıkça mektup açılmaz. Gönderen ve cihaz listesi de karma imzayla korunur: klasik imzanın yanında kuantuma dayanıklı ML-DSA-87; anahtarı bilinen cihazın imzasız mektubu ve değişikliği reddedilir. Yeni cihaz katılırken iki cihazın anahtarları QR koduyla doğrulanır, kasanın ilk aktarımı da karma mühürle gider. Eski bir cihazla yazışma klasik mühür ve imzayla gider; eşleşmiş bir cihazın kuantuma dayanıklı anahtarını ilk duyurduğu an, tam o anda araya giren bir saldırgana karşı klasiktir. Platformların sürümleri sitedeki tabloda.

> Against a letter copied today being opened years from now, sync letters between current devices travel under a hybrid seal: ECDH P-256 together with quantum-resistant ML-KEM-1024; a letter stays closed unless both are broken. The sender and the device list are protected by a hybrid signature too: quantum-resistant ML-DSA-87 alongside the classic signature; once a device’s key is known, its unsigned letters and changes are rejected. When a new device joins, both devices’ keys are verified with the QR code, and the first transfer of the vault also travels under the hybrid seal. Messages with an older device use the classic seal and signature; the moment a paired device first announces its quantum-resistant key is classic against an attacker stepping in at exactly that moment. The versions for each platform are in the table on our website.

**Veri topluyor musunuz?**
> Uygulama kendiliğinden bir şey toplamaz: hesap, analitik, reklam ve çökme raporu yok; bağlandığı her adres gizlilik politikasında yazılı. Bize yalnızca masaüstü uygulamasından kendi isteğinle gönderdiğin geri bildirim gelir. App Store'un gizlilik bölümünde de “Veri Toplanmıyor” yazar. Tanıtım sitesi ise ziyaretleri yalnızca onay verirsen ölçer; ayrıntısı gizlilik politikasının “Web sitesi” bölümünde.

> The app doesn’t collect anything on its own: no account, analytics, ads or crash reporting, and every address it connects to is listed in our privacy policy. Only feedback you choose to send from the desktop app reaches us. The App Store’s privacy section says “Data Not Collected” too. Our website measures visits only if you consent; the details are in the “Website” section of the privacy policy.

Not: Android'de QR okuyucu 2 Aralık 2026'dan beri açık kaynak zxing-cpp'dir (Google ML Kit kullanım ölçümü gönderiyordu; DUYURU_BILDIRIMLERI.md 17.9): bu cevap Android'i kapsayan yerde de olduğu gibi kullanılır, mağaza formları bu hâliyle doldurulduktan sonra.

## 4. Ton kuralları

### 4.1. İlkeler
1. Önce mekanizma, sonra sıfat: "kasan cihazında AES-256-GCM ile şifreli" der, "son derece güvenli" demez.
2. Sınır aynı cümlede: "güncel cihazlar arasında", "Chrome eklentisinde ve Android'de".
3. Plan plan diye yazılır: "açacağız", "planlıyoruz", "henüz yok".
4. Söz bizim tarafımızla ilgilidir: "bizden çalınamaz" denir, "kimse çalamaz" denmez.
5. Korkutma ve suçlama yok; rakip adı yok; başkalarının sızıntısı malzeme yapılmaz. Tehdit türü anlatılır ("merkezi bir kasa sızıntısı").
6. Kullanıcıya yapılacak bir şey verilir: cihaz parolası güçlü olsun, yedek alınsın, kaybolan cihaz çıkarılsın.
7. Sade dil, "sen" diye hitap (site gibi). Teknik terim gerekirse sade karşılığıyla: mühür (yalnızca alıcının açabildiği şifreleme), kasa, mektup.
8. Terimler: kayıt "parola"dır, "şifre" yalnız şifreleme için (5.9); metinlerde tipografik kesme işareti (’).
9. "Analitik yok" yalnız uygulama için; sitenin ölçümü gizlilik sayfasına kalır.

### 4.2. Kaçınılacak ifadeler
Sitenin içerik testi bunların bir kısmını yakalar (`site/pass.codeyzer.com/src/content/content.test.ts` › `HYPE`); mağaza ve sosyal medya metinlerinde elle denetlenir.

| İfade | Neden | Yerine |
|---|---|---|
| "%100 güvenli", "hacklenemez", "kırılamaz" / "100% secure", "unhackable", "unbreakable" | Hiçbir yazılım öyle değil; okuyanın güvenini sarsar. | "Neye karşı korur, neye karşı korumaz" |
| "Askerî düzeyde şifreleme", "banka düzeyinde güvenlik" / "military-grade", "bank-level" | Anlamı olmayan pazarlama kalıbı. | "AES-256-GCM; anahtar cihazın güvenli deposunda" |
| "Açık kaynak" / "open source" | FSL OSI onaylı değil (15.1). | "Kaynak kodu açık" / "source-available" |
| "Denetlendi", "bağımsız olarak doğrulandı" / "audited", "independently verified" | Denetim yapılmadı. | Hiç anılmaz: denetim sözü verilmez |
| "Sıfır bilgi" / "zero-knowledge" | Sunucusu olan ürünlerin kalıbı; 2026'da kötü niyetli sunucu analiziyle tartışıldı [20]; bizim durumumuzu anlatmıyor. | "Sunucumuz yok; kayıtların bize hiç gelmez" |
| "Kimse göremez", "asla çalınamaz" / "no one can ever see" | Kilidi açık cihaz, cihaz parolası. | "Bizden çalınamaz"; "içini Apple da Google da biz de göremeyiz" |
| "Kuantuma karşı tam koruma", "kuantum geçirmez" / "quantum-proof" | Eski cihazla klasik mühür ve imza; eşleşmiş cihazın anahtarını ilk duyurduğu an klasik. | "Güncel cihazlar arasında kuantuma dayanıklı eşitleme" |
| "Hiç veri toplamıyoruz" (site dahil) / "we collect no data at all" | Site, onay verilirse ziyaretleri ölçer (12.7). | "Uygulama kendiliğinden veri toplamaz" (masaüstünün geri bildirimi için bir alttaki satır); App Store için "App Store'un gizlilik bölümünde de böyle yazar"; Google Play için "Google Play'in veri güvenliği bölümünde de böyle yazar" (form gönderildikten sonra) |
| "Uygulama hiç veri toplamaz" (her platform için) / "the app collects no data at all" | Masaüstü uygulaması kullanıcının isteğiyle geri bildirim gönderir: metin, isteğe bağlı e-posta ve ekran görüntüsü (9 Aralık 2026, MASAUSTU_UYGULAMASI.md 7.12). | "Uygulama kendiliğinden veri toplamaz; bize yalnızca kendi isteğinle gönderdiğin geri bildirim gelir". Telefona özel cümleler ("iPhone’da hiç veri toplamaz", mağazaların beyanları) doğru kalır: telefon uygulaması geri bildirim göndermez, destek postasını kullanıcı kendi e-posta uygulamasıyla gönderir (kullanıcının kararı, 9 Aralık 2026). |
| "Uygulama hiçbir servise bağlanmaz" / "the app never talks to any service" | Bağlandığı adresler var: iCloud, açıksa Google Drive, yeni sürüm denetimi için GitHub, simgeler için kayıtlardaki siteler (gizlilik › `#connections`). Push yok (2 Aralık 2026'da kaldırıldı). | "Sunucumuz yok; bağlandığı her adres gizlilik politikasında yazılı" |
| "Anonim" / "anonymous" | iCloud ve Google hesabı, sitelerin gördüğü IP adresi. | Kim neyi görebilir, tek tek |
| "En güvenli parola yöneticisi" / "the most secure" | Kanıtsız karşılaştırma; mağaza kuralları da istemez. | Somut kanıt noktası |
| "Şifrelerin" (kayıt anlamında) | Terim (5.9). | "Parolaların" |
| "Biz X gibi sızdırmayız" | Rakip adı ve kötüleme. | "Kasaların toplandığı merkezi bir yer yok" |

### 4.3. Kullanılacak kalıplar
- "Bizim sunucumuz yok." / "We have no server."
- "Kasan yalnızca senin cihazlarında." / "Your vault lives only on your devices."
- "Bizde olmayan bir şey bizden çalınamaz." / "What we never hold can’t be stolen from us."
- "İçini Apple da Google da biz de göremeyiz." / "Neither Apple, Google nor we can read it."
- "Neye karşı korur, neye karşı korumaz: güvenlik sayfası." / "What it protects against, and what it doesn’t: our security page."
- "Söylediklerimize inanmak zorunda kalmaman için…" / "So you don’t have to take our word for it…"

## 5. Duyuru taslakları

Yayımlanmadı; mağazalar onaylayınca gönderilir (yayın sırası 7, `dokumanlar/BEKLEYEN_ISLER.md`; kullanıcının kararı, 2 Aralık 2026). 19 Aralık 2026'dan beri App Store beklenmiyor (kullanıcı): iPhone mağazaya girene kadar taslaklar iPhone'u yayında saymaz, App Store'un "Veri Toplanmıyor" bölümüne dayanan gönderiler (5.1'in altıncısı ve on ikincisi) iPhone çıkınca kullanılır. Erken erişim sözü (20 Aralık 2026, `dokumanlar/LISANS_VE_GUVEN.md` 5): "erken erişimde kasasını kuranlar için tam sürüm de ücretsiz kalır"; koşulsuz "ücretsiz" yazılmaz. Ürünün çıkmış hâlini anlatır ("yakında" yok, kullanıcının kararı, 1 Aralık 2026), kaynak kodu açık depoya bağlanır; denetim yapılmadan "denetlendi" yazılmaz. Adresler (`pass.codeyzer.com/tr/guvenlik/`) site yayına girince çalışır (12.6).

### 5.1. Kısa gönderiler
X için 280 karakterin altında (adres 23 sayılır); Bluesky (300) ve Mastodon (500) için de uyar.

```text
Codeyzer Pass yayında: sunucusu olmayan bir parola yöneticisi. Kasan bizim bir sunucumuzda değil, yalnızca kendi cihazlarında durur; telefonun ve bilgisayarın uçtan uca şifreli eşitlenir. Bizde olmayan bir şey bizden çalınamaz. pass.codeyzer.com/tr/
```

```text
Neye karşı koruduğumuzu yazmak kolay. Neye karşı korumadığımızı da yazdık: kilidi açık bir cihaz, cihazını parolasıyla birlikte ele geçiren biri, yedeği olmadan kaybolan bütün cihazlar. Tablonun tamamı: pass.codeyzer.com/tr/guvenlik/
```

```text
Ana parola yok: kasanı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar; unutulacak ya da sızacak tek bir parola yok. Bunun bir bedeli de var: cihazının kilidi kasanın anahtarı olur. Onu güçlü tut.
```

```text
Evden uzaktayken değişiklikler kendi iCloud’undan ya da Google Drive’ından geçer, ama kasan orada durmaz: yalnızca alıcı cihaza mühürlü mektuplar bekler ve alınınca silinir. Apple da Google da biz de içini göremeyiz.
```

```text
Söylediklerimize inanmak zorunda kalmaman için: kaynak kodu GitHub’da açık (FSL-1.1-ALv2), uygulamanın bağlandığı her adres gizlilik politikasında yazılı, uygulamada analitik yok.
```

```text
iPhone’da Codeyzer Pass hiç veri toplamaz; App Store’un gizlilik bölümünde de böyle yazar: “Veri Toplanmıyor”. Hesap, analitik, reklam ve çökme raporu yok. pass.codeyzer.com/tr/gizlilik/
```

```text
Codeyzer Pass is out: a password manager without a server. Your vault lives only on your own devices, not on a server of ours; your phone and computer sync end-to-end encrypted. What we never hold can’t be stolen from us. pass.codeyzer.com/en/
```

```text
It’s easy to list what we protect against. We also listed what we don’t: an unlocked device, someone who gets your device together with its passcode, all your devices lost without a backup. The full table: pass.codeyzer.com/en/security/
```

```text
No master password: Face ID, Touch ID, your fingerprint, Windows Hello or your device password opens your vault; there’s no single password to forget or leak. The trade-off: your device’s lock becomes the key to your vault. Keep it strong.
```

```text
Away from home, changes pass through your own iCloud or Google Drive, but your vault isn’t stored there: only letters sealed to the receiving device wait there, deleted once picked up. Neither Apple, Google nor we can read them.
```

```text
So you don’t have to take our word for it: the source code is public on GitHub (FSL-1.1-ALv2), every address the app connects to is listed in our privacy policy, and the app has no analytics.
```

```text
On iPhone, Codeyzer Pass collects no data at all; the App Store’s privacy section says so too: “Data Not Collected”. No account, analytics, ads or crash reporting. pass.codeyzer.com/en/privacy/
```

### 5.2. Uzun duyuru
Blog, LinkedIn ya da e-posta için.

```text
Codeyzer Pass: parolaların bizim sunucumuzda değil, senin cihazlarında

Bir parola yöneticisinden söz edince ilk soru hep aynı: “Parolalarım çalınır mı?” Haklı bir soru. Parolaları tek bir yerde toplayan her araç o yeri korumak zorunda. Codeyzer Pass’i bu soruya en sade cevabı verebilmek için tasarladık: o yer bizde değil.

Codeyzer Pass’in sunucusu yok. Kasan yalnızca kendi cihazlarında durur ve her cihazda o cihazın kendi anahtarıyla şifrelidir. Ana parola da yok: kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar. Cihazların aynı Wi-Fi’dayken birbirine doğrudan, evden uzaktayken kendi iCloud’undaki ya da Google Drive’ındaki gizli bir kutu üzerinden eşitlenir. Bulut yalnızca posta kutusudur: oradan geçen her değişiklik yalnızca alıcı cihazın açabileceği şekilde mühürlüdür ve alınınca silinir. Apple da Google da biz de içini göremeyiz. Güncel cihazlar arasında bu mühür kuantum bilgisayarlara karşı da dayanıklı.

Kasana yeni bir cihazı yalnızca sen eklersin: QR kodunu okutur, iki ekranda aynı güvenlik kodunu görünce onaylarsın. Bulut hesabına giren biri bile kasana cihaz ekleyemez.

Neye karşı korumadığını da söylemek istiyoruz. Kilidi açık bir cihazı ya da cihazı parolasıyla birlikte ele geçiren biri kasayı da açar; bu yüzden cihaz parolan güçlü olmalı. Kasa yalnızca cihazlarında durduğu için bütün cihazların birlikte kaybolursa ve şifreli bir yedeğin yoksa biz geri getiremeyiz; ara sıra yedek al. Otomatik doldurma sahte bir siteye hesabını önermez, ama parolayı elle yapıştırırsan bunu engelleyemeyiz. Bunların hepsini korur, kısmen korur ve korumaz diye tek tek güvenlik sayfasına yazdık.

Söylediklerimize inanmak zorunda kalmaman için kaynak kodunu FSL-1.1-ALv2 lisansıyla açtık (github.com/turbulence6th/codeyzer-pass): herkes okuyabilir, denetleyebilir ve kendi kullanımı için derleyebilir. Uygulamanın bağlandığı her adres gizlilik politikasında yazılı; uygulamada analitik, reklam ya da çökme raporu yok. iPhone uygulaması hiç veri toplamaz; App Store’un gizlilik bölümünde de böyle yazar.

Codeyzer Pass Android, Mac, Windows ve Linux için ve Chrome eklentisi olarak erken erişimde; iPhone uygulaması App Store incelemesinde. Erken erişimde kasasını kuranlar için tam sürüm de ücretsiz kalacak: pass.codeyzer.com/tr/

Güvenlik sayfası: pass.codeyzer.com/tr/guvenlik/
```

```text
Codeyzer Pass: your passwords on your devices, not on our server

Whenever a password manager comes up, the first question is always the same: “Can my passwords be stolen?” It’s a fair question. Any tool that keeps your passwords in one place has to protect that place. We designed Codeyzer Pass to give that question the simplest possible answer: that place isn’t with us.

Codeyzer Pass has no server. Your vault lives only on your own devices, and on each device it’s encrypted with that device’s own key. There’s no master password either: Face ID, Touch ID, your fingerprint, Windows Hello or your device password opens the vault. Your devices sync directly on the same Wi-Fi and, away from home, through a hidden box in your own iCloud or Google Drive. The cloud is only a mailbox: every change that passes through it is sealed so that only the receiving device can open it, and it’s deleted once picked up. Neither Apple, Google nor we can read it. Between current devices, that seal also withstands quantum computers.

Only you add a new device to your vault: you scan a QR code and confirm when both screens show the same security code. Even someone who gets into your cloud account can’t add a device.

We also want to be clear about what it doesn’t protect against. Someone who gets hold of your device while it’s unlocked, or together with its passcode, can open the vault too, so keep your device passcode strong. Because the vault lives only on your devices, if all of them are lost and you have no encrypted backup, we can’t bring it back; create a backup now and then. Autofill won’t suggest your account on a fake site, but if you paste your password there yourself, we can’t stop that. Our security page lists all of this, one by one, as protected, partly protected and not protected.

So you don’t have to take our word for it, the source code is published under the FSL-1.1-ALv2 license (github.com/turbulence6th/codeyzer-pass): anyone can read it, review it and build it for their own use. Every address the app connects to is listed in our privacy policy; the app has no analytics, ads or crash reporting. The iPhone app collects no data at all; the App Store’s privacy section says so too.

Codeyzer Pass is in early access for Android, Mac, Windows and Linux, and as a Chrome extension; the iPhone app is in App Store review. Everyone who sets up their vault during early access keeps the full version free: pass.codeyzer.com/en/

Security page: pass.codeyzer.com/en/security/
```

### 5.3. Mağaza önerileri
Yüklenmedi: mağaza metinleri `magaza/<mağaza>.md`'dedir, değişiklik kullanıcının onayıyla oraya girer ve `npm run magaza -- <mağaza> --commit` ile yazılır (10.7). Mağaza kuralları geçerlidir: App Store metninde başka mobil platformun adı geçmez, Play metninde iCloud ve Face ID geçmez, sıralama iddiası yoktur.

**App Store tanıtım metni** (170 karakter; incelemesiz değişir). Bugünkünün ikinci cümlesi ("Hesap yok, ana parola yok, bizim sunucumuz yok.") yerine vaat:

```text
Parolaların, doğrulama kodların ve geçiş anahtarların yalnızca senin cihazlarında. Bizim sunucumuz yok: bizde olmayan bir şey bizden çalınamaz.
```

```text
Your passwords, verification codes and passkeys live only on your devices. We have no server: what we never hold can’t be stolen from us.
```

**Google Play kısa açıklama** (80 karakter):

```text
Sunucusuz parola yöneticisi. Kasan bizde değil, yalnızca senin cihazlarında.
```

```text
Serverless password manager. Your vault isn’t with us, only on your devices.
```

**Açıklamalara "Bilmen gerekenler" bölümü** (App Store, Play ve AppGallery; "GÜVENLİK"ten sonra). Güven, sınırı söylemekle artar; sayfanın adresi site yayına girince eklenir:

```text
BİLMEN GEREKENLER
• Ana parola yok: kasayı cihazının kilidi açar. Cihazını parolasıyla birlikte ele geçiren kasayı da açar; cihaz parolanı güçlü tut.
• Kasa yalnızca cihazlarında durur: bütün cihazların kaybolursa ve şifreli yedeğin yoksa biz geri getiremeyiz. Ara sıra şifreli yedek al.
• Neye karşı korur, neye karşı korumaz: pass.codeyzer.com/tr/guvenlik/
```

```text
GOOD TO KNOW
• No master password: your device’s lock opens the vault. Whoever gets your device together with its passcode opens it too, so keep your passcode strong.
• The vault lives only on your devices: if all of them are lost and you have no encrypted backup, we can’t bring it back. Create an encrypted backup now and then.
• What it protects against, and what it doesn’t: pass.codeyzer.com/en/security/
```

### 5.4. LinkedIn gönderisi
Kişisel profilden, duyuru günü (yayın sırası 7, `dokumanlar/BEKLEYEN_ISLER.md`: mağaza onaylarından ve ML-KEM-1024 ile ML-DSA-87'li sürüm yayımlandıktan sonra). 7 Aralık 2026'da kullanıcıyla yazıldı. Örnek, iyi etkileşim alan Codeyzer Screen gönderisi (`codeyzer-screen` › `docs/release/launch-post.md` §1): kişisel bir hikâyeyle açılır, ilk iki satırda merak uyandırır, sade kapanır.
- Dışarıya ilk sürüm budur: eski sürümleri yalnız geliştirici kullandı (kullanıcı, 7 Aralık 2026: "eski sürümleri sadece ben kullanıyordum, v4 ile birlikte açıyoruz gibi olacak dışarıya"). Gönderi kapatılan bir hizmet ya da önceden herkese açık bir ürün ima etmez.
- Son paragraflar yumuşak (kullanıcı, 7 Aralık 2026: ilk taslağın sonu "fazla açık sözlü"): sınırlar güvenlik sayfasına bağlanır, bir örnek ve yapılacak bir şey verilir (yedek). "Kasayı da açar", "geri getiremem" gibi sert cümleler ve emir kipi yok; "bizden çalınamaz" yerine "sende dursun".
- Kuantum paragrafı kararın gerekçesine dayanır (`dokumanlar/BEKLEYEN_ISLER.md` › Kuantum): yeni algoritma kafes problemlerinin bazı türleri için, ML-KEM ve ML-DSA pratikte etkilenmez, CIRG destekleyebilen herkese en yüksek seviyeyi önerir. Başka ürünün sızıntısı malzeme yapılmaz (4.1).
- "Erken erişim" duyuruda söylenir (yayın sırası 7).
- Yayın: çarşamba sabah 08.30 civarı; ilk 60–90 dakika yorumlara hızlı cevap, paylaşınca 5–10 ilgili kişiye özelden. Bağlantılar gövdede değil ilk yorumda (LinkedIn gövdedeki bağlantıyı geri plana atar); ilk yorum hemen yazılıp sabitlenir. Görsel önerisi: 10–15 saniyelik dikey video, telefon bilgisayarın gösterdiği QR'ı okutur, iki ekranda aynı 6 haneli güvenlik kodu çıkar (deneme kasasıyla çekilir, gerçek kasayla değil).

```text
Kendi parola yöneticimi yazdım ve uzun süre yalnızca ben kullandım.
Herkese açmadan önce ondan bir şeyi tamamen sildim: sunucusunu.

Eski sürümleri bildiğimiz parola yöneticileri gibiydi: bir ana parola ve kasayı tutan bir sunucu. Tek kullanıcısı ben olduğum sürece bu bir sorun değildi.

Herkese açınca iş değişecekti. Kasalar ne kadar iyi şifrelenirse şifrelensin, tek bir yerde toplanıyorsa o yer bir hedeftir. O yerin bekçisi olmak yerine o yerin hiç olmamasını seçtim.

Bu yüzden uygulamayı sunucusuz olarak baştan yazdım.
Kasan yalnızca kendi cihazlarında duruyor; her cihaz onu kendi anahtarıyla şifreliyor. Ana parola da yok: kasayı Face ID, parmak izi, Windows Hello ya da cihazının parolası açıyor.

En çok uğraştığım soru şuydu: sunucu yoksa telefonla bilgisayar nasıl eşitlenecek?
Aynı Wi-Fi’dayken cihazlar birbiriyle doğrudan konuşuyor. Evden uzaktayken değişiklik senin kendi iCloud’una ya da Google Drive’ına, yalnızca alıcı cihazın açabileceği mühürlü bir mektup olarak bırakılıyor ve alınınca siliniyor. Apple da Google da ben de içini göremeyiz.
Kasana yeni bir cihazı da yalnızca sen ekleyebiliyorsun: QR kodunu okutup iki ekranda aynı güvenlik kodunu görünce.

Geçenlerde, kuantuma dayanıklı şifrelemenin dayandığı matematik problemlerinin bazı türleri için kuantum bilgisayarda çalışan yeni bir algoritma yayımlandı. Codeyzer Pass’te güncel cihazlar arasındaki eşitleme, klasik şifrelemenin yanında kuantuma dayanıklı algoritmalarla da korunuyor. Kullandığım standartlar bu çalışmadan pratikte etkilenmiyor; yine de uzmanların önerisine uyup yayından önce seviyeyi NIST’in tanımladığı en yükseğe çıkardım (ML-KEM-1024 ve ML-DSA-87).

Her aracın bir sınırı var; Codeyzer Pass’inkileri saklamadım, güvenlik sayfasında tek tek yazdım. Örneğin kasa yalnızca senin cihazlarında durduğu için ara sıra şifreli bir yedek almak iyi bir alışkanlık.
Kaynak kodu da açık: nasıl çalıştığını merak eden herkes kendi gözüyle bakabilir. Uygulamada hesap, analitik ya da reklam yok.

Parolaların bende değil, sende dursun diye yazdım.

Bugün Codeyzer Pass’i herkese açıyorum. Android, Mac, Windows, Linux ve Chrome için erken erişimde (iPhone uygulaması App Store incelemesinde). Erken erişimde kasasını kuranlar için tam sürüm de ücretsiz kalacak; bağlantılar ilk yorumda. Deneyip ne düşündüğünü yazarsan çok sevinirim.

Sen parolalarını nasıl saklıyorsun? Merak ediyorum.

#siberguvenlik #gizlilik #indiedev #buildinpublic
```

İlk yorum:

```text
Bağlantılar:
• İndir: pass.codeyzer.com/tr/
• Neye karşı korur, neye karşı korumaz: pass.codeyzer.com/tr/guvenlik/
• Kaynak kodu: github.com/turbulence6th/codeyzer-pass
Erken erişimde olduğu için takıldığın her yeri bana yazarsan çok sevinirim; hepsini tek tek okuyorum.
```

### 5.5. Forum ve Reddit gönderileri
20 Aralık 2026'da yazıldı (görünürlük incelemesi: ajanların araştırması ve Search Console). Gönderileri kullanıcı kendi hesabıyla yapar; her kanalda önce kurallar okunur, Türk forumlarında önce moderatöre sorulur. Kurallar:
- Geliştirici olduğun ilk cümlede söylenir: gizli tanıtım fark edilince bütün güveni götürür.
- Bir sorunla açılır, üründen sonra söz edilir. Sorunlar Search Console'da talep görülenlerdir: Google Authenticator kodlarını telefon değiştirince kaybetmek, farklı markadan telefon ve bilgisayar arasında parola eşitlemek.
- Bilinen eksikler gönderide yazılır: başka yöneticiden içe aktarma yok (tarayıcının parola dosyası taşınır), bağımsız denetim yok, iPhone incelemede.
- İndirme değil, eleştiri istenir. Tek bağlantı verilir.
- Rakip adı geçmez (ton kuralları 4). Kullanıcının sorduğu rakibe cevapta adıyla karşılaştırma yapılabilir.

**DonanımHaber ya da Technopat** (Android ya da yazılım bölümü; moderatörün izniyle):

```text
Başlık: Telefon değişince Google Authenticator kodları gitmesin diye yazdığım parola yöneticisi (geliştiricisiyim, eleştiri arıyorum)

Merhaba, baştan söyleyeyim: uygulamanın geliştiricisiyim, tek kişiyim.

Telefon değiştirirken iki şeyle uğraşmaktan bıktım: Google Authenticator kodlarını taşımak ve Android telefonumla Mac'im arasında parolaları ortak tutmak. İkisi için de bir hesaba ya da birinin sunucusuna bağlı olmak istemedim, Codeyzer Pass'i böyle yazdım.

Nasıl çalışıyor:
• Sunucumuz yok. Kasa yalnız senin cihazlarında, her cihaz onu kendi anahtarıyla şifreliyor.
• Hesap ve ana parola yok; kasayı parmak izi ya da ekran kilidi açıyor.
• Telefonla bilgisayar aynı Wi-Fi'de doğrudan eşitleniyor; evden uzaktayken istersen kendi Google Drive'ındaki gizli bir klasör üzerinden, uçtan uca şifreli.
• Google Authenticator'daki hesapları "Hesapları aktar" QR'ıyla tek seferde alıyor; kodlar parolalarınla aynı kasada, bütün cihazlarında.
• Android'de (Chrome dahil), Mac'te, Windows'ta ve Linux'ta otomatik dolduruyor.

Eksikleri de yazayım: başka bir parola yöneticisinden içe aktarma henüz yok (tarayıcıdaki parolalar taşınabiliyor), bağımsız güvenlik denetiminden geçmedi (kaynak kodu GitHub'da açık), iPhone uygulaması App Store incelemesinde. Erken erişimdeyiz; şimdi kasasını kuranlar için tam sürüm de ücretsiz kalacak.

Asıl merak ettiğim: siz bu iki işi bugün nasıl çözüyorsunuz, nerede takılıyorsunuz? Deneyen olursa takıldığı her yeri buraya yazarsa çok sevinirim.

pass.codeyzer.com/tr/
```

**Reddit** (r/degoogle ya da r/Authenticator gibi sorunla ilgili bir alt bölüm; önce kenar çubuğundaki kendini tanıtma kuralı okunur, izin yoksa gönderilmez):

```text
Title: I built a password manager with no server and no account: phone and computer sync over Wi-Fi or your own Drive (dev here, looking for criticism)

I'm the developer, it's a one-person project.

I wanted my passwords and my Google Authenticator codes on my Android phone and my computer without an account and without them sitting on anyone's server, mine included. So Codeyzer Pass has no server:

- The vault lives only on your devices, each one encrypting it with its own key. No account, no master password: your fingerprint or screen lock opens it.
- Devices pair with a QR code and a security code you compare on both screens.
- On the same Wi-Fi they sync directly. Away from home, optionally through a hidden app folder in your own Google Drive; every message is sealed to the receiving device, and edits merge per entry, so there are no conflicting copies of a vault file.
- It moves Google Authenticator accounts in one go via the "Transfer accounts" QR codes, and autofills on Android (Chrome included), Mac, Windows and Linux.

Known gaps: no import from other password managers yet (browser passwords can be brought over), no independent audit (the source code is on GitHub and the security page lists what it doesn't protect against), iPhone app still in App Store review. It's in early access; everyone who sets up a vault now keeps the full version free.

What would stop you from trying something like this? I'd rather hear the objections now.

https://pass.codeyzer.com/en/
```

### 5.6. Görünürlük listesi
20 Aralık 2026'daki incelemede çıkan eksikler ve durumları. Ölçüm: Search Console `python3 tools/promo/promo.py search-console --page pass.codeyzer.com` (codeyzer-screen deposundan), açık deponun trafiği `gh api repos/turbulence6th/codeyzer-pass/traffic/views`.
- Açık deponun açıklaması, adresi ve konu etiketleri: yapıldı (20 Aralık 2026; boştu, GitHub aramasında görünmüyordu).
- Sitenin ana sayfası kazançla açılır, Türkçe başlıklarda arama için "şifre", SSS'te fiyat sorusu: yapıldı, site yüklenince yayına girer (TANITIM_SITESI.md 12.10). Yüklendikten sonra değişen sayfalar için Search Console'da "Dizine eklenmesini iste".
- Play: Türkçe ad `Codeyzer Pass Şifre Yöneticisi`, kısa açıklamalar ve fiyat maddesi (`magaza/google-play.md`): 20 Aralık 2026'da kullanıcının onayıyla kaydedildi ve incelemeye gönderildi.
- AppGallery: "Bilmen gerekenler"e fiyat maddesi (`magaza/appgallery.md`): hazır; 20 Aralık 2026'da yazılamadı (AppGallery: "the app current state can not allow modify", inceleme sürerken); inceleme bitince `npm run magaza -- appgallery --commit`.
- Screen'in sitesi ve codeyzer.com'dan Pass'e bağlantı: Screen'in alt bilgisinde tek satır, codeyzer.com'daki Pass kartının metni düzeltildi (kartta "şifre" ve iPhone vardı); codeyzer-screen'de `site/pass-baglantisi` dalı (20 Aralık 2026). Screen oturumu kullanıcının onayıyla main ve dev'e aldı (391939c26, 20 Aralık 2026), dal silindi; iki sitenin `dist`'ini (codeyzer-screen › `site/codeyzer.com/dist`, `site/screen.codeyzer.com/dist`) kullanıcı yükler.
- Screen videolarının açıklamasında Pass satırı: yapıldı (20 Aralık 2026, 40 video; Screen'in deposundaki `promo.py youtube-line --id=…`, `screen.codeyzer.com` satırının arkasına; Pass'in kendi videoları ve MIDI hariç). Satır: "Also from Codeyzer: Codeyzer Pass, a password manager with no server and no master password → https://pass.codeyzer.com/en/", Türkçe çeviride "Codeyzer'dan bir uygulama daha: Codeyzer Pass, sunucusu ve ana parolası olmayan parola yöneticisi → https://pass.codeyzer.com/tr/". Yeni Screen videolarına Screen'in kitinden eklenmez: gerekirse aynı komut yeni kimlikle yeniden çalıştırılır.
- AlternativeTo kaydı: metin `magaza/dizinler.md`'de; kullanıcı iPhone App Store'da onaylanınca açar (20 Aralık 2026).
- Duyurular: LinkedIn (5.4), forum ve Reddit (5.5); kullanıcı gönderir.

## 6. Karar bekleyenler
1. **Güven vaadi:** bölüm 2.1'deki cümle mi, kısa seçenek mi; sitenin ana başlığına girecek mi (bugün "Parolaların sadece senin cihazlarında.").
2. **Mağaza önerileri** (bölüm 5.3): tanıtım metni, kısa açıklama ve "Bilmen gerekenler" bölümü kullanıcının onayıyla `magaza/*.md`'ye girer; güvenlik sayfasının adresi site yayına girdikten sonra.
3. **Çıkış yolu sözü:** "biz kapansak da kayıtların açılır" ancak MIT lisanslı yedek açıcı yapılınca söylenir (LISANS_VE_GUVEN.md 6.4). Araştırma (1.4) bunun güçlü bir güven kanıtı olacağını gösteriyor; yayından önce yapılması önerilir. Durum (30 Kasım 2026): yedek açıcı yapıldı, yalnız görüntüler (şifresiz dışa aktarma olmayacak, kullanıcının kararı); uygulama onu yedeğin yanına kaydeder, sitede yayımlanmaz; sitede güvenlik sayfasının "Codeyzer kapanırsa?" cevabı, destek sayfasının yedek bölümü, SSS ve şifreli yedek rehberi onu anıyor; mağaza metinleri ve duyurular henüz anmıyor.
4. ~~Bağımsız denetimin zamanı~~: karar verildi (30 Kasım 2026): denetim yaptırılmıyor, sözü de verilmiyor (LISANS_VE_GUVEN.md 6.1).
5. **İlk kurulumda yedek hatırlatması** (ürün kararı): tek cihazlı kasada şifreli yedek önerisi; araştırma cihaz kaybının yaygın bir korku olduğunu gösteriyor (1.5).
6. **Güvenlik sayfasındaki "kısmen"leri azaltacak işler:** Linux'ta anahtarın doğrulamaya bağlanması (inceleme G2), iPhone ve Mac uzantısında http denetimi (inceleme C2), site simgelerini kapatma ayarı. `security.txt` 30 Kasım 2026'da yapıldı (TANITIM_SITESI.md 12.9).
7. ~~**Android'de "veri toplamıyoruz"**~~ Karar verildi (2 Aralık 2026, DUYURU_BILDIRIMLERI.md 17.9): QR okuyucu Google ML Kit'ten açık kaynak zxing-cpp'ye geçti; söz Android'e de genişledi (kanıt tablosu). Kalan: Play'in veri güvenliği formunun bu hâliyle gönderilmesi.

## 7. Kaynaklar
Erişim: 27 Kasım 2026. "Denetlendi": sayfa ikinci kez açılıp rakam ve alıntı karşılaştırıldı.

1. LastPass, "Notice of Recent Security Incident", 22 Aralık 2022 güncellemesi. https://blog.lastpass.com/posts/2022/12/notice-of-recent-security-incident
2. Krebs on Security, "Feds Link $150M Cyberheist to 2022 LastPass Hacks", 7 Mart 2025. https://krebsonsecurity.com/2025/03/feds-link-150m-cyberheist-to-2022-lastpass-hacks/
3. TRM Labs, 2022 LastPass sızıntısından çalınan kriptonun izlenmesi, 24 Aralık 2025 (denetlendi). https://www.trmlabs.com/resources/blog/trm-traces-stolen-crypto-from-2022-lastpass-breach-on-chain-indicators-suggest-russian-cybercriminal-involvement
4. The Record, ICO'nun LastPass cezası, 11 Aralık 2025 (denetlendi; ICO'nun kendi duyurusu otomatik erişimi reddetti). https://therecord.media/uk-fines-lastpass-over-1-million-data-breach
5. Pearman, Zhang, Bauer, Christin, Cranor, "Why people (don't) use password managers effectively", SOUPS 2019. https://www.usenix.org/conference/soups2019/presentation/pearman
6. Ray, Wolf, Kuber, Aviv, "Why Older Adults (Don't) Use Password Managers", USENIX Security 2021. https://arxiv.org/abs/2010.01973
7. Arias Cabarcos, Mayer, acemi kullanıcılarla üç aylık parola yöneticisi çalışması, SOUPS 2025. https://www.usenix.org/conference/soups2025/presentation/cabarcos
8. Mayer, Munyendo, Mazurek, Aviv, parola yöneticisi kullanımı üzerine bir üniversitede anket, USENIX Security 2022. https://www.usenix.org/conference/usenixsecurity22/presentation/mayer
9. Klivan, Höltervennhoff, Huaman, Acar, Fahl, "Would You Give the Same Priority to the Bank and a Game? I Do Not! Exploring Credential Management Strategies and Obstacles during Password Manager Setup", SOUPS 2023 (denetlendi). https://www.usenix.org/conference/soups2023/presentation/klivan
10. TDWI, YouGov ve PasswordManager.com'un anketi (satıcı anketi), 4 Aralık 2020. https://tdwi.org/articles/2020/12/04/dwt-all-password-manager-trust-issues-persist.aspx
11. Dropbox, "Dropbox Passwords discontinuation" (denetlendi). https://help.dropbox.com/installs/dropbox-passwords-discontinuation
12. ESET, ESET Password Manager'ın sona ermesi. https://help.eset.com/password_manager/3/en-US/discontinuing.html
13. 9to5Mac, Microsoft Authenticator'ın parola özelliğinin kaldırılması, 30 Haziran 2025. https://9to5mac.com/2025/06/30/reminder-microsoft-authenticator-is-dropping-password-autofill-in-july/
14. Wikipedia, "Myki (password manager)"; Keeper'ın blogu (rakip şirket), 1 Mart 2022. https://en.wikipedia.org/wiki/Myki_(password_manager) , https://www.keepersecurity.com/blog/2022/03/01/myki-for-msps-is-being-shut-down-heres-how-to-switch-to-keepermsp-and-import-your-passwords/
15. LastPass ve OnePoll'un anketi (satıcı anketi), 8 Nisan 2021. https://blog.lastpass.com/posts/2021/04/fear-of-forgetfulness-drives-bad-password-behaviors
16. Apple Destek, Gelişmiş Veri Koruması ve kurtarma anahtarı. https://support.apple.com/en-us/HT212520 , https://support.apple.com/en-us/109345
17. Abu-Salma ve diğerleri, "Obstacles to the Adoption of Secure Communication Tools", IEEE S&P 2017. https://www.ieee-security.org/TC/SP2017/papers/84.pdf
18. Carreira, Ferreira, Mendes, Christin, "Are Users More Willing to Use Formally Verified Password Managers?", arXiv ön baskısı, 2025. https://arxiv.org/html/2504.02124v2
19. Alodhyani, Theodorakopoulos, Reinecke, "Password Managers—It's All about Trust and Transparency", Future Internet, 2020. https://ideas.repec.org/a/gam/jftint/v12y2020i11p189-d437582.html
20. Scarlata, Torrisi, Backendal, Paterson, "Zero Knowledge (About) Encryption: A Comparative Security Analysis of Four Cloud-based Password Managers", IACR ePrint 2026/058, USENIX Security 2026 (denetlendi). https://eprint.iacr.org/2026/058
21. Marek Tóth, "DOM-based Extension Clickjacking", DEF CON 33, 9 Ağustos 2025. https://marektoth.com/blog/dom-based-extension-clickjacking/
22. CISA, NSA ve NIST, "Quantum-Readiness: Migration to Post-Quantum Cryptography", 21 Ağustos 2023; Apple, "iMessage with PQ3", 21 Şubat 2024. https://www.nccoe.nist.gov/sites/default/files/2023-08/quantum-readiness-fact-sheet.pdf , https://security.apple.com/blog/imessage-pq3/
23. Security.org, "2024 Password Manager Industry Report", Ekim 2024, 1.000 kişi (inceleme sitesi; denetlendi). https://www.security.org/digital-safety/password-manager-annual-report/
24. Kaspersky Global Privacy Report 2020, haberler üzerinden: Anadolu Ajansı, 11 Haziran 2020; memurlar.net, 14 Eylül 2020. https://aa.com.tr/en/economy/russia-cybersecurity-firm-warns-turks-on-privacy/1873579 , https://www.memurlar.net/haber/926721/her-hesap-icin-ayni-parola-kullaniyoruz.html
