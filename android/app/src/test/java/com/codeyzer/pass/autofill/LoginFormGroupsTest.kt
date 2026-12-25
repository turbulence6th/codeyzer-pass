package com.codeyzer.pass.autofill

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

private const val TEXT = 0x01
private const val PASSWORD = TEXT or 0x80
private const val EMAIL = TEXT or 0x20

/** Ekranın formlara ayrılması ve görünmeyen kutular (ScreenFields; 23 Aralık 2026 incelemesi). */
class LoginFormGroupsTest {
    private val login = listOf(
        FormField(0, group = 0, html = mapOf("type" to "email", "name" to "email")),
        FormField(1, group = 0, html = mapOf("type" to "password", "name" to "password")),
    )
    private val signUp = listOf(
        FormField(2, group = 1, html = mapOf("type" to "email", "name" to "email")),
        FormField(3, group = 1, html = mapOf("type" to "password", "name" to "password")),
        FormField(4, group = 1, html = mapOf("type" to "password", "name" to "password2")),
    )

    @Test
    fun `yan yana giriş ve üyelik formu ayrı form sayılmalı`() {
        // Odak bilinmiyorsa sonuç veren ilk form: giriş
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(login + signUp))
        assertEquals(SaveForm(LoginKind.GIRIS, username = 0, password = 1), LoginFormParser.saveForm(login + signUp))
        // Odak üyelik formundaysa: yalnız e-posta, parola doldurulmaz; kaydetme üyelik
        val focused = login + signUp.map { if (it.index == 2) it.copy(focused = true) else it }
        assertEquals(LoginForm(2, null), LoginFormParser.parse(focused))
        assertEquals(SaveForm(LoginKind.KAYIT, username = 2, password = 3), LoginFormParser.saveForm(focused))
        // Odak giriş formundaysa üyelik formunun kutuları karışmaz
        val onLogin = login.map { if (it.index == 1) it.copy(focused = true) else it } + signUp
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(onLogin))
    }

    @Test
    fun `odaktaki form giriş formu değilse başka formdan öneri olmamalı`() {
        val search = FormField(5, group = 2, focused = true, html = mapOf("type" to "search", "name" to "q"))
        assertNull(LoginFormParser.parse(login + search))
        assertNull(LoginFormParser.saveForm(login + search))
    }

    @Test
    fun `boyutsuz tuzak parola kutusu sayılmamalı`() {
        val fields = listOf(
            FormField(0, html = mapOf("type" to "email", "name" to "email"), width = 300, height = 40),
            FormField(1, html = mapOf("type" to "password", "name" to "password"), width = 300, height = 40),
            FormField(2, html = mapOf("type" to "password", "name" to "password_confirm_trap"), width = 0, height = 0),
        )
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(fields))
        assertEquals(SaveForm(LoginKind.GIRIS, username = 0, password = 1), LoginFormParser.saveForm(fields))
        // Boyut bildirmeyen tarayıcı (hepsi 0 ya da bilinmiyor): boyuta bakılmaz
        val unknown = listOf(FormField(0, inputType = EMAIL, width = 0, height = 0), FormField(1, inputType = PASSWORD, width = 0, height = 0))
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(unknown))
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(listOf(FormField(0, inputType = EMAIL), FormField(1, inputType = PASSWORD))))
    }

    @Test
    fun `web görünümü boyutundaki kutular yalnız gerçek boyutlu bir giriş kutusu varsa gizli sayılmalı`() {
        // Firefox'ta görünür kutuları da web görünümü boyutunda bildirilen sayfa (bankanın sayfası gibi), formda doğru boyutlu arama kutusu
        val gecko = listOf(
            FormField(0, html = mapOf("type" to "search", "name" to "q"), width = 300, height = 40),
            FormField(1, html = mapOf("type" to "text", "name" to "musteriNo"), width = 1080, height = 2219, fillsView = true),
            FormField(2, html = mapOf("type" to "password", "name" to "sifre"), width = 1080, height = 2219, fillsView = true),
        )
        assertEquals(LoginForm(1, 2), LoginFormParser.parse(gecko))
        assertEquals(SaveForm(LoginKind.GIRIS, username = 1, password = 2), LoginFormParser.saveForm(gecko))
        // Gerçek boyutlu bir giriş kutusu varsa web görünümü boyutundaki parola kutusu gizlidir (sosyal ağın ve hesap sağlayıcısının sayfası)
        val withLogin = gecko.map { if (it.index == 1) it.copy(width = 300, height = 40, fillsView = false) else it }
        assertEquals(LoginForm(1, null), LoginFormParser.parse(withLogin))
        // Odaktaki kutu boyutundan gizli sayılmaz: kullanıcı ona dokundu (24 Aralık 2026 incelemesi)
        val focusedPassword = withLogin.map { if (it.index == 2) it.copy(focused = true) else it }
        assertEquals(LoginForm(1, 2), LoginFormParser.parse(focusedPassword))
        val trap = listOf(
            FormField(0, html = mapOf("type" to "email", "name" to "email"), width = 300, height = 40),
            FormField(1, html = mapOf("type" to "password", "name" to "password"), width = 0, height = 0, focused = true),
        )
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(trap))
    }

    @Test
    fun `formun alan adı odaktaki formun alanlarından gelmeli, farklı alan adları karışmamalı`() {
        val page = FormField(0, group = 0, domain = "site.com", scheme = "https", html = mapOf("type" to "text", "name" to "q"))
        val frame = listOf(
            FormField(1, group = 1, domain = "login.baska.com", scheme = "https", html = mapOf("type" to "text", "name" to "username")),
            FormField(2, group = 1, domain = "login.baska.com", scheme = "https", html = mapOf("type" to "password", "name" to "password"), focused = true),
        )
        val forms = LoginFormParser.read(listOf(page) + frame)
        assertEquals(LoginForm(1, 2), forms.login)
        assertEquals("login.baska.com", forms.domain)
        assertEquals("https", forms.scheme)
        // Aynı formda iki alan adı (olmamalı): hiçbiri doldurulmaz
        val mixed = listOf(
            FormField(0, domain = "site.com", html = mapOf("type" to "text", "name" to "username")),
            FormField(1, domain = "baska.com", html = mapOf("type" to "password", "name" to "password")),
        )
        assertEquals(ScreenForms.NONE, LoginFormParser.read(mixed))
        // Uygulamanın kendi ekranı: alan adı yok
        assertNull(LoginFormParser.read(listOf(FormField(0, inputType = EMAIL), FormField(1, inputType = PASSWORD))).domain)
    }
}
