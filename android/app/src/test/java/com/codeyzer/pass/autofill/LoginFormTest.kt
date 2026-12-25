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

class LoginFormTest {
    @Test
    fun `uygulamanın ipuçları kullanılmalı`() {
        val form = LoginFormParser.parse(
            listOf(
                FormField(0, hints = listOf("username")),
                FormField(1, hints = listOf("password")),
            )
        )
        assertEquals(LoginForm(0, 1), form)
    }

    @Test
    fun `ipucu olan kullanıcı adı parolanın arkasında bildirilse de seçilmeli (LinkedIn'in web görünümü)`() {
        // Web görünümü alanları sisteme parola önce gelecek sırayla bildiriyor
        val form = LoginFormParser.parse(
            listOf(
                FormField(0, hints = listOf("password")),
                FormField(1, hints = listOf("username")),
            )
        )
        assertEquals(LoginForm(1, 0), form)
        // autocomplete birden çok sözcük olabilir (geçiş anahtarı destekleyen sayfa)
        val web = LoginFormParser.parse(
            listOf(
                FormField(0, html = mapOf("type" to "password", "autocomplete" to "current-password webauthn")),
                FormField(1, html = mapOf("type" to "text", "autocomplete" to "username webauthn")),
            )
        )
        assertEquals(LoginForm(1, 0), web)
    }

    @Test
    fun `ipucu yoksa alan türü ve adı yeterli olmalı`() {
        val form = LoginFormParser.parse(
            listOf(
                FormField(0, inputType = TEXT, idEntry = "search_box", hint = "Ara"),
                FormField(1, inputType = EMAIL, idEntry = "et_email"),
                FormField(2, inputType = PASSWORD, idEntry = "et_pass"),
            )
        )
        assertEquals(LoginForm(1, 2), form)
    }

    @Test
    fun `Türkçe adlar ve PIN gibi rakamlı parola tanınmalı`() {
        val form = LoginFormParser.parse(
            listOf(
                FormField(0, inputType = TEXT, hint = "T.C. Kimlik No"),
                FormField(1, inputType = NUMBER_PASSWORD, hint = "Şifre"),
            )
        )
        assertEquals(LoginForm(0, 1), form)
    }

    @Test
    fun `kullanıcı adı belirsizse parolanın hemen önündeki metin kutusu alınmalı`() {
        val form = LoginFormParser.parse(
            listOf(
                FormField(0, inputType = TEXT, idEntry = "field_a"),
                FormField(1, inputType = TEXT, idEntry = "field_b"),
                FormField(2, inputType = PASSWORD),
            )
        )
        assertEquals(LoginForm(1, 2), form)
    }

