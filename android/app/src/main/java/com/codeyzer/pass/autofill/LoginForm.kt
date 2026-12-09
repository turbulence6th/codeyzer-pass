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
)

/** Doldurulacak alanlar: kullanıcı adı ya da parola yoksa null. */
data class LoginForm(val username: Int?, val password: Int?)

/**
 * Kaydedilecek alanlar (SaveInfo): formun türü, kullanıcı adı, girişte parola ya da üyelikte ve değiştirmede yeni parola
 * (password), değiştirmede mevcut parola (current).
 */
data class SaveForm(val kind: LoginKind, val username: Int?, val password: Int, val current: Int? = null)

/**
 * Giriş formunun alanları, Chrome eklentisinin alan bulucusuyla (src/contentScript/fields.ts) aynı ilkelerle: önce sistemin
 * ve sayfanın ipuçları (autofillHints, autocomplete), sonra alan türü, en son ad ve yer tutucu. Adlar sözcüklere bölünür ve
 * eklentinin listeleriyle karşılaştırılır (inceleme bulgusu O8): sözcüğün parçasına bakılınca passenger, passport, compass
 * parola, "SMS şifresi" kod kutusu parola, "Kullanıcı kodu" kullanıcı adı değil, "hesap no" (IBAN) kullanıcı adı
 * sayılıyordu. Parola türündeki SMS, tek kullanımlık şifre ve kart güvenlik kodu kutuları da parola sayılmaz (NOT_PASSWORD). Yeni parola alanı doldurulmaz. Birden çok parola kutusu olan ekran kayıt ya da parola değiştirme
 * formudur: yalnız mevcut parola kutusu belliyse (ipucu, "mevcut", "eski" gibi sözcükler ya da her kutusu ipuçlu formda
 * yeni olmayan tek kutu) o doldurulur, değilse parola doldurulmaz (kayıt formunda e-posta yine doldurulabilir,
 * eklentideki gibi). Arama, bülten, alıcı ve tek kullanımlık kod kutuları kullanıcı adı sayılmaz. Açık ipucu olan kullanıcı adı alanı sırasından bağımsız seçilir: bazı web görünümleri (LinkedIn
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
    private val CAMEL = Regex("([a-zçğıöşü0-9])([A-ZÇĞİÖŞÜ])")
    private val MARKS = Regex("[\\u0300-\\u036f]")
    private val SEPARATORS = Regex("[^a-z0-9]+")

    fun parse(fields: List<FormField>): LoginForm? {
        val candidates = fields.filter { it.visible }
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
    fun saveForm(fields: List<FormField>): SaveForm? {
        val candidates = fields.filter { it.visible }
        val secrets = candidates.filter { isPassword(it) }
        val first = secrets.firstOrNull() ?: return null
        val username = usernameFor(candidates, first)?.index
        if (secrets.size == 1) return SaveForm(if (isNewPassword(first)) LoginKind.KAYIT else LoginKind.GIRIS, username, first.index)
        val current = secrets.firstOrNull { isCurrentPassword(it) } ?: secrets.takeIf { it.size >= 3 && it.none(::hasPasswordHint) }?.first()
            ?: return SaveForm(LoginKind.KAYIT, username, first.index)
        val password = secrets.first { it !== current }
        return SaveForm(LoginKind.DEGISTIR, username, password.index, current.index)
    }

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

    /** Kullanıcı adı olabilecek kutu: parola, tek kullanımlık kod, arama, bülten ya da e-posta alıcısı kutusu değil. */
    private fun isUsernameCandidate(field: FormField): Boolean {
        if (isPassword(field) || hasOneTimeHint(field) || isNotPassword(field)) return false
        if (type(field).let { it == "search" || it == "hidden" || it == "checkbox" || it == "radio" || it == "submit" }) return false
        val tokens = fieldWords(field)
        return !isOneTimeCode(field, tokens) && !matches(SEARCH_WORDS, tokens) && !matches(NEWSLETTER_WORDS, tokens) &&
            !matches(RECIPIENT_WORDS, tokens) && !matches(ONE_TIME_WORDS, tokens)
    }

    /** Kullanıcı adı ipucu taşıyan aday: sistemin ya da sayfanın ipucu, e-posta türü ya da kullanıcı adı sözcükleri. */
    private fun isUsername(field: FormField): Boolean {
        if (!isUsernameCandidate(field)) return false
        if (hasUsernameHint(field) || type(field) == "email") return true
        val variation = field.inputType and VARIATION_MASK
        if (field.inputType and CLASS_MASK == CLASS_TEXT && (variation == TEXT_EMAIL || variation == TEXT_WEB_EMAIL)) return true
        return matches(USERNAME_WORDS, fieldWords(field))
    }

    private fun hasOneTimeHint(field: FormField): Boolean =
        field.hints.any { it.contains("otp") || it == "one-time-code" } || "one-time-code" in autocomplete(field)

    /** Kod kutusu sözcükleri (NOT_PASSWORD): girişin sözcükleri alanın sözcüklerinde sırayla ve yan yana. */
    private fun isNotPassword(field: FormField): Boolean {
        val tokens = fieldWords(field)
        return NOT_PASSWORD.any { parts ->
            (0..tokens.size - parts.size).any { start -> parts.indices.all { wordMatches(parts[it], tokens[start + it]) } }
        }
    }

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

    /** Alanı tarif eden metinler: kaynak adı, yer tutucusu ve web sayfasındaki adı, kimliği, yer tutucusu. */
    private fun fieldWords(field: FormField): List<String> =
        words(field.idEntry, field.hint, field.html["name"], field.html["id"], field.html["placeholder"])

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
