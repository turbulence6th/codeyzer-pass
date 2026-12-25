package com.codeyzer.pass.autofill

/**
 * Ekrandaki bir metin alanı: sistemin verdiği yapıdan (AssistStructure) çıkarılır, sınansın diye düz model. Alanın
 * kendisini servis tutar (AutofillId), burada yalnızca sırası vardır.
 */
data class FormField(
    val index: Int,
    /** autofillHints, küçük harfle (ör. "username", "password", "newpassword") */
    val hints: List<String> = emptyList(),
    val inputType: Int = 0,
    /** Görünümün kaynak adı (ör. "et_password"). */
    val idEntry: String? = null,
    /** Alanın ipucu metni (yer tutucu). */
    val hint: String? = null,
    /** Web sayfasındaki alanın HTML nitelikleri (type, name, id, autocomplete): adları küçük harfle, değerleri sayfadaki yazımıyla. */
    val html: Map<String, String> = emptyMap(),
    val visible: Boolean = true,
    /** Web sayfasındaki alanın etiketi (input, textarea); bilinmiyorsa null. */
    val tag: String? = null,
    /** Alanın içinde durduğu web formunun nitelikleri (name, id, action): adları küçük harfle. */
    val form: Map<String, String> = emptyMap(),
    /** Alanın formu (ScreenFields): web sayfasında en yakın form ya da belge, uygulamada pencere. */
    val group: Int = 0,
    /** Doldurma isteğini açan, odaktaki alan. */
    val focused: Boolean = false,
    /** Alanın boyutu (piksel); bilinmiyorsa null. */
    val width: Int? = null,
    val height: Int? = null,
    /** Web kutusu web görünümünün (ya da onu taşıyan bir görünümün) bütün boyutunda bildirildi (ScreenFields). */
    val fillsView: Boolean = false,
    /** Alanın belgesinin alan adı ve şeması (en yakın üst düğümün webDomain'i, webScheme'i); uygulamanın kendi alanında null. */
    val domain: String? = null,
    val scheme: String? = null,
)

/** Doldurulacak alanlar: kullanıcı adı ya da parola yoksa null. */
data class LoginForm(val username: Int?, val password: Int?)

/**
 * Kaydedilecek alanlar (SaveInfo): formun türü, kullanıcı adı, girişte parola ya da üyelikte ve değiştirmede yeni parola
 * (password), değiştirmede mevcut parola (current).
 */
data class SaveForm(val kind: LoginKind, val username: Int?, val password: Int, val current: Int? = null)

/**
 * Ekranın formu (LoginFormParser.read): doldurulacak ve kaydedilecek alanlar; confident: giriş formu olduğundan emin
 * (parola kutusu var ya da giriş olduğu açık), uyan hesap yokken de "Codeyzer Pass ile doldur" önerilir.
 */
data class ScreenForms(
    val login: LoginForm?,
    val save: SaveForm?,
    val confident: Boolean = false,
    val domain: String? = null,
    val scheme: String? = null,
) {
    companion object {
        val NONE = ScreenForms(null, null)
    }
}

/**
 * Giriş formunun alanları, Chrome eklentisinin alan bulucusuyla (src/contentScript/fields.ts) aynı ilkelerle: önce sistemin
 * ve sayfanın ipuçları (autofillHints, autocomplete), sonra alan türü, en son ad ve yer tutucu. Adlar sözcüklere bölünür ve
 * eklentinin listeleriyle karşılaştırılır (inceleme bulgusu O8): sözcüğün parçasına bakılınca passenger, passport, compass
 * parola, "SMS şifresi" kod kutusu parola, "Kullanıcı kodu" kullanıcı adı değil, "hesap no" (IBAN) kullanıcı adı
 * sayılıyordu. Parola türündeki SMS, tek kullanımlık şifre ve kart güvenlik kodu kutuları da parola sayılmaz (NOT_PASSWORD). Yeni parola alanı doldurulmaz. Birden çok parola kutusu olan ekran kayıt ya da parola değiştirme
 * formudur: yalnız mevcut parola kutusu belliyse (ipucu, "mevcut", "eski" gibi sözcükler ya da her kutusu ipuçlu formda
 * yeni olmayan tek kutu) o doldurulur, değilse parola doldurulmaz (kayıt formunda e-posta yine doldurulabilir,
 * eklentideki gibi). Arama, bülten, alıcı, tek kullanımlık kod, kart ve adres kutuları kullanıcı adı sayılmaz. Kart formu ne
 * doldurulur ne kaydedilir; tek kullanıcı adı kutusu adres, mesaj ya da parola sıfırlama işareti olan formda giriş sayılmaz
 * (read). Ekran formlarına ayrılır (ScreenFields), odaktaki alanın formu okunur. Açık ipucu olan kullanıcı adı alanı sırasından bağımsız seçilir: bazı web görünümleri (LinkedIn
 * uygulamasının giriş sayfası) alanları sisteme parola önce gelecek sırayla bildirir; ipucu yoksa parolanın önündeki
 * alanlara bakılır.
 */
