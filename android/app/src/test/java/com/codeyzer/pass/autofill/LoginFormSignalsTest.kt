package com.codeyzer.pass.autofill

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

// InputType sabitleri (android.text.InputType): sınıf | çeşit
private const val TEXT = 0x01
private const val PASSWORD = TEXT or 0x80
private const val EMAIL = TEXT or 0x20
private const val NUMBER_PASSWORD = 0x02 or 0x10
private const val NUMBER = 0x02
private const val PHONE = 0x03
private const val MULTI_LINE = TEXT or 0x20000

/**
 * Giriş formu olmayan ekranlar (23 Aralık 2026 incelemesi): kart formu, ödeme adresi, iletişim ve "parolamı unuttum"
 * formlarında öneri ve kaydetme önerisi çıkmamalı; çok adımlı girişin ilk adımı çalışmaya devam etmeli.
 */
class LoginFormSignalsTest {
    private fun none(fields: List<FormField>, activity: String? = null) {
        assertNull(fields.toString(), LoginFormParser.parse(fields, activity))
        assertNull(fields.toString(), LoginFormParser.saveForm(fields))
    }

    // 1. Kart formları: kart numarası kullanıcı adı, güvenlik kodu parola sayılıyor, kaydetme önerisi çıkıyordu

    @Test
    fun `sistemin kart ipuçlu formunda ne doldurma ne kaydetme olmalı`() {
        none(
            listOf(
                FormField(0, hints = listOf("creditcardnumber"), inputType = NUMBER),
                FormField(1, inputType = NUMBER_PASSWORD, idEntry = "et_security", hint = "Güvenlik numarası"),
            )
        )
        none(
            listOf(
                FormField(0, inputType = TEXT, hint = "Kart sahibi"),
                FormField(1, hints = listOf("creditcardexpirationdate"), inputType = NUMBER),
                FormField(2, hints = listOf("creditcardsecuritycode"), inputType = NUMBER_PASSWORD),
            )
        )
    }

