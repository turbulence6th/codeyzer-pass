/** Sistemin hızlı yazma önerisi için bir kayıt: site ve kullanıcı adı. Parola ve doğrulama kodu anahtarı hiç girmez. */
export interface AutofillIdentity {
  /** Kasa kaydının kimliği; öneri seçilince uzantı bu kaydı açar. */
  id: string;
  /** Kullanıcı adı; boşsa parola önerisi passwordLabel'la yazılır, o da yoksa yazılmaz. */
  user: string;
  /** Kayıt edilebilir alan adı (us04web.zoom.us → zoom.us); Android'de sadece uygulaması olan kayıtta boş. */
  host: string;
  /** false: kayıtta parola yok (sadece doğrulama kodu); parola önerisi yazılmaz. */
  password?: false;
  /**
   * Kullanıcı adı olmayan, parolası olan kaydın (banka PIN'i gibi) parola önerisinde görünen ad: kaydın adı (iPhone; Android
   * title'ı gösterir). Parola değil.
   */
  passwordLabel?: string;
  /** Doğrulama kodu önerisi (iOS 18): kod alanında gösterilecek ad. */
  otpLabel?: string;
  /** Android: öneride görünen hesap adı (iPhone'da sistem siteyi kendisi yazar). */
  title?: string;
  /** Android: kayda bağlı uygulamalar (paket adları); öneri bu uygulamalarda da çıkar. */
  apps?: string[];
  /** Android: bağlı uygulamaların imza özetleri (paket adı → SHA-256); varsa uygulama ancak imzası tutarsa eşleşir (inceleme bulgusu O11). */
  appCerts?: Record<string, string[]>;
  /**
   * Android: hesap http ile kaydedildi (recordView.ts › savedOverHttp). Şifrelenmemiş sayfada kilit açılmadan sadece
   * bunlar önerilir; https'te kaydedilen hesap orada ancak listeden, onayla doldurulur.
   */
  http?: true;
  /** iOS 17: geçiş anahtarı önerisi (özel anahtar değil, sadece kimliği). */
  passkey?: { rpId: string; userName: string; credentialId: string; userHandle: string };
}

/**
 * Kendi otomatik doldurma ayarı olan tarayıcı (Android: Chrome 135 ve sonrası, aynı ayarı taşıyan Chromium tabanlılar):
 * Otomatik doldurma hizmetleri'nde "Başka bir hizmet kullanarak otomatik doldur" seçilmezse kendi parola yöneticisini
 * kullanır, sistemin hizmetine (Codeyzer Pass) hiç sormaz.
 */
export interface BrowserAutofill {
  /** Paket adı. */
  id: string;
  /** Tarayıcının adı ("Chrome"). */
  name: string;
  /** Doldurmayı sistemin hizmetine bırakıyor mu; yoksa tarayıcı durumunu bildirmiyor (Brave). */
  enabled?: boolean;
}

/**
 * Kullanıcının güvendiği tarayıcı (Android; inceleme bulgusu H22): Google'ın tarayıcı listesindeki kararlı olmayan ya da az
 * bilinen bir tarayıcıya otomatik doldurma ekranında "Bu tarayıcıya güven" denildi. Gösterdiği site adresine güvenilir;
 * izin paket adına ve imza özetine bağlıdır, cihaza özeldir.
 */
export interface ApprovedBrowser {
  /** Paket adı. */
  id: string;
  /** Uygulamanın adı ("Chrome Beta"); kaldırılmışsa paket adı. */
  name: string;
}

/**
 * İşletim sisteminin otomatik doldurması (iOS: AuthenticationServices uzantısı). Parolalar sadece uzantıda, kasa
 * Face ID ile açılınca verilir; uygulama sisteme yalnızca öneri kimliklerini bildirir.
 */
export interface AutofillService {
  readonly supported: boolean;
  /** Android: öneriler uygulamalarda da gösterilir (kaydın uygulaması), hesabın adıyla; sadece uygulaması olan kayıt da önerilir. */
  readonly appSuggestions?: boolean;
  /** iOS: geçiş anahtarları da önerilir (otomatik doldurma uzantısı geçiş anahtarı sağlayıcısıdır). */
  readonly passkeySuggestions?: boolean;
  /**
   * iPhone ve Mac: sistem öneriyi kimliğin alan adında gösterir; bağlı sitelerde (CHROME_EKLENTISI.md 6.15) de çıksın diye
   * kayıt o sitelerin alan adıyla da yazılır, öneride kaydın kendi sitesi görünür. Android sayfayı kendisi eşleştirir.
   */
  readonly linkedSiteIdentities?: boolean;
  /**
   * Android: başka bir uygulamada ya da tarayıcıda girilen parolayı kaydetme önerisi. Servis kaydı kasa kilitliyken bu
   * cihazın açık anahtarına mühürleyip bekletir, uygulama kasa açılınca yazar (src/app/savedLogins.ts).
   */
  readonly saveLogins?: boolean;
  /**
   * Android: servis kaydedilecek bir parola bekletince haber verir. Uygulama açıkken öne gelmeden de olur: giriş ekranı
   * kapanınca Android önceki uygulamayı (Codeyzer Pass) öne getirir ve "Kaydet" onun üstünde çıkar.
   */
  onLoginsPending?(handler: () => void): () => void;
  /** Ayarlar'da Codeyzer Pass otomatik doldurma sağlayıcısı olarak seçili mi. */
  status(): Promise<{ enabled: boolean }>;
  /** Öneri kimliklerini yazar. Otomatik doldurma kapalıyken sistem kabul etmez: false döner. */
  updateIdentities(identities: AutofillIdentity[]): Promise<boolean>;
  /** Otomatik doldurmayı açtırır: iOS 18'de sistem penceresiyle, daha eskide ayarları açarak. Açıldıysa true. */
  requestEnable(): Promise<boolean>;
  /** Sistemin otomatik doldurma ayarlarını açar. */
  openSettings(): Promise<void>;
  /** Kapalı görülen otomatik doldurmanın açıldığı görülünce (durum sorulurken ya da açtırınca) çağrılır. */
  onEnabled(handler: () => void): () => void;
  /** Kendi otomatik doldurma ayarı olan tarayıcılar (Android); başka sistemde boş. */
  browsers(): Promise<BrowserAutofill[]>;
  /** Tarayıcının otomatik doldurma ayarını açar (Chrome'da Otomatik doldurma hizmetleri). */
  openBrowserSettings(id: string): Promise<void>;
  /** Kullanıcının otomatik doldurma ekranında güvendiği tarayıcılar (Android); başka sistemde boş. */
  approvedBrowsers(): Promise<ApprovedBrowser[]>;
  /** Tarayıcıya güveni geri alır: gösterdiği site adresine artık güvenilmez, bir dahaki doldurmada yeniden sorulur. */
  revokeBrowser(id: string): Promise<void>;
}