object LoginFormParser {
    // EditorInfo/InputType sabitleri (android.text.InputType): sınama düz Kotlin'de çalışsın diye burada
    private const val CLASS_MASK = 0x0000000f
    private const val VARIATION_MASK = 0x00000ff0
    private const val CLASS_TEXT = 0x00000001
    private const val CLASS_NUMBER = 0x00000002
    private const val CLASS_PHONE = 0x00000003
    private const val TEXT_PASSWORD = 0x00000080
    private const val TEXT_VISIBLE_PASSWORD = 0x00000090
    private const val TEXT_WEB_PASSWORD = 0x000000e0
    private const val TEXT_EMAIL = 0x00000020
    private const val TEXT_WEB_EMAIL = 0x000000d0
    private const val NUMBER_PASSWORD = 0x00000010
    private const val TEXT_FLAG_MULTI_LINE = 0x00020000

    // Sözcük listeleri eklentinin Türkçe ve İngilizce sözcüklerinden (src/contentScript/keywords/tr.ts, en.ts; eklentinin diğer
    // dilleri burada yok): "*" ile bitenler önek, diğerleri tam sözcük. Tam sözcük, "pass"ın passenger'ı, "pin"in shipping'i
    // tutmasını engeller.
    private val PASSWORD_WORDS = listOf("password*", "passwd*", "passcode*", "parola*", "sifre*", "pass", "pwd", "pw")
    private val USERNAME_WORDS = listOf(
        "user*", "login*", "email*", "mail", "posta", "eposta*", "account*", "kullanici*", "kimlik*", "tckn", "tc",
        "tcno", "identifier", "uid", "phone", "telefon*", "gsm", "musteri*", "customer*", "member*", "uye*",
    )
    private val SEARCH_WORDS = listOf("search*", "query", "q", "s", "ara", "arama", "find", "keyword*", "filter*")
    private val RECIPIENT_WORDS = listOf("recipient*", "alici*", "kime", "cc", "bcc")
    private val NEWSLETTER_WORDS = listOf("newsletter*", "subscribe*", "subscription*", "abone*", "bulten*", "ebulten*")
    /** Gizli ama parola olmayan kutular: kullanıcı adı da sayılmaz. */
    private val ONE_TIME_WORDS = listOf("otp", "totp", "captcha*", "verification", "dogrulama*", "sms", "cvv", "cvc", "pin", "secret*")
    private val NEW_PASSWORD_WORDS = listOf("new", "yeni", "confirm*", "tekrar*", "repeat*", "again", "retype", "verify")
    private val CURRENT_PASSWORD_WORDS = listOf("current", "old", "mevcut", "eski", "simdiki")
    private val OTP_WORDS = listOf(
        "otp", "totp", "mfa", "tfa", "2fa", "authenticator*", "twofactor*", "onetime*", "dogrulama*", "verification*", "authcode",
        "otpcode", "mfacode",
    )
    /** Birleşik metinde aranan ifadeler: "one-time code", "Doğrulama kodu", "Tek kullanımlık şifre". */
    private val OTP_PHRASES = listOf(
        "onetimecode", "onetimepassword", "twofactor", "verificationcode", "securitycode", "authenticationcode", "dogrulamakod",
        "guvenlikkod", "tekkullanimlik",
    )
    private val CODE_WORDS = listOf("code", "kod", "kodu", "token", "pin")
    /**
     * Parola türünde olsa da parola olmayan kutular (eklentinin `notPassword`'ü: src/contentScript/keywords/en.ts ve tr.ts; 9 Aralık
     * 2026, CHROME_EKLENTISI.md 6.2): SMS şifresi, tek kullanımlık şifre, doğrulama kodu, kart güvenlik kodu. Sayfanın ya da
     * sistemin parola ipucu olsa da ne parola ne kullanıcı adıdır: doldurulmaz, kaydedilmez (bir bankanın SMS adımındaki
     * `type=password autocomplete=new-password` kutusu üyelik sanılıp kaydetme önerisi çıkarıyordu). Boşluklu giriş yan yana
     * sözcüklerdir ("one time": one, time; birleşik metinde aranmaz, "phone time" tutmaz), "*" önek.
     */
    private val NOT_PASSWORD = listOf(
        "sms*", "otp*", "totp*", "mfa*", "tfa", "2fa*", "twofactor*", "onetime*", "one time", "authenticator*", "verification code*",
        "security code*", "authentication code*", "two factor code*", "cvv*", "cvc*",
        "tek kullanimlik", "dogrulama kod*", "guvenlik kod*", "onay kod*",
    ).map { it.split(' ') }
    private val NOT_OTP_WORDS = listOf(
        "promo*", "coupon*", "kupon*", "discount*", "indirim*", "voucher*", "gift*", "hediye*", "referral*", "referans*", "invite*",
        "davet*", "zip*", "postal*", "postcode", "posta", "country", "ulke*", "area", "captcha*", "search*", "ara", "arama",
    )
    /** Kart kutusu sözcükleri (yan yana; "*" önek). */
    private val CARD_PHRASES = listOf(
        "card number*", "card no", "cardnumber*", "ccnumber*", "cc number*", "cc num*", "credit card*", "creditcard*", "kart numara*",
        "kart no", "kredi kart*", "cardholder*", "card holder*", "kart sahibi", "expiry*", "expiration*", "son kullanma*", "cvv*", "cvc*",
        "cvn",
    ).map { it.split(' ') }
    /**
     * Kimlik sözcükleri (eklentinin `identity`'si: src/contentScript/keywords/tr.ts, en.ts): kart sözcüğüyle aynı kutuda geçse
     * de kutu kullanıcı adıdır. E-posta ve telefon da ("Card number or email": birleşik giriş kutusu; 24 Aralık 2026 incelemesi);
     * hesap girmez ("Account number (IBAN)").
     */
    private val IDENTITY_WORDS = listOf(
        "kullanici*", "kimlik*", "tckn", "tc", "tcno", "musteri*", "uye*", "user*", "customer*", "member*", "email*", "mail", "phone",
        "posta", "eposta*", "telefon*", "gsm",
    )
    private val ADDRESS_WORDS = listOf(
        "adres*", "address*", "street*", "sokak*", "cadde*", "mahalle*", "ilce*", "city", "sehir", "zip*", "postcode", "postal*",
    )
    private val POSTAL_CODE = listOf(listOf("posta", "kod*"))
    private val ADDRESS_AUTOCOMPLETE = setOf("street-address", "postal-code", "country", "country-name", "shipping", "billing")
    private val MAIL_WORDS = listOf("mail", "email*", "eposta*", "posta")
    private val MESSAGE_WORDS = listOf("mesaj*", "message*", "comment*", "yorum*", "konu", "subject")
    /** Kutunun adında parola sıfırlama: "resetEmail", "forgot_email". */
    private val RESET_WORDS = listOf("forgot*", "reset*", "recover*", "unuttum*", "sifirla*")
    /** Formun ya da ekranın adında giriş olmayan iş: parola sıfırlama, bülten, iletişim, ödeme, adres, yorum. */
    private val NOT_LOGIN_SCREEN_WORDS = RESET_WORDS + listOf(
        "newsletter*", "subscri*", "abone*", "bulten*", "ebulten*", "contact*", "iletisim*", "checkout*", "odeme*", "payment*",
        "shipping*", "billing*", "teslimat*", "fatura*", "adres*", "address*", "comment*", "yorum*", "feedback*",
    )
    /** Formun, ekranın ya da kutunun adında giriş: kutusu tek olsa da giriş formudur. */
    private val LOGIN_WORDS = listOf("login*", "signin*", "sign in", "log in", "logon*", "giris*", "oturum*").map { it.split(' ') }
    private val CAMEL = Regex("([a-zçğıöşü0-9])([A-ZÇĞİÖŞÜ])")
    private val MARKS = Regex("[\\u0300-\\u036f]")
    private val SEPARATORS = Regex("[^a-z0-9]+")