    @Test
    fun `sayfanın cc- autocomplete'li kart formunda ne doldurma ne kaydetme olmalı`() {
        none(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "cardnumber", "autocomplete" to "cc-number")),
                FormField(1, html = mapOf("type" to "password", "name" to "sec", "autocomplete" to "cc-csc")),
            )
        )
        none(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "f1", "autocomplete" to "cc-name")),
                FormField(1, html = mapOf("type" to "text", "name" to "f2", "autocomplete" to "cc-exp")),
                FormField(2, html = mapOf("type" to "password", "name" to "f3")),
            )
        )
    }

    @Test
    fun `Chrome'un kart türü ve kart sözcükleri de kart formu sayılmalı`() {
        // Chrome alanın sezdiği türünü "ua-autofill-hints" niteliğiyle bildirir
        none(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "f1", "ua-autofill-hints" to "CREDIT_CARD_NUMBER")),
                FormField(1, html = mapOf("type" to "password", "name" to "f2")),
            )
        )
        none(
            listOf(
                FormField(0, inputType = NUMBER, hint = "Kart numarası"),
                FormField(1, inputType = NUMBER_PASSWORD, hint = "Güvenlik numarası"),
            )
        )
    }

    @Test
    fun `bankanın TC kimlik ya da kart numarasıyla giriş formu giriş sayılmalı`() {
        // Tek kutu iki kimliği alır: kullanıcı adı sözcüğü olan kutu kart kutusu değildir
        val bank = listOf(
            FormField(0, html = mapOf("type" to "text", "name" to "txtUser", "label" to "TC Kimlik No / Kart No")),
            FormField(1, html = mapOf("type" to "password", "name" to "txtPass", "label" to "Şifre")),
        )
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(bank))
        assertEquals(SaveForm(LoginKind.GIRIS, 0, 1), LoginFormParser.saveForm(bank))
        assertEquals(
            LoginForm(0, 1),
            LoginFormParser.parse(listOf(FormField(0, inputType = NUMBER, hint = "Müşteri No / Kart No"), FormField(1, inputType = NUMBER_PASSWORD, hint = "Şifre"))),
        )
        // "TCKN | Kart ile" sekmeleri: ekran dışındaki sekmenin kart kutusu da görünür sayılır; parola kutusu olan formda kart
        // kutusu yalnız kullanıcı adı sayılmaz
        val tabs = listOf(
            FormField(0, inputType = NUMBER, idEntry = "et_tckn", hint = "TC Kimlik No"),
            FormField(1, inputType = NUMBER, idEntry = "et_card", hint = "Kart Numarası"),
            FormField(2, inputType = NUMBER_PASSWORD, idEntry = "et_password", hint = "Şifre"),
        )
        assertEquals(LoginForm(0, 2), LoginFormParser.parse(tabs))
        assertEquals(SaveForm(LoginKind.GIRIS, 0, 2), LoginFormParser.saveForm(tabs))
        // Chrome'un sezdiği kart türü kimlik sözcüğünü geçersiz kılmaz; "Account number" (IBAN) kimlik sözcüğü değildir
        val guessed = listOf(
            FormField(0, html = mapOf("type" to "text", "name" to "f1", "label" to "TC Kimlik / Kart No", "ua-autofill-hints" to "CREDIT_CARD_NUMBER")),
            FormField(1, html = mapOf("type" to "password", "name" to "f2")),
        )
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(guessed))
        // Sayfanın açık kart ipucu kimlik sözcüğünden önce gelir
        none(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "uyeKart", "label" to "Üye kart numarası", "autocomplete" to "cc-number")),
                FormField(1, html = mapOf("type" to "password", "name" to "cvc2", "autocomplete" to "cc-csc")),
            )
        )
        // E-posta ya da telefonla birlikte kart numarası diyen birleşik giriş kutusu (24 Aralık 2026 incelemesi)
        for (label in listOf("Card number or email", "E-posta ya da kart numarası", "Telefon veya kart no")) {
            val combined = listOf(FormField(0, inputType = TEXT, hint = label), FormField(1, inputType = PASSWORD, hint = "Şifre"))
            assertEquals(label, LoginForm(0, 1), LoginFormParser.parse(combined))
            assertEquals(label, LoginForm(0, null), LoginFormParser.parse(listOf(FormField(0, inputType = TEXT, hint = label)), "com.ornek.app.LoginActivity"))
        }
        // Kart numarası ve açıkça parola denen kutu: kartla giriş
        val card = listOf(FormField(0, inputType = TEXT, hint = "Card number"), FormField(1, inputType = PASSWORD, hint = "Password"))
        assertEquals(LoginForm(null, 1), LoginFormParser.parse(card))
    }

    // 2. Tek kullanıcı adı, e-posta ya da telefon kutusu: adres, kart, mesaj ya da "parolamı unuttum" işareti varsa giriş değil

    @Test
    fun `ödeme adresi formunun telefon ve e-posta kutusu kullanıcı adı sayılmamalı`() {
        none(
            listOf(
                FormField(0, inputType = TEXT, hint = "Ad Soyad"),
                FormField(1, inputType = TEXT, hints = listOf("postaladdress"), hint = "Adres"),
                FormField(2, inputType = PHONE, hint = "Cep telefonu"),
            )
        )
        none(
            listOf(
                FormField(0, inputType = TEXT, hint = "Açık adres"),
                FormField(1, inputType = TEXT, hint = "İlçe"),
                FormField(2, inputType = EMAIL, hint = "E-posta"),
            )
        )
        none(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "line1", "autocomplete" to "shipping street-address")),
                FormField(1, html = mapOf("type" to "tel", "name" to "phone", "autocomplete" to "shipping tel")),
            )
        )
        none(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "f1", "ua-autofill-hints" to "ADDRESS_HOME_LINE1")),
                FormField(1, html = mapOf("type" to "email", "name" to "email")),
            )
        )
    }

    @Test
    fun `iletişim formunun e-posta kutusu kullanıcı adı sayılmamalı`() {
        none(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "name")),
                FormField(1, html = mapOf("type" to "email", "name" to "email")),
                FormField(2, html = mapOf("type" to "textarea", "name" to "body")),
            )
        )
        none(listOf(FormField(0, inputType = EMAIL, hint = "E-posta"), FormField(1, inputType = MULTI_LINE, idEntry = "et_body")))
        none(listOf(FormField(0, inputType = EMAIL, hint = "E-posta"), FormField(1, inputType = TEXT, hint = "Mesajınız")))
        none(listOf(FormField(0, html = mapOf("type" to "email", "name" to "email")), FormField(1, tag = "textarea", html = mapOf("name" to "x"))))
    }

    @Test
    fun `parolamı unuttum formunun e-posta kutusu kullanıcı adı sayılmamalı`() {
        // Formun adı, kutunun adı ya da ekranın (etkinliğin) adı
        none(listOf(FormField(0, html = mapOf("type" to "email", "name" to "email"), form = mapOf("id" to "forgot-password-form"))))
        none(listOf(FormField(0, html = mapOf("type" to "email", "name" to "resetEmail"))))
        none(listOf(FormField(0, inputType = EMAIL, hint = "E-posta")), activity = "com.ornek.app.ForgotPasswordActivity")
        none(listOf(FormField(0, inputType = EMAIL, hint = "E-posta")), activity = "com.ornek.app.SifremiUnuttumActivity")
        // Bülten formu: formun adından
        none(listOf(FormField(0, html = mapOf("type" to "email", "name" to "email"), form = mapOf("name" to "newsletter"))))
        // Chrome'un bildirdiği etiket de sözcüklere girer
        none(listOf(FormField(0, html = mapOf("type" to "email", "name" to "email", "label" to "Bültenimize kaydolun"))))
    }

    @Test
    fun `çok adımlı girişin ilk adımı ve adres sözcüklü e-posta kutusu çalışmaya devam etmeli`() {
        assertEquals(LoginForm(0, null), LoginFormParser.parse(listOf(FormField(0, html = mapOf("type" to "email", "autocomplete" to "username")))))
        assertEquals(LoginForm(0, null), LoginFormParser.parse(listOf(FormField(0, inputType = EMAIL, hint = "E-posta")), "com.ornek.app.LoginActivity"))
        // "E-posta adresiniz" adres kutusu değildir (bülten sözcüğü yoksa çok adımlı girişten ayırt edilemez)
        assertEquals(LoginForm(0, null), LoginFormParser.parse(listOf(FormField(0, inputType = EMAIL, hint = "E-posta adresiniz"))))
        assertEquals(LoginForm(0, null), LoginFormParser.parse(listOf(FormField(0, html = mapOf("type" to "email", "name" to "email_address")))))
        // Giriş ekranındaki "Şifremi unuttum" bağlantısı alan değildir; parolalı giriş formu adres kutusu olsa da doldurulur
        assertEquals(
            LoginForm(1, 2),
            LoginFormParser.parse(
                listOf(
                    FormField(0, inputType = TEXT, hint = "Adres"),
                    FormField(1, inputType = EMAIL, hint = "E-posta"),
                    FormField(2, inputType = PASSWORD, hint = "Şifre"),
                )
            )
        )
    }

    @Test
    fun `paket adındaki ya da adresin sorgusundaki ödeme sözcüğü giriş ekranını gölgelememeli`() {
        val email = listOf(FormField(0, inputType = EMAIL, hint = "E-posta"))
        assertEquals(LoginForm(0, null), LoginFormParser.parse(email, "com.ornek.payment.LoginActivity"))
        assertEquals(true, LoginFormParser.read(email, "com.ornek.payment.LoginActivity").confident)
        val web = { action: String -> listOf(FormField(0, html = mapOf("type" to "email", "name" to "email"), form = mapOf("action" to action))) }
        assertEquals(LoginForm(0, null), LoginFormParser.parse(web("/login?next=/checkout")))
        assertEquals(LoginForm(0, null), LoginFormParser.parse(web("https://payment.ornek.com/signin?return=%2Fodeme#fatura")))
        // Ekranın kendi adı ve adresin yolu hâlâ sayılır
        none(email, "com.ornek.app.CheckoutActivity")
        none(web("/checkout/guest?login=1"))
    }

    @Test
    fun `adında giriş de geçen abone ve ödeme ekranı giriş sayılmalı`() {
        // 24 Aralık 2026 incelemesi: "Abone Girişi" formu ve abone, ödeme girişi ekranları giriş dışı sözcükle düşüyordu
        val web = listOf(FormField(0, html = mapOf("type" to "text", "name" to "username", "label" to "Kullanıcı adı"), form = mapOf("id" to "aboneGirisForm")))
        assertEquals(LoginForm(0, null), LoginFormParser.parse(web))
        val email = listOf(FormField(0, inputType = EMAIL, hint = "E-posta"))
        assertEquals(LoginForm(0, null), LoginFormParser.parse(email, "com.ornek.app.SubscriberLoginActivity"))
        assertEquals(LoginForm(0, null), LoginFormParser.parse(email, "com.ornek.app.PaymentLoginActivity"))
        // Parola sıfırlama giriş sözcüğüne yenilmez
        none(email, "com.ornek.app.LoginForgotPasswordActivity")
        none(listOf(FormField(0, html = mapOf("type" to "email", "name" to "email"), form = mapOf("id" to "login-reset-form"))))
    }

    // Uyan hesap yokken "Codeyzer Pass ile doldur" ancak giriş formu olduğundan eminken (kullanıcının kararı, 23 Aralık 2026)

    @Test
    fun `parola kutusu ya da açık giriş işareti olan form emin sayılmalı`() {
        val password = listOf(FormField(0, inputType = EMAIL, hint = "E-posta"), FormField(1, inputType = PASSWORD, hint = "Şifre"))
        assertEquals(true, LoginFormParser.read(password).confident)
        // Kayıt formu: parola doldurulmaz ama parola kutusu var
        assertEquals(true, LoginFormParser.read(listOf(FormField(0, inputType = EMAIL), FormField(1, inputType = PASSWORD), FormField(2, inputType = PASSWORD))).confident)
        // Çok adımlı girişin ilk adımı: sayfanın ya da sistemin ipucu, kutunun, formun ya da ekranın adı
        assertEquals(true, LoginFormParser.read(listOf(FormField(0, html = mapOf("type" to "email", "autocomplete" to "username")))).confident)
        assertEquals(true, LoginFormParser.read(listOf(FormField(0, hints = listOf("username")))).confident)
        assertEquals(true, LoginFormParser.read(listOf(FormField(0, html = mapOf("type" to "text", "name" to "login")))).confident)
        assertEquals(true, LoginFormParser.read(listOf(FormField(0, html = mapOf("type" to "email", "name" to "email"), form = mapOf("id" to "sign-in-form")))).confident)
        assertEquals(true, LoginFormParser.read(listOf(FormField(0, inputType = EMAIL, hint = "E-posta")), "com.ornek.app.ui.LoginActivity").confident)
        assertEquals(true, LoginFormParser.read(listOf(FormField(0, inputType = PHONE, hint = "Telefon")), "com.ornek.banka.GirisActivity").confident)
    }

    @Test
    fun `işaretsiz tek e-posta ya da telefon kutusu emin sayılmamalı`() {
        val email = LoginFormParser.read(listOf(FormField(0, inputType = EMAIL, hint = "E-posta adresiniz")))
        assertEquals(LoginForm(0, null), email.login)
        assertEquals(false, email.confident)
        assertEquals(false, LoginFormParser.read(listOf(FormField(0, inputType = PHONE, hint = "Cep telefonu"))).confident)
        assertEquals(false, LoginFormParser.read(listOf(FormField(0, html = mapOf("type" to "email", "name" to "email", "autocomplete" to "email")))).confident)
        assertEquals(false, LoginFormParser.read(emptyList()).confident)
    }
}
