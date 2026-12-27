import type { SiteContent } from './types';

export const tr: SiteContent = {
  chrome: {
    nav: {
      label: 'Sayfalar',
      download: 'İndir',
      skip: 'İçeriğe geç',
      language: 'Dil',
    },
    pages: {
      home: 'Ana sayfa',
      features: 'Özellikler',
      faq: 'SSS',
      whyPasswordManager: 'Neden parola yöneticisi',
      noMasterPassword: 'Ana parolasız kasa',
      sync: 'Telefon ve bilgisayar eşitleme',
      twoFactor: 'Doğrulama kodlarını yedekleme',
      backup: 'Şifreli yedek',
      security: 'Güvenlik',
      privacy: 'Gizlilik',
      support: 'Destek',
    },
    breadcrumb: 'Sayfa yolu',
    footer: {
      tagline: 'Parolaların sadece senin cihazlarında.',
      label: 'Site haritası',
      product: 'Ürün',
      guides: 'Rehberler',
      trust: 'Güven ve destek',
    },
    consent: {
      title: 'Bu sitede çerezler',
      text: 'Ziyaretleri ölçmek için Google Analytics çerezlerini kullanmak istiyoruz. Bu yalnızca bu siteyi kapsar: Codeyzer Pass uygulamaları analitik içermez. Reddedersen ölçüm kodu hiç yüklenmez.',
      privacyLink: 'Gizlilik politikası',
      accept: 'Kabul et',
      decline: 'Reddet',
      footerLink: 'Çerez tercihleri',
    },
  },

  home: {
    meta: {
      title: 'Hesapsız ve sunucusuz şifre yöneticisi · Codeyzer Pass',
      description:
        'Hesapsız ve sunucusuz şifre yöneticisi: ana parola yok, kasayı parmak izin ya da yüzün açar. Telefonun ve bilgisayarın eşitlenir, doğrulama kodların da içinde.',
      ogImageAlt: 'Mac’te ve iPhone’da aynı Codeyzer Pass kasası',
    },
    hero: {
      eyebrow: 'iPhone, Android, Mac, Windows, Linux ve Chrome',
      title: 'Ana parolası ve hesabı olmayan **parola yöneticisi.**',
      lead: 'Erken erişim boyunca ücretsiz; e-postanı bile sormaz. Kilidini parmak izin, yüzün ya da cihazının parolası açar. Telefonun ve bilgisayarın aynı Wi-Fi’da doğrudan, uzaktayken kendi iCloud’un ya da Google Drive’ın üzerinden eşitlenir. **Sunucumuz yok, parolaların bize hiç gelmez.**',
      cta: 'İndir',
      macAlt: 'Mac uygulamasında kasa: kayıt listesi ve GitHub kaydının ayrıntısı, iPhone ile eşitlenmiş',
      iphoneAlt: 'iPhone uygulamasında kasa listesi, MacBook Air ile eşitlenmiş',
    },
    why: {
      title: 'Neden bu parola yöneticisi?',
      lead: 'Parola yöneticisi parolalarını bir yerde toplar; karşılığında her siteye farklı, güçlü bir parola kullanırsın. Codeyzer Pass’te o yer bir sunucu değil, senin cihazların.',
      items: [
        {
          icon: 'yuz',
          title: 'Ana parola yok, hesap yok',
          body: 'Kasayı parmak izin, yüzün, Windows Hello ya da cihazının parolası açar. Hatırlanacak ya da unutulacak bir ana parola yok; bedeli de açık: cihazının kilidi kasanın anahtarı olur.',
          link: { page: 'noMasterPassword', text: 'Ana parola olmadan kasayı ne korur' },
        },
        {
          icon: 'cihazlar',
          title: 'Telefonun ve bilgisayarın, markası ne olursa olsun',
          body: 'Android telefonla Mac, iPhone’la Windows ya da Linux: hepsinde aynı uygulama, aynı kasa. Cihazların aynı Wi-Fi’da doğrudan, uzaktayken kendi iCloud’un ya da Google Drive’ın üzerinden uçtan uca şifreli eşitlenir; bizim sunucumuz yok.',
          link: { page: 'sync', text: 'Telefonla bilgisayar nasıl eşitlenir' },
        },
        {
          icon: 'saat',
          title: 'Doğrulama kodların da içinde',
          body: 'Google Authenticator’daki hesaplarını tek seferde aktar. Kodlar parolalarının yanında durur, bütün cihazlarına eşitlenir ve şifreli yedeğe girer; telefonunu değiştirdiğinde kaybolmaz.',
          link: { page: 'twoFactor', text: 'Google Authenticator kodlarını yedekle ve taşı' },
        },
      ],
    },
    safety: {
      title: 'Bu parola kasası ne kadar güvenli?',
      body: 'Parolaların bize hiç gelmediği için bizden çalınamaz. Kayıtlar diske her zaman şifreli yazılır; yeni bir cihaz kasana yalnızca QR koduyla ve senin onayınla katılır. Neye karşı nasıl koruduğunu güvenlik sayfasında tek tek yazdık.',
      points: ['Hesap yok', 'Analitik yok', 'Reklam yok', 'Sunucu yok'],
      securityLink: 'Neye karşı nasıl korur: güvenlik sayfası',
      privacyLink: 'Uygulamanın bağlandığı adresler: gizlilik politikası',
    },
    start: {
      title: 'Hesap açmadan, üç adımda',
      lead: 'Kurulumda e-posta vermezsin, bir sunucuya kaydolmazsın. Cihazların birbirini QR koduyla tanır.',
      steps: [
        {
          title: 'İlk cihazında kasanı oluştur',
          body: 'Anahtarlar cihazında üretilir ve işletim sisteminin güvenli deposunda, cihazının kilidinin arkasında durur.',
        },
        {
          title: 'Diğer cihazını QR koduyla bağla',
          body: 'Kasası açık cihazda **Cihazlar › Yeni cihaz ekle**’ye dokun ve kodu diğer cihazla okut; yeni cihaz bilgisayarsa kodu bilgisayar gösterir, telefonun okur (bilgisayar kamera kullanmaz). İki ekranda aynı altı haneli kodu gördüğünde onayla.',
        },
        {
          title: 'Kendiliğinden eşitlenir',
          body: 'Bundan sonra yaptığın her değişiklik, cihazların aynı Wi-Fi’da buluştuğu anda diğerlerine geçer; internet bile gerekmez. Evden uzaktayken iCloud’daki ya da Google Drive’daki gizli kutundan gider.',
        },
      ],
      pairingCaption: 'İki ekranda aynı kod: onayladığın cihaz kasaya girer, araya kimse giremez.',
      pairingMacAlt: 'Mac’te eşleştirme onayı: iPhone bağlanmak istiyor, güvenlik kodu 304 846',
      pairingIphoneAlt: 'iPhone’da aynı güvenlik kodu, 304 846, Mac’in onayı bekleniyor',
    },
    platforms: {
      title: 'Hangi cihazlarda çalışır?',
      lead: 'Telefona ve tablete kendi mağazasından, bilgisayara indirdiğin kurulum dosyasıyla kurulur.',
      groups: [
        {
          title: 'Telefon ve tablet',
          items: [
            { icon: 'telefon', name: 'iPhone ve iPad', detail: 'iOS ve iPadOS 17 ve sonrası', links: [{ label: 'App Store', href: '{appStore}' }] },
            {
              icon: 'telefon',
              name: 'Android',
              detail: 'Android 8 ve sonrası',
              links: [
                { label: 'Google Play', href: '{googlePlay}' },
                { label: 'AppGallery', href: '{appGallery}' },
              ],
            },
          ],
        },
        {
          title: 'Bilgisayar',
          items: [
            {
              icon: 'dizustu',
              name: 'Mac',
              detail: 'macOS 13 ve sonrası, Apple silikon işlemcili Mac’ler',
              links: [{ label: '.dmg', href: '{desktopMac}', ariaLabel: 'Mac için .dmg dosyasını indir' }],
              badge: 'Apple notarize’lı',
            },
            {
              icon: 'dizustu',
              name: 'Windows',
              detail: 'Windows 10 ve 11 (x64)',
              links: [{ label: '.exe', href: '{desktopWindows}', ariaLabel: 'Windows için .exe dosyasını indir' }],
              badge: 'Dijital imzalı',
            },
            {
              icon: 'dizustu',
              name: 'Linux',
              detail: 'Ubuntu 24.04, Debian 12, Fedora 40 ve sonraki sürümler (x64)',
              links: [
                { label: '.deb', href: '{desktopLinuxDeb}', ariaLabel: 'Linux için .deb dosyasını indir' },
                { label: '.rpm', href: '{desktopLinuxRpm}', ariaLabel: 'Linux için .rpm dosyasını indir' },
              ],
            },
          ],
        },
        {
          title: 'Tarayıcı eklentisi',
          items: [
            {
              icon: 'tarayici',
              name: 'Chrome eklentisi',
              detail: 'Mac’te ve Windows’ta Chrome, Edge, Brave ve Opera, Linux’ta Chrome, Edge, Brave ve Chromium. Önce bilgisayar uygulamasını kur; eklenti tarayıcıda ondan doldurur',
              links: [{ label: 'Chrome Web Store', href: '{chromeWebStore}' }],
            },
          ],
        },
      ],
      link: { page: 'features', text: 'Hangi cihazda ne var: bütün özellikler' },
    },
    faq: {
      title: 'Sık sorulanlar',
      ids: ['trust', 'price', 'iphone-windows', 'lose-all', 'shutdown'],
      link: { page: 'faq', text: 'Bütün sorular' },
    },
  },

  features: {
    meta: {
      title: 'Şifre yöneticisinin özellikleri, cihaz cihaz · Codeyzer Pass',
      description:
        'Parola yöneticisinin özellikleri, cihaz cihaz: otomatik doldurma, doğrulama kodları, geçiş anahtarları, şifreli yedek ve eşitleme. Hangi cihazda ne var, ne henüz yok.',
    },
    h1: 'Parola yöneticisinin özellikleri, cihaz cihaz',
    lead: 'Codeyzer Pass’in bugün neyi, hangi cihazda yaptığı; henüz olmayanı da yazdık.',
    groups: [
      {
        id: 'vault',
        icon: 'kilit',
        title: 'Kasa ve eşitleme',
        lead: 'Kasan her cihazda o cihazın kendi anahtarıyla şifreli durur; cihazların birbirine bizim bir sunucumuz olmadan eşitlenir.',
        items: [
          {
            icon: 'anahtar',
            title: 'Ana parola yok',
            body: 'Her cihaz kendi anahtarlarını üretir ve işletim sisteminin güvenli deposunda saklar. Kasayı cihazın kendi doğrulaması açar; biyometri şart değil, cihaz parolası da yeter.',
          },
          {
            icon: 'wifi',
            title: 'Aynı Wi-Fi’da doğrudan',
            body: 'Cihazlar birbirini yerel ağda bulur ve doğrudan eşitlenir; internet gerekmez. Codeyzer Pass ağdaki ilanına cihazın adını, kimliğini ya da anahtarını koymaz.',
          },
          {
            icon: 'ag',
            title: 'Evden uzakta: iCloud ya da Google Drive',
            body: 'Değişiklikler alıcı cihaza mühürlü mektuplar olarak kendi iCloud’undaki ya da Google Drive’ındaki gizli bir kutudan geçer ve alıcı cihaz onu işleyince silinir. Google Drive isteğe bağlıdır; uygulama Drive’ında yalnızca kendi gizli klasörünü görür.',
          },
          {
            icon: 'saat',
            title: 'Kasa kilitliyken de',
            body: 'Kilitli cihaz mektupları açmadan alır, kasa açılınca işler. Android’de uygulama kapalıyken de arka planda alır; iPhone’da otomatik doldurma listesi açılınca bekleyenleri çeker.',
          },
          {
            icon: 'birlestir',
            title: 'Çakışmalar',
            body: 'Aynı kayıt iki cihazda değişirse son değişiklik kazanır; öbür değişiklik onu yapan cihazda saklanır, karşılaştırıp geri yükleyebilirsin. Silinen bir kayıt eski bir kopyadan geri gelmez.',
          },
          {
            icon: 'cihazlar',
            title: 'Cihaz ekleme ve çıkarma',
            body: 'Yeni cihaz QR koduyla ve iki ekranda aynı güvenlik koduyla katılır; listeye giren her cihaz bütün cihazlarında bildirilir. Kaybolan cihazı listeden çıkarırsın: ona yeni parola gitmez.',
          },
        ],
        link: { page: 'sync', text: 'Telefonla bilgisayar arasında eşitleme' },
      },
      {
        id: 'autofill',
        icon: 'kalkan',
        title: 'Otomatik doldurma',
        lead: 'Hesaplar kaydın sitesine göre önerilir: adresi farklı sahte bir sayfada hesabın önerilmez. Parola yalnızca seçtiğin hesap için verilir.',
        items: [
          {
            icon: 'goz',
            title: 'Sahte sitede önermez',
            body: 'Hesabını kaydın sitesiyle eşleştirir; aramadan başka bir sitenin hesabını seçersen doldurmadan önce sorar. Güvenli (https) adresle kaydedilmiş bir hesabı şifrelenmemiş (http) bir sayfada doldurmadan önce de sorar: Chrome eklentisinde ve Android 9 ve sonrasında.',
          },
          {
            icon: 'tarayici',
            title: 'Parola listelerde durmaz',
            body: 'Sistemin öneri listesine site ve kullanıcı adı yazılır, parola yazılmaz. Eklentinin listesi, sayfa onu gizleyip seni farkında olmadan tıklatmaya çalışırsa tıklamayı kabul etmez.',
          },
          {
            icon: 'uret',
            title: 'Kaydetmeyi önerir',
            body: 'Chrome eklentisi ve Android, yeni girdiğin parolayı kasaya kaydetmeyi önerir; eklentide güncellenen parolayı 5 dakika içinde geri alabilirsin.',
          },
        ],
        table: {
          head: ['Nerede', 'Nasıl'],
          rows: [
            ['iPhone ve iPad', 'Sistemin otomatik doldurma sağlayıcısı: Safari’de ve uygulamalarda parola ve geçiş anahtarı; iOS 18 ve sonrasında doğrulama kodu.'],
            ['Android', 'Sistemin otomatik doldurma hizmeti: uygulamalarda ve tarayıcılarda parola; girdiğin yeni parolayı kaydetmeyi önerir. Doğrulama kodu alanını henüz doldurmaz.'],
            ['Mac', 'Otomatik doldurma uzantısı: Safari’de ve uygulamalarda parola; macOS 15 ve sonrasında doğrulama kodu.'],
            ['Chrome eklentisi (Mac, Windows, Linux)', 'Giriş alanının altında sitenin hesapları, kod alanında doğrulama kodu; girişten sonra yeni parolayı kaydetmeyi ya da değişeni güncellemeyi önerir. Chrome, Edge, Brave ve Opera’da çalışır.'],
            ['Windows', 'Tarayıcıda Chrome eklentisiyle; diğer uygulamalarda otomatik doldurma yok, parola uygulamadan kopyalanır.'],
            ['Linux', 'Tarayıcıda Chrome eklentisiyle (Chrome, Edge, Brave ve Chromium’un dağıtım paketlerinde; Snap ve Flatpak sürümlerinde değil); diğer uygulamalarda otomatik doldurma yok, parola uygulamadan kopyalanır.'],
          ],
        },
      },
      {
        id: 'codes',
        icon: 'saat',
        title: 'Doğrulama kodları',
        lead: 'İki adımlı doğrulama kodu hesabın kaydında durur: kayıtla birlikte eşitlenir ve şifreli yedeğe girer. Yalnızca kodu olan kayıt da olur.',
        items: [
          {
            icon: 'qr',
            title: 'Google Authenticator’dan aktarma',
            body: 'Google Authenticator’ın aktarma QR’larını telefonunda kamerayla ya da ekran görüntüsünden okursun; her hesabın hangi kayda gideceğini sen seçersin. Kodlar eşitlemeyle bilgisayarına da gelir.',
          },
          {
            icon: 'arti',
            title: 'Yeni kod eklemek',
            body: 'Sitenin QR kodunu okut ya da kurulum anahtarını veya `otpauth://` bağlantısını yapıştır. Mac’te ve iPhone’da sistem ayarında Codeyzer Pass’i seçersen sitenin kurulum QR’ı doğrudan uygulamada açılır.',
          },
          {
            icon: 'pano',
            title: 'Kodlar ekranı',
            body: 'Bütün kodlar canlı görünür; dokununca kopyalanır ve kopyalanan parola gibi, seçtiğin sürenin sonunda panodan silinir.',
          },
          {
            icon: 'kalkan',
            title: 'Anahtar yerinde kalır',
            body: 'Kodun anahtarı eklentiye ve sayfaya gitmez: eklenti yalnızca o anki kodu alır. Zaman tabanlı kodlar (TOTP) desteklenir; sayaç tabanlı kodlar (HOTP) desteklenmez.',
          },
        ],
        link: { page: 'twoFactor', text: 'Doğrulama kodlarını yedeklemek ve taşımak' },
      },
      {
        id: 'passkeys',
        icon: 'anahtar',
        title: 'Geçiş anahtarları',
        lead: 'Geçiş anahtarı (passkey) oltalamaya karşı paroladan güçlüdür. Codeyzer Pass onları bugün iPhone’da ve iPad’de oluşturur ve kullanır.',
        items: [
          {
            icon: 'kalkan',
            title: 'Özel anahtar yerinde kalır',
            body: 'Geçiş anahtarının özel anahtarı kaydın gizli kısmında durur; eklentiye, sayfaya ve listelere gitmez.',
          },
        ],
        table: {
          head: ['Nerede', 'Durum'],
          rows: [
            ['iPhone ve iPad', 'Geçiş anahtarı sağlayıcısı: Safari’de ve uygulamalarda geçiş anahtarı oluşturur, onunla giriş yapar. Anahtar kayıtla diğer cihazlarına eşitlenir ve şifreli yedeğe girer.'],
            ['Mac, Windows ve Android', 'Sistemin sağlayıcısı olarak henüz yok; anahtar kayıtta görünür.'],
            ['Chrome eklentisi', 'Sağlayıcı değil. Bilgisayardaki Chrome’da, başka bir cihazdaki geçiş anahtarını kullanma seçeneğiyle QR okutup iPhone’undaki anahtarla giriş yapabilirsin.'],
          ],
        },
      },
      {
        id: 'backup',
        icon: 'yedek',
        title: 'Şifreli yedek',
        lead: 'Kasa yalnızca cihazlarında durduğu için yedek senin elinde: bütün cihazların kaybolursa kasayı yedek geri getirir.',
        items: [
          {
            icon: 'yedek',
            title: 'Tek dosya, senin parolanla',
            body: 'Ayarlar › Yedekleme ve aktarma › **Şifreli yedek oluştur**, kasanın tamamını (parolalar, doğrulama kodları, geçiş anahtarları) seçtiğin parolayla şifrelenmiş tek bir dosyaya yazar; yerini sen seçersin.',
          },
          {
            icon: 'onay',
            title: 'Geri yükleme',
            body: 'Yeni cihazın ilk ekranında **Yedekten geri yükle**; kasa açıkken de Ayarlar › Yedekleme ve aktarma’dan, önce neyin değişeceğini görerek.',
          },
          {
            icon: 'tarayici',
            title: 'Uygulama olmadan açmak',
            body: 'Uygulama, MIT lisanslı yedek açıcıyı yedeğin yanına kaydeder: açıcı yedeği tarayıcında, ağa bağlanmadan açar ve kayıtlarını ekranda gösterir.',
          },
          {
            icon: 'kilit',
            title: 'Şifresiz dışa aktarma yok',
            body: 'Kasanın tamamını şifresiz bir dosyaya (CSV gibi) çıkaran bir yol yok; kayıtların kasadan yalnızca şifreli yedek olarak çıkar.',
          },
        ],
        link: { page: 'backup', text: 'Şifreli yedek ve yedek açıcı' },
      },
      {
        id: 'privacy',
        icon: 'goz',
        title: 'Gizlilik',
        lead: 'Uygulama hesap istemez; analitik, reklam ya da çökme raporu kodu taşımaz. Sen geri bildirim göndermedikçe bize bağlanmaz.',
        items: [
          {
            icon: 'sunucu',
            title: 'Bağlandığı her adres yazılı',
            body: 'Uygulamanın bağlandığı her adres, ne zaman ve neden bağlandığıyla gizlilik politikasında yazılı; bir ağ izleme aracıyla kendin de görebilirsin.',
          },
          {
            icon: 'pano',
            title: 'Pano temizliği',
            body: 'Pano temizliği açıkken kopyaladığın parola, seçtiğin sürenin sonunda ve kasa kilitlenince panodan silinir. Apple cihazlarında diğer cihazlara geçmez, Windows’ta pano geçmişine ve bulut panosuna gitmez; Linux’ta masaüstünün pano geçmişi saklayabilir.',
          },
          {
            icon: 'goz',
            title: 'Ekran koruması',
            body: 'Android’de ekran görüntüsü ve ekran kaydı varsayılan olarak uygulamayı boş görür; iPhone’da uygulama değiştiricide kasa görünmez.',
          },
          {
            icon: 'ag',
            title: 'Site simgeleri',
            body: 'Simgeler bir simge servisinden değil, doğrudan sitenin kendisinden (sayfasının gösterdiği simge dosyasından) alınır. Ayarlar › Genel › “Site simgelerini göster”i kapatırsan o cihazdan hiçbir siteye istek gitmez.',
          },
        ],
        link: { page: 'privacy', text: 'Gizlilik politikası' },
      },
      {
        id: 'everyday',
        icon: 'uret',
        title: 'Her gün',
        lead: 'Güçlü bir parola üretmek, kasayı kendiliğinden kilitlemek ve bilgisayarda hep elinin altında tutmak için.',
        items: [
          {
            icon: 'uret',
            title: 'Parola üretici',
            body: 'Uzun, rastgele ve güçlü parolalar; güç göstergesiyle.',
          },
          {
            icon: 'saat',
            title: 'Otomatik kilit',
            body: 'Kasa, seçtiğin süre boyunca işlem yapılmayınca ya da istersen uygulamadan çıkar çıkmaz kilitlenir; Mac’te ve Windows’ta ekran kilitlenince ya da bilgisayar uykuya geçince de.',
          },
          {
            icon: 'dizustu',
            title: 'Bilgisayarda arka planda',
            body: 'Masaüstü uygulaması menü çubuğunda, bildirim alanında ya da sistem tepsisinde çalışır; pencereyi kapatmak kasayı kilitlemez.',
          },
          {
            icon: 'ag',
            title: 'Türkçe ve İngilizce',
            body: 'Arayüz Türkçe ve İngilizce; dili Ayarlar › Genel › Dil’den seçersin.',
          },
        ],
        link: { page: 'whyPasswordManager', text: 'Güçlü parola nasıl olur, neden parola yöneticisi' },
        figure: {
          kind: 'phones',
          images: [
            { image: 'iphone-kilit', alt: 'iPhone’da kilitli kasa: Face ID ile aç' },
            { image: 'iphone-kayit', alt: 'iPhone’da GitHub kaydının ayrıntısı: kullanıcı adı, parola gücü ve bağlı uygulamalar' },
            { image: 'iphone-uretici', alt: 'iPhone’da parola üretici: 20 karakterlik çok güçlü bir parola' },
          ],
          caption: 'iPhone’da kilitli kasa, bir kaydın ayrıntısı ve parola üretici.',
        },
      },
    ],
  },

  faq: {
    meta: {
      title: 'Şifre yöneticisi hakkında sık sorulanlar · Codeyzer Pass',
      description:
        'Parola yöneticisi hakkında sık sorulanlar: parolalarım çalınabilir mi, sunucu yoksa eşitleme nasıl olur, bütün cihazlarımı kaybedersem ne olur?',
    },
    h1: 'Parola yöneticisi hakkında sık sorulanlar',
    lead: 'Aradığın cevap burada yoksa [bize yaz]({supportPath}); Türkçe ya da İngilizce yazabilirsin.',
    groups: [
      {
        id: 'general',
        title: 'Genel',
        items: [
          {
            id: 'download',
            q: 'Nereden indiririm?',
            a: 'iPhone ve iPad için [App Store]({appStore}); Android için [Google Play]({googlePlay}), Huawei cihazlarda [AppGallery]({appGallery}); Mac, Windows ve Linux için [GitHub’daki sürüm sayfası]({desktopReleases}). Chrome eklentisi [Chrome Web Store]({chromeWebStore})’da: önce bilgisayar uygulamasını kur; eklenti tarayıcıda ondan doldurur.',
          },
          {
            id: 'names',
            q: 'Şifre yöneticisi ile parola yöneticisi aynı şey mi?',
            a: 'Evet, aynı türden uygulamanın iki adı. Günlük dilde çoğu kişi “şifre yöneticisi” der; biz kaydettiğin giriş bilgisine “parola”, onu korumak için yapılan işe “şifreleme” diyoruz. Codeyzer Pass bir parola yöneticisi: parolalarını, doğrulama kodlarını ve geçiş anahtarlarını şifreli bir kasada tutar, sitelerde ve uygulamalarda doldurur.',
          },
          {
            id: 'devices',
            q: 'Hangi cihazlarda çalışır?',
            a: 'iPhone ve iPad (iOS ve iPadOS 17 ve sonrası), Android (8 ve sonrası), Mac (macOS 13 ve sonrası, Apple silikon işlemcili), Windows 10 ve 11 (x64) ve Linux (Ubuntu 24.04, Debian 12, Fedora 40 ve sonraki sürümler; x64, .deb ve .rpm). Chrome eklentisi Mac’te ve Windows’ta Chrome, Edge, Brave ve Opera’da, Linux’ta Chrome, Edge, Brave ve Chromium’un dağıtım paketlerinde (Snap ve Flatpak sürümlerinde değil) çalışır. Hangi cihazda ne olduğu [özellikler sayfasında]({featuresPath}).',
          },
          {
            id: 'account',
            q: 'Hesap açmam gerekiyor mu?',
            a: 'Hayır. Codeyzer Pass hesap ya da e-posta istemez. Kasan ilk cihazında oluşur, diğer cihazların ona QR koduyla katılır. Google Drive ile eşitlemeyi açarsan yalnızca kendi Google hesabınla izin verirsin; bizde bir hesabın olmaz.',
          },
          {
            id: 'price',
            q: 'Ücretli mi?',
            a: 'Şu an erken erişimdeyiz ve bütün özellikler ücretsiz. Tam sürüm çıktığında bazı özellikler ücretli olacak; erken erişimde kasasını kuranlar için hepsi ücretsiz kalır. Kayıtlarına erişim ve şifreli yedek hiçbir sürümde ücretli olmaz: kendi parolalarından kilitlenmezsin.',
          },
        ],
      },
      {
        id: 'security',
        title: 'Güvenlik',
        items: [
          {
            id: 'steal',
            q: 'Parolalarım çalınabilir mi?',
            a: 'Bizden çalınamaz, çünkü bizde değiller: sunucumuz yok, kasan yalnızca kendi cihazlarında şifreli durur ve cihazlarının kilidiyle açılır. Ama hiçbir yazılım her şeye karşı korumaz: cihazını kilidi açıkken ya da parolasıyla birlikte ele geçiren biri kasayı da açabilir. Neye karşı koruduğumuzu ve neye karşı korumadığımızı [güvenlik sayfasında]({securityPath}) tek tek yazdık.',
          },
          {
            id: 'trust',
            q: 'Neden size güveneyim?',
            a: 'Parolaların bize hiç gelmez; onları korumak için bizim iyi niyetimize değil, cihazlarının kilidine ve şifrelemeye güvenirsin. Uygulamanın kendisini de sınayabilmen için [kaynak kodunu]({sourceCode}) açtık ve bağlandığı her adresi [gizlilik politikasında]({privacyPath}) yazdık.',
          },
          {
            id: 'master',
            q: 'Ana parola yoksa kasayı ne koruyor?',
            a: 'Her cihaz kendi anahtarlarını üretir ve işletim sisteminin güvenli deposunda saklar; kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar. Unutulacak, sızdırılacak tek bir ana parola yok. Bedeli: cihazının kilidi kasanın anahtarı olur; cihaz parolanı güçlü tut ve kimseyle paylaşma. Ayrıntısı: [ana parolasız parola yöneticisi]({noMasterPasswordPath}).',
          },
          {
            id: 'basket',
            q: 'Bu da bütün yumurtaları bir sepete koymak değil mi?',
            a: 'Parola yöneticisi parolaları bir yerde toplar; karşılığında her siteye [farklı, güçlü bir parola]({whyPasswordManagerPath}) kullanırsın. Codeyzer Pass’te o yer bir sunucu değil, senin cihazların: kasaların toplandığı merkezi bir kopya yok, her cihaz kendi anahtarıyla şifreler. Sepetin kapağı cihazının kilidi; onu güçlü tut ve kasanın şifreli bir yedeğini al.',
          },
          {
            id: 'extension',
            q: 'Chrome eklentisi parolalarımı saklıyor mu? Sahte bir sitede doldurur mu?',
            a: 'Eklenti kasayı tutmaz; bilgisayarındaki uygulamaya bir kerelik onayla bağlanır ve parolayı yalnızca seçtiğin hesap için alır. Hesapları sayfanın adresine göre önerir: adresi farklı sahte bir sitede liste boş kalır; güvenli (https) adresle kaydedilmiş bir hesabı şifrelenmemiş (http) bir sayfada doldurmadan önce sorar. Sayfa listeyi gizleyip seni farkında olmadan tıklatmaya çalışırsa tıklamayı kabul etmez. Parolayı elle kopyalayıp sahte bir sayfaya yapıştırırsan bunu engelleyemez.',
          },
          {
            id: 'two-factor-risk',
            q: 'Doğrulama kodlarını da kasada tutmak riskli mi?',
            a: 'Bir ödünleşme. Kasada tutunca kodlar yedeklenir ve cihazlarının arasında eşitlenir, telefonun kaybolunca kodların da gitmez. Ama kasayı ele geçiren hem parolayı hem kodu alır: iki adımlı doğrulamanın “ayrı cihaz” güvencesi zayıflar. En önemli hesaplarında (e-posta gibi) kodu ayrı tutmayı seçebilirsin; sitede varsa geçiş anahtarı oltalamaya karşı daha güçlüdür.',
          },
          {
            id: 'quantum',
            q: 'Kuantum bilgisayarlara karşı korunuyor mu?',
            a: 'Evet, güncel cihazlar arasında. Eşitleme mesajları klasik ECDH ile kuantuma dayanıklı ML-KEM-1024’ü birlikte kullanan karma bir mühürle gider: bugün kopyalanan bir mesaj, ileride kuantum bilgisayarlar çıksa da korunur. Gönderen ve cihaz listesindeki her değişiklik de klasik imzanın yanında kuantuma dayanıklı ML-DSA-87 ile imzalanır: bütün cihazların güncelse kuantum bilgisayarı olan biri de onların adına sahte mesaj ya da sahte cihaz sokamaz. Eski bir cihazla yazışma klasik korumayla gider ve o cihaz adına sahte mesaj uydurulabilir; hangi platformda hangi sürümden itibaren olduğu [güvenlik sayfasındaki tabloda]({quantumPath}).',
          },
          {
            id: 'source',
            q: 'Kaynak kodu açık mı?',
            a: 'Evet. [Kaynak kodu]({sourceCode}) FSL-1.1-ALv2 lisansıyla açık: kodu okuyabilir, denetleyebilir ve kendi kullanımın için derleyebilirsin; kopyalayıp rakip bir ürün olarak satmak yasak. Her sürüm yayımlandıktan iki yıl sonra Apache 2.0 lisansına geçer. Kullandığımız algoritmalar zaten herkesin bildiği standartlar; kasayı algoritmanın gizliliği değil, cihazındaki anahtar korur.',
          },
        ],
      },
      {
        id: 'sync',
        title: 'Eşitleme',
        items: [
          {
            id: 'sync-without-server',
            q: 'Sunucu yoksa eşitleme nasıl oluyor?',
            a: 'Cihazların aynı Wi-Fi’dayken birbirini yerel ağda bulur ve doğrudan konuşur; internet gerekmez. Evden uzaktayken değişiklikler alıcı cihaza mühürlü mektuplar olarak kendi iCloud’undaki ya da Google Drive’ındaki gizli bir kutudan geçer. Ayrıntısı: [telefon ve bilgisayar arasında eşitleme]({syncPath}).',
          },
          {
            id: 'away',
            q: 'Evden uzaktayken eşitlenir mi?',
            a: 'Evet. iPhone, iPad ve Mac, iCloud’undaki gizli bir kutu üzerinden eşitlenir. Android’de, Windows’ta ve Linux’ta (istersen Apple cihazlarında da) Google Drive’ındaki gizli uygulama klasörünü açabilirsin; bütün cihazların aynı Google hesabıyla bağlanmalı. Her mesaj cihazında mühürlenir; Apple da Google da biz de içini göremeyiz.',
          },
          {
            id: 'iphone-windows',
            q: 'iPhone’umla Windows bilgisayarım arasında parolalarım eşitlenir mi?',
            a: 'Evet. Aynı Wi-Fi’dayken doğrudan eşitlenirler. Evden uzaktayken de eşitlensinler diye iki cihazda da Ayarlar › Eşitleme › “Google Drive ile her yerden eşitle”yi aynı Google hesabıyla aç. Android telefonla Mac için de aynısı geçerli.',
          },
          {
            id: 'cloud',
            q: 'Bulutta parolam var mı? Apple ya da Google görebilir mi?',
            a: 'Kasan bulutta durmaz. Evden uzaktayken yalnızca değişiklikler, alıcı cihaza mühürlü mektuplar olarak iCloud’undaki ya da Google Drive’ındaki gizli bir kutudan geçer ve alıcı cihaz işledikçe silinir. Apple ve Google hangi cihazının kutusuna ne zaman, ne boyutta bir mektup bırakıldığını görür (Google hangi cihazından geldiğini de), içini göremez; biz de göremeyiz.',
          },
          {
            id: 'drive',
            q: 'Google Drive’ı bağlarsam uygulama dosyalarımı görür mü?',
            a: 'Hayır. Uygulama yalnızca Drive’ındaki kendi gizli klasörüne erişebilir; diğer dosyaların ona görünmez. Klasörde yalnızca mühürlü mesajlar durur ve alıcı cihaz işledikçe silinir.',
          },
        ],
      },
      {
        id: 'loss',
        title: 'Kayıp ve yedek',
        items: [
          {
            id: 'lose-device',
            q: 'Telefonum kaybolursa ya da çalınırsa?',
            a: 'Kilitliyse kasası açılmaz: anahtarlar telefonun güvenli deposunda, kilidini işletim sistemi açar. Kasası açık başka bir cihazın varsa kasan orada durur: kaybolan telefonu onun **Cihazlar** listesinden çıkar (ona yeni parola gitmez, iCloud’daki ve Google Drive’daki kutusu silinir), yeni telefonu da ondan bağla. Başka cihazın yoksa yeni telefonda ilk açılışta **Yedekten geri yükle**’yi seçip [şifreli yedeğinden]({backupPath}) kur. İki durumda da kaybolan telefonun gördüğü parolalar onda kalır: önemli hesaplarının parolalarını sitelerinde değiştir.',
          },
          {
            id: 'new-phone',
            q: 'Yeni telefona geçiyorum, ne yapmalıyım?',
            a: 'Eski telefondaki kasayı silmeden önce yenisini bağla. Yeni telefona Codeyzer Pass’i kur ve **Diğer cihazımdan bağlan**’a dokun; iki telefon aynı Wi-Fi ağında olsun. Eski telefonda (ya da kasası açık başka bir cihazında) **Cihazlar › Yeni cihaz ekle**’yi, ardından **Telefon ya da tablet**’i seç ve gösterilen QR kodunu yeni telefonla okut. Kayıtların yeni telefona eşitlenir; sonra eskisini **Cihazlar** listesinden çıkarabilirsin. Eski telefon elinde değilse yeni telefonda ilk açılışta **Yedekten geri yükle**’yi seçip [şifreli yedeğinden]({backupPath}) kur.',
          },
          {
            id: 'uninstall',
            q: 'Uygulamayı silersem ne olur?',
            a: 'Telefonda ya da tablette uygulamayı silmek o cihazdaki kasayı da siler: kayıtların bizde ya da bir hesapta durmaz. Kasan başka bir cihazında duruyorsa orada kalır; Codeyzer Pass’i yeniden kurduğunda **Diğer cihazımdan bağlan** ile ondan bağlanırsın ya da [şifreli yedeğinden]({backupPath}) kurarsın. Kasa yalnız o cihazdaysa ve yedeğin yoksa kayıtlar geri gelmez: silmeden önce şifreli yedek al ya da ikinci bir cihaz ekle.',
          },
          {
            id: 'lose-all',
            q: 'Bütün cihazlarımı birden kaybedersem?',
            a: 'Kasa yalnızca cihazlarında durduğu için şifreli bir yedeğin yoksa kasa da onlarla gider; biz geri getiremeyiz. Ara sıra **Ayarlar › Yedekleme ve aktarma**’dan [şifreli yedek]({backupPath}) alıp bir USB bellekte sakla; yeni cihazında ilk açılışta **Yedekten geri yükle**’yi seçersin.',
          },
          {
            id: 'shutdown',
            q: 'Şirket kapanırsa parolalarıma ne olur?',
            a: 'Parolaların bizde değil, cihazlarında ve şifreli yedeğinde durur. Uygulama çalışmak için bize bağlanmaz; cihazların aynı ağda bizsiz eşitlenir. [Kaynak kodu]({sourceCode}) açık. Şifreli yedeğini uygulama olmadan da açabilirsin: uygulama, MIT lisanslı yedek açıcıyı yedeğin yanına kaydeder; açıcı tarayıcında, ağa bağlanmadan çalışır.',
          },
          {
            id: 'backup-open',
            q: 'Yedeğimi uygulama olmadan açabilir miyim?',
            a: 'Evet. Uygulama, yedek açıcıyı yedeğin yanına kaydeder: yedeği aldıktan sonra **Açıcıyı da kaydet**’e dokun ya da Ayarlar › Yedekleme ve aktarma › **Yedek açıcıyı kaydet**’i seç. Açıcı tarayıcında çalışan tek bir dosyadır: ağa bağlanmaz, yedeği parolasıyla açar ve kayıtlarını yalnızca ekranda gösterir, dışarı bir şey yazmaz.',
          },
          {
            id: 'csv',
            q: 'Parolalarımı CSV dosyası olarak dışa aktarabilir miyim?',
            a: 'Hayır. Kasanın tamamını şifresiz bir dosyaya çıkaran bir yol yok: kayıtların kasadan yalnızca şifreli yedek olarak çıkar. Başka bir parola yöneticisine geçmek istersen kayıtlarını uygulamada ya da yedek açıcıda görüp taşıyabilirsin.',
          },
        ],
      },
      {
        id: 'privacy',
        title: 'Gizlilik',
        items: [
          {
            id: 'data',
            q: 'Verilerimi topluyor musunuz?',
            a: 'Uygulama kendiliğinden bir şey toplamaz: hesap, analitik, reklam ve çökme raporu yoktur; bağlandığı bütün adresler [gizlilik politikasında]({privacyPath}) tek tek yazılı. Bize yalnızca masaüstü uygulamasından kendi isteğinle gönderdiğin geri bildirim gelir. Bu site ise ziyaretleri yalnızca onay verirsen Google Analytics ile ölçer; bu ölçüm uygulamayı nasıl kullandığın hakkında hiçbir şey öğrenmez, ayrıntısı aynı politikanın “Web sitesi” bölümünde.',
          },
        ],
      },
    ],
  },

  whyPasswordManager: {
    meta: {
      title: 'Neden parola yöneticisi kullanmalısın? · Codeyzer Pass',
      description:
        'Neden parola yöneticisi kullanmalısın: her yerde aynı parola neden riskli, güçlü parola nasıl olur, onlarca parolayı ezberlemeden nasıl kullanırsın?',
    },
    tag: 'Rehber',
    h1: 'Neden parola yöneticisi kullanmalısın? Her yerde aynı parola güvenli değil',
    lead: 'En sağlam yol her sitede ayrı, uzun ve rastgele bir parola; ama onlarca böyle parolayı kimse aklında tutamaz. Bu sayfa aynı parolanın neden risk olduğunu, güçlü bir parolanın nasıl olduğunu ve bu işi bir parola yöneticisine nasıl bırakacağını anlatıyor.',
    sections: [
      {
        id: 'reuse',
        title: 'Her yerde aynı parola neden riskli?',
        body: [
          'Siteler zaman zaman sızıntıya uğrar: kullanıcılarının e-posta adresleri ve parolaları başkasının eline geçer. Saldırganlar bu e-posta ve parola çiftlerini otomatik araçlarla başka sitelerde de dener; aynı parolayı kullandığın her hesap bu denemede açılır. Sızıntı senin hatan olmasa bile böyle olur.',
          'Her sitede ayrı bir parola bunu durdurur: sızan parola yalnızca o sitede işe yarar, onu değiştirmen yeter. Parolanın küçük bir çeşitlemesi (sonuna site adını ya da bir rakam eklemek) yetmez; bu araçlar bilinen parolanın çeşitlemelerini de dener.',
        ],
      },
      {
        id: 'strong',
        title: 'Güçlü parola nasıl olur?',
        body: [
          'Parolayı güçlü yapan iki şey var: uzunluk ve rastgelelik. Saldırganlar önce sızıntılardan bilinen parolaları, sözlükteki kelimeleri ve insanların bunları değiştirme alışkanlıklarını dener; parola bunlardan biri değilse denenecek olasılık sayısı uzunlukla hızla büyür.',
        ],
        items: [
          '**Uzunluk:** her yeni karakter olası parola sayısını katlar. Büyük ve küçük harf, rakam ve sembolden seçilen bir parolada tek bir karakter eklemek olasılıkları yaklaşık 90 katına çıkarır.',
          '**Rastgelelik:** insanın seçtiği parola tahmin edilebilir kalıplara uyar: bir ad, bir tarih, başta büyük harf, sonda bir rakam ve ünlem. Rastgele seçilmiş karakterler ya da kelimeler bu kalıplara uymaz.',
          '**Kurallar tek başına güçlü yapmaz:** “büyük harf, rakam ve sembol olsun” kuralına “Parola1!” uyar, ama sözlükteki bir kelimeye en sık eklenenleri eklediği için ilk denenenlerdendir; Codeyzer Pass’in güç göstergesi de onu **Zayıf** sayar.',
          '**Ezberlemen gereken bir parola için** rastgele seçilmiş birkaç kelimeden bir parola cümlesi iyi bir yoldur (“kiremit ayva pusula sabah” gibi); kelimeleri sen değil, bir zar ya da bir üretici seçmeli.',
          '**Düzenli değiştirmek gerekmez:** parola sızdıysa ya da sızdığından şüpheleniyorsan değiştirirsin. Belirli aralıklarla zorla değiştirmek çoğu zaman tahmin edilebilir çeşitlemelere yol açar (Parola1, Parola2).',
        ],
        note: 'Güncel öneriler de böyle: ABD’nin standartlar kurumu NIST’in dijital kimlik yönergesi (SP 800-63B) sitelerin karakter türü kuralı koymamasını ve parolayı belirli aralıklarla değiştirtmemesini, sızdığı anlaşılınca değiştirtmesini ister. İngiltere’nin Ulusal Siber Güvenlik Merkezi (NCSC) de rastgele seçilmiş üç kelimeden oluşan parolaları önerir.',
      },
      {
        id: 'manager',
        title: 'Hepsini aklında tutamazsın: parolayı parola yöneticisi hatırlar',
        body: [
          'Her siteye ayrı, uzun ve rastgele bir parola onlarca parola demek. Bunları ezberlemek mümkün değil; bir kâğıda ya da şifrelenmemiş bir nota yazmak da onları açıkta bırakır. Parola yöneticisi bu işi üstlenir: parolayı senin yerine üretir, şifreli bir kasada saklar ve giriş sayfasında doldurur. Codeyzer Pass’te bu şöyle:',
        ],
        items: [
          'Kayıt formundaki **Üret** düğmesi büyük ve küçük harf, rakam ve sembolden 20 karakterlik rastgele bir parola yazar; telefonda **Üretici** ekranında uzunluğu 8 ile 64 karakter arasında seçersin. Chrome eklentisi de tek tıkla parola üretip kopyalar.',
          'Kasa listesinde zayıf parolalar **Zayıf** etiketiyle görünür; **Zayıf** süzgeci onları bir arada gösterir, değiştirmeye oradan başlarsın.',
          'Aynı parolayı birden çok hesapta kullanıyorsan bu hesaplar **Tekrar eden** etiketiyle görünür, **Tekrar eden** süzgeci onları bir arada gösterir; kaydın ayrıntısı parolanın kaç hesapta kullanıldığını söyler ve o hesaplara götürür. Uygulama bunun için parolaları açmaz: her parolanın, cihazın kendi anahtarıyla hesaplanan bir izini karşılaştırır.',
          'Otomatik doldurma hesabını kaydın sitesine göre önerir ve parolayı senin yerine yazar: iPhone’da, Android’de, Mac’te ve Chrome eklentisiyle tarayıcıda (Windows’ta ve Linux’ta da). Chrome eklentisi ve Android yeni girdiğin parolayı kasaya kaydetmeyi önerir. Hangi cihazda ne olduğu [özellikler sayfasında]({featuresPath}).',
          'Ezberlenecek bir ana parola da yok: kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar. Ayrıntısı: [ana parolasız parola yöneticisi]({noMasterPasswordPath}).',
        ],
        note: 'Eski parolalarını değiştirirken en önemli hesaplarından başla: e-posta, banka, telefonunun hesabı.',
      },
      {
        id: 'two-factor',
        title: 'Bir adım daha: iki adımlı doğrulama',
        body: [
          'İki adımlı doğrulama açık bir hesaba, parola sızsa bile yalnızca parolayla girilemez: giriş, telefonuna gelen ya da bir doğrulama uygulamasının ürettiği kısa süreli bir kodu da ister. Açabildiğin her yerde aç; önce e-postanda, çünkü e-posta diğer hesaplarının parolasını sıfırlamaya yeter.',
          'Codeyzer Pass doğrulama kodlarını da hesabın kaydında tutar: kod kayıtla birlikte cihazlarına eşitlenir ve şifreli yedeğe girer. Google Authenticator’dan aktarmayı ve kodları kasada tutmanın iki yüzünü [doğrulama kodları rehberinde]({twoFactorPath}) anlattık.',
        ],
      },
    ],
    related: { title: 'İlgili sayfalar', pages: ['security', 'backup', 'sync', 'faq'] },
  },

  noMasterPassword: {
    meta: {
      title: 'Ana parolasız şifre yöneticisi · Codeyzer Pass',
      description:
        'Ana parolasız parola yöneticisi: kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar. Anahtarlar nerede durur, bedeli ne?',
    },
    tag: 'Rehber',
    h1: 'Ana parolasız parola yöneticisi: kasayı cihazının kilidi açar',
    lead: 'Codeyzer Pass’te hatırlaman gereken bir ana parola yok. Her cihaz kendi anahtarlarını üretir ve işletim sisteminin güvenli deposunda saklar; kasayı o cihazın kendi doğrulaması açar. Bu sayfa neyin nerede durduğunu ve bunun bedelini anlatıyor.',
    sections: [
      {
        id: 'what-opens',
        title: 'Kasayı ne açar?',
        body: [
          'Kilidi işletim sistemi açar: Codeyzer Pass biyometrik verini hiç görmez, yalnızca doğrulamanın sonucunu alır. Biyometri şart değil; yoksa cihazının parolası yeter.',
        ],
        table: {
          head: ['Cihaz', 'Kasayı açan ve anahtarın yeri'],
          rows: [
            ['iPhone ve iPad', 'Face ID, Touch ID ya da cihaz parolası. Anahtar Anahtar Zinciri’nde, yalnızca bu cihazda ve doğrulamaya bağlı.'],
            ['Android', 'Parmak izi gibi biyometri ya da ekran kilidi. Kasanın anahtarını Android Keystore korur.'],
            ['Mac', 'Touch ID, Apple Watch ya da Mac’in parolası. Kasanın anahtarı Mac’in güvenlik çipindeki (Secure Enclave) bir anahtarla mühürlü.'],
            ['Windows', 'Windows Hello: yüz, parmak izi ya da PIN. Kasanın anahtarı bir Windows Hello anahtarına bağlı; bilgisayarda güvenlik çipi (TPM) varsa o anahtar orada durur.'],
            ['Linux', 'Masaüstünün yetki penceresi: hesabının parolası, kuruluysa parmak izi. Anahtarlar masaüstünün anahtarlığında; kasanın anahtarı ayrıca bilgisayara (varsa güvenlik çipine) mühürlü.'],
          ],
        },
      },
      {
        id: 'why',
        title: 'Neden ana parola yok?',
        items: [
          'Unutulacak bir ana parola yok: cihazının kilidini açabildiğin sürece kasan da açılır.',
          'Sızdırılacak ya da sahte bir sayfaya yazılacak bir ana parola yok: kilidi cihazın kendisi açar.',
          'Ana parolanı deneyecek bir sunucu da yok: kasan bizde değil, cihazlarında.',
          'Giriş yapılacak bir hesap yok: Codeyzer Pass hesap ya da e-posta istemez.',
        ],
      },
      {
        id: 'trade-off',
        title: 'Bedeli: cihazının kilidi kasanın anahtarı olur',
        body: [
          'Ana parola yoksa kasayı koruyan şey cihazının kilididir. Cihazını parolasıyla birlikte ele geçiren ya da biyometrinle açabilen biri kasayı da açar. Telefonunda parola, PIN ya da ekran kilidi yoksa kasa da sorusuz açılır; kilit kurduğunda kasa bir sonraki açılışta ona bağlanır.',
        ],
        items: ['Cihaz parolanı güçlü tut ve kimseyle paylaşma.', 'Telefonuna ekran kilidi kur.'],
        note: 'Kasa açıkken bile şifreli yedek almak, yeni cihaz eklemek, bilgisayarda yeni bir tarayıcı bağlamak ve bu cihazdaki kasayı silmek kimliğini yeniden sorar.',
      },
      {
        id: 'lock-removed',
        title: 'Cihazının kilidini kaldırırsan',
        body: [
          'iPhone’da ve iPad’de cihaz parolasını kaldırırsan işletim sistemi kasanın anahtarını da siler; uygulama bunu kilit ekranında söyler ve kasayı bu cihazdan silmeyi önerir. Android’de ekran kilidini kaldırmak da kasanın anahtarını kullanılamaz hale getirir. Kasan diğer cihazlarında durur: bu cihazı kasası açık başka bir cihazından yeniden eklersin ya da şifreli yedeğinden geri yüklersin.',
        ],
      },
      {
        id: 'all-devices',
        title: 'Bütün cihazların kaybolursa',
        body: [
          'Kasa yalnızca cihazlarında durduğu için bütün cihazların birlikte kaybolursa ve şifreli bir yedeğin yoksa kasa da gider; biz geri getiremeyiz. Ara sıra [şifreli yedek]({backupPath}) al ve bir USB bellekte sakla.',
        ],
      },
    ],
    related: { title: 'İlgili sayfalar', pages: ['sync', 'backup', 'security', 'faq'] },
  },

  sync: {
    meta: {
      title: 'Telefon ve bilgisayar arasında şifre eşitleme · Codeyzer Pass',
      description:
        'Telefon ve bilgisayar arasında parola eşitleme: iPhone ile Windows, Android ile Mac. Sunucusuz, uçtan uca şifreli; aynı Wi-Fi’da doğrudan, uzaktayken kendi bulutunla.',
    },
    tag: 'Rehber',
    h1: 'Telefon ve bilgisayar arasında parola eşitleme: iPhone ve Windows, Android ve Mac',
    lead: 'Codeyzer Pass’te her cihaz her cihazla eşitlenir; aynı şirketin cihazları olmaları gerekmez. Değişiklikler bizim bir sunucumuzdan geçmez: aynı Wi-Fi’dayken cihazların birbirine doğrudan verir, evden uzaktayken kendi bulutundaki gizli bir kutu posta kutusu olur.',
    sections: [
      {
        id: 'pairs',
        title: 'Hangi cihaz hangisiyle eşitlenir?',
        body: ['Hepsi hepsiyle. Aynı Wi-Fi’dayken eşleşmiş her cihaz doğrudan eşitlenir. Evden uzaktayken yol cihazlara göre değişir:'],
        table: {
          head: ['Cihazlar', 'Evden uzaktayken'],
          rows: [
            ['iPhone, iPad ve Mac', 'iCloud: Ayarlar › Eşitleme › “iCloud ile her yerden eşitle” (varsayılan açık).'],
            ['iPhone ve Windows', 'Google Drive: iki cihazda da Ayarlar › Eşitleme › “Google Drive ile her yerden eşitle”yi aynı Google hesabıyla aç.'],
            ['Android ve Mac', 'Google Drive, aynı şekilde.'],
            ['Android, Windows ve Linux', 'Google Drive, aynı şekilde.'],
          ],
        },
        note: 'Google Play hizmetleri olmayan Android cihazlarda (Huawei gibi) Google Drive ile eşitleme yok: o cihaz diğerleriyle aynı Wi-Fi’da eşitlenir.',
      },
      {
        id: 'pairing',
        title: 'İlk adım: cihazları QR koduyla eşleştir',
        items: [
          'Kasası açık cihazda **Cihazlar › Yeni cihaz ekle**’ye dokun; kimliğin yeniden sorulur.',
          'Ekran hangi cihazı eklediğini sorar. Yeni cihaz telefon ya da tabletse gösterilen QR kodunu okur. Yeni cihaz bilgisayarsa QR kodunu bilgisayar gösterir; kasası açık telefonunda “Bilgisayar”ı seçip okutursun. Bilgisayar kamera kullanmaz: iki bilgisayarı eşleştirmek için araya telefonun girer.',
          'İki ekranda aynı altı haneli güvenlik kodunu gördüğünde onayla. Kasan yeni cihaza geçer ve eşitleme başlar.',
        ],
        ordered: true,
        note: 'Eşleştirirken iki cihaz aynı Wi-Fi’da olmalı. Hesap, IP adresi ya da parola girilmez; listeye giren her cihaz bütün cihazlarında bildirilir.',
      },
      {
        id: 'same-wifi',
        title: 'Aynı Wi-Fi’da: internet gerekmez',
        body: [
          'Eşleşmiş cihazlar birbirini yerel ağda bulur ve değişiklikleri doğrudan verir; ev ağının internete çıkması bile gerekmez. Codeyzer Pass ağdaki ilanına cihazın adını, kimliğini ya da anahtarını koymaz: ilanın adı rastgeledir, 10 dakikada bir değişir ve yalnızca eşleşmiş cihazların tanıyabileceği etiketler taşır. İlanın gösterdiği ağ adını ise işletim sistemi verir; Mac’te bu ad çoğunlukla cihazın adıdır. İlanın adı değişse de aynı ağdaki biri cihazı ağdaki adresinden ve bu addan izleyebilir.',
        ],
        figure: {
          kind: 'crop',
          image: 'mac-cihazlar',
          alt: 'Mac’te cihazlar listesi: MacBook Air ve eşitlenmiş iPhone',
          caption: 'Cihazlar listesinde kasanı hangi cihazların açabildiğini ve en son ne zaman eşitlendiklerini görürsün.',
        },
      },
      {
        id: 'away',
        title: 'Evden uzakta: bulut yalnızca posta kutusu',
        body: [
          'Alıcı cihaz aynı ağda değilse değişiklik, yalnızca onun açabileceği şekilde mühürlenmiş bir mektup olarak kendi iCloud’undaki ya da Google Drive’ındaki gizli kutusuna bırakılır ve alıcı işlediğinde silinir. Alıcının kasası kilitliyken mektubu aldıysa mektup kutuda «alındı» diye işaretli kalır (gönderen cihaz ulaştığını böyle görür) ve kasası açılınca silinir. Kasan bulutta durmaz.',
          'Apple ve Google hangi cihazının kutusuna ne zaman, ne boyutta bir mektup bırakıldığını görür (Google hangi cihazından geldiğini de), içini göremez; biz de göremeyiz. Google Drive’ı bağlamak isteğe bağlıdır ve uygulama Drive’ında yalnızca kendi gizli klasörünü görür. iCloud yeni mektubu cihaza haber verir; Google Drive’da bildirim gönderecek bir sunucumuz olmadığı için kutuya aralıkla bakılır.',
        ],
      },
      {
        id: 'locked',
        title: 'Kasa kilitliyken ve uygulama kapalıyken',
        items: [
          'Değişiklik, kasa açıkken her cihaz için ayrı mühürlenip bekletilir; kilitli cihaz mektupları açmadan alır, kasa açılınca işler.',
          'Android’de uygulama kapalıyken de bir arka plan işi (en sık 15 dakikada bir) aynı ağdan ve Google Drive’dan bekleyenleri alır.',
          'iPhone’da otomatik doldurma listesi açılınca bekleyen mektuplar o an çekilir.',
        ],
      },
      {
        id: 'conflicts',
        title: 'Aynı kayıt iki cihazda değişirse',
        body: [
          'Son değişiklik kazanır; silinen bir kayıt başka bir cihazdaki eski kopyasından geri gelmez (eski bir yedeği geri yüklemek ise ondan sonra sildiğin kayıtları geri getirir).',
          'İki cihaz aynı kaydı birbirinin değişikliğini görmeden değiştirdiyse ezilen değişikliği yapan cihaz onun halini kendinde saklar ve bir kez bildirir: “Karşılaştır” iki hali yan yana gösterir, istersen o cihazdaki hali geri yüklersin; kayıt başka bir cihazda silindiyse düzenlemeni geri getirebilirsin. Bunun için iki cihaz da 4.0.6 ya da sonraki bir sürümde olmalı.',
          'Kaydın ayrıntısında değişikliğin kaç cihaza ulaştığını ya da nerede beklediğini görürsün; Cihazlar ekranı her cihazın durumunu gösterir.',
        ],
      },
      {
        id: 'browser',
        title: 'Bilgisayardaki tarayıcı',
        body: [
          'Chrome eklentisi ayrı bir kasa tutmaz ve ayrıca eşitlenmez: aynı bilgisayardaki Codeyzer Pass uygulamasına bağlanır ve onun kasasından doldurur. Mac’te ve Windows’ta Chrome, Edge, Brave ve Opera’da, Linux’ta Chrome, Edge, Brave ve Chromium’un dağıtım paketlerinde çalışır.',
        ],
      },
    ],
    related: { title: 'İlgili sayfalar', pages: ['noMasterPassword', 'backup', 'features', 'faq'] },
  },

  twoFactor: {
    meta: {
      title: 'Google Authenticator yedekleme ve taşıma · Codeyzer Pass',
      description:
        'Google Authenticator yedekleme: kodlarını tek seferde aktar, yeni telefona taşı. Kodlar şifreli kasanda bütün cihazlarına eşitlenir ve yedeğe girer.',
    },
    tag: 'Rehber',
    h1: 'Google Authenticator kodlarını yedeklemek ve yeni telefona taşımak',
    lead: 'İki adımlı doğrulama kodları tek bir telefondaysa o telefonla birlikte gidebilir. Codeyzer Pass’te kod, hesabın kaydında durur: kayıtla birlikte bütün cihazlarına eşitlenir ve şifreli yedeğe girer.',
    sections: [
      {
        id: 'import',
        title: 'Google Authenticator’dan aktarmak',
        items: [
          'Google Authenticator’da menüden **Hesapları aktar › Hesapları dışa aktar**’ı seç ve aktarılacak hesapları işaretle; uygulama bir ya da birkaç QR kodu gösterir.',
          'Telefonundaki Codeyzer Pass’te **Kodlar** ekranından ya da Ayarlar › Yedekleme ve aktarma’dan “Google Authenticator’dan aktar”ı seç ve QR kodunu kamerayla okut. QR’ın ekran görüntüsünü de seçebilir, bağlantıyı yapıştırabilirsin.',
          'Her hesap için seç: kasadaki bir kayda bağla, yalnızca koddan oluşan yeni bir kayıt yap ya da atla. Satırdaki kodu Google Authenticator’dakiyle karşılaştırabilirsin.',
        ],
        ordered: true,
        note: 'Bilgisayar uygulaması kamera kullanmaz: orada QR’ın ekran görüntüsünü dosyadan seçer ya da panodaki görseli kullanırsın. Aktarmayı telefonunda yaparsan kodlar eşitlemeyle bilgisayarına gelir.',
      },
      {
        id: 'trade-off',
        title: 'Kodları kasada tutmanın iki yüzü',
        body: [
          'Kasada tutunca kodlar yedeklenir ve cihazlarının arasında eşitlenir; telefonun kaybolunca kodların da gitmez. Ama kasayı ele geçiren hem parolayı hem kodu alır: iki adımlı doğrulamanın “ayrı cihaz” güvencesi zayıflar.',
          'En önemli hesaplarında (e-posta gibi) kodu ayrı tutmayı seçebilirsin; sitede varsa geçiş anahtarı oltalamaya karşı daha güçlüdür.',
        ],
      },
      {
        id: 'add',
        title: 'Yeni bir kod eklemek',
        body: [
          'Kaydın formunda **İki adımlı doğrulama** bölümünde sitenin QR kodunu okut ya da kurulum anahtarını veya `otpauth://` bağlantısını yapıştır (bilgisayar kamera kullanmaz: orada QR’ın görselini seçer ya da panodaki görseli kullanırsın); girdiğin anahtarın o anki kodu önizlenir, sitedeki kurulum bu kodu ister.',
          'Mac’te ve iPhone’da sistem ayarlarında doğrulama kodları için Codeyzer Pass’i seçersen sitenin kurulum QR’ı doğrudan uygulamada açılır.',
        ],
      },
      {
        id: 'fill',
        title: 'Kod nerede doldurulur?',
        body: ['**Kodlar** ekranı bütün kodları canlı gösterir; dokununca kopyalanır ve kopyalanan parola gibi, seçtiğin sürenin sonunda panodan silinir. Otomatik doldurma ise cihaza göre değişir:'],
        table: {
          head: ['Nerede', 'Doğrulama kodu'],
          rows: [
            ['Chrome eklentisi (Mac, Windows, Linux)', 'Sitenin kod alanında önerir.'],
            ['iPhone ve iPad', 'iOS 18 ve sonrasında otomatik doldurmayla.'],
            ['Mac', 'macOS 15 ve sonrasında otomatik doldurmayla.'],
            ['Android', 'Otomatik doldurma kod alanını henüz doldurmaz; kodu Kodlar ekranından kopyalarsın.'],
          ],
        },
      },
      {
        id: 'supported',
        title: 'Desteklenenler ve sınırlar',
        items: [
          'Zaman tabanlı kodlar (TOTP): SHA-1, SHA-256 ve SHA-512, 6–8 hane. Sayaç tabanlı kodlar (HOTP) desteklenmez.',
          'Kodun anahtarı Chrome eklentisine ve sayfaya gitmez: eklenti yalnızca o anki kodu alır.',
          'Kodlar kayıtla birlikte [şifreli yedeğe]({backupPath}) girer. Sitelerin verdiği yedek kodları ayrıca sakla.',
        ],
      },
    ],
    related: { title: 'İlgili sayfalar', pages: ['backup', 'sync', 'features', 'faq'] },
  },

  backup: {
    meta: {
      title: 'Parolaları şifreli yedekle, uygulama olmadan aç · Codeyzer Pass',
      description:
        'Parolaları şifreli yedekle: kasanın tamamı, seçtiğin parolayla şifrelenmiş tek bir dosyada. Yeni cihaza geri yükle ya da yedek açıcıyla uygulama olmadan, çevrimdışı aç.',
    },
    tag: 'Rehber',
    h1: 'Parolaları şifreli yedeklemek ve yedeği uygulama olmadan açmak',
    lead: 'Kasan yalnızca cihazlarında durur; bütün cihazların birlikte kaybolursa kasayı ancak yedeğin geri getirir. Şifreli yedek kasanın tamamını seçtiğin parolayla şifrelenmiş tek bir dosyaya yazar, o dosyayı uygulama olmadan da açabilirsin.',
    sections: [
      {
        id: 'why',
        title: 'Neden yedek almalısın?',
        body: [
          'Bizim bir sunucumuz olmadığı için kasanın bizde bir kopyası da yok. Telefonun kaybolursa kasan diğer cihazlarında durur; ama hepsi birden giderse ve şifreli bir yedeğin yoksa kasa da gider, biz geri getiremeyiz. Kasayı tek cihazda kullanıyorsan yedek daha da önemli.',
        ],
      },
      {
        id: 'create',
        title: 'Yedek almak',
        items: [
          'Ayarlar › Yedekleme ve aktarma › **Şifreli yedek oluştur**’u seç. Kasa açıkken de kimliğin yeniden sorulur.',
          'Bir yedek parolası belirle: en az 14 karakter; güç göstergesi en az “Güçlü” diyorsa 10 karakter yeter. Uygulama kolay tahmin edilen parolayı almaz; en sağlamı uygulamanın ürettiği parola.',
          'Dosyanın yerini seç. Kasanın tamamı (parolalar, doğrulama kodları, geçiş anahtarları) bu dosyaya şifreli yazılır.',
        ],
        ordered: true,
        note: 'Yedeği bir USB bellekte sakla; buluta yükleme, e-postayla gönderme. Dosyayı ele geçiren yedek parolanı kendi bilgisayarında sınırsız deneyebilir: koruma parolanın gücü kadardır. Parolayı unutursan yedek açılmaz, biz de açamayız.',
      },
      {
        id: 'restore',
        title: 'Geri yüklemek',
        items: [
          'Bütün cihazların kaybolduysa yeni cihazında ilk ekranda **Yedekten geri yükle**’yi seç, dosyayı ve parolasını ver.',
          'Kasa açıkken de Ayarlar › Yedekleme ve aktarma › **Yedekten geri yükle** ile yedeği kasana katabilirsin: yedeği aldıktan sonra sildiğin kayıtlar geri gelir, kasadaki daha yeni değişiklikler korunur. Uygulama önce neyin ekleneceğini ve güncelleneceğini gösterir.',
        ],
      },
      {
        id: 'opener',
        title: 'Uygulama olmadan açmak: yedek açıcı',
        body: [
          'Yedek açıcı tarayıcında çalışan, MIT lisanslı tek bir HTML dosyasıdır. Ağa hiçbir istek atmaz; yedeği parolasıyla açar, kayıtlarını, parolalarını ve o anki doğrulama kodlarını yalnızca ekranda gösterir. Dosyaya ya da panoya bir şey yazmaz.',
          'Uygulama açıcıyı yedeğin yanına kaydeder: yedek kaydedilince çıkan **Açıcıyı da kaydet**’e dokun; istediğin zaman Ayarlar › Yedekleme ve aktarma › **Yedek açıcıyı kaydet**’ten de kaydedebilirsin. Açıcı uygulamanın içinde gelir, sitemizde durmaz: site kapansa da yüklü uygulamandan alırsın. Kaydettiğin dosya çevrimdışı açılır; biz olmasak da kayıtların senin elinde kalır.',
        ],
      },
      {
        id: 'format',
        title: 'Dosyanın biçimi',
        body: [
          'Yedek, parolandan PBKDF2-SHA-256 ile türetilen anahtarla AES-256-GCM kullanılarak şifrelenir. Tur sayısı yedeği alan cihazda türetme yaklaşık bir saniye sürecek şekilde ölçülür (en az 600 000) ve dosyaya yazılır: her deneme bu kadar yavaşlar. Biçim belgelidir; belgesi [kaynak koduyla]({sourceCode}) birlikte açık.',
        ],
      },
      {
        id: 'no-csv',
        title: 'Şifresiz dışa aktarma neden yok?',
        body: [
          'Kasanın tamamını şifresiz bir dosyaya (CSV gibi) çıkaran bir yol açmadık: öyle bir dosya, kopyalandığı her yere bütün parolalarını açık metin olarak götürürdü. Kayıtların kasadan yalnızca şifreli yedek olarak çıkar. Başka bir parola yöneticisine geçmek istersen kayıtlarını uygulamada ya da yedek açıcıda görüp taşıyabilirsin.',
        ],
      },
    ],
    related: { title: 'İlgili sayfalar', pages: ['twoFactor', 'noMasterPassword', 'security', 'faq'] },
  },

  security: {
    meta: {
      title: 'Şifre yöneticisi güvenli mi? Neye karşı korur · Codeyzer Pass',
      description:
        'Parola yöneticisi güvenli mi? Codeyzer Pass’te kasa yalnızca cihazlarında durur, eşitleme alıcıya mühürlüdür. Neye karşı korur, neye karşı korumaz, nasıl sınarsın.',
    },
    h1: 'Parola yöneticisi güvenli mi?',
    updatedLabel: 'Son güncelleme',
    lead: 'Codeyzer Pass’in bir sunucusu yok: kasan **yalnızca senin cihazlarında** durur ve cihazlarının kilidiyle açılır. Parolaların bize hiç gelmediği için bizden çalınamaz; uygulamanın kendisine ise güvenmen gerekir, onu sınayabilmen için de [kaynak kodunu]({sourceCode}) açtık. Bu sayfa neyin seni koruduğunu sade dille anlatıyor, **neye karşı korumadığını** da saklamadan yazıyor.',
    toc: 'Bu sayfada',
    how: {
      id: 'how',
      heading: 'Sade dille: nasıl çalışır',
      blocks: [
        {
          kind: 'ul',
          items: [
            '**Anahtarlar cihazında doğar.** Kasanı kurduğunda cihazın kendi anahtarlarını üretir ve işletim sisteminin güvenli deposuna koyar. Ana parola yoktur: kilidi Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar; doğrulamayı işletim sistemi yapar.',
            '**Kasa cihazda şifreli durur.** Kayıtlar diske her zaman şifreli yazılır. Kasa açıkken bellekte yalnız liste bilgisi (site, kullanıcı adı) durur; parolalar yalnız kullanıldığı an çözülür. Her cihaz kendi anahtarını kullanır; bütün cihazlarının paylaştığı ortak bir anahtar yoktur.',
            '**Değişiklikler mühürlü mektuplarla gider.** Bir kaydı değiştirdiğinde cihazın değişikliği diğer cihazlarının her biri için ayrı mühürler: mektubu yalnızca alıcı cihaz açabilir, alıcı da gönderenin kasandaki bir cihaz olduğunu doğrular.',
            '**Bulut yalnızca posta kutusudur.** Aynı Wi-Fi’dayken cihazların mektupları birbirine doğrudan verir. Evden uzaktayken mektup kendi iCloud’undaki ya da Google Drive’ındaki gizli bir kutuda, alıcısı işleyene kadar bekler ve sonra silinir (alıcının kasası kilitliyse mektup alınınca «alındı» diye işaretlenir, kasası açılınca silinir). Kasan orada durmaz.',
            '**Kasana kimin katılacağına sen karar verirsin.** Yeni bir cihaz ancak QR koduyla ve iki ekranda aynı güvenlik kodunu gördüğünde verdiğin onayla katılır.',
          ],
        },
      ],
    },
    layers: {
      id: 'layers',
      heading: 'Parolanı koruyan katmanlar',
      lead: 'Her katman ayrı bir tehdide karşı durur.',
      items: [
        {
          icon: 'parmakIzi',
          title: 'Cihazının kilidi',
          against: 'Cihazını alan birine karşı',
          body: 'Anahtarlar işletim sisteminin güvenli deposunda durur; kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar. Telefonlarda ve Windows’ta anahtar, doğrulama olmadan uygulamanın kendisine bile verilmez.',
        },
        {
          icon: 'kilit',
          title: 'Cihazda şifreleme',
          against: 'Diskini kopyalayan birine karşı',
          body: 'Kayıtlar diske şifreli yazılır: anahtar olmadan okunamaz, kurcalanan kayıt açılmaz. Kasa açıkken bellekte yalnız liste bilgisi durur; parola, doğrulama kodunun anahtarı ve geçiş anahtarı yalnız kullanıldığı an, yalnız o kayıt için çözülür. Aynı parolayı kullanan hesapları göstermek için her parolanın cihazın anahtarıyla hesaplanan bir izi liste bilgisinde durur: iz cihazdan çıkmaz, anahtar olmadan izden parola denenerek bulunamaz.',
        },
        {
          icon: 'muhur',
          title: 'Alıcıya mühürlü mektuplar',
          against: 'Ağı ya da bulutu izleyen birine karşı',
          body: 'Her değişiklik alıcı cihaza mühürlenir ve göndereni doğrulanır: yolda ya da bulutta yakalanan mektup açılamaz, sahtesi kabul edilmez. Güncel cihazlar arasında mühür de gönderenin imzası da kuantum bilgisayarlara karşı dayanıklıdır.',
        },
        {
          icon: 'qr',
          title: 'Senin onayın',
          against: 'Kasana sızmak isteyen bir cihaza karşı',
          body: 'Yeni cihaz yalnızca QR koduyla ve iki ekranda aynı güvenlik kodunu onayladığında katılır. Kasayı açabilen cihazların listesi imzalıdır; kaybolan bir cihazı listeden çıkarınca ona yeni parola gitmez.',
        },
        {
          icon: 'goz',
          title: 'Doğru siteye doldurma',
          against: 'Sahte sitelere karşı',
          body: 'Otomatik doldurma hesabını kaydın sitesiyle eşleştirir: adresi farklı bir sahte sayfada hesabın önerilmez. Chrome eklentisinde ve Android’de (9 ve sonrası), güvenli (https) adresle kaydedilmiş bir hesap şifrelenmemiş (http) bir sayfada doldurulmadan önce sorulur. Aynı hesap sistemini paylaşan siteler (steampowered.com ile steamcommunity.com gibi) Apple’ın herkese açık listesinden eşleştirilir: liste uygulamanın içindedir, internetten indirilmez; öneride hesabın kaydedildiği site yazar.',
        },
        {
          icon: 'tarayici',
          title: 'Gizli olan yerinde kalır',
          against: 'Kötü niyetli bir sayfaya karşı',
          body: 'Parola yalnızca seçtiğin hesap için verilir; listelerde ve sistemin öneri listesinde parola durmaz. Doğrulama kodlarının anahtarları ve geçiş anahtarlarının özel anahtarları tarayıcıya hiç gitmez. Eklentinin listesi, sayfa onu gizleyip seni farkında olmadan tıklatmaya çalışırsa tıklamayı kabul etmez.',
        },
      ],
      more: 'Kullanılan algoritmalar ve kuantuma dayanıklı eşitlemenin platform tablosu aşağıda, [teknik ayrıntılarda]({securityTechPath}).',
    },
    tech: {
      id: 'tech',
      heading: 'Teknik ayrıntılar',
      lead: 'Kasayı koruyan şey bir sunucunun iyi niyeti değil, matematik. Kullandığımız yapı taşları:',
      items: [
        {
          icon: 'kilit',
          title: 'Cihazda AES-256-GCM',
          body: 'Kayıtlar diske her zaman şifreli yazılır. Anahtar işletim sisteminin güvenli deposunda, cihazın kilidinin arkasında durur. Her kaydın liste bilgisi ayrıca şifreli durur: kasa açılınca yalnız o çözülür, kaydın gizli alanları kullanıldığı an.',
        },
        {
          icon: 'muhur',
          title: 'Alıcıya mühürlü eşitleme',
          body: 'Her mesaj alıcının açık anahtarlarına mühürlenir: klasik ECDH P-256 ile kuantuma dayanıklı ML-KEM-1024 birlikte. Gönderen, iki cihazın kalıcı anahtarlarıyla (ECDH P-256) ve kuantuma dayanıklı ML-DSA-87 imzasıyla doğrulanır: başka bir cihaz onun adına mesaj üretemez; yakalanan bir mesaj tekrar oynatılamaz.',
        },
        {
          icon: 'wifi',
          title: 'Ağda kimlik yok',
          body: 'Codeyzer Pass ağdaki ilanına cihazın adını, kimliğini ya da anahtarını koymaz. İlanın adı her 10 dakikada değişir; yalnızca eşleşmiş cihazların tanıyabileceği etiketler taşır. Aynı ağdaki biri cihazı yine de ağdaki adresinden izleyebilir.',
        },
        {
          icon: 'qr',
          title: 'Gözle doğrulanan eşleşme',
          body: 'QR koduyla başlayan eşleşmede iki ekranda aynı güvenlik kodu çıkar. Onaylamadığın hiçbir cihaz kasaya giremez.',
        },
        {
          icon: 'birlestir',
          title: 'Tutarlı birleştirme',
          body: 'Aynı kayıt iki cihazda değişirse son değişiklik kazanır; silinen bir kayıt eski bir kopyadan geri gelmez (hibrit mantıksal saat).',
        },
        {
          icon: 'cihazlar',
          title: 'İmzalı cihaz listesi',
          body: 'Kasaya giren ve çıkan her cihaz, işlemi yapan cihazın imzasıyla listeye yazılır: klasik ECDSA P-256 ile kuantuma dayanıklı ML-DSA-87 (NIST FIPS 204) birlikte. Bir cihazın ML-DSA anahtarı bilindikten sonra onun bu imzayı taşımayan mesajı ve liste değişikliği reddedilir: imzayı silmek korumayı klasiğe düşürmez, anahtar kaldırılamaz ve değiştirilemez. Kaybolan bir cihazı listeden çıkardığında ona artık yeni parola gitmez; onun gördüğü parolaları sitelerde değiştirmeni öneririz.',
        },
      ],
      quantum: {
        id: 'quantum',
        title: 'Kuantum bilgisayarlara karşı dayanıklı eşitleme',
        body: 'Bugün ağdan ya da buluttan kopyalanan şifreli bir mesaj, yıllar sonra güçlü bir kuantum bilgisayarla açılmaya çalışılabilir (“şimdi topla, sonra çöz”). Bu yüzden eşitleme mesajları **karma mühürle** gider: klasik ECDH P-256 ile kuantuma dayanıklı **ML-KEM-1024** (NIST FIPS 203) birlikte. İkisi birden kırılmadıkça mesaj açılmaz; Apple’ın iMessage’ı ve Signal da aynı yolu izliyor. Göndereni ve cihaz listesini de **karma imza** korur: klasik imzanın yanında kuantuma dayanıklı **ML-DSA-87** (NIST FIPS 204). İkisi de NIST’in en yüksek güvenlik kategorisinde (5). Kuantum bilgisayarı olan biri klasik imzayı taklit edebilse de, ML-DSA anahtarı bilinen bir cihazın adına ML-DSA imzası olmadan mesaj ya da cihaz listesi değişikliği kabul edilmez.',
        platforms: [
          { icon: 'telefon', name: 'iPhone ve iPad', status: 'yes', statusLabel: 'Var', detail: 'iOS ve iPadOS 26 ve sonrası' },
          { icon: 'telefon', name: 'Android', status: 'yes', statusLabel: 'Var', detail: 'Android System WebView 156 ve sonrası; çoğu cihazda kendiliğinden güncellenir' },
          { icon: 'dizustu', name: 'Mac', status: 'yes', statusLabel: 'Var', detail: 'macOS 13 ve sonrası' },
          { icon: 'dizustu', name: 'Windows', status: 'yes', statusLabel: 'Var', detail: 'Windows 10 ve 11' },
          { icon: 'dizustu', name: 'Linux', status: 'yes', statusLabel: 'Var', detail: 'x64 dağıtımlar (.deb ve .rpm)' },
          { icon: 'tarayici', name: 'Chrome eklentisi', status: 'na', statusLabel: 'Gerekmez', detail: 'Eşitleme mesajı taşımaz; bu bilgisayardaki uygulamayla doğrudan konuşur' },
        ],
        note: 'Karma mühür ve karma imza iki cihaz da desteklediğinde kendiliğinden kullanılır; daha eski bir cihazla (örneğin iOS 26’ya geçemeyen iPhone XS ve XR) arasındaki mesajlar klasik mühür ve imzayla (ECDH ve ECDSA P-256) gider. Uygulama, kuantuma dayanıklı eşitlemeyi desteklemeyen cihazı Cihazlar ekranında gösterir ve neyin güncelleneceğini söyler. Cihazdaki kasa AES-256-GCM ile şifreli: simetrik şifreleme kuantum bilgisayarlara karşı zaten dayanıklıdır. Yeni bir cihaz kasaya katılırken iki cihazın kuantuma dayanıklı anahtarları eşleşmede doğrulanır (QR kodundaki özetle, QR’ın tek kullanımlık sırrıyla ve iki tarafın da rastgele değer kattığı güvenlik koduyla), kasanın ilk aktarımı da karma mühürle gider. Bilinen sınırlar: eski cihaz kendisi kuantum bilgisayarı olan bir saldırgana karşı klasik kadar korunur; kasada eski bir cihaz varsa böyle bir saldırgan o cihaz adına mesaj uydurup sahte bir cihaz ekleyebilir ya da kayıtları değiştirebilir (kayıtlar cihaz başına ayrıca imzalanmaz), bu yüzden uygulama eski cihazı gösterir; zaten eşleşmiş bir cihaz kuantuma dayanıklı anahtarını ilk duyurduğunda (örneğin güncellemeden sonra) anahtar klasik imzayla korunan bir yoldan öğrenilir, tam o anda araya giren böyle bir saldırgana karşı koruma klasiktir.',
      },
    },
    visibility: {
      id: 'visibility',
      heading: 'Kim neyi görebilir',
      blocks: [
        {
          kind: 'p',
          text: 'Sunucumuz olmadığı için arada senin verini tutan biri yok. Eşitleme yine de başkalarının altyapısından geçebilir; her birinin görebildiği bu kadar:',
        },
        {
          kind: 'table',
          head: ['Kim', 'Ne görebilir'],
          rows: [
            [
              '**Biz**',
              'Kasandan ve uygulamayı nasıl kullandığından hiçbir şey. Uygulama hesap açtırmaz, analitik ya da çökme raporu göndermez; bize yalnızca bilgisayardaki uygulamadan kendi isteğinle gönderdiğin geri bildirim ulaşır.',
            ],
            [
              '**Apple**, iCloud ile eşitleme açıksa',
              'Hangi cihazının kutusuna ne zaman, ne boyutta mühürlü bir mektup bırakıldığını; kasası kilitli cihazın aldığı mektubun «alındı» diye işaretlendiği ve silindiği anı (silindiği an, o cihazın kasasının yaklaşık ne zaman açıldığını gösterir). Mektubun içini değil.',
            ],
            [
              '**Google**, Google Drive’ı bağladıysan',
              'Drive’ındaki gizli uygulama klasöründe hangi cihazından hangi cihazının kutusuna ne zaman, ne boyutta mühürlü bir mektup bırakıldığını; kasası kilitli cihazın aldığı mektubun «alındı» diye işaretlendiği ve silindiği anı (silindiği an, o cihazın kasasının yaklaşık ne zaman açıldığını gösterir); cihazları adlarıyla değil, rastgele görünen kimlikleriyle. Mektubun içini değil.',
            ],
            [
              '**Aynı ağdaki biri**, örneğin bir kafenin Wi-Fi’ında',
              'Ağda bir Codeyzer Pass cihazı olduğunu ve iki cihazın konuştuğunu; aynı etiketi ilan eden iki cihazın eşleşmiş olduğunu. İlan, işletim sisteminin cihaza verdiği ağ adını gösterir: Mac’te bu ad çoğunlukla cihazın adıdır. İlanın adı 10 dakikada bir değişse de cihazı ağdaki adresinden ve bu addan izleyebilir. Cihazının kimliğini, kaç cihazın olduğunu ve konuşulanı değil.',
            ],
            [
              '**GitHub**, Mac, Windows, Linux, iPhone, iPad ve Android uygulamasında',
              'Güncellemeye bakılırken IP adresini ve istenen dosyayı (masaüstünde platform ve sürüm; telefonda ve tablette mağazadaki sürümleri yazan dosya). Kasandan ve uygulamayı nasıl kullandığından hiçbir şey; istekte hesap, çerez ya da cihaza özgü bir kimlik yoktur. Kendiliğinden denetimi Ayarlar › Hakkında’dan kapatabilirsin.',
            ],
            [
              '**Kayıtlarındaki siteler**',
              'Simgelerini göstermek için sitenin kendisinden yapılan istekte IP adresini, her site ziyaretinde olduğu gibi. Chrome eklentisi bu isteği yapmaz. Ayarlar › Genel › “Site simgelerini göster”i kapatırsan o cihazdan hiçbir siteye istek gitmez.',
            ],
          ],
        },
      ],
    },
    threats: {
      id: 'threats',
      heading: 'Neye karşı korur, neye karşı korumaz',
      lead: 'Hiçbir yazılım her şeye karşı korumaz. Neye karşı koruduğumuzu, neye karşı kısmen koruduğumuzu ve neye karşı koruyamadığımızı tek tek yazdık.',
      head: ['Tehdit', 'Durum', 'Ne olur'],
      labels: { yes: 'Korur', partial: 'Kısmen', no: 'Korumaz' },
      rows: [
        {
          status: 'yes',
          threat: 'Bir sunucunun ele geçirilmesi ya da sızdırılması',
          detail: 'Kasaların toplandığı bir sunucumuz, ele geçirilecek merkezi bir yer yok: kasan yalnızca kendi cihazlarında durur. Geri bildirim sunucumuzda yalnızca kendi isteğinle gönderdiklerin (metin, e-posta adresi, ekran görüntüsü) durur.',
        },
        {
          status: 'yes',
          threat: 'Kilitli ya da kapalı telefonun çalınması',
          detail: 'Anahtarlar telefonun güvenli deposunda durur, kilidini işletim sistemi açar. Telefonun kilidini bilmeyen kasayı açamaz.',
        },
        {
          status: 'yes',
          threat: 'Ağı dinleyen biri',
          detail: 'Mektupların içini, cihazlarının kimliklerini ve kaç cihazın olduğunu göremez; yakaladığı bir eşitleme mesajını yeniden göndermek ona bir şey kazandırmaz.',
        },
        {
          status: 'yes',
          threat: 'iCloud ya da Google hesabına giren biri',
          detail: 'Orada yalnızca mühürlü mektuplar durur: okuyamaz, bıraktığı sahte mektubu cihazların reddeder, kasana cihaz ekleyemez. Mektupları silebilir, «alındı» diye işaretleyebilir ya da kutuyu doldurabilir: bu yalnızca geciktirir (işaretli mektubu alıcı cihaz yine alır). Alıcısı almadığı mektubu cihazın yeniden bırakır, değişiklikler en geç cihazların aynı ağda buluşunca tamamlanır. Bir cihazın bir kutudan artık okumadığını yalnızca o cihazın kendi doğrulanmış mesajı söyleyebilir.',
        },
        {
          status: 'yes',
          threat: 'Kasana katılmaya çalışan yabancı bir cihaz',
          detail: 'Yalnızca QR koduyla eşleştirip iki ekranda aynı güvenlik kodunu onayladığın cihaz katılır; diğerlerinin mesajları reddedilir. Cihaz eklemek kimliğini yeniden sorar, eklenen cihaz bütün cihazlarında bildirilir.',
        },
        {
          status: 'yes',
          threat: 'Mac’inin yedeğini ya da disk kopyasını ele geçiren biri',
          detail: 'Kasanın anahtarı Mac’inin güvenlik çipine bağlıdır ve çipten çıkmaz; anahtarlar Time Machine yedeğine de alınmaz. Yedek, disk kopyası ya da Geçiş Yardımcısı’yla taşınan dosyalar Mac’inin parolasıyla birlikte ele geçse de kasan başka bir Mac’te açılmaz. Bedeli: Time Machine’den geri yüklenen ya da yeni bir Mac’e taşınan kasayı yeniden bağlarsın (kasası açık başka bir cihazından ya da şifreli yedekten).',
        },
        {
          status: 'partial',
          threat: 'Kilitli bilgisayarın çalınması',
          detail: 'Anahtarlar işletim sistemindeki kullanıcı hesabına bağlıdır; disk şifrelemesi (FileVault, BitLocker, LUKS gibi) açık olmalıdır. Windows’ta kasanın anahtarı ayrıca Windows Hello’ya bağlıdır: hesabın parolasını bilen de Windows Hello olmadan açamaz. Mac’te güvenlik çipine bağlıdır: disk başka bir bilgisayarda okunsa da kasa açılmaz, ama Mac’in kendisinde parolanı bilen açabilir. Linux’ta bilgisayara bağlıdır: güvenlik çipi (TPM) varsa disk başka bir bilgisayarda okunsa da kasa açılmaz, ama bilgisayarın kendisinde parolanı bilen açabilir.',
        },
        {
          status: 'partial',
          threat: 'Bilgisayarında senin hesabınla çalışan zararlı program',
          detail: 'Mac’te, Windows’ta ve Linux’ta kasanın anahtarını sorusuz alamaz, yeni bir tarayıcıyı da sorusuz bağlayamaz: bağlamak uygulamada onayını ister, onay kimliğini yeniden sorar. Chrome eklentisinin eşleşme anahtarını okusa da onunla doğrudan parola isteyemez: uygulama yalnız kendi köprü programımızla konuşur (Mac’te ve Windows’ta onu imzasından, Linux’ta paketin ona verdiği sistem grubundan tanır), köprü de yalnız bir tarayıcı başlatınca ve yalnız o tarayıcıyla konuşurken çalışır (Mac’te ve Windows’ta imzalı, Linux’ta sistemin kurduğu bir tarayıcı; macOS 14 ve sonrasında bunu işletim sistemi de denetler). Ama bir tarayıcıyı kendi denetiminde çalıştırarak bu engeli aşabilir; Windows’ta ve Linux’ta köprüyü başlatan süreci taklit edebilir; Windows’ta kendi adına bir Windows Hello penceresi açtırabilir; uygulamanın belleğini doğrudan okuyamaz, değiştiremez, ama uygulamanın açılışını bekleyip ilk anda araya girebilir, pencerelerine kendi kodunu yükletebilir ya da uygulamanın değiştirilmiş bir kopyasını kendi kısayoluyla açtırabilir (kurulu uygulamanın dosyaları Program Files’ta, onları yönetici yetkisi olmadan değiştiremez). Linux’ta kasanın doğrulama penceresini açtırabilir (metnini değiştiremez); kasa açıkken uygulamanın belleğini okuyamaz, çünkü uygulamanın süreçleri bellek okumasına kapalıdır. Ama uygulamanın bir sonraki açılışına karışabilir (örneğin onu kendi kısayoluyla açtırarak); o açılışta bu koruma da kalkar. Kasa açıkken bellekte kayıtların yalnız liste bilgisi durur, parola yalnız kullanıldığı an çözülür; ama belleği okuyabilen o anı da görebilir.',
        },
        {
          status: 'partial',
          threat: 'Sahte site (oltalama)',
          detail: 'Otomatik doldurma, adresi farklı bir sahte sayfada hesabını önermez; aramadan başka bir sitenin hesabını seçersen doldurmadan önce uyarır. Ama parolayı kopyalayıp yapıştırırsan ya da elle yazarsan bunu engelleyemeyiz; doğrulama kodları da sahte sayfaya yazılabilir. Oltalamaya karşı en güçlüsü geçiş anahtarlarıdır; iPhone’da destekliyoruz.',
        },
        {
          status: 'partial',
          threat: 'Sitede betik çalıştırabilen biri (açığı olan ya da ele geçirilmiş bir site)',
          detail: 'Eklentinin hesap listesini sen kutuya tıklamadan ya da yazmadan açtıramaz; listeyi imlecinin altına taşıyıp, gizleyip ya da küçültüp seçtiremez. Parolanı başka bir siteye gönderen forma uyarısız yazdıramaz. Kaydetme önerisini kendisi açtıramaz, kayıtlı parolanı sessizce değiştiremez; bir güncellemeyi 5 dakika içinde geri alabilirsin. Ama o sitede parolanı doldurduğunda sayfa onu okuyabilir: bu her parola yöneticisinde böyledir.',
        },
        {
          status: 'partial',
          threat: 'Telefonundaki başka bir uygulama',
          detail: 'Otomatik doldurma uygulamaları imzasıyla tanır: aynı adlı taklit bir uygulamaya gerçeğinin hesabını önermez. Bir uygulamanın bildirdiği site adresine yalnızca imzasını doğruladığı yaygın tarayıcılarda güvenir; beta sürümlerine ve az bilinen tarayıcılara güvenmeden önce sana sorar. Bir uygulama kaydettirdiği parolayı başka bir site ya da uygulama adına yazdıramaz, kayıtlarından birine sorusuz bağlanamaz: Codeyzer Pass bağlamadan önce sana sorar. Android’de sen izin vermedikçe ekran görüntüsü ve ekran kaydı Codeyzer Pass’in ekranını boş görür. Ama bir uygulamaya kendin doldurduğun parolayı o uygulama görür; erişilebilirlik izni verdiğin bir uygulama da ekrandakini okuyabilir.',
        },
        {
          status: 'partial',
          threat: 'Şifreli yedek dosyanın çalınması',
          detail: 'Dosyayı çalan, yedek parolanı kendi bilgisayarında sınırsız deneyebilir: koruma parolanın gücü kadardır. Uygulama en az 14 karakter ister (büyük ve küçük harf, rakam ve işaret karışık parolada 10), kolay tahmin edilen parolayı almaz ve her denemeyi yavaşlatır; en sağlamı uygulamanın ürettiği parola. Dosyayı buluta yükleme.',
        },
        {
          status: 'partial',
          threat: 'Ele geçirilen, sonra listeden çıkarılan cihaz',
          detail: 'Çıkarılan cihaza yeni parola gitmez; gördükleri onda kalır, o parolaları sitelerde değiştirmelisin. Çıkarma haberi diğer cihazlarına ulaşana kadar onlar ona yeni parola gönderebilir: ulaşmayan cihaz Cihazlar’da uyarıyla görünür, onu internete bağla. Çıkardığın cihazdan giden her yeni parola çıkarma haberini de taşır: o parolalar çıkarılan cihaza başka bir cihazın üzerinden de gitmez. Onu ele geçiren kasana başka bir cihaz eklemiş olabilir: uygulama, çıkarırken listede yalnızca onun üzerinden tanınan cihazları gösterir, onları da birlikte çıkarırsın. Anahtarları elinde kalsa da onu çıkaran cihazı daha önce çıkarmış gibi göstererek listede kalamaz: bunu denerse o cihaz da listeden düşer, onu kasaya yeniden eklersin.',
        },
        {
          status: 'partial',
          threat: 'Diskine yazabilen biri (anahtar olmadan)',
          detail: 'Kayıtları okuyamaz, sahte kayıt ekleyemez. Tek bir kaydı eski şifreli haline döndürebilir ya da silebilir: diğer cihazınla eşitlenince düzelir; tek cihazlı kasada kayıt yeniden değişene kadar eski kalır.',
        },
        {
          status: 'partial',
          threat: 'Güncelleme kanalına müdahale (GitHub hesabımızın ele geçirilmesi ya da yoldaki trafiğin değiştirilmesi)',
          detail: 'Bilgisayar uygulaması yalnızca bizim imzaladığımız güncellemeyi kurar: Mac’te Developer ID imzamız (sürümler ayrıca Apple’ın notarizasyonundan geçer), Windows’ta adımıza verilmiş kod imzalama sertifikası, Linux’ta güncelleme listesine attığımız kendi imzamız denetlenir. İmzası tutmayan güncelleme kurulmaz, eski bir sürüme de geri döndürülemez. Telefonda ve tablette güncellemeyi mağaza kurar; uygulama GitHub’dan yalnızca sürüm numarasını okur: GitHub hesabımızı ele geçiren en çok yanlış bir “yeni sürüm var” uyarısı gösterebilir, “Güncelle” yine uygulamanın resmî mağaza sayfasını açar. Ama GitHub hesabımızı ele geçiren yeni sürümleri saklayıp güncellemeleri geciktirebilir. Linux’ta ilk kurulumdaki paketi sistem doğrulamaz; kurulum için parola sorulurken aynı kullanıcı hesabındaki bir program bekleyen dosyayı değiştirebilir. İmzalama anahtarlarımızın kendisi ele geçerse bu katman korumaz (aşağıda: kötü niyetli bir güncelleme).',
        },
        {
          status: 'partial',
          threat: 'Kuantum bilgisayarlar',
          detail: 'Güncel cihazlar arasındaki mektuplar kuantuma dayanıklı karma mühürle gider, göndereni ve cihaz listesi kuantuma dayanıklı imzayla da korunur. Yeni katılan cihazın anahtarları eşleşmede QR koduyla doğrulanır. Kuantuma dayanıklı algoritmalar (ML-KEM-1024 ve ML-DSA-87) NIST’in en yüksek güvenlik kategorisindedir (5). Eski bir cihazla yazışma ve eşleşmiş bir cihazın anahtarını ilk duyurduğu an klasik korumayla kalır; kasada eski bir cihaz varsa onun adına uydurulan mesaj bütün cihazlarda geçer (aşağıda: “Kuantum bilgisayarlar gelirse?”).',
        },
        {
          status: 'no',
          threat: 'Kilidi açık ve ele geçirilmiş cihaz',
          detail: 'Kasa açıkken kayıtlar o cihazın belleğindedir: cihazı kilidi açıkken ele geçiren ya da cihazda tam yetkiyle çalışan zararlı yazılım onları görebilir. Bunu hiçbir tasarım önleyemez; cihazı listeden çıkarıp parolaları sitelerde değiştirmek gerekir. Böyle bir cihaz, bir değişikliğin ya da cihaz çıkarmanın başka bir cihazına ulaştığını yanlış söyleyerek diğer cihazlarının onu yeniden göndermesini de durdurabilir; kayıt kaybolmaz, cihazların birbirinden doğrudan haber alınca fark kapanır.',
        },
        {
          status: 'no',
          threat: 'Cihazını ve kilidini birlikte ele geçiren biri',
          detail: 'Ana parola yoktur, kasayı cihazının kilidi açar: telefonunu parolasıyla birlikte ele geçiren ya da biyometrinle açabilen kasayı da açar. Cihaz parolanı güçlü tut ve kimseyle paylaşma.',
        },
        {
          status: 'no',
          threat: 'Kilitsiz telefon',
          detail: 'Telefonunda parola, PIN ya da ekran kilidi yoksa kasa da sorusuz açılır. Kilit kurduğunda kasa bir sonraki açılışta ona bağlanır.',
        },
        {
          status: 'no',
          threat: 'Bütün cihazlarının birlikte kaybolması',
          detail: 'Kasa yalnızca cihazlarında durur: hepsi birden kaybolursa ve şifreli bir yedeğin yoksa kasa da gider, biz geri getiremeyiz. Başka bir cihaza ulaşmadan kaybolan değişiklik de o cihazla gider.',
        },
        {
          status: 'no',
          threat: 'Kötü niyetli bir güncelleme',
          detail: 'Uygulamanın kendisine güvenmen gerekir: imza ya da mağaza hesaplarımız ele geçirilirse kötü niyetli bir sürüm yayımlanabilir. Herkes fark edebilsin diye [kaynak kodu]({sourceCode}) açık; yüklediğin uygulamanın bu koddan derlendiğini doğrulamak uzun vadeli hedefimiz.',
        },
      ],
    },
    scenarios: {
      id: 'what-if',
      heading: 'Şu olursa ne olur',
      items: [
        {
          icon: 'kayip',
          question: 'Telefonum kaybolursa ya da çalınırsa?',
          answer: 'Kilitliyse kasası açılmaz. Kasası açık başka bir cihazında onu **Cihazlar** listesinden çıkar: ona artık yeni parola gitmez, iCloud’daki ve Google Drive’daki kutusu silinir. Gördüğü parolalar onda kalır; önemli hesaplarının parolalarını sitelerinde değiştir. Kasan diğer cihazlarında durur, yeni telefonunu QR koduyla eklersin; başka cihazın yoksa yeni telefonu şifreli yedeğinden kurarsın.',
        },
        {
          icon: 'cihazlar',
          question: 'Bütün cihazlarımı birden kaybedersem?',
          answer: 'Kasa yalnızca cihazlarında durduğu için şifreli bir yedeğin yoksa kasa da gider; biz geri getiremeyiz. Yedeğin varsa yeni cihazında ilk açılışta **Yedekten geri yükle**’yi seçip dosyayı ve parolasını verirsin. Bu yüzden ara sıra şifreli yedek alıp bir USB bellekte saklamanı öneririz.',
        },
        {
          icon: 'sunucu',
          question: 'Codeyzer kapanırsa?',
          answer: 'Uygulama çalışmak için bize bağlanmaz: kasan cihazlarında ve şifreli yedeğinde durur, cihazların aynı ağda bizsiz eşitlenir. [Kaynak kodu]({sourceCode}) açık; her sürüm yayımlandıktan iki yıl sonra Apache 2.0 lisansına geçer. Biz olmazsak uygulamaya güncelleme gelmez, ama kayıtların senin elinde kalır. Şifreli yedeğini uygulama olmadan da açabilirsin: uygulama, MIT lisanslı yedek açıcıyı yedeğin yanına kaydeder; açıcı tarayıcında, ağa bağlanmadan çalışır ve kayıtlarını ekranda gösterir.',
        },
        {
          icon: 'ag',
          question: 'iCloud ya da Google hesabım ele geçirilirse?',
          answer: 'Kasan orada durmaz; bulutta yalnızca alıcısı işleyene kadar bekleyen mühürlü mektuplar vardır. Hesabına giren onları okuyamaz, bıraktığı sahte mektubu cihazların reddeder, kasana cihaz da ekleyemez: yeni cihaz yalnızca QR koduyla ve senin onayınla katılır. Mektupları silebilir, «alındı» diye işaretleyebilir ya da kutuyu doldurabilir: bu yalnızca geciktirir (işaretli mektubu alıcı cihaz yine alır). Alıcısı almadığı mektubu cihazın yeniden bırakır, değişiklikler en geç cihazların aynı ağda buluşunca tamamlanır.',
        },
        {
          icon: 'kalkan',
          question: 'Kuantum bilgisayarlar gelirse?',
          answer: 'Güncel cihazlar arasındaki eşitleme mektupları karma mühürle gider: ECDH P-256 ile kuantuma dayanıklı ML-KEM-1024 birlikte. Bugün kopyalanan bir mektup, ileride ECDH kırılsa da ML-KEM kırılmadıkça açılmaz. Gönderen ve cihaz listesindeki her değişiklik de klasik imzanın yanında kuantuma dayanıklı ML-DSA-87 ile imzalıdır: bir cihazın ML-DSA anahtarı bilindikten sonra onun imzasız ya da sahte imzalı mesajı ve değişikliği reddedilir, imzayı silmek korumayı düşürmez. Sınırları: eski bir cihazla (örneğin iOS 26’ya geçemeyen bir iPhone’la) yazışma klasik mühür ve imzayla gider, o cihaz da klasik kadar korunur; kasada böyle bir cihaz varsa kuantum bilgisayarı olan biri onun adına mesaj uydurup sahte cihaz ekleyebilir ya da kayıtları değiştirebilir; eşleşmiş bir cihazın kuantuma dayanıklı anahtarını ilk duyurduğu an (örneğin güncellemeden sonra), kuantum bilgisayarı olan ve tam o anda araya giren birine karşı klasiktir. Yeni bir cihaz katılırken iki cihazın anahtarları QR koduyla doğrulanır, kasanın ilk aktarımı da karma mühürle gider. Platformların sürümleri [yukarıdaki tabloda]({quantumPath}).',
        },
      ],
    },
    verify: {
      id: 'verify',
      heading: 'Nasıl doğrulanır',
      blocks: [
        { kind: 'p', text: 'Söylediklerimize inanmak zorunda kalmaman için:' },
        {
          kind: 'ul',
          items: [
            '**Kaynak kodu:** FSL-1.1-ALv2 lisansıyla [GitHub’da açık]({sourceCode}). Herkes okuyabilir, denetleyebilir ve kendi kullanımı için derleyebilir; kopyalanıp rakip bir ürün olarak satılması yasak. Her sürüm yayımlandıktan iki yıl sonra Apache 2.0 lisansına geçer.',
            '**Ağ trafiği:** uygulamanın bağlandığı bütün adresler [gizlilik politikasında]({connectionsPath}) yazılı; uygulamada telemetri, analitik ya da çökme raporu yoktur. Little Snitch ya da LuLu gibi bir ağ izleme aracıyla kendin görebilirsin.',
            '**Açık bildirme:** bir güvenlik açığı bulursan [{supportEmail}]({securityMailto}) adresine, konu satırına “Güvenlik” yazarak bildir. 7 gün içinde cevap veririz; doğrulanan açık düzeltilmeden ayrıntı paylaşılmaz, istersen adın teşekkür listesine yazılır. İletişim bilgisi sitenin [security.txt]({securityTxtPath}) dosyasında da yazılı (RFC 9116).',
            '**Bu sayfa:** uygulamanın bugünkü davranışını anlatır. Uygulama değişince güncellenir; tarih en üstte yazar.',
          ],
        },
      ],
    },
  },

  privacy: {
    meta: {
      title: 'Gizlilik Politikası · Codeyzer Pass',
      description:
        'Codeyzer Pass senden veri toplamaz: hesap, analitik ve reklam yok, kasan bize hiç ulaşmaz. Bize yalnızca gönderdiğin geri bildirim gelir. Bütün bağlantılar ve izinler.',
    },
    h1: 'Gizlilik Politikası',
    updatedLabel: 'Son güncelleme',
    lead: 'Bu politika, **{developerName}** tarafından geliştirilen **Codeyzer Pass**’in iPhone, iPad, Android, Mac, Windows ve Linux uygulamalarını, Chrome eklentisini ve bu siteyi kapsar. Codeyzer Pass **senden veri toplamaz:** hesap açtırmaz; analitik, reklam ya da çökme raporu kodu taşımaz; **kasan için bizim bir sunucumuz yoktur.** Kasandaki kayıtlar yalnızca senin cihazlarında, şifreli durur ve cihazların arasında uçtan uca şifreli eşitlenir. Bize yalnızca Mac, Windows ya da Linux uygulamasından kendi isteğinle gönderdiğin geri bildirim ulaşır (aşağıda: “Geri bildirim”). Bu sitenin kendi ziyaret ölçümü ise yalnızca onay verirsen çalışır ve uygulamayı kapsamaz (aşağıda: “Web sitesi”).',
    sections: [
      {
        id: 'collected',
        heading: 'Topladığımız veriler',
        blocks: [
          {
            kind: 'table',
            head: ['Veri', 'Durum'],
            rows: [
              ['Ad, e-posta, telefon numarası', 'Toplanmaz. Uygulama hesap açtırmaz, kimlik bilgisi istemez. E-posta adresin yalnızca geri bildirimde cevap için kendin yazarsan bize ulaşır.'],
              ['Kasadaki kayıtlar', 'Bize hiç ulaşmaz. Yalnızca senin cihazlarında, şifreli durur (aşağıda: “Cihazlarında tutulanlar”).'],
              ['Kullanım analitiği, reklam kimliği, çökme raporu', 'Yok. Uygulamada bunları toplayan kod bulunmaz.'],
              [
                'Geri bildirim (Mac, Windows ve Linux uygulaması)',
                'Yalnızca sen gönderirsen: yazdığın metin, eklediysen e-posta adresin ve ekran görüntün; uygulamanın sürümü ve dili, işletim sisteminin sürümü (aşağıda: “Geri bildirim”).',
              ],
              ['Konum, kişiler, fotoğraflar', 'Erişilmez.'],
              [
                'Çerezler',
                'Uygulamada yok. Bu site yalnızca onay verirsen, ziyaret ölçümü için Google Analytics çerezleri kullanır (aşağıda: “Web sitesi”).',
              ],
            ],
          },
          {
            kind: 'p',
            text: 'Destek için bize e-posta yazarsan, e-posta adresini ve iletini yalnızca sana cevap vermek için kullanırız (aşağıda: “Destek yazışmaları”).',
          },
          {
            kind: 'p',
            text: 'AppGallery’de uygulamanın gizlilik etiketleri, yalnızca cihazında işlediklerini (kayıtların, pano, yüklü tarayıcılar, cihazın adı ve yerel ağdaki adresi) uygulamanın işlevi için toplanan veri olarak gösterir: Huawei cihazda işlenen veriyi de toplanmış sayar. Bunların hiçbiri bize ya da başka birine ulaşmaz.',
          },
        ],
      },
      {
        id: 'on-device',
        heading: 'Cihazlarında tutulanlar',
        blocks: [
          {
            kind: 'p',
            text: 'Kasan, yani sitelerin adresleri, kullanıcı adların, parolaların, notların, iki adımlı doğrulama kodlarının anahtarları ve geçiş anahtarların, yalnızca senin cihazlarında durur:',
          },
          {
            kind: 'ul',
            items: [
              'Her cihaz kasasını kendi ürettiği anahtarla şifreler (AES-256-GCM); diske hiçbir zaman açık metin yazılmaz.',
              'Anahtarlar işletim sisteminin güvenli deposunda durur: Apple cihazlarında Anahtar Zinciri, Android’de Android Keystore, Windows’ta Windows Hello’ya bağlı anahtar, Linux’ta bilgisayara (varsa güvenlik çipine, TPM) bağlı anahtar. Kilidi Face ID, Touch ID, parmak izi, Windows Hello ya da cihaz parolası açar; doğrulamayı işletim sistemi yapar, biyometrik verin uygulamaya hiç verilmez.',
              'Kasa açıkken bellekte kayıtların yalnız liste bilgisi (site, kullanıcı adı) durur; parolalar, doğrulama kodlarının anahtarları ve geçiş anahtarları yalnız kullanıldığı an çözülür. Kasa kilitlenince hepsi bırakılır.',
              'Cihazlarının adları, üzerlerindeki Codeyzer Pass sürümü, eşleştirmede üretilen açık anahtarlar ve kasayı açabilen cihazların listesi eşleşmiş cihazlarında da durur.',
              'Kayıtlarındaki sitelerin simgeleri her cihazın kendi önbelleğinde, kasanın anahtarıyla şifreli durur ve eşitlenmez. Ayarlar › Genel › “Site simgelerini göster”i kapattığın cihazda simgeler silinir.',
              'Ayarlar (otomatik kilit ve pano süresi gibi) yalnızca o cihazdadır.',
              '**Pano:** kopyaladığın parolayı ya da doğrulama kodunu silmeden önce uygulama, sonradan kopyaladığın başka bir şeyi silmemek için panoda hâlâ onun durduğuna bakar. Mac, Windows ve Linux uygulamasında doğrulama kodu eklerken ya da Google Authenticator’dan aktarırken “Panodaki görseli kullan”a basarsan, panodaki görseli o an bir kez okur ve içindeki QR kodunu cihazda çözer; görsel saklanmaz, hiçbir yere gönderilmez. “Panoyu temizle”ye basarsan, panoda hâlâ o görsel durduğuna bakıp siler. Uygulama panoyu bunların dışında okumaz. iPhone ve iPad’de panoyu hiç okumaz, yalnızca o zamandan beri başka bir şey kopyalanıp kopyalanmadığına bakar.',
              '**Yüklü tarayıcılar (Android):** kasa açıkken uygulama, Ayarlar › İzinler’de göstermek için hangi tarayıcıların kendi otomatik doldurma ayarı olduğuna (Chrome’un “Başka bir hizmet kullanarak otomatik doldur” ayarı gibi) ve ayarın açık olup olmadığına bakar. Başka bir uygulamayı doldururken, hesap yalnızca ait olduğu uygulamaya gitsin diye o uygulamanın imzasına bakar; bir tarayıcıya güvenmeni ya da bir kaydı bir uygulamaya bağlamanı sormadan önce o uygulamayı hangi mağazanın yüklediğini de gösterir. Bu bilgiler cihazdan çıkmaz.',
              '**Pil ve sistem ayarları (Android):** Ayarlar › İzinler’deki “Arka planda eşitleme” satırı doğru sayfayı açabilsin diye uygulama, telefonda Android’in pil ayarı sayfalarının ve üreticinin güç yöneticisinin (Xiaomi, Huawei, Honor) bulunup bulunmadığına bakar. Ayarlar’daki bir not yapılamayacak bir şey istemesin diye de web görünümünün Play Store’dan güncellenip güncellenemeyeceğine (Play Store’un yüklü olup olmadığına) bakar. Bu bilgiler cihazdan çıkmaz.',
            ],
          },
        ],
      },
      {
        id: 'sync',
        heading: 'Eşitleme',
        blocks: [
          {
            kind: 'p',
            text: 'Cihazların kasayı birbirine doğrudan, bizim bir sunucumuz olmadan eşitler. Her mesaj alıcı cihazın açık anahtarına mühürlenir (ECDH P-256) ve gönderen iki cihazın kalıcı anahtarlarıyla doğrulanır: mesajı yalnızca alıcı cihaz açabilir, başka bir cihaz gönderen adına mesaj üretemez.',
          },
          {
            kind: 'ul',
            items: [
              '**Aynı ağda:** cihazların birbirini Bonjour (mDNS, `_codeyzer._tcp`) ile bulur ve doğrudan bağlanır. Codeyzer Pass ağdaki ilanına cihazın adını, kimliğini ya da anahtarını koymaz. Bu trafik yerel ağından çıkmaz.',
              '**iCloud (iPhone, iPad, Mac):** evden uzaktayken mühürlü mesajlar iCloud hesabındaki özel veritabanında, uygulamanın gizli kutusunda bekler (CloudKit) ve alıcı cihaz işlediğinde silinir. Alıcının kasası kilitliyse mesaj alınınca silinmez, «alındı» diye işaretlenir (gönderen cihaz ulaştığını böyle görür) ve kasa açılınca silinir; Apple işaretin ve silmenin anını görebilir, bu da o cihazın kasasının yaklaşık ne zaman açıldığını gösterir. Apple mesajları saklar ama içini açamaz; iCloud’a [Apple’ın gizlilik politikası]({applePrivacy}) uygulanır. Ayarlar › Eşitleme › “iCloud ile her yerden eşitle” ile kapatılır.',
              '**Google Drive (isteğe bağlı):** yalnızca sen açarsan; ayrıntısı aşağıda.',
            ],
          },
          {
            kind: 'p',
            text: 'Yeni cihazı eşleştirirken okutulan QR kodu ve iki ekranda karşılaştırılan güvenlik kodu da yalnızca cihazlarının arasında kalır.',
          },
        ],
      },
      {
        id: 'google',
        heading: 'Google kullanıcı verisi (Google Drive)',
        blocks: [
          {
            kind: 'p',
            text: 'Ayarlar › Eşitleme › “Google Drive ile her yerden eşitle”yi açarsan Codeyzer Pass, Google hesabından Drive’ındaki **gizli uygulama klasörüne** erişim ister (`drive.appdata` izni). Bu izin yalnızca uygulamanın kendi klasörünü kapsar: Drive’ındaki diğer dosyalar ve klasörler uygulamaya görünmez. Açmazsan Google’a hiçbir istek gitmez.',
          },
          {
            kind: 'table',
            head: ['Konu', 'Açıklama'],
            rows: [
              ['Erişilen veri', 'Uygulamanın Drive’daki gizli klasöründeki kendi dosyaları ve bağlı hesabın e-posta adresi.'],
              [
                'Kullanımı',
                'Klasöre cihazlarına giden mühürlü eşitleme mesajları ve bu cihazın Drive’dan okuduğunu gösteren küçük bir işaret yazılır; mesajlar alıcı cihaz işlediğinde silinir. Alıcının kasası kilitliyse mesaj alınınca silinmez, üstündeki tür «alındı» olarak değiştirilir (gönderen cihaz ulaştığını böyle görür) ve kasa açılınca silinir. Her mesajın üstünde alıcı ve gönderen cihazın kimliği açık durur (cihazın adı değil, anahtarlarından türeyen rastgele görünen bir değer): Google hangi cihazdan hangi cihaza ne zaman, ne boyutta mesaj gittiğini ve kilitliyken alınan mesajın ne zaman işaretlenip silindiğini (yani o cihazın kasasının yaklaşık ne zaman açıldığını) görebilir, içini göremez. E-posta adresi yalnızca Ayarlar’da hangi hesabın bağlı olduğunu göstermek için kullanılır.',
              ],
              [
                'Saklanması',
                'Mesajlar alıcı cihaz işleyene kadar senin Drive’ında durur (kasası kilitliyken alınan mesaj, kasası açılana kadar). Google’ın verdiği oturum anahtarları yalnızca o cihazda saklanır: iPhone’da ve iPad’de Anahtar Zinciri’nde, Android’de Google Play hizmetlerinde, bilgisayarda işletim sisteminin şifrelemesiyle.',
              ],
              [
                'Paylaşımı',
                'Hiç kimseyle paylaşılmaz, bize ulaşmaz, satılmaz; reklam için ya da yapay zekâ modellerini eğitmek için kullanılmaz. Mesajların içi mühürlü olduğu için Google da biz de okuyamayız.',
              ],
              [
                'Silinmesi',
                'Bağlantıyı kestiğinde uygulama klasördeki işaretini, bu cihazın kutusunu ve bu cihazdaki Google erişimini siler; diğer cihazların bağlantısı sürer. İzni bütün cihazlardan istediğin an [Google hesabının üçüncü taraf bağlantıları]({googleConnections}) sayfasından da kaldırabilirsin.',
              ],
            ],
          },
          {
            kind: 'p',
            text: 'Codeyzer Pass’in Google API’lerinden aldığı bilgileri kullanması ve başka bir uygulamaya aktarması, Sınırlı Kullanım şartları dahil [Google API Hizmetleri Kullanıcı Verileri Politikası]({googleUserDataPolicy})’na uygundur.',
          },
        ],
      },
      {
        id: 'connections',
        heading: 'Uygulamanın bağlandığı adresler',
        blocks: [
          { kind: 'p', text: 'Codeyzer Pass yalnızca şunlara bağlanır, başka hiçbir adrese istek göndermez:' },
          {
            kind: 'ul',
            items: [
              '**Eşleşmiş cihazların**, aynı yerel ağda.',
              '**Apple iCloud**, Apple cihazlarında, iCloud ile eşitleme açıksa.',
              '**Google** (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`), yalnızca Google Drive’ı bağladıysan.',
              '**GitHub** (`api.github.com`, `github.com` ve dosyalar için `release-assets.githubusercontent.com`), güncellemeler için. Mac, Windows ve Linux uygulamasında açılışta ve 6 saatte bir sürüm listesine bakılır, yeni sürüm yalnızca sen istersen alınır. iPhone, iPad ve Android uygulamasında açılışta ve uygulamaya döndüğünde, en çok 12 saatte bir, mağazada yayındaki sürümleri yazan küçük bir dosya alınır (yalnızca `github.com` ve `release-assets.githubusercontent.com`; dosyada sürüm numaralarından başka bir şey yoktur); güncellemeyi mağaza kurar. Android’de uygulamayı Google Play ya da AppGallery dışından kurduysan bu denetim hiç yapılmaz. Ayarlar › Hakkında › “Güncellemeleri kendiliğinden kontrol et” kapalıyken yalnızca sen kontrol edince bağlanır. Cihazda kasa kurulmadan hiçbir şey denetlenmez: bu politikayı onayladığın karşılama ekranı hiçbir istek göndermez. GitHub her istekte olduğu gibi IP adresini ve istenen dosyayı (masaüstünde platform ve sürüm) görür; istekte hesap, çerez ya da cihaza özgü bir kimlik yoktur, kasandan hiçbir şey gitmez.',
              '**Kayıtlarındaki siteler**, simgelerini göstermek için. Simge aracı bir servisten değil, doğrudan sitenin kendisinden alınır: yalnızca sitenin ana sayfası ve simge dosyası istenir; adresin yolu ve sorgusu ya da çerez gönderilmez, yalnızca herkese açık adreslere gidilir. Her site ziyaretinde olduğu gibi site IP adresini görür. Chrome eklentisi bu istekleri yapmaz, simgeyi Chrome’un kendi önbelleğinden alır. Ayarlar › Genel › “Site simgelerini göster” kapalıyken bu istekler o cihazdan hiç gitmez; ayar her cihazda ayrıdır.',
              '**Codeyzer’ın geri bildirim sunucusu** (`feedback.codeyzer.com`), yalnızca Mac, Windows ya da Linux uygulamasından bir geri bildirim gönderdiğinde (aşağıda: “Geri bildirim”). Başka hiçbir zaman bu adrese bağlanılmaz.',
            ],
          },
          {
            kind: 'p',
            text: 'Telemetri, analitik ya da başka bir servis yoktur. Bunu bir ağ izleme aracıyla (Little Snitch ya da LuLu gibi) kendin de görebilirsin.',
          },
          {
            kind: 'p',
            text: '**Mağaza değerlendirmesi (iPhone, iPad, Android):** uygulama bir süre kullanıldıktan sonra, bir işin iyi bittiği anda (örneğin bir kaydı kaydettiğinde) ve seyrek, mağazanın kendi değerlendirme penceresinin açılmasını ister: App Store, Google Play ya da AppGallery (uygulamayı hangisinden kurduysan). Pencereyi gösterip göstermemeye mağaza karar verir. Uygulama bunun için hiçbir yere bağlanmaz; verdiğin puan ve yorum doğrudan mağazaya gider, uygulama ne onları ne de pencerenin gösterilip gösterilmediğini görür, bize de bir şey gelmez. Ne zaman sorulacağını belirleyen sayaçlar (kaç gün kullanıldığı, son sorulduğu zaman) yalnızca o cihazdadır.',
          },
        ],
      },
      {
        id: 'permissions',
        heading: 'İzinler',
        blocks: [
          {
            kind: 'table',
            head: ['İzin', 'Neden'],
            rows: [
              [
                'Kamera',
                'Yalnızca telefonda ve yalnızca QR kodu okumak için: yeni cihazı eşleştirmek, doğrulama kodu eklemek, Google Authenticator’dan aktarmak. Görüntü cihazda işlenir; kaydedilmez, gönderilmez. Mac, Windows ve Linux uygulaması kamera kullanmaz, kamera izni istemez.',
              ],
              [
                'Yerel ağ',
                'Aynı ağdaki eşleşmiş cihazlarını bulup onlarla eşitlenmek için. Windows’ta bunun için güvenlik duvarında gelen bağlantılara izin istenir.',
              ],
              [
                'Face ID, Touch ID, parmak izi, Windows Hello',
                'Kasanın kilidini açmak için. Doğrulamayı işletim sistemi yapar; biyometrik verin uygulamaya verilmez.',
              ],
              [
                'Yönetici yetkisi (Windows’ta kurulum ve güncellemeler, Linux’ta güncellemeler)',
                'Windows’ta uygulama Program Files’a kurulur: kurulum ve her güncelleme Kullanıcı Hesabı Denetimi penceresiyle yönetici onayı ister. Linux’ta güncelleme paketini sistemin paket yöneticisi kurar; bunun için masaüstünün parola penceresi (polkit) yönetici yetkisi ister. Onayı ve parolayı sistem sorar, uygulama parolayı görmez.',
              ],
              [
                'iCloud ve arka planda yenileme',
                'Apple cihazlarında, evden uzaktayken gelen mesajları almak için. iCloud’un sessiz bildirimi yeni mesaj olduğunda uygulamayı uyandırır; ekranda bildirim gösterilmez.',
              ],
              [
                'Otomatik doldurma',
                'Sistem ayarlarında Codeyzer Pass’i seçersen, dokunduğun giriş alanının sitesi ya da uygulaması uygulamaya bildirilir ve ona uyan hesaplar önerilir. Sistemin öneri listesine yalnızca site ve kullanıcı adı yazılır, parola yazılmaz. Android’de başka bir uygulamada ya da sayfada girdiğin parolayı “Kaydet” dersen, kasan açılana kadar yalnızca bu cihazın anahtarıyla şifreli bekler, sonra kasaya yazılır; hiçbir yere gönderilmez.',
              ],
              [
                'Android’de arka plan işleri',
                'Uygulama kapalıyken bekleyen eşitleme mesajlarını almak için (`RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`, `FOREGROUND_SERVICE`: Android’in iş zamanlayıcısı).',
              ],
              [
                'Android’de `READ_USER_DICTIONARY`',
                'Yalnızca Chrome’un otomatik doldurma ayarını okumak için; Chrome bu ayarı yalnızca bu izni taşıyan uygulamalara verir. Kullanıcı sözlüğün okunmaz.',
              ],
              [
                'Bilgisayarda oturum açılınca başlama',
                'İstersen (Ayarlar › Masaüstü › Girişte başlat): Chrome eklentisi ve diğer cihazların kasayı her zaman bulsun diye.',
              ],
              [
                'Bildirimler (bilgisayarda)',
                'Yalnızca yeni bir tarayıcı bağlanmak istediğinde, onay penceresi gözünden kaçmasın diye: bildirimde tarayıcının adı ve iki ekranda karşılaştıracağın güvenlik kodu yazar. Bildirimi işletim sistemi gösterir, hiçbir yere bir şey gönderilmez; Mac ilk bildirimde izin sorabilir, izin vermesen de onay penceresi açılır.',
              ],
            ],
          },
        ],
      },
      {
        id: 'extension',
        heading: 'Chrome eklentisi',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Eklenti kasayı tutmaz. Yalnızca aynı bilgisayardaki Codeyzer Pass uygulamasıyla, Chrome’un yerel mesajlaşmasıyla (native messaging) konuşur; internete bağlanmaz. İlk bağlantıda bilgisayardaki uygulamada onayın istenir.',
              'Giriş alanlarını bulup doldurmak için açtığın sayfaların formlarını okur; bu yüzden bütün sitelerde çalışma izni ister. Sayfanın içeriği hiçbir yere gönderilmez.',
              'Bir sitede giriş yaptığında parolayı kaydetmeyi önermek için girdiğin kullanıcı adını ve parolayı en çok iki dakika, Chrome’un bellekteki deposunda tutar; kaydedersen bilgisayardaki kasaya yazılır, kaydetmezsen silinir.',
              'Chrome’un deposunda yalnızca bilgisayardaki uygulamayla eşleşmenin anahtarı ve “bu sitede sorma” listen durur.',
              'Bilgisayardaki uygulama, bağladığın tarayıcıların adını ve bağlama zamanını (eşleşme anahtarının kendisini değil, özetini) ve bağlanmamış bir eklentinin yalnızca son ulaştığı anı (kasa ekranı eklentiyi kurmak yerine bağlamayı önersin diye; 30 günden eskisi sayılmaz) o bilgisayarda tutar. Bunlar hiçbir yere gönderilmez; bu cihazdaki kasayı silince gider.',
              'Sen düğmeye basarsan, Chrome’un kendi parola kaydetme ve form doldurma ayarlarını kapatmak için izin ister.',
              'Eklentinin sayfalardan okuduğu bilgiler yalnızca parolalarını doldurmak ve kaydetmek için kullanılır; satılmaz, reklam için kullanılmaz, kimseye aktarılmaz.',
            ],
          },
        ],
      },
      {
        id: 'backup',
        heading: 'Yedek, içe aktarma ve pano',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Şifreli yedek, seçtiğin parolayla şifrelenmiş tek bir dosyadır ve yalnızca senin seçtiğin yere kaydedilir. Bize hiç gelmez; parolası olmadan açılamaz.',
              '**Tarayıcıdan parola aktarma:** tarayıcının (Chrome, Brave, Edge, Safari) dışa aktardığı parola dosyasını (CSV) seçersen uygulama onu yalnızca o cihazda, bellekte okur; dosyanın içeriği hiçbir yere gönderilmez, uygulama dosyanın bir kopyasını da yazmaz. Kasaya yalnızca senin onayladığın yeni kayıtlar eklenir. Tarayıcının verdiği dosyada parolalar şifrelenmemiş olarak durur: aktarma bitince dosyayı silmeni hatırlatırız.',
              'Kopyaladığın parola, seçtiğin sürenin sonunda ve kasa kilitlenince panodan silinir. iPhone’da, iPad’de ve Mac’te yalnız o cihazın panosunda kalır, diğer Apple cihazlarına geçmez; Windows’ta pano geçmişine ve bulut panosuna gitmez; Android’de gizli olarak işaretlenir. Chrome eklentisinde kopyalamayı bilgisayarındaki uygulama yapar.',
            ],
          },
        ],
      },
      {
        id: 'deletion',
        heading: 'Saklama ve silme',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Kayıtların sen silene kadar cihazlarında durur. Bir kaydı sildiğinde silme diğer cihazlarına da eşitlenir; silinen kayıt her cihazında 30 gün, kasanın anahtarıyla şifreli olarak Ayarlar › Yedekleme ve aktarma › Son silinenler’de kalır, sonra kendiliğinden silinir. Oradan geri yükleyebilir ya da hemen kalıcı olarak silebilirsin.',
              'Ayarlar › Bu cihaz › “Bu cihazdaki kasayı sil” kasanı o cihazdan siler; diğer cihazlarındakine dokunmaz.',
              'Bir cihazı Cihazlar listesinden çıkardığında onun iCloud’daki ve Google Drive’daki kutusu da silinir.',
              'iCloud’daki ve Google Drive’daki mesajlar alıcı cihaz işlediğinde silinir (kasası kilitliyken aldığı mesaj, kasası açılınca). Kalanları iCloud ayarlarındaki depolama yönetiminden ve Google Drive’ın ayarlarındaki “Uygulamaları yönet” bölümünden (“Gizli uygulama verilerini sil”) silebilirsin.',
              'Bize gönderdiğin geri bildirimler ve e-postalar dışında bizde senin hakkında saklanan bir kayıt yoktur. Onların silinmesini ya da bir kopyasını istersen [{supportEmail}]({supportMailto}) adresine yaz.',
            ],
          },
        ],
      },
      {
        id: 'website',
        heading: 'Web sitesi',
        blocks: [
          {
            kind: 'p',
            text: 'Bu bölüm yalnızca bu siteyi, pass.codeyzer.com’u kapsar. **Codeyzer Pass uygulamaları ve Chrome eklentisi analitik içermez;** sitenin ziyaret ölçümü uygulamayı nasıl kullandığın hakkında hiçbir şey öğrenmez.',
          },
          {
            kind: 'p',
            text: 'Site Cloudflare’de barındırılır; Cloudflare siteyi sunmak ve saldırılara karşı korumak için bağlantı bilgilerini (IP adresi gibi) işler ve buna [Cloudflare’in gizlilik politikası]({cloudflarePrivacy}) uygulanır. Site reklam göstermez ve başka bir sitenin yazı tipini kullanmaz. Dil menüsünde seçtiğin dili ve ölçüm için verdiğin kararı tarayıcında hatırlar; bunlar çerez değildir, tarayıcının deposunda durur ve hiçbir yere gönderilmez.',
          },
          {
            kind: 'p',
            text: '**Ziyaret ölçümü yalnızca onay verirsen çalışır.** Siteyi ilk açtığında sayfanın altında Google Analytics için onayın sorulur; “Reddet” ile “Kabul et” aynı ağırlıktadır. Seçim yapmadan da siteyi kullanabilirsin: kabul etmedikçe ölçüm yapılmaz. Onay vermezsen ya da tarayıcında betikler kapalıysa Google Analytics’in kodu hiç yüklenmez, Google’a hiçbir istek gitmez ve çerez yazılmaz. Onay verirsen Google Analytics şunları toplar:',
          },
          {
            kind: 'ul',
            items: [
              'Görüntülenen sayfalar, sayfada geçen süre ve sayfanın ne kadarının kaydırıldığı, siteye nereden gelindiği (yönlendiren site ve kampanya etiketi) ve siteden çıkan bağlantılara tıklamalar.',
              'Tarayıcı, işletim sistemi, cihaz türü, ekran boyutu ve dil.',
              'Kaba konum: IP adresinden çıkarılan ülke ve şehir. Google Analytics IP adresini kaydetmez ve saklamaz.',
              'Yalnızca bu siteye ait iki çerezle tarayıcına yazılan rastgele bir ziyaretçi kimliği (aşağıdaki tablo). Bu kimlik adınla, e-posta adresinle ya da uygulamadaki herhangi bir şeyle eşleştirilmez.',
            ],
          },
          {
            kind: 'table',
            head: ['Çerez', 'Amacı ve süresi'],
            rows: [
              ['`_ga`', 'Ziyaretçileri birbirinden ayıran rastgele kimlik. Son ziyaretten itibaren 2 yıl.'],
              ['`_ga_<kimlik>`', 'Oturumun durumunu tutar. Son ziyaretten itibaren 2 yıl.'],
            ],
          },
          {
            kind: 'p',
            text: '**Dayanak:** Ölçüm yalnızca onayına dayanır: KVKK’da açık rıza (madde 5/1), GDPR’da rıza (madde 6/1-a). Çerezlerin tarayıcına yazılması da onaya bağlıdır. Onay vermemek siteyi kullanmanı hiçbir biçimde kısıtlamaz.',
          },
          {
            kind: 'p',
            text: '**Google’ın rolü:** Bu ölçümde veri sorumlusu Codeyzer Pass’in geliştiricisi **{developerName}**, Google ise Google Analytics’i onun adına ve Google’ın veri işleme şartlarıyla sunan veri işleyendir. Reklam kişiselleştirmesi, Google sinyalleri ve Google’la veri paylaşımı kapalıdır; veriler reklam için kullanılmaz, kimseye satılmaz. Veriler Google’ın ABD dahil başka ülkelerdeki sunucularında işlenebilir; Google LLC, AB’den ABD’ye aktarım için AB-ABD Veri Gizliliği Çerçevesi’nde sertifikalıdır. Ayrıntılar: [Google’ın iş ortağı sitelerden gelen verileri nasıl kullandığı]({googlePartnerSites}).',
          },
          {
            kind: 'p',
            text: '**Saklama:** Ziyaretlere ait ayrıntılı veriler Google Analytics’te 2 ay saklanır, sonra silinir; günlük ziyaret sayısı gibi toplu sayılar raporlarda daha uzun kalabilir. Çerezler tarayıcında yukarıdaki süre boyunca ya da onayını geri çekene kadar durur.',
          },
          {
            kind: 'p',
            text: '**Onayı geri çekmek:** Kararını istediğin an sayfanın altındaki **Çerez tercihleri** ile değiştirebilirsin. Onayını geri çekersen ölçüm durur ve Google Analytics çerezleri tarayıcından silinir; önceden toplanan veriler yukarıdaki süre dolunca silinir. Tarayıcının site verilerini silmek de kararını sıfırlar; site bir sonraki ziyaretinde yeniden sorar.',
          },
          {
            kind: 'p',
            text: '**Hakların:** KVKK’nın 11. maddesi ve GDPR uyarınca verilerinin işlenip işlenmediğini öğrenme, onlara erişme, düzeltilmelerini ya da silinmelerini isteme ve işlenmelerine itiraz etme hakların vardır; talebini [{supportEmail}]({supportMailto}) adresine yaz. Ölçüm kayıtları adınla eşleşmediği için onları sana bağlayamayabiliriz; onayını geri çekmek ve çerezleri silmek en kısa yoldur. Kişisel Verileri Koruma Kurumu’na ya da bulunduğun ülkenin veri koruma kurumuna şikâyette de bulunabilirsin.',
          },
        ],
      },
      {
        id: 'children',
        heading: 'Çocuklar',
        blocks: [{ kind: 'p', text: 'Codeyzer Pass, çocuklar dahil hiç kimseden kendiliğinden kişisel veri toplamaz; bize yalnızca kendi isteğiyle gönderilen geri bildirim ulaşır.' }],
      },
      {
        id: 'feedback',
        heading: 'Geri bildirim',
        blocks: [
          {
            kind: 'p',
            text: 'Mac, Windows ve Linux uygulamasında Ayarlar › Destek › “Geri bildirim gönder” ile bize uygulamanın içinden yazabilirsin. Veri **yalnızca Gönder’e bastığında** gönderilir:',
          },
          {
            kind: 'ul',
            items: [
              'Yazdığın metin.',
              'E-posta adresin: isteğe bağlı, yalnızca cevap istersen.',
              'Ekran görüntüsü: isteğe bağlı, yalnızca kendin eklersen. Uygulama ekranının görüntüsünü kendisi almaz; eklediğin görüntüyü göndermeden önce görür, istersen kaldırırsın. Görüntü küçültülüp yeniden kodlanır; içindeki konum ve cihaz bilgisi gibi ek veriler atılır.',
              'Uygulamanın sürümü ve dili, işletim sisteminin hangisi olduğu ve sürümü.',
            ],
          },
          {
            kind: 'p',
            text: 'Kasandan, cihazlarının listesinden ya da ayarlarından **hiçbir şey gönderilmez.** Ekran görüntüsü eklersen göndermeden önce içinde parolan ya da başkalarının görmesini istemediğin bir bilgi olmadığına bak.',
          },
          {
            kind: 'p',
            text: '**Nereye:** Geri bildirimin şifreli bağlantıyla (HTTPS), Cloudflare üzerinden geliştiricinin kendi sunucusuna gider: `feedback.codeyzer.com`. IP adresin kaydedilmez; yalnızca kötüye kullanımı sınırlamak için sunucunun belleğinde kullanılır. Cloudflare bağlantı bilgilerini işler; buna [Cloudflare’in gizlilik politikası]({cloudflarePrivacy}) uygulanır. Geri bildirimler kimseyle paylaşılmaz, satılmaz ve reklam için kullanılmaz. Gönderilemezse uygulama onu hiçbir yere kaydetmez: yazdıkların pencerede kalır, yeniden deneyebilirsin.',
          },
          {
            kind: 'p',
            text: '**Saklama:** Geri bildirimini yanıtlamak ve uygulamayı geliştirmek için gerektiği sürece saklarız; silinmesini istersen [{supportEmail}]({supportMailto}) adresine yaz, sileriz.',
          },
          {
            kind: 'p',
            text: '**Telefonlarda** (iPhone ve Android) uygulama geri bildirim göndermez: Ayarlar › Destek › “Bize e-posta yaz” e-posta uygulamanı açar; alıcı, konu, uygulamanın sürümü ve işletim sisteminin adı önceden yazılı gelir. Postayı sen gönderirsin; bize ne ulaştığı aşağıda, “Destek yazışmaları” bölümünde.',
          },
        ],
      },
      {
        id: 'support-mail',
        heading: 'Destek yazışmaları',
        blocks: [
          {
            kind: 'p',
            text: 'Bize e-posta yazarsan e-posta adresini ve iletini yalnızca sana cevap vermek için kullanır, kimseyle paylaşmayız. İletin e-posta hizmet sağlayıcımızın sunucularında saklanır; silinmesini istersen yazman yeter. Bize parolanı, yedek dosyanı ya da kasanın ekran görüntüsünü gönderme.',
          },
        ],
      },
      {
        id: 'changes',
        heading: 'Değişiklikler',
        blocks: [
          {
            kind: 'p',
            text: 'Uygulama yeni bir veri işlerse, yeni bir adrese bağlanırsa ya da yeni bir izin isterse bu sayfa önceden güncellenir; tarih en üstte yazar.',
          },
        ],
      },
      {
        id: 'contact',
        heading: 'İletişim',
        blocks: [
          {
            kind: 'p',
            text: 'Codeyzer Pass, **{developerName}** tarafından geliştirilir. Bu politika ya da gizliliğin hakkında her sorun için bize yaz: [{supportEmail}]({supportMailto}).',
          },
        ],
      },
    ],
  },

  support: {
    meta: {
      title: 'Destek · Codeyzer Pass',
      description:
        'Codeyzer Pass desteği: bize e-postayla ulaş. Cihazlar birbirini bulmadığında, otomatik doldurma görünmediğinde ya da bir cihazını kaybettiğinde ne yapacağın.',
    },
    h1: 'Destek',
    lead: 'Codeyzer Pass hakkında her soru ve sorun için bize e-posta yaz. Aşağıda en sık karşılaşılan durumların çözümleri var.',
    contact: {
      title: 'Bize yaz',
      note: 'Türkçe ya da İngilizce yazabilirsin. Cihazını, işletim sisteminin sürümünü ve ne olduğunu anlat. Parolalarını, yedek dosyanı ya da kasanın ekran görüntüsünü gönderme; bunları hiçbir zaman istemeyiz.',
    },
    sections: [
      {
        id: 'pairing',
        heading: 'Cihazlarım birbirini bulmuyor',
        blocks: [
          {
            kind: 'ul',
            items: [
              'İki cihaz da aynı Wi-Fi ağında olmalı. Misafir ağları ve bazı modemlerin istemci yalıtımı ayarı cihazların birbirini görmesini engeller.',
              'iPhone’da ve Mac’te yerel ağ izni açık olmalı: iPhone’da Ayarlar › Gizlilik ve Güvenlik › Yerel Ağ, Mac’te Sistem Ayarları › Gizlilik ve Güvenlik › Yerel Ağ.',
              'Windows’ta güvenlik duvarı uygulamanın gelen bağlantılarına izin vermeli.',
              'Uygulamada Ayarlar › İzinler, eşitlemeyi durduran izinleri gösterir ve dokununca ilgili ayarı açar.',
            ],
          },
        ],
      },
      {
        id: 'away',
        heading: 'Evden uzaktayken eşitlenmiyor',
        blocks: [
          {
            kind: 'ul',
            items: [
              'iPhone, iPad ve Mac arasında: cihazlarda aynı Apple hesabıyla iCloud’a giriş yapılmış ve Ayarlar › Eşitleme › “iCloud ile her yerden eşitle” açık olmalı. iCloud depolaman dolarsa uygulama Ayarlar › İzinler’de uyarır.',
              'Android ve Windows cihazlarla: her cihazda Ayarlar › Eşitleme › “Google Drive ile her yerden eşitle”yi aynı Google hesabıyla aç.',
              'Bir kaydın hangi cihazlara ulaştığını, kaydın ayrıntısındaki eşitleme etiketine dokunarak görebilirsin.',
            ],
          },
        ],
      },
      {
        id: 'autofill',
        heading: 'Otomatik doldurma görünmüyor',
        blocks: [
          {
            kind: 'ul',
            items: [
              'iPhone ve iPad: Ayarlar › Genel › Otomatik Doldurma ve Parolalar’da Codeyzer Pass’i aç.',
              'Android: Codeyzer Pass’i otomatik doldurma hizmeti olarak seç. Chrome’da ayrıca Ayarlar › Otomatik doldurma hizmetleri › “Başka bir hizmet kullanarak otomatik doldur”u seç. Uygulamada Ayarlar › İzinler › Otomatik doldurma seni bu ayarlara götürür.',
              'Mac: Sistem Ayarları › Genel › Otomatik Doldurma ve Parolalar’da Codeyzer Pass’i aç.',
              'Chrome eklentisi: bilgisayardaki Codeyzer Pass açık olmalı; eklenti ilk bağlandığında uygulamada onay ister. Eklentiyi yeni kurduysan açık sekmeleri yenile.',
            ],
          },
        ],
      },
      {
        id: 'lost-device',
        heading: 'Bir cihazımı kaybettim',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Kasası açık başka bir cihazında Cihazlar’da kaybolan cihazı seç ve **Listeden çıkar**’a dokun: ona artık yeni parola gitmez, iCloud’daki ve Google Drive’daki kutusu silinir.',
              'Kaybolan cihazın gördüğü parolalar onda kalır; önemli hesaplarının parolalarını sitelerinde değiştirmeni öneririz.',
              'Kasan diğer cihazlarında durur; yeni telefonunu QR koduyla eklersin.',
            ],
          },
        ],
      },
      {
        id: 'unlock',
        heading: 'Kasanın kilidi açılmıyor',
        blocks: [
          {
            kind: 'p',
            text: 'Kasayı Face ID, Touch ID, parmak izi, Windows Hello ya da cihazının parolası açar. Cihazının parolasını ya da ekran kilidini kaldırırsan işletim sistemi kasanın anahtarını da siler; uygulama bunu kilit ekranında söyler.',
          },
          {
            kind: 'p',
            text: 'O zaman kasayı bu cihazdan silip kasası açık başka bir cihazından yeniden ekleyebilir ya da şifreli yedeğinden geri yükleyebilirsin.',
          },
        ],
      },
      {
        id: 'backup',
        heading: 'Yedek almak ve geri yüklemek',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Ayarlar › Yedekleme ve aktarma › **Şifreli yedek oluştur**, kasanın tamamını seçtiğin parolayla şifrelenmiş tek bir dosyaya kaydeder. Parolayı unutursan yedek açılamaz; biz de açamayız.',
              'Geri yüklemek için ilk açılışta ya da Ayarlar › Yedekleme ve aktarma’da **Yedekten geri yükle**’yi seç, dosyayı ve parolasını ver.',
              'Yedeğini uygulama olmadan da açabilirsin: uygulama, yedek açıcıyı yedeğin yanına kaydeder (yedekten sonra **Açıcıyı da kaydet** ya da Ayarlar › Yedekleme ve aktarma › **Yedek açıcıyı kaydet**). Açıcı tarayıcında çalışan tek bir dosyadır: ağa bağlanmaz; yedeği parolasıyla açar, kayıtlarını ve doğrulama kodlarını yalnız ekranda gösterir, dışarı bir şey yazmaz.',
            ],
          },
        ],
      },
      {
        id: 'delete',
        heading: 'Verilerimi silmek istiyorum',
        blocks: [
          {
            kind: 'ul',
            items: [
              'Ayarlar › Bu cihaz › **Bu cihazdaki kasayı sil**, kasanı o cihazdan siler. Bütün cihazlarından silince kasan tamamen gider.',
              'iCloud’daki ve Google Drive’daki mesajlar alıcı cihaz işledikçe silinir. Kalanları iCloud ayarlarındaki depolama yönetiminden ve Google Drive’ın ayarlarındaki “Uygulamaları yönet” bölümünden silebilirsin.',
              'Bizde senin hakkında bir kayıt yoktur. Ayrıntılar: [Gizlilik politikası]({privacyPath}).',
            ],
          },
        ],
      },
      {
        id: 'security',
        heading: 'Güvenlik açığı bildirmek',
        blocks: [
          {
            kind: 'p',
            text: 'Bir güvenlik açığı bulduysan herkese açık bir yerde paylaşmadan [{supportEmail}]({securityMailto}) adresine, konu satırına “Güvenlik” yazarak bildir. Etkilenen sürümü ve platformu, açığı yeniden üretme adımlarını ve etkisini ekle. 7 gün içinde cevap veririz; doğrulanan açık düzeltilmeden ayrıntı paylaşılmaz. Bu iletişim bilgisi sitenin [security.txt]({securityTxtPath}) dosyasında da yazılı.',
          },
        ],
      },
    ],
  },
};