    /**
     * Ekranın formu: doldurulacak alanlar (login), kaydedilecek alanlar (save) ve formun giriş formu olduğundan emin olunup
     * olunmadığı (confident). activity: ekranın etkinliğinin sınıf adı (ForgotPasswordActivity gibi); bilinmiyorsa null.
     */
    fun read(fields: List<FormField>, activity: String? = null): ScreenForms {
        // Gerçek boyutu bildirilen giriş kutusu olan formlarda boyutsuz ya da web görünümü boyutundaki kutu gizlidir (hasRealSize);
        // odaktaki kutu değil: kullanıcı ona dokundu (24 Aralık 2026 incelemesi)
        val sized = fields.filter { hasRealSize(it) && isLoginBox(it) }.mapTo(HashSet()) { it.group }
        val usable = fields.filter { it.visible && (it.focused || !(it.group in sized && isSizeHidden(it))) }
        val groups = usable.groupBy { it.group }
        // Odaktaki alanın formu (doldurma isteğini o açtı); odak bilinmiyorsa sonuç veren ilk form. Odaktaki form giriş formu
        // değilse (arama kutusu) başka formun alanları önerilmez
        val focused = fields.firstOrNull { it.focused }
        if (focused != null) return readGroup(groups[focused.group].orEmpty(), activity)
        return groups.values.asSequence().map { readGroup(it, activity) }.firstOrNull { it.login != null || it.save != null } ?: ScreenForms.NONE
    }

