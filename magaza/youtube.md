# YouTube: tanıtım videosu

Videonun dosyası `node scripts/gorsel/video.mjs` ile üretilir (MAGAZA_GIRISI.md 10.7 › Tanıtım videosu). Kullanıcı
Studio'ya "Gizli" yükler (YouTube, denetimden geçmemiş projenin API'den yüklediği videoyu gizli kilitler); başlık,
açıklama, Türkçe çevirisi ve iki altyazı Codeyzer Screen'in YouTube izniyle API'den yazılır (kanal ortak: Codeyzer).
Küçük resmi (`calisma/video/kapak.jpg`) kullanıcı Studio'dan ekler. Adres Play'in `### Video` alanına girer
(`google-play.md`); Play gizli videoyu oynatmaz: önce herkese açık ya da liste dışı olmalı.

Metin `magaza/guven.md`'nin ton kurallarıyla: önce mekanizma, "açık kaynak" değil "kaynak kodu açık", analitik yalnız
uygulama için. App Store bağlantısı onaydan sonra eklenir (şimdilik iPhone sitenin indirme sayfasından).

- Video: `L6jt-oorHG4` (https://www.youtube.com/watch?v=L6jt-oorHG4), 19 Aralık 2026
- Görünürlük: herkese açık (19 Aralık 2026, kullanıcı; önce liste dışıydı). Aynı gün Play'in iki dilinin Video alanına yazıldı (incelemeye gitti) ve dosyası AppGallery'ye yüklendi (`appgallery --video`).
- Kategori: Bilim ve Teknoloji (28); ses ve varsayılan dil İngilizce (`en-US`); altyazılar `en`, `tr`
- Etiketler: Codeyzer Pass, password manager, offline password manager, password manager without cloud, 2FA codes, TOTP

## İngilizce

### Başlık

```text
Codeyzer Pass: a password manager with no server, your passwords only on your devices
```

### Açıklama

```text
Where do your passwords live? With Codeyzer Pass, only on your own devices. There is no server, no account and no master password: your fingerprint or screen lock opens the vault, and each device encrypts it with its own key (AES-256-GCM).

• Add a device by scanning a QR code; both screens show the same security code
• Devices sync directly on the same Wi-Fi, or through your own iCloud or Google Drive when you're away
• Two-factor codes right next to your passwords
• No analytics in the app, and the source code is available

Download for Android, iPhone, HarmonyOS, Mac, Windows and Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=tanitim
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dtanitim
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Chrome extension: https://chromewebstore.google.com/detail/dbbjgbbdbfjpckknlppoalklnmkohhln
Source code: https://github.com/turbulence6th/codeyzer-pass

#passwordmanager #privacy #2fa
```

## Türkçe

### Başlık

```text
Codeyzer Pass: sunucusu olmayan parola yöneticisi, parolaların yalnız kendi cihazlarında
```

### Açıklama

```text
Parolaların nerede duruyor? Codeyzer Pass’le yalnızca kendi cihazlarında. Sunucu, hesap ve ana parola yok: kasayı parmak izin ya da ekran kilidin açar, her cihaz onu kendi anahtarıyla şifreler (AES-256-GCM).

• Yeni cihazı QR kodu okutarak eklersin; iki ekranda da aynı güvenlik kodu görünür
• Cihazların aynı Wi-Fi ağında doğrudan, evden uzaktayken kendi iCloud’un ya da Google Drive’ın üzerinden eşitlenir
• Doğrulama kodları parolalarının hemen yanında
• Uygulamada analitik yok, kaynak kodu açık

Android, iPhone, HarmonyOS, Mac, Windows ve Linux için indir: https://pass.codeyzer.com/tr/?utm_source=youtube&utm_medium=video&utm_campaign=tanitim
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dtanitim
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Chrome eklentisi: https://chromewebstore.google.com/detail/dbbjgbbdbfjpckknlppoalklnmkohhln
Kaynak kodu: https://github.com/turbulence6th/codeyzer-pass

#passwordmanager #privacy #2fa
```

# Shorts

Dosyaları `node scripts/gorsel/video.mjs --video <ad>` üretir (MAGAZA_GIRISI.md 10.7 › Shorts); kullanıcı Studio'ya
yükler, küçük resmi (`calisma/video/<ad>/kapak.jpg`, açılış karesi) o ekler. Başlık, açıklama, etiketler, çeviriler ve iki
altyazı API'den. Screen'in Shorts kuralları: etiketler aranan ifade, İngilizce başlığın sonunda, başlıkla birlikte en çok 100
karakter; çeviriler Türkçe, Almanca, İspanyolca (`es`, `es-419`, `es-US`), Geleneksel Çince (`zh-TW`, `zh-HK`), Korece ve
Hintçe (yakın koda düşmüyor, Screen'de ölçüldü); altyazılar yalnız `en`, `tr`. Türkçe ve İngilizce dışındaki açıklamalar
uygulamanın İngilizce ve Türkçe olduğunu söyler; site yalnız iki dilli olduğu için onlarda bağlantı `/en/`. iPhone
indirilemediği sürece (App Store onayı) indirme satırında sayılmaz.

## kisa-sunucusuz

- Video: `cQ6WJgnjLGk` (https://www.youtube.com/shorts/cQ6WJgnjLGk), 19 Aralık 2026, 14,8 sn
- Görünürlük: herkese açık (kullanıcı yayımladı, 19 Aralık 2026; kapağı ve sabit yorumu o ekledi)
- Kategori: Bilim ve Teknoloji (28); ses ve varsayılan dil İngilizce (`en-US`)
- Etiketler: Codeyzer Pass, password manager, password manager without server, offline password manager, password manager without cloud, local password manager, no master password
- Sabit yorum (kullanıcı yazar ve sabitler; Screen'in kuralı: en çok iki satır, videoda olmayan tek pratik bilgi ve adres):

```text
Get it at pass.codeyzer.com (Android, HarmonyOS, Mac, Windows, Linux).
On your computer, the Chrome extension fills passwords from the app.
```

### en-US

```text
A password manager with no server #passwordmanager #offlinepasswordmanager
```

```text
Codeyzer Pass is a password manager with no server: your passwords live only on your own devices, not on a server of ours. What we never hold can’t be stolen from us.

• No account and no master password: your fingerprint or screen lock opens the vault
• Your phone and computer sync with each other: directly on the same Wi-Fi, and through your own cloud when you’re away, end-to-end encrypted
• No analytics in the app, and the source code is available

Shown on a Mac and an Android phone.

Download for Android, HarmonyOS, Mac, Windows and Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-sunucusuz
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-sunucusuz
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Source code: https://github.com/turbulence6th/codeyzer-pass
```

### tr

```text
Sunucusu olmayan parola yöneticisi #parolayöneticisi #passwordmanager
```

```text
Codeyzer Pass sunucusu olmayan bir parola yöneticisi: parolaların bizim bir sunucumuzda değil, yalnızca kendi cihazlarında durur. Bizde olmayan bir şey bizden çalınamaz.

• Hesap yok, ana parola yok: kasayı parmak izin ya da ekran kilidin açar
• Telefonun ve bilgisayarın birbiriyle eşitlenir: aynı Wi-Fi ağında doğrudan, evden uzaktayken kendi bulutunun üzerinden, uçtan uca şifreli
• Uygulamada analitik yok, kaynak kodu açık

Videoda bir Mac ve bir Android telefon var.

Android, HarmonyOS, Mac, Windows ve Linux için indir: https://pass.codeyzer.com/tr/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-sunucusuz
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-sunucusuz
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Kaynak kodu: https://github.com/turbulence6th/codeyzer-pass
```

### de

```text
Ein Passwort-Manager ohne Server #passwortmanager #passwordmanager
```

```text
Codeyzer Pass ist ein Passwort-Manager ohne Server: Deine Passwörter liegen nur auf deinen eigenen Geräten, nicht auf einem Server von uns. Was wir nie haben, kann uns nicht gestohlen werden.

• Kein Konto und kein Master-Passwort: Dein Fingerabdruck oder deine Bildschirmsperre öffnet den Tresor
• Dein Handy und dein Computer synchronisieren sich direkt im selben WLAN und unterwegs über deine eigene Cloud, Ende-zu-Ende-verschlüsselt
• Keine Analysen in der App, der Quellcode ist einsehbar
• Die App gibt es auf Englisch und Türkisch

Gezeigt auf einem Mac und einem Android-Handy.

Download für Android, HarmonyOS, Mac, Windows und Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-sunucusuz
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-sunucusuz
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Quellcode: https://github.com/turbulence6th/codeyzer-pass
```

### es (es-419 ve es-US aynı)

```text
Un gestor de contraseñas sin servidor #gestordecontraseñas #passwordmanager
```

```text
Codeyzer Pass es un gestor de contraseñas sin servidor: tus contraseñas están solo en tus propios dispositivos, no en un servidor nuestro. Lo que nunca tenemos no nos lo pueden robar.

• Sin cuenta y sin contraseña maestra: tu huella o el bloqueo de pantalla abre la bóveda
• Tu teléfono y tu computadora se sincronizan entre sí: directamente en la misma Wi-Fi y, fuera de casa, a través de tu propia nube, con cifrado de extremo a extremo
• Sin analíticas en la app, y el código fuente es visible
• La app está en inglés y turco

Se muestra en un Mac y un teléfono Android.

Descarga para Android, HarmonyOS, Mac, Windows y Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-sunucusuz
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-sunucusuz
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Código fuente: https://github.com/turbulence6th/codeyzer-pass
```

### zh-TW (zh-HK aynı)

```text
沒有伺服器的密碼管理器 #密碼管理器 #passwordmanager
```

```text
Codeyzer Pass 是沒有伺服器的密碼管理器：你的密碼只存在你自己的裝置上，不在我們的任何伺服器。我們從未持有的東西，就無法從我們這裡被偷走。

• 不需要帳號，也沒有主密碼：用指紋或螢幕鎖打開保險庫
• 手機和電腦彼此同步：在同一個 Wi-Fi 直接同步，外出時經由你自己的雲端，端對端加密
• App 內沒有分析追蹤，原始碼公開可查
• App 提供英文和土耳其文介面

影片中使用 Mac 和 Android 手機。

下載（Android、HarmonyOS、Mac、Windows、Linux）: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-sunucusuz
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-sunucusuz
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
原始碼: https://github.com/turbulence6th/codeyzer-pass
```

### ko

```text
서버 없는 비밀번호 관리자 #비밀번호관리자 #passwordmanager
```

```text
Codeyzer Pass는 서버가 없는 비밀번호 관리자입니다. 비밀번호는 저희 서버가 아니라 내 기기에만 저장됩니다. 저희가 갖고 있지 않은 것은 저희에게서 도난당할 수 없습니다.

• 계정도, 마스터 비밀번호도 없습니다: 지문이나 화면 잠금으로 보관함을 엽니다
• 휴대폰과 컴퓨터가 서로 동기화됩니다: 같은 Wi-Fi에서는 직접, 밖에서는 내 클라우드를 통해, 종단 간 암호화로
• 앱에 분석 도구가 없고 소스 코드가 공개되어 있습니다
• 앱은 영어와 터키어를 지원합니다

영상은 Mac과 Android 휴대폰에서 촬영했습니다.

다운로드 (Android, HarmonyOS, Mac, Windows, Linux): https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-sunucusuz
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-sunucusuz
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
소스 코드: https://github.com/turbulence6th/codeyzer-pass
```

### hi

```text
बिना सर्वर वाला पासवर्ड मैनेजर #passwordmanager #पासवर्डमैनेजर
```

```text
Codeyzer Pass बिना सर्वर वाला पासवर्ड मैनेजर है: आपके पासवर्ड हमारे किसी सर्वर पर नहीं, सिर्फ़ आपके अपने डिवाइस पर रहते हैं। जो हमारे पास कभी होता ही नहीं, वह हमसे चोरी नहीं हो सकता।

• कोई अकाउंट नहीं, कोई मास्टर पासवर्ड नहीं: आपका फ़िंगरप्रिंट या स्क्रीन लॉक वॉल्ट खोलता है
• आपका फ़ोन और कंप्यूटर आपस में सिंक होते हैं: एक ही Wi-Fi पर सीधे, और बाहर होने पर आपके अपने क्लाउड से, एंड-टू-एंड एन्क्रिप्टेड
• ऐप में कोई एनालिटिक्स नहीं, और सोर्स कोड देखा जा सकता है
• ऐप अंग्रेज़ी और तुर्की भाषा में है

वीडियो में एक Mac और एक Android फ़ोन दिखाए गए हैं।

Android, HarmonyOS, Mac, Windows और Linux के लिए डाउनलोड करें: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-sunucusuz
Android: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-sunucusuz
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
सोर्स कोड: https://github.com/turbulence6th/codeyzer-pass
```

## kisa-huawei

- Video: `l8ono5LTm7E` (https://www.youtube.com/shorts/l8ono5LTm7E), 16 sn; Codeyzer Pass oynatma listesinde
- Görünürlük: zamanlanmış, 20 Aralık 2026 21:00 İstanbul (18:00 UTC; Screen'in akşam Shorts'larının saati). Etiketler ilk yazmada düştü, tek başına `part=snippet` ile yeniden yazıldı; okuma birkaç saniye gecikmeli gelir
- Kategori: Bilim ve Teknoloji (28); ses ve varsayılan dil İngilizce (`en-US`)
- Etiketler: Codeyzer Pass, huawei password manager, password manager without google, harmonyos password manager, appgallery password manager, password manager, offline password manager
- Söylenen: Huawei'de Google hizmetleri olmadan çalışır, bilgisayarla aynı Wi-Fi'de eşitlenir (AppGallery sayfasıyla aynı söz). Rakip adı yok; HarmonyOS NEXT hakkında bir şey söylenmez (cihazda denenmedi); Huawei'de Google Drive olmadığı için bulut anılmaz.
- Sabit yorum:

```text
Search Codeyzer Pass on AppGallery, or get it at pass.codeyzer.com.
On your computer (Mac, Windows, Linux), the Chrome extension fills passwords from the app.
```

### en-US

```text
Password manager for Huawei, no Google needed #huawei #passwordmanager
```

```text
Codeyzer Pass is a password manager that works on Huawei phones without Google services. Your passwords live only on your own devices, not on a server of ours.

• No account and no master password: your fingerprint or screen lock opens the vault
• Your phone syncs with your computer (Mac, Windows or Linux) directly on the same Wi-Fi, end-to-end encrypted
• On your computer, the Chrome extension fills passwords from the app
• No analytics in the app, and the source code is available

Shown on a Mac and an Android phone.

HarmonyOS / Huawei (AppGallery): https://appgallery.huawei.com/app/C120092289
Other platforms: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-huawei
Source code: https://github.com/turbulence6th/codeyzer-pass
```

### tr

```text
Huawei için parola yöneticisi, Google gerekmez #huawei #parolayöneticisi
```

```text
Codeyzer Pass, Huawei telefonlarda Google hizmetleri olmadan çalışan bir parola yöneticisi. Parolaların bizim bir sunucumuzda değil, yalnızca kendi cihazlarında durur.

• Hesap yok, ana parola yok: kasayı parmak izin ya da ekran kilidin açar
• Telefonun bilgisayarınla (Mac, Windows ya da Linux) aynı Wi-Fi ağında doğrudan, uçtan uca şifreli eşitlenir
• Bilgisayarında Chrome eklentisi parolaları uygulamadan doldurur
• Uygulamada analitik yok, kaynak kodu açık

Videoda bir Mac ve bir Android telefon var.

HarmonyOS / Huawei (AppGallery): https://appgallery.huawei.com/app/C120092289
Diğer platformlar: https://pass.codeyzer.com/tr/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-huawei
Kaynak kodu: https://github.com/turbulence6th/codeyzer-pass
```

### de

```text
Passwort-Manager für Huawei, ohne Google #huawei #passwortmanager
```

```text
Codeyzer Pass ist ein Passwort-Manager, der auf Huawei-Handys ohne Google-Dienste funktioniert. Deine Passwörter liegen nur auf deinen eigenen Geräten, nicht auf einem Server von uns.

• Kein Konto und kein Master-Passwort: Dein Fingerabdruck oder deine Bildschirmsperre öffnet den Tresor
• Dein Handy synchronisiert sich direkt im selben WLAN mit deinem Computer (Mac, Windows oder Linux), Ende-zu-Ende-verschlüsselt
• Auf dem Computer füllt die Chrome-Erweiterung Passwörter aus der App aus
• Keine Analysen in der App, der Quellcode ist einsehbar
• Die App gibt es auf Englisch und Türkisch

Gezeigt auf einem Mac und einem Android-Handy.

HarmonyOS / Huawei (AppGallery): https://appgallery.huawei.com/app/C120092289
Andere Plattformen: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-huawei
Quellcode: https://github.com/turbulence6th/codeyzer-pass
```

### es (es-419 ve es-US aynı)

```text
Gestor de contraseñas para Huawei, sin Google #huawei #gestordecontraseñas
```

```text
Codeyzer Pass es un gestor de contraseñas que funciona en teléfonos Huawei sin los servicios de Google. Tus contraseñas están solo en tus propios dispositivos, no en un servidor nuestro.

• Sin cuenta y sin contraseña maestra: tu huella o el bloqueo de pantalla abre la bóveda
• Tu teléfono se sincroniza con tu computadora (Mac, Windows o Linux) directamente en la misma Wi-Fi, con cifrado de extremo a extremo
• En la computadora, la extensión de Chrome rellena las contraseñas desde la app
• Sin analíticas en la app, y el código fuente es visible
• La app está en inglés y turco

Se muestra en un Mac y un teléfono Android.

HarmonyOS / Huawei (AppGallery): https://appgallery.huawei.com/app/C120092289
Otras plataformas: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-huawei
Código fuente: https://github.com/turbulence6th/codeyzer-pass
```

### zh-TW (zh-HK aynı)

```text
華為手機的密碼管理器，不需要 Google #華為 #密碼管理器
```

```text
Codeyzer Pass 是在華為手機上不需要 Google 服務也能使用的密碼管理器。你的密碼只存在你自己的裝置上，不在我們的任何伺服器。

• 不需要帳號，也沒有主密碼：用指紋或螢幕鎖打開保險庫
• 手機和電腦（Mac、Windows 或 Linux）在同一個 Wi-Fi 直接同步，端對端加密
• 在電腦上，Chrome 擴充功能會從 App 填入密碼
• App 內沒有分析追蹤，原始碼公開可查
• App 提供英文和土耳其文介面

影片中使用 Mac 和 Android 手機。

HarmonyOS / 華為（AppGallery）: https://appgallery.huawei.com/app/C120092289
其他平台: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-huawei
原始碼: https://github.com/turbulence6th/codeyzer-pass
```

### ko

```text
화웨이용 비밀번호 관리자, Google 없이 #화웨이 #비밀번호관리자
```

```text
Codeyzer Pass는 Google 서비스 없이 화웨이 휴대폰에서 작동하는 비밀번호 관리자입니다. 비밀번호는 저희 서버가 아니라 내 기기에만 저장됩니다.

• 계정도, 마스터 비밀번호도 없습니다: 지문이나 화면 잠금으로 보관함을 엽니다
• 휴대폰이 같은 Wi-Fi에서 컴퓨터(Mac, Windows, Linux)와 직접 동기화됩니다. 종단 간 암호화
• 컴퓨터에서는 Chrome 확장 프로그램이 앱의 비밀번호를 채웁니다
• 앱에 분석 도구가 없고 소스 코드가 공개되어 있습니다
• 앱은 영어와 터키어를 지원합니다

영상은 Mac과 Android 휴대폰에서 촬영했습니다.

HarmonyOS / 화웨이 (AppGallery): https://appgallery.huawei.com/app/C120092289
다른 플랫폼: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-huawei
소스 코드: https://github.com/turbulence6th/codeyzer-pass
```

### hi

```text
Huawei के लिए पासवर्ड मैनेजर, Google की ज़रूरत नहीं #huawei #passwordmanager
```

```text
Codeyzer Pass एक पासवर्ड मैनेजर है जो Huawei फ़ोन पर Google सेवाओं के बिना चलता है। आपके पासवर्ड हमारे किसी सर्वर पर नहीं, सिर्फ़ आपके अपने डिवाइस पर रहते हैं।

• कोई अकाउंट नहीं, कोई मास्टर पासवर्ड नहीं: आपका फ़िंगरप्रिंट या स्क्रीन लॉक वॉल्ट खोलता है
• आपका फ़ोन एक ही Wi-Fi पर आपके कंप्यूटर (Mac, Windows या Linux) से सीधे सिंक होता है, एंड-टू-एंड एन्क्रिप्टेड
• कंप्यूटर पर Chrome एक्सटेंशन ऐप से पासवर्ड भरता है
• ऐप में कोई एनालिटिक्स नहीं, और सोर्स कोड देखा जा सकता है
• ऐप अंग्रेज़ी और तुर्की भाषा में है

वीडियो में एक Mac और एक Android फ़ोन दिखाए गए हैं।

HarmonyOS / Huawei (AppGallery): https://appgallery.huawei.com/app/C120092289
दूसरे प्लेटफ़ॉर्म: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-huawei
सोर्स कोड: https://github.com/turbulence6th/codeyzer-pass
```

## kisa-anaparola

- Video: `2eIWcK14vTg` (https://www.youtube.com/shorts/2eIWcK14vTg), 21 Aralık 2026, 15,8 sn; Codeyzer Pass oynatma listesinde
- Kapak: `calisma/video/kisa-anaparola/kapak.jpg` ("No master password. No server." ve telefonda kasa; kullanıcı Studio'dan ekledi)
- Görünürlük: herkese açık (kullanıcı yayımladı, 21 Aralık 2026); başlık, açıklama, etiketler, dokuz çeviri ve iki altyazı API'den yazıldı (21 Aralık 2026)
- Neden: iki Short'tan sonra indirme yok (izlenme aynı yaştaki Screen Shorts'larıyla benzer: 123 ve 68; siteye YouTube'dan
  gelen yok). Kullanıcı (21 Aralık 2026): "sunucuda saklamadan ana parola olmayan bir şifre yöneticisiyiz biz". İlk Short'tan
  farkı: ilk saniyede gösteri (kilit dokununca açılır), başlık aranan ifade, son cümle Play'de aranacak adı söyler.
- Söylenen: ana parola yok, parmak izi açar (açıklamada ekran kilidi de); parolalar yalnız kendi cihazlarında, bizim
  sunucumuzda değil; telefon ve bilgisayar doğrudan eşitlenir. "No cloud" denmez: evden uzaktayken kullanıcının kendi
  bulutu kullanılabilir.
- Kategori: Bilim ve Teknoloji (28); ses ve varsayılan dil İngilizce (`en-US`); Codeyzer Pass oynatma listesine
- Etiketler: Codeyzer Pass, password manager without master password, no master password, password manager without server, offline password manager, local password manager, password manager
- Sabit yorum:

```text
Search Codeyzer Pass on Google Play, or get it at pass.codeyzer.com.
On your computer (Mac, Windows, Linux), the Chrome extension fills passwords from the app.
```

### en-US

```text
Password manager with no master password and no server #passwordmanager #offlinepasswordmanager
```

```text
Codeyzer Pass is a password manager with no master password: your fingerprint or screen lock opens the vault. Your passwords are not on a server of ours; they live only on your own devices.

• No account to create
• Your phone and computer sync directly on the same Wi-Fi, and through your own cloud when you’re away, end-to-end encrypted
• On your computer, the Chrome extension fills passwords from the app
• No analytics in the app, and the source code is available

Shown on a Mac and an Android phone.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-anaparola
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows and Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-anaparola
Source code: https://github.com/turbulence6th/codeyzer-pass
```

### tr

```text
Ana parolası olmayan, sunucusuz şifre yöneticisi #şifreyöneticisi #passwordmanager
```

```text
Codeyzer Pass ana parolası olmayan bir parola yöneticisi: kasayı parmak izin ya da ekran kilidin açar. Parolaların bizim bir sunucumuzda değil, yalnızca kendi cihazlarında durur.

• Açman gereken bir hesap yok
• Telefonun ve bilgisayarın aynı Wi-Fi ağında doğrudan, evden uzaktayken kendi bulutunun üzerinden, uçtan uca şifreli eşitlenir
• Bilgisayarında Chrome eklentisi parolaları uygulamadan doldurur
• Uygulamada analitik yok, kaynak kodu açık

Videoda bir Mac ve bir Android telefon var.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-anaparola
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows ve Linux: https://pass.codeyzer.com/tr/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-anaparola
Kaynak kodu: https://github.com/turbulence6th/codeyzer-pass
```

### de

```text
Passwort-Manager ohne Master-Passwort und ohne Server #passwortmanager #passwordmanager
```

```text
Codeyzer Pass ist ein Passwort-Manager ohne Master-Passwort: Dein Fingerabdruck oder deine Bildschirmsperre öffnet den Tresor. Deine Passwörter liegen nicht auf einem Server von uns, sondern nur auf deinen eigenen Geräten.

• Kein Konto nötig
• Dein Handy und dein Computer synchronisieren sich direkt im selben WLAN und unterwegs über deine eigene Cloud, Ende-zu-Ende-verschlüsselt
• Auf dem Computer füllt die Chrome-Erweiterung Passwörter aus der App aus
• Keine Analysen in der App, der Quellcode ist einsehbar
• Die App gibt es auf Englisch und Türkisch

Gezeigt auf einem Mac und einem Android-Handy.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-anaparola
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows und Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-anaparola
Quellcode: https://github.com/turbulence6th/codeyzer-pass
```

### es (es-419 ve es-US aynı)

```text
Gestor de contraseñas sin contraseña maestra y sin servidor #gestordecontraseñas #passwordmanager
```

```text
Codeyzer Pass es un gestor de contraseñas sin contraseña maestra: tu huella o el bloqueo de pantalla abre la bóveda. Tus contraseñas no están en un servidor nuestro, solo en tus propios dispositivos.

• No necesitas crear una cuenta
• Tu teléfono y tu computadora se sincronizan directamente en la misma Wi-Fi y, fuera de casa, a través de tu propia nube, con cifrado de extremo a extremo
• En la computadora, la extensión de Chrome rellena las contraseñas desde la app
• Sin analíticas en la app, y el código fuente es visible
• La app está en inglés y turco

Se muestra en un Mac y un teléfono Android.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-anaparola
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows y Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-anaparola
Código fuente: https://github.com/turbulence6th/codeyzer-pass
```

### zh-TW (zh-HK aynı)

```text
沒有主密碼、沒有伺服器的密碼管理器 #密碼管理器 #passwordmanager
```

```text
Codeyzer Pass 是沒有主密碼的密碼管理器：用指紋或螢幕鎖打開保險庫。你的密碼不在我們的任何伺服器，只存在你自己的裝置上。

• 不需要建立帳號
• 手機和電腦在同一個 Wi-Fi 直接同步，外出時經由你自己的雲端，端對端加密
• 在電腦上，Chrome 擴充功能會從 App 填入密碼
• App 內沒有分析追蹤，原始碼公開可查
• App 提供英文和土耳其文介面

影片中使用 Mac 和 Android 手機。

Android（Google Play）: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-anaparola
HarmonyOS / 華為: https://appgallery.huawei.com/app/C120092289
Mac、Windows、Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-anaparola
原始碼: https://github.com/turbulence6th/codeyzer-pass
```

### ko

```text
마스터 비밀번호도 서버도 없는 비밀번호 관리자 #비밀번호관리자 #passwordmanager
```

```text
Codeyzer Pass는 마스터 비밀번호가 없는 비밀번호 관리자입니다. 지문이나 화면 잠금으로 보관함을 엽니다. 비밀번호는 저희 서버가 아니라 내 기기에만 저장됩니다.

• 계정을 만들 필요가 없습니다
• 휴대폰과 컴퓨터가 같은 Wi-Fi에서는 직접, 밖에서는 내 클라우드를 통해 동기화됩니다. 종단 간 암호화
• 컴퓨터에서는 Chrome 확장 프로그램이 앱의 비밀번호를 채웁니다
• 앱에 분석 도구가 없고 소스 코드가 공개되어 있습니다
• 앱은 영어와 터키어를 지원합니다

영상은 Mac과 Android 휴대폰에서 촬영했습니다.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-anaparola
HarmonyOS / 화웨이: https://appgallery.huawei.com/app/C120092289
Mac, Windows, Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-anaparola
소스 코드: https://github.com/turbulence6th/codeyzer-pass
```

### hi

```text
बिना मास्टर पासवर्ड और बिना सर्वर वाला पासवर्ड मैनेजर #passwordmanager #पासवर्डमैनेजर
```

```text
Codeyzer Pass बिना मास्टर पासवर्ड वाला पासवर्ड मैनेजर है: आपका फ़िंगरप्रिंट या स्क्रीन लॉक वॉल्ट खोलता है। आपके पासवर्ड हमारे किसी सर्वर पर नहीं, सिर्फ़ आपके अपने डिवाइस पर रहते हैं।

• कोई अकाउंट बनाने की ज़रूरत नहीं
• आपका फ़ोन और कंप्यूटर एक ही Wi-Fi पर सीधे, और बाहर होने पर आपके अपने क्लाउड से सिंक होते हैं, एंड-टू-एंड एन्क्रिप्टेड
• कंप्यूटर पर Chrome एक्सटेंशन ऐप से पासवर्ड भरता है
• ऐप में कोई एनालिटिक्स नहीं, और सोर्स कोड देखा जा सकता है
• ऐप अंग्रेज़ी और तुर्की भाषा में है

वीडियो में एक Mac और एक Android फ़ोन दिखाए गए हैं।

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-anaparola
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows और Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-anaparola
सोर्स कोड: https://github.com/turbulence6th/codeyzer-pass
```

## kisa-qr

- Video: `q5zvohkki6E` (https://www.youtube.com/shorts/q5zvohkki6E), 22 Aralık 2026, 16,2 sn; Codeyzer Pass oynatma listesinde
- Görünürlük: herkese açık (kullanıcı yayımladı, 22 Aralık 2026); başlık, açıklama, etiketler, dokuz çeviri ve iki altyazı API'den yazıldı
- Kapak: `calisma/video/kisa-qr/kapak.jpg` (1,2. saniyedeki kare: başlık, bilgisayarda QR, telefonda bağlanma ekranı)
- Neden: analitik (22 Aralık 2026; kisa-sunucusuz'un ilk günü): izlenmelerin %17'si ilk saniyeleri geçti (Screen'de %25–35),
  kalanlar videoyu ortalama iki kez döndürdü (ortalama izleme %198): açılış zayıf, içerik değil. Trafiğin %62'si YouTube
  aramasından ("password app", "best password manager"). Bu yüzden açılış hareketle (ilk saniyede "Yeni cihaz"a dokunulur,
  QR belirir), başlık aranan sözle başlar. Konu, "hesap yok, sunucu yok"un doğurduğu soru: cihazlar birbirini nasıl bulur?
- Söylenen: hesap yok; bilgisayar QR gösterir, telefon okur; iki ekranda aynı kod; eşleşme bizim sunucumuzdan geçmez (aynı
  Wi-Fi'de cihazdan cihaza, mimari 8).
- Kategori: Bilim ve Teknoloji (28); ses ve varsayılan dil İngilizce (`en-US`); Codeyzer Pass oynatma listesine
- Etiketler: Codeyzer Pass, password manager, password manager without account, password manager without server, password app, offline password manager, sync passwords between phone and computer
- Sabit yorum:

```text
Search Codeyzer Pass on Google Play; for your computer (Mac, Windows, Linux) get it at pass.codeyzer.com.
The QR code works only once, and both devices should be on the same Wi-Fi.
```

### en-US

```text
Password manager with no account: how your devices connect #passwordmanager #passwordapp
```

```text
Codeyzer Pass is a password manager with no account and no server of ours. So how do your devices find each other? Your computer shows a QR code, your phone scans it, and both screens show the same security code. You confirm, and they’re paired, device to device.

• No account and no master password: your fingerprint or screen lock opens the vault
• Your phone and computer sync directly on the same Wi-Fi, and through your own cloud when you’re away, end-to-end encrypted
• On your computer, the Chrome extension fills passwords from the app
• No analytics in the app, and the source code is available

Shown on a Mac and an Android phone.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-qr
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows and Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-qr
Source code: https://github.com/turbulence6th/codeyzer-pass
```

### tr

```text
Hesapsız şifre yöneticisi: cihazların nasıl bağlanır? #şifreyöneticisi #passwordmanager
```

```text
Codeyzer Pass hesabı ve bizim bir sunucumuzu olmayan bir parola yöneticisi. Peki cihazların birbirini nasıl bulur? Bilgisayarın bir QR kodu gösterir, telefonun onu okur ve iki ekranda da aynı güvenlik kodu görünür. Onaylarsın, cihazlar doğrudan eşleşir.

• Hesap yok, ana parola yok: kasayı parmak izin ya da ekran kilidin açar
• Telefonun ve bilgisayarın aynı Wi-Fi ağında doğrudan, evden uzaktayken kendi bulutunun üzerinden, uçtan uca şifreli eşitlenir
• Bilgisayarında Chrome eklentisi parolaları uygulamadan doldurur
• Uygulamada analitik yok, kaynak kodu açık

Videoda bir Mac ve bir Android telefon var.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-qr
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows ve Linux: https://pass.codeyzer.com/tr/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-qr
Kaynak kodu: https://github.com/turbulence6th/codeyzer-pass
```

### de

```text
Passwort-Manager ohne Konto: So verbinden sich deine Geräte #passwortmanager #passwordmanager
```

```text
Codeyzer Pass ist ein Passwort-Manager ohne Konto und ohne Server von uns. Wie finden sich deine Geräte also? Dein Computer zeigt einen QR-Code, dein Handy scannt ihn, und beide Bildschirme zeigen denselben Sicherheitscode. Du bestätigst, und sie sind direkt gekoppelt.

• Kein Konto und kein Master-Passwort: Dein Fingerabdruck oder deine Bildschirmsperre öffnet den Tresor
• Dein Handy und dein Computer synchronisieren sich direkt im selben WLAN und unterwegs über deine eigene Cloud, Ende-zu-Ende-verschlüsselt
• Auf dem Computer füllt die Chrome-Erweiterung Passwörter aus der App aus
• Keine Analysen in der App, der Quellcode ist einsehbar
• Die App gibt es auf Englisch und Türkisch

Gezeigt auf einem Mac und einem Android-Handy.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-qr
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows und Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-qr
Quellcode: https://github.com/turbulence6th/codeyzer-pass
```

### es (es-419 ve es-US aynı)

```text
Gestor de contraseñas sin cuenta: así se conectan tus equipos #gestordecontraseñas #passwordmanager
```

```text
Codeyzer Pass es un gestor de contraseñas sin cuenta y sin un servidor nuestro. Entonces, ¿cómo se encuentran tus dispositivos? Tu computadora muestra un código QR, tu teléfono lo escanea y ambas pantallas muestran el mismo código de seguridad. Lo confirmas y quedan vinculados directamente.

• Sin cuenta y sin contraseña maestra: tu huella o el bloqueo de pantalla abre la bóveda
• Tu teléfono y tu computadora se sincronizan directamente en la misma Wi-Fi y, fuera de casa, a través de tu propia nube, con cifrado de extremo a extremo
• En la computadora, la extensión de Chrome rellena las contraseñas desde la app
• Sin analíticas en la app, y el código fuente es visible
• La app está en inglés y turco

Se muestra en un Mac y un teléfono Android.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-qr
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows y Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-qr
Código fuente: https://github.com/turbulence6th/codeyzer-pass
```

### zh-TW (zh-HK aynı)

```text
不需帳號的密碼管理器：你的裝置如何連線 #密碼管理器 #passwordmanager
```

```text
Codeyzer Pass 是不需要帳號、也沒有我們伺服器的密碼管理器。那你的裝置怎麼找到彼此？電腦顯示 QR 碼，手機掃描它，兩個螢幕會出現相同的安全碼。你確認後，兩台裝置就直接配對。

• 不需要帳號，也沒有主密碼：用指紋或螢幕鎖打開保險庫
• 手機和電腦在同一個 Wi-Fi 直接同步，外出時經由你自己的雲端，端對端加密
• 在電腦上，Chrome 擴充功能會從 App 填入密碼
• App 內沒有分析追蹤，原始碼公開可查
• App 提供英文和土耳其文介面

影片中使用 Mac 和 Android 手機。

Android（Google Play）: https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-qr
HarmonyOS / 華為: https://appgallery.huawei.com/app/C120092289
Mac、Windows、Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-qr
原始碼: https://github.com/turbulence6th/codeyzer-pass
```

### ko

```text
계정 없는 비밀번호 관리자: 기기는 어떻게 연결될까 #비밀번호관리자 #passwordmanager
```

```text
Codeyzer Pass는 계정도, 저희 서버도 없는 비밀번호 관리자입니다. 그럼 기기들은 서로를 어떻게 찾을까요? 컴퓨터가 QR 코드를 보여 주고, 휴대폰이 그것을 스캔하면 두 화면에 같은 보안 코드가 나타납니다. 확인하면 두 기기가 직접 연결됩니다.

• 계정도 마스터 비밀번호도 없습니다. 지문이나 화면 잠금으로 보관함을 엽니다
• 휴대폰과 컴퓨터가 같은 Wi-Fi에서는 직접, 밖에서는 내 클라우드를 통해 동기화됩니다. 종단 간 암호화
• 컴퓨터에서는 Chrome 확장 프로그램이 앱의 비밀번호를 채웁니다
• 앱에 분석 도구가 없고 소스 코드가 공개되어 있습니다
• 앱은 영어와 터키어를 지원합니다

영상은 Mac과 Android 휴대폰에서 촬영했습니다.

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-qr
HarmonyOS / 화웨이: https://appgallery.huawei.com/app/C120092289
Mac, Windows, Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-qr
소스 코드: https://github.com/turbulence6th/codeyzer-pass
```

### hi

```text
बिना अकाउंट वाला पासवर्ड मैनेजर: आपके डिवाइस कैसे जुड़ते हैं #passwordmanager #पासवर्डमैनेजर
```

```text
Codeyzer Pass बिना अकाउंट और बिना हमारे किसी सर्वर वाला पासवर्ड मैनेजर है। तो आपके डिवाइस एक-दूसरे को कैसे ढूंढते हैं? आपका कंप्यूटर एक QR कोड दिखाता है, आपका फ़ोन उसे स्कैन करता है, और दोनों स्क्रीन पर एक ही सुरक्षा कोड दिखता है। आप पुष्टि करते हैं, और डिवाइस सीधे जुड़ जाते हैं।

• कोई अकाउंट नहीं, कोई मास्टर पासवर्ड नहीं: आपका फ़िंगरप्रिंट या स्क्रीन लॉक वॉल्ट खोलता है
• आपका फ़ोन और कंप्यूटर एक ही Wi-Fi पर सीधे, और बाहर होने पर आपके अपने क्लाउड से सिंक होते हैं, एंड-टू-एंड एन्क्रिप्टेड
• कंप्यूटर पर Chrome एक्सटेंशन ऐप से पासवर्ड भरता है
• ऐप में कोई एनालिटिक्स नहीं, और सोर्स कोड देखा जा सकता है
• ऐप अंग्रेज़ी और तुर्की भाषा में है

वीडियो में एक Mac और एक Android फ़ोन दिखाए गए हैं।

Android (Google Play): https://play.google.com/store/apps/details?id=com.codeyzer.pass&referrer=utm_source%3Dyoutube%26utm_medium%3Dvideo%26utm_campaign%3Dkisa-qr
HarmonyOS / Huawei: https://appgallery.huawei.com/app/C120092289
Mac, Windows और Linux: https://pass.codeyzer.com/en/?utm_source=youtube&utm_medium=video&utm_campaign=kisa-qr
सोर्स कोड: https://github.com/turbulence6th/codeyzer-pass
```