    @Test
    fun `web sayfasında autocomplete ve tür kullanılmalı, yeni parola alanı doldurulmamalı`() {
        val login = LoginFormParser.parse(
            listOf(
                FormField(0, html = mapOf("type" to "email", "name" to "login")),
                FormField(1, html = mapOf("type" to "password", "autocomplete" to "current-password")),
            )
        )
        assertEquals(LoginForm(0, 1), login)
        // Kayıt formu: yalnızca yeni parola alanları
        val signUp = LoginFormParser.parse(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "q", "placeholder" to "search")),
                FormField(1, html = mapOf("type" to "password", "autocomplete" to "new-password")),
            )
        )
        assertNull(signUp)
    }

    @Test
    fun `parola değiştirme formunda mevcut parola alanı seçilmeli`() {
        val form = LoginFormParser.parse(
            listOf(
                FormField(0, html = mapOf("type" to "password", "autocomplete" to "current-password", "name" to "old")),
                FormField(1, html = mapOf("type" to "password", "autocomplete" to "new-password")),
                FormField(2, html = mapOf("type" to "password", "autocomplete" to "new-password")),
            )
        )
        assertEquals(LoginForm(null, 0), form)
    }

    @Test
    fun `çok adımlı girişin ilk adımında sadece kullanıcı adı doldurulmalı`() {
        val form = LoginFormParser.parse(listOf(FormField(0, inputType = EMAIL, hint = "E-posta")))
        assertEquals(LoginForm(0, null), form)
    }

    @Test
    fun `görünmeyen alan, tek kullanımlık kod ve arama kutusu seçilmemeli`() {
        assertNull(LoginFormParser.parse(listOf(FormField(0, hints = listOf("password"), visible = false))))
        assertNull(LoginFormParser.parse(listOf(FormField(0, inputType = TEXT, hint = "Doğrulama kodu"))))
        assertNull(LoginFormParser.parse(listOf(FormField(0, html = mapOf("type" to "search", "name" to "user")))))
        // Web alanının türü biliniyorsa adı parola gibi olsa da metin kutusu parola sayılmaz
        assertNull(LoginFormParser.parse(listOf(FormField(0, html = mapOf("type" to "text", "name" to "password_hint")))))
    }

    @Test
    fun `adlar eklentideki gibi sözcüklere bölünmeli`() {
        assertEquals(listOf("user", "password"), LoginFormParser.words("userPassword"))
        assertEquals(listOf("sifreniz"), LoginFormParser.words("ŞİFRENİZ"))
        assertEquals(listOf("kullanici", "adi", "e", "posta"), LoginFormParser.words("KULLANICI ADI", null, "E-posta"))
        assertEquals(listOf("txt", "user", "name"), LoginFormParser.words("txtUserName"))
    }

    // Inceleme bulgusu O8: sözcüğün parçasına bakılınca bu kutular parola ya da kullanıcı adı sayılıyordu
    @Test
    fun `sözcüğün parçası parola ya da kullanıcı adı sayılmamalı (passenger, passport, compass, hesap no)`() {
        assertNull(LoginFormParser.parse(listOf(FormField(0, inputType = TEXT, idEntry = "passenger_name"))))
        assertNull(LoginFormParser.parse(listOf(FormField(0, inputType = TEXT, hint = "Passport number"))))
        assertNull(LoginFormParser.parse(listOf(FormField(0, inputType = TEXT, idEntry = "compass_heading"))))
        // IBAN formunun "Hesap no" kutusu
        assertNull(LoginFormParser.parse(listOf(FormField(0, inputType = TEXT, hint = "Hesap no"))))
        // Bölünen ad yine tanınır
        val form = LoginFormParser.parse(
            listOf(
                FormField(0, inputType = TEXT, idEntry = "etUserName"),
                FormField(1, inputType = TEXT, idEntry = "txt_password"),
            )
        )
        assertEquals(LoginForm(0, 1), form)
    }

    @Test
    fun `tek kullanımlık kod kutusu parola sayılmamalı ("SMS şifresi", "Tek kullanımlık şifre")`() {
        assertNull(LoginFormParser.parse(listOf(FormField(0, inputType = NUMBER, hint = "SMS şifresi"))))
        assertNull(LoginFormParser.parse(listOf(FormField(0, inputType = TEXT, hint = "Tek kullanımlık şifre"))))
        // Kod ipucu taşıyan gizli kutu da parola değildir
        assertNull(LoginFormParser.parse(listOf(FormField(0, hints = listOf("smsotpcode"), inputType = NUMBER_PASSWORD))))
        assertNull(LoginFormParser.parse(listOf(FormField(0, html = mapOf("type" to "password", "autocomplete" to "one-time-code")))))
    }

    // 9 Aralık 2026, eklentideki düzeltmenin aynısı (CHROME_EKLENTISI.md 6.2): parola türündeki SMS şifresi, tek kullanımlık
    // şifre, doğrulama kodu ve kart güvenlik kodu kutusu ne parola ne kullanıcı adıdır: doldurulmaz, kaydedilmez
    @Test
    fun `parola türündeki SMS şifresi kutusu doldurulmamalı ve kaydedilmemeli (bankanın ikinci adımı)`() {
        // Sayfanın işaretlemesi: type=password, autocomplete=new-password; tek "yeni parola" kutusu üyelik sanılıyordu
        val sms = FormField(
            0,
            html = mapOf(
                "type" to "password", "autocomplete" to "new-password", "id" to "SMSPassword", "name" to "SmsPassword",
                "placeholder" to "Sms Şifresi",
            ),
        )
        assertNull(LoginFormParser.parse(listOf(sms)))
        assertNull(LoginFormParser.saveForm(listOf(sms)))
        // Uygulamaların ve sayfaların parola türündeki kod kutuları: sistemin parola ipucu olsa da
        val codes = listOf(
            FormField(0, inputType = PASSWORD, idEntry = "et_sms_password"),
            FormField(0, inputType = NUMBER_PASSWORD, hint = "Tek kullanımlık şifre"),
            FormField(0, inputType = PASSWORD, hint = "Doğrulama kodu"),
            FormField(0, hints = listOf("password"), idEntry = "otp_input"),
            FormField(0, html = mapOf("type" to "password", "name" to "authenticatorCode")),
            FormField(0, html = mapOf("type" to "password", "placeholder" to "Verification code")),
            FormField(0, html = mapOf("type" to "password", "name" to "cvv")),
            FormField(0, inputType = PASSWORD, hint = "Güvenlik kodu"),
            FormField(0, inputType = NUMBER_PASSWORD, hint = "Onay kodu"),
            FormField(0, html = mapOf("type" to "password", "name" to "one_time_password")),
        )
        for (field in codes) {
            assertNull(field.toString(), LoginFormParser.parse(listOf(field)))
            assertNull(field.toString(), LoginFormParser.saveForm(listOf(field)))
        }
    }

    @Test
    fun `SMS şifresi kutusu olan formda gerçek parola seçilmeli, kod kutusu kullanıcı adı sayılmamalı`() {
        val fields = listOf(
            FormField(0, html = mapOf("type" to "text", "name" to "username", "autocomplete" to "username")),
            FormField(1, html = mapOf("type" to "password", "name" to "password", "autocomplete" to "current-password")),
            FormField(2, html = mapOf("type" to "password", "name" to "SmsPassword", "autocomplete" to "new-password")),
        )
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(fields))
        assertEquals(SaveForm(LoginKind.GIRIS, username = 0, password = 1), LoginFormParser.saveForm(fields))
        // Parolanın önündeki tek metin kutusu SMS kodu kutusuysa kullanıcı adı yoktur
        val code = LoginFormParser.parse(listOf(FormField(0, inputType = TEXT, idEntry = "smscode"), FormField(1, inputType = PASSWORD, idEntry = "et_password")))
        assertEquals(LoginForm(null, 1), code)
    }

    @Test
    fun `gerçek parola kutusu parola kalmalı (sözcük dizisi ayrı sözcüklerle karışmaz)`() {
        val passwords = listOf(
            FormField(0, inputType = PASSWORD, idEntry = "et_password"),
            FormField(0, html = mapOf("type" to "password", "name" to "loginPassword", "autocomplete" to "current-password")),
            FormField(0, inputType = PASSWORD, hint = "Şifre"),
            // "one time" dizisi değil (phone, time); birleşik yazımda "onetime" geçse de
            FormField(0, html = mapOf("type" to "password", "name" to "phone_time_password")),
            // "security code" dizisi değil
            FormField(0, html = mapOf("type" to "password", "name" to "security_password")),
        )
        for (field in passwords) assertEquals(field.toString(), 0, LoginFormParser.parse(listOf(field))?.password)
    }

    @Test
    fun `"Kullanıcı kodu" ve userCode kullanıcı adı olmalı`() {
        val native = LoginFormParser.parse(
            listOf(
                FormField(0, inputType = NUMBER, hint = "Kullanıcı kodu"),
                FormField(1, inputType = PASSWORD, hint = "Şifre"),
            )
        )
        assertEquals(LoginForm(0, 1), native)
        val web = LoginFormParser.parse(
            listOf(
                FormField(0, html = mapOf("type" to "text", "name" to "userCode")),
                FormField(1, html = mapOf("type" to "password", "name" to "password")),
            )
        )
        assertEquals(LoginForm(0, 1), web)
    }

    @Test
    fun `ipucusuz kayıt formunda parola doldurulmamalı, parola değiştirmede mevcut parola seçilmeli`() {
        // Kayıt formu: hangi kutunun mevcut parola olduğu belli değil, parola doldurulmaz (e-posta doldurulabilir)
        val signUp = LoginFormParser.parse(
            listOf(
                FormField(0, inputType = EMAIL, hint = "E-posta"),
                FormField(1, inputType = PASSWORD, hint = "Şifre"),
                FormField(2, inputType = PASSWORD, hint = "Şifre tekrar"),
            )
        )
        assertEquals(LoginForm(0, null), signUp)
        val unnamed = LoginFormParser.parse(listOf(FormField(0, inputType = EMAIL), FormField(1, inputType = PASSWORD), FormField(2, inputType = PASSWORD)))
        assertEquals(LoginForm(0, null), unnamed)
        // Tek yeni parola kutusu doldurulmaz
        val single = LoginFormParser.parse(listOf(FormField(0, inputType = EMAIL, hint = "E-posta"), FormField(1, inputType = PASSWORD, hint = "Yeni şifre")))
        assertEquals(LoginForm(0, null), single)
        // Parola değiştirme: mevcut parola sözcüğü sıradan bağımsız
        val change = LoginFormParser.parse(
            listOf(
                FormField(0, inputType = PASSWORD, hint = "Yeni şifre"),
                FormField(1, inputType = PASSWORD, hint = "Mevcut şifre"),
                FormField(2, inputType = PASSWORD, hint = "Yeni şifre (tekrar)"),
            )
        )
        assertEquals(LoginForm(null, 1), change)
        // Uygulamanın ipuçları: "password" ve iki "newPassword"
        val hinted = LoginFormParser.parse(
            listOf(
                FormField(0, hints = listOf("password")),
                FormField(1, hints = listOf("newpassword")),
                FormField(2, hints = listOf("newpassword")),
            )
        )
        assertEquals(LoginForm(null, 0), hinted)
        // İki kutusu da "password" ipuçlu kayıt formu: hangisi olduğu belli değil
        assertNull(LoginFormParser.parse(listOf(FormField(0, hints = listOf("password")), FormField(1, hints = listOf("password")))))
    }

    @Test
    fun `bülten kutusu kullanıcı adı sayılmamalı`() {
        assertNull(LoginFormParser.parse(listOf(FormField(0, inputType = EMAIL, hint = "Bültenimize abone olun"))))
        assertNull(LoginFormParser.parse(listOf(FormField(0, html = mapOf("type" to "email", "name" to "newsletterEmail")))))
    }

    // Kaydetme (SaveInfo): formdaki parolanın türü ve kutuları. Doldurmadan farkı: yeni parola kutusu da kaydedilir.

    @Test
    fun `giriş formunda kullanıcı adı ve parola kaydedilmeli`() {
        val form = LoginFormParser.saveForm(listOf(FormField(0, hints = listOf("username")), FormField(1, hints = listOf("password"))))
        assertEquals(SaveForm(LoginKind.GIRIS, username = 0, password = 1), form)
    }

    @Test
    fun `yalnız parola kutusu olan girişte kullanıcı adı olmamalı`() {
        assertEquals(SaveForm(LoginKind.GIRIS, username = null, password = 0), LoginFormParser.saveForm(listOf(FormField(0, inputType = PASSWORD))))
    }

    @Test
    fun `üyelik formunda yeni parola ve tekrarı, kullanıcı adı önünde`() {
        val hinted = LoginFormParser.saveForm(
            listOf(
                FormField(0, html = mapOf("type" to "email", "autocomplete" to "email")),
                FormField(1, html = mapOf("type" to "password", "autocomplete" to "new-password")),
                FormField(2, html = mapOf("type" to "password", "autocomplete" to "new-password")),
            )
        )
        assertEquals(SaveForm(LoginKind.KAYIT, username = 0, password = 1), hinted)
        // İpucu yoksa: iki parola kutusu üyeliktir (yeni ve tekrarı)
        val plain = LoginFormParser.saveForm(listOf(FormField(0, idEntry = "kullanici_adi"), FormField(1, inputType = PASSWORD), FormField(2, inputType = PASSWORD)))
        assertEquals(SaveForm(LoginKind.KAYIT, username = 0, password = 1), plain)
        // Tek yeni parola kutusu da üyeliktir
        val single = LoginFormParser.saveForm(listOf(FormField(0, hints = listOf("emailaddress")), FormField(1, hints = listOf("newPassword".lowercase()))))
        assertEquals(SaveForm(LoginKind.KAYIT, username = 0, password = 1), single)
    }

    @Test
    fun `adı parola olan metin kutusu tarayıcının ipucuyla da kullanıcı adı olmamalı`() {
        // e-Devlet'in maskeli kutusu: GeckoView kendi "username" ipucunu yazıyor (firefox-edevlet-tipi.json)
        val masked = FormField(0, hints = listOf("username"), html = mapOf("type" to "text", "name" to "fake_password", "placeholder" to "Parolanız"))
        assertNull(LoginFormParser.parse(listOf(masked)))
        val withTc = listOf(FormField(0, html = mapOf("type" to "text", "name" to "tckn")), masked.copy(index = 1), FormField(2, html = mapOf("type" to "password", "name" to "parolam")))
        assertEquals(LoginForm(0, 2), LoginFormParser.parse(withTc))
    }

    @Test
    fun `parola sözcüğüyle başlayıp e-postayla biten ad kullanıcı adı adayıdır`() {
        // "passwordless_email", "sifresizGirisEposta": ad e-posta kutusunu anlatıyor, önündeki sözcük onu niteliyor
        for (name in listOf("passwordless_email", "sifresizGirisEposta")) {
            val step = listOf(FormField(0, html = mapOf("type" to "text", "name" to name), form = mapOf("action" to "/login")))
            assertEquals(name, LoginForm(0, null), LoginFormParser.parse(step))
        }
        for (name in listOf("passwordless_email", "sifresizGirisEposta", "sifremiUnuttumEposta")) {
            val withPassword = listOf(FormField(0, html = mapOf("type" to "text", "id" to name)), FormField(1, html = mapOf("type" to "password", "name" to "pw")))
            assertEquals(name, LoginForm(0, 1), LoginFormParser.parse(withPassword))
        }
        // Son sözcüğü parola olan ad parola kutusudur, kullanıcı adı sözcüğü önünde olsa da: "userPassword", "kullaniciSifresi"
        for (name in listOf("userPassword", "kullaniciSifresi", "email_password")) {
            val masked = FormField(0, hints = listOf("username"), html = mapOf("type" to "text", "name" to name))
            assertNull(name, LoginFormParser.parse(listOf(masked)))
        }
    }

    @Test
    fun `parola değiştirmede mevcut ve yeni parola`() {
        val hinted = LoginFormParser.saveForm(
            listOf(
                FormField(0, html = mapOf("type" to "password", "autocomplete" to "current-password")),
                FormField(1, html = mapOf("type" to "password", "autocomplete" to "new-password")),
                FormField(2, html = mapOf("type" to "password", "autocomplete" to "new-password")),
            )
        )
        assertEquals(SaveForm(LoginKind.DEGISTIR, username = null, password = 1, current = 0), hinted)
        // Sözcüklerden: "Mevcut parola", "Yeni parola"
        val words = LoginFormParser.saveForm(listOf(FormField(0, inputType = PASSWORD, hint = "Yeni parola"), FormField(1, inputType = PASSWORD, hint = "Mevcut parola")))
        assertEquals(SaveForm(LoginKind.DEGISTIR, username = null, password = 0, current = 1), words)
        // İpucu yoksa üç kutu: mevcut, yeni, tekrarı
        val plain = LoginFormParser.saveForm(List(3) { FormField(it, inputType = PASSWORD) })
        assertEquals(SaveForm(LoginKind.DEGISTIR, username = null, password = 1, current = 0), plain)
    }

    @Test
    fun `parola kutusu yoksa ya da yalnız doğrulama kodu varsa kaydedilmemeli`() {
        assertNull(LoginFormParser.saveForm(listOf(FormField(0, hints = listOf("username")))))
        assertNull(LoginFormParser.saveForm(listOf(FormField(0, hints = listOf("username")), FormField(1, inputType = NUMBER_PASSWORD, hints = listOf("smsotpcode")))))
        // Görünmeyen parola kutusu sayılmaz
        assertNull(LoginFormParser.saveForm(listOf(FormField(0, hints = listOf("username")), FormField(1, inputType = PASSWORD, visible = false))))
    }
}