    private fun readGroup(group: List<FormField>, activity: String?): ScreenForms {
        // Bir formun alanları tek belgedendir; değilse (olmamalı) iki sitenin alanları karışmasın
        if (group.map { it.domain }.distinct().size > 1) return ScreenForms.NONE
        // Kart formu (kart numarası, son kullanma, güvenlik kodu): ne kullanıcı adı ne parola, kaydetme de önerilmez. Açıkça
        // parola denen kutusu olan formda kart kutusu yalnız kullanıcı adı sayılmaz (bankanın "Kart ile" girişi)
        if (group.any(::isCard) && group.none { isPassword(it) && !isCard(it) && isExplicitPassword(it) }) return ScreenForms.NONE
        val login = loginOf(group)?.takeUnless { it.password == null && !isLoginLike(group, activity) }
        val save = saveOf(group)
        if (login == null && save == null) return ScreenForms.NONE
        val first = group.first()
        return ScreenForms(login, save, confident = login != null && isConfident(group, activity), domain = first.domain, scheme = first.scheme)
    }

    /**
     * Kutunun gerçek boyutu bildirildi mi. Boyutsuz kutu (genişliği ya da yüksekliği 0: sayfanın gizli
     * tuzak kutusu) ve web görünümünün bütün boyutunda bildirilen kutu (GeckoView'in çizilmeyen kutusu: fillsView), formda
     * gerçek boyutu bildirilen bir giriş kutusu (parola, kullanıcı adı adayı ya da adı parola olan kutu) varsa görünmez
     * sayılır. Boyut bildirmeyen tarayıcıda (hepsi 0 ya da bilinmiyor) ve giriş kutularını web görünümü boyutunda bildirilen
     * sayfada (Firefox'ta bankanın sayfası) boyuta bakılmaz; formdaki doğru boyutlu arama ya da bülten kutusu giriş kutularını gizli
     * yapmaz (23 Aralık 2026 incelemesi).
     */
    private fun hasRealSize(field: FormField): Boolean =
        !field.fillsView && (field.width ?: 0) > 0 && (field.height ?: 0) > 0

    /** Boyutu 0 ya da web görünümünün boyutu (boyutu bilinmeyen kutu değil). */
    private fun isSizeHidden(field: FormField): Boolean = field.width == 0 || field.height == 0 || field.fillsView

    private fun isLoginBox(field: FormField): Boolean = isPassword(field) || isUsernameCandidate(field) || isExplicitPassword(field)

    fun parse(fields: List<FormField>, activity: String? = null): LoginForm? = read(fields, activity).login

    fun saveForm(fields: List<FormField>, activity: String? = null): SaveForm? = read(fields, activity).save

    private fun loginOf(candidates: List<FormField>): LoginForm? {
        val secrets = candidates.filter { isPassword(it) }
        // Parola doldurulmayan ekranda (kayıt formu) kullanıcı adı yine aranır
        val password = if (secrets.size <= 1) {
            // Tek parola kutusu: yeni parola kutusuysa doldurulmaz
            secrets.firstOrNull()?.takeUnless { isNewPassword(it) }
        } else {
            // Kayıt ya da parola değiştirme formu: yalnız mevcut parola kutusu belliyse o (inceleme bulgusu O8: ipucusuz kayıt
            // formunun ilk kutusuna kayıtlı parola yazılıyordu)
            secrets.firstOrNull { isCurrentPassword(it) }
                ?: secrets.filter { !isNewPassword(it) }.singleOrNull()?.takeIf { secrets.all { hasPasswordHint(it) } }
        }
        val username = usernameFor(candidates, password)
        if (password == null && username == null) return null
        return LoginForm(username?.index, password?.index)
    }

    /**
     * Kaydedilecek alanlar: Chrome eklentisinin yakalamasındaki türlerle (capture.ts). Tek parola kutusu giriştir, yeni
     * parola kutusuysa üyelik. Birden çok kutuda mevcut parola kutusu belliyse (ipucu ya da "mevcut", "eski" gibi sözcük)
     * parola değiştirmedir: yeni parola ondan başka ilk kutu; belli değilse iki kutu üyeliktir (yeni ve tekrarı), üç ve
     * fazlası değiştirme (mevcut, yeni, tekrarı). Parola kutusu yoksa (çok adımlı girişin ilk adımı) kaydedilmez.
     */
    private fun saveOf(candidates: List<FormField>): SaveForm? {
        val secrets = candidates.filter { isPassword(it) }
        val first = secrets.firstOrNull() ?: return null
        val username = usernameFor(candidates, first)?.index
        if (secrets.size == 1) return SaveForm(if (isNewPassword(first)) LoginKind.KAYIT else LoginKind.GIRIS, username, first.index)
        val current = secrets.firstOrNull { isCurrentPassword(it) } ?: secrets.takeIf { it.size >= 3 && it.none(::hasPasswordHint) }?.first()
            ?: return SaveForm(LoginKind.KAYIT, username, first.index)
        val password = secrets.first { it !== current }
        return SaveForm(LoginKind.DEGISTIR, username, password.index, current.index)
    }

    /**
     * Parolasız form (tek kullanıcı adı, e-posta ya da telefon kutusu) giriş formu olabilir mi: çok adımlı girişin ilk adımı
     * öyledir, ama formda adres, mesaj ya da "parolamı unuttum" kutusu varsa ya da formun ve ekranın adı ödeme, iletişim,
     * bülten, parola sıfırlama diyorsa değildir (ödeme adresinin "Cep telefonu", iletişim formunun e-postası). Adı giriş de
     * diyorsa ("aboneGirisForm", SubscriberLoginActivity, PaymentLoginActivity) giriştir; parola sıfırlama giriş sözcüğüne
     * yenilmez (LoginForgotPasswordActivity; 24 Aralık 2026 incelemesi).
     */
    private fun isLoginLike(group: List<FormField>, activity: String?): Boolean {
        if (group.any { isAddress(it) || isMessage(it) || matches(RESET_WORDS, fieldWords(it)) }) return false
        val context = contextWords(group, activity)
        if (matches(RESET_WORDS, context)) return false
        if (phrase(LOGIN_WORDS, context)) return true
        return !matches(NOT_LOGIN_SCREEN_WORDS, context)
    }

    /**
     * Uyan hesap yokken "Codeyzer Pass ile doldur" önerilecek kadar emin miyiz (kullanıcının kararı, 23 Aralık 2026): formda
     * parola kutusu var, kullanıcı adı kutusunu sistem ya da sayfa açıkça söylüyor (autofillHints, autocomplete "username")
     * ya da kutunun, formun ya da ekranın adı giriş diyor (login, signin, giriş, oturum).
     */
    private fun isConfident(group: List<FormField>, activity: String?): Boolean =
        group.any { isPassword(it) } ||
            group.any { field -> "username" in field.hints || "username" in autocomplete(field) } ||
            phrase(LOGIN_WORDS, contextWords(group, activity)) || group.any { phrase(LOGIN_WORDS, fieldWords(it)) }

    /**
     * Formun (web formunun adı, kimliği, adresinin yolu) ve ekranın (etkinliğin paketsiz sınıf adı) sözcükleri: paket adı
     * (com.ornek.payment.LoginActivity), adresin sunucusu ve sorgusu (/login?next=/checkout) sayılmaz.
     */
    private fun contextWords(group: List<FormField>, activity: String?): List<String> {
        val form = group.flatMap { listOfNotNull(it.form["name"], it.form["id"], it.form["action"]?.let(::actionPath)) }.distinct()
        return words(activity?.substringAfterLast('.'), *form.toTypedArray())
    }

    private val ORIGIN = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://[^/?#]*")

    private fun actionPath(action: String): String = ORIGIN.replace(action, "").substringBefore('?').substringBefore('#').substringBefore(';')

    /** Kullanıcı adı: açık ipucu olan alanlardan parolaya en yakını, yoksa parolanın önündeki alanlar. */
    private fun usernameFor(candidates: List<FormField>, password: FormField?): FormField? {
        val before = candidates.filter { password == null || it.index < password.index }
        // Açık ipucu olan alanlardan parolaya en yakını (aynı sayfada başka bir formun e-posta kutusu olabilir)
        val hinted = candidates.filter { hasUsernameHint(it) && isUsernameCandidate(it) }
        return hinted.minByOrNull { field -> password?.let { kotlin.math.abs(field.index - it.index) } ?: field.index }
            ?: before.lastOrNull { isUsername(it) }
            ?: password?.let { before.lastOrNull { isUsernameCandidate(it) } }
    }

    fun isPassword(field: FormField): Boolean {
        if (hasOneTimeHint(field) || isNotPassword(field)) return false
        if (hasPasswordHint(field) || type(field) == "password") return true
        val variation = field.inputType and VARIATION_MASK
        when (field.inputType and CLASS_MASK) {
            CLASS_TEXT -> if (variation == TEXT_PASSWORD || variation == TEXT_VISIBLE_PASSWORD || variation == TEXT_WEB_PASSWORD) return true
            CLASS_NUMBER -> if (variation == NUMBER_PASSWORD) return true
        }
        // Web alanının türü biliniyorsa adına bakılmaz: "password_hint" adlı metin kutusu parola değildir
        if (type(field) != null) return false
        // Yalnız adına bakılan alan: tek kullanımlık kod kutusu ("SMS şifresi", "Tek kullanımlık şifre") parola değildir
        val tokens = fieldWords(field)
        if (isOneTimeCode(field, tokens) || matches(ONE_TIME_WORDS, tokens)) return false
        return matches(PASSWORD_WORDS, tokens)
    }

    /** Sistemin ya da sayfanın parola dediği kutu (androidx'te "password" ve "newPassword"; web'de autocomplete). */
    private fun hasPasswordHint(field: FormField): Boolean =
        field.hints.any { it == "password" || it == "current-password" || it == "newpassword" || it == "new-password" } ||
            autocomplete(field).any { it == "current-password" || it == "new-password" }

    private fun isCurrentPassword(field: FormField): Boolean =
        "current-password" in field.hints || "current-password" in autocomplete(field) ||
            matches(CURRENT_PASSWORD_WORDS, fieldWords(field))

    /** Yeni parola kutusu: ipucu ya da "yeni", "tekrar", "confirm" gibi sözcükler (mevcut parola sözcüğü önce gelir). */
    private fun isNewPassword(field: FormField): Boolean {
        if (isCurrentPassword(field)) return false
        return field.hints.any { it == "newpassword" || it == "new-password" } || "new-password" in autocomplete(field) ||
            matches(NEW_PASSWORD_WORDS, fieldWords(field))
    }

    /** Sistemin ya da sayfanın açıkça kullanıcı adı dediği alan (autocomplete "username webauthn" gibi birden çok sözcük olabilir). */
    private fun hasUsernameHint(field: FormField): Boolean =
        field.hints.any { it == "username" || it == "emailaddress" || it == "email" } ||
            autocomplete(field).any { it == "username" || it == "email" }

    /**
     * Kullanıcı adı olabilecek kutu: parola, tek kullanımlık kod, arama, bülten ya da e-posta alıcısı kutusu değil. Adı
     * parola olan metin kutusu da değil (e-Devlet'in maskeli "fake_password" kutusu; eklentide parola kutusudur): GeckoView
     * böyle kutuya kendi "username" ipucunu yazıyor, kullanıcı adı parola kutusuna yazılıyordu (23 Aralık 2026, emülatör).
     * Adın son sözcüğü kutuyu anlatır: "passwordless_email", "sifremiUnuttumEposta" e-posta kutusudur, "userPassword" parola.
     */
    private fun isUsernameCandidate(field: FormField): Boolean {
        if (isPassword(field) || hasOneTimeHint(field) || isNotPassword(field) || isCard(field) || isAddress(field)) return false
        if (listOf(field.idEntry, field.html["name"], field.html["id"], field.html["label"]).any(::namesPassword)) return false
        if (type(field).let { it == "search" || it == "hidden" || it == "checkbox" || it == "radio" || it == "submit" }) return false
        val tokens = fieldWords(field)
        return !isOneTimeCode(field, tokens) && !matches(SEARCH_WORDS, tokens) && !matches(NEWSLETTER_WORDS, tokens) &&
            !matches(RECIPIENT_WORDS, tokens) && !matches(ONE_TIME_WORDS, tokens)
    }

    /** Ad parola kutusunu anlatıyor: parola sözcüğü var, ondan sonra kullanıcı adı sözcüğü yok. */
    private fun namesPassword(text: String?): Boolean {
        val tokens = words(text)
        val password = tokens.indexOfLast { token -> PASSWORD_WORDS.any { wordMatches(it, token) } }
        return password >= 0 && tokens.drop(password + 1).none { token -> USERNAME_WORDS.any { wordMatches(it, token) } }
    }

    /** Kullanıcı adı ipucu taşıyan aday: sistemin ya da sayfanın ipucu, e-posta türü ya da kullanıcı adı sözcükleri. */
    private fun isUsername(field: FormField): Boolean {
        if (!isUsernameCandidate(field)) return false
        if (hasUsernameHint(field) || type(field) == "email") return true
        val variation = field.inputType and VARIATION_MASK
        if (field.inputType and CLASS_MASK == CLASS_TEXT && (variation == TEXT_EMAIL || variation == TEXT_WEB_EMAIL)) return true
        return matches(USERNAME_WORDS, fieldWords(field))
    }

    /** Sistemin ya da sayfanın parola ipucu ya da parola sözcüğü olan kutu ("Güvenlik numarası" yazan rakamlı gizli kutu değil). */
    private fun isExplicitPassword(field: FormField): Boolean = hasPasswordHint(field) || matches(PASSWORD_WORDS, fieldWords(field))

    /**
     * Kart kutusu: sistemin kart ipuçları (creditCardNumber, creditCardSecurityCode, creditCardExpiration*), sayfanın
     * autocomplete'i (cc-number, cc-csc, cc-exp...), Chrome'un sezdiği tür (CREDIT_CARD_*) ya da kart sözcükleri. Kimlik
     * sözcüğü (IDENTITY_WORDS) de olan kutu kart kutusu değildir: bankaların "TC Kimlik No / Kart No", "Müşteri No / Kart No" kutusu;
     * yalnız Chrome'un sezdiği türü ve sözcüklerini geçersiz kılar, sistemin ve sayfanın açık kart ipucunu değil (eklentideki gibi).
     */
    private fun isCard(field: FormField): Boolean {
        if (field.hints.any { it.startsWith("creditcard") } || autocomplete(field).any { it.startsWith("cc-") }) return true
        val tokens = fieldWords(field)
        if (matches(IDENTITY_WORDS, tokens)) return false
        return browserTypes(field).any { it.startsWith("credit_card") } || phrase(CARD_PHRASES, tokens)
    }

    /**
     * Adres kutusu: sistemin adres ipuçları (postalAddress, streetAddress, postalCode...), sayfanın autocomplete'i (adres,
     * posta kodu, ülke; shipping ve billing bölümleri), Chrome'un sezdiği tür (ADDRESS_*) ya da adres sözcükleri. "E-posta
     * adresi" adres değildir.
     */
    private fun isAddress(field: FormField): Boolean {
        if (field.hints.any { it != "emailaddress" && (it.contains("postal") || it.contains("address")) }) return true
        if (autocomplete(field).any { it in ADDRESS_AUTOCOMPLETE || it.startsWith("address-") }) return true
        if (browserTypes(field).any { it.startsWith("address_") }) return true
        val tokens = fieldWords(field)
        if (phrase(POSTAL_CODE, tokens)) return true
        val mail = matches(MAIL_WORDS, tokens)
        return !mail && matches(ADDRESS_WORDS, tokens)
    }

    /** Mesaj kutusu: çok satırlı kutu (textarea) ya da mesaj, yorum, konu sözcükleri. */
    private fun isMessage(field: FormField): Boolean =
        field.tag.equals("textarea", ignoreCase = true) || type(field) == "textarea" ||
            (field.inputType and CLASS_MASK == CLASS_TEXT && field.inputType and TEXT_FLAG_MULTI_LINE != 0) ||
            matches(MESSAGE_WORDS, fieldWords(field))

    /** Chrome'un alana sezdiği tür (ua-autofill-hints, crowdsourcing-autofill-hints: CREDIT_CARD_NUMBER, ADDRESS_HOME_LINE1...), küçük harfle. */
    private fun browserTypes(field: FormField): List<String> =
        listOfNotNull(field.html["ua-autofill-hints"], field.html["crowdsourcing-autofill-hints"])
            .flatMap { it.lowercase().split(',', ' ') }.filter { it.isNotEmpty() }

    /** Girişin sözcükleri alanın sözcüklerinde sırayla ve yan yana ("*" önek). */
    private fun phrase(list: List<List<String>>, tokens: List<String>): Boolean = list.any { parts ->
        (0..tokens.size - parts.size).any { start -> parts.indices.all { wordMatches(parts[it], tokens[start + it]) } }
    }

    private fun hasOneTimeHint(field: FormField): Boolean =
        field.hints.any { it.contains("otp") || it == "one-time-code" } || "one-time-code" in autocomplete(field)

    /** Kod kutusu sözcükleri (NOT_PASSWORD): girişin sözcükleri alanın sözcüklerinde sırayla ve yan yana. */
    private fun isNotPassword(field: FormField): Boolean = phrase(NOT_PASSWORD, fieldWords(field))

    /**
     * Doğrulama kodu kutusu mu (fields.ts › oneTimeCodeScore): doğrulama kodu sözcükleri ya da rakam bekleyen "kod" kutusu
     * (kullanıcı adı sözcüğü olmayan: "Müşteri kodu" kullanıcı adıdır). İndirim, posta, ülke kodu gibi kutular sayılmaz.
     */
    private fun isOneTimeCode(field: FormField, tokens: List<String>): Boolean {
        if (matches(NOT_OTP_WORDS, tokens)) return false
        if (matches(OTP_WORDS, tokens)) return true
        val compact = tokens.joinToString("")
        if (OTP_PHRASES.any { compact.contains(it) }) return true
        val inputClass = field.inputType and CLASS_MASK
        val digits = inputClass == CLASS_NUMBER || inputClass == CLASS_PHONE || type(field) == "tel" || type(field) == "number" ||
            field.html["inputmode"]?.lowercase() == "numeric"
        return digits && matches(CODE_WORDS, tokens) && !matches(USERNAME_WORDS, tokens)
    }

    // Nitelik değerleri sayfadaki yazımıyla gelir (ad "userName" sözcüklere bölünebilsin); tür ve autocomplete küçük harfle
    private fun type(field: FormField): String? = field.html["type"]?.lowercase()

    private fun autocomplete(field: FormField): List<String> =
        field.html["autocomplete"]?.lowercase()?.split(' ')?.filter { it.isNotEmpty() }.orEmpty()

    /** Alanı tarif eden metinler: kaynak adı, yer tutucusu ve web sayfasındaki adı, kimliği, yer tutucusu, etiketi (Chrome: label). */
    private fun fieldWords(field: FormField): List<String> =
        words(field.idEntry, field.hint, field.html["name"], field.html["id"], field.html["placeholder"], field.html["label"])

    /**
     * Metni karşılaştırılabilir sözcüklere ayırır (fields.ts › words): "userPassword" → user, password; "ŞİFRENİZ" →
     * sifreniz. Türkçe harfler sadeleşir (ş → s, ı → i); büyük küçük harf ve noktalama fark etmez.
     */
    fun words(vararg texts: String?): List<String> {
        val joined = texts.filterNotNull().filter { it.isNotEmpty() }.joinToString(" ")
        val lower = CAMEL.replace(joined, "$1 $2").lowercase()
        val plain = java.text.Normalizer.normalize(lower, java.text.Normalizer.Form.NFD).replace(MARKS, "").replace('ı', 'i')
        return plain.split(SEPARATORS).filter { it.isNotEmpty() }
    }

    private fun wordMatches(entry: String, token: String): Boolean =
        if (entry.endsWith('*')) token.startsWith(entry.dropLast(1)) else token == entry

    private fun matches(list: List<String>, tokens: List<String>): Boolean = tokens.any { token -> list.any { wordMatches(it, token) } }
}
