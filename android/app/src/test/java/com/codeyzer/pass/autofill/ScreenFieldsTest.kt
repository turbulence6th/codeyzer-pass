package com.codeyzer.pass.autofill

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

private const val TEXT = 0x01
private const val PASSWORD = TEXT or 0x80
private const val EMAIL = TEXT or 0x20

/**
 * Ekrandaki alanların formlara ayrılması (23 Aralık 2026 incelemesi): ekrandaki bütün parola kutuları tek form
 * sayılıyordu (yan yana giriş ve üyelik formu üyelik sanılıyor, gizli tuzak kutusu ikinci parola oluyordu), sayfanın
 * alan adı ilk düğümden alınıyordu (site.com sayfasındaki login.baska.com çerçevesine site.com hesapları önerilebilirdi).
 */
class ScreenFieldsTest {
    private fun input(name: String, type: String, w: Int? = 300, h: Int? = 40, focused: Boolean = false) =
        ViewInfo(key = name, field = FormField(0, html = mapOf("type" to type, "name" to name)), width = w, height = h, focused = focused)

    private fun form(vararg children: ViewInfo, name: String? = null) =
        ViewInfo(htmlTag = "form", html = listOfNotNull(name?.let { "name" to it }).toMap(), children = children.toList())

    @Test
    fun `web sayfasındaki alanlar en yakın formlarına göre ayrılmalı`() {
        val page = ViewInfo(
            webDomain = "site.com", webScheme = "https",
            children = listOf(
                form(input("email", "email"), input("password", "password"), name = "login"),
                form(input("new_email", "email"), input("new_password", "password"), input("repeat", "password"), name = "signup"),
                input("q", "search"),
            ),
        )
        val fields = ScreenFields.collect(listOf(ViewInfo(children = listOf(page))))
        assertEquals(listOf("email", "password", "new_email", "new_password", "repeat", "q"), fields.map { it.second })
        assertEquals(listOf(0, 1, 2, 3, 4, 5), fields.map { it.first.index })
        val groups = fields.map { it.first.group }
        assertEquals(groups[0], groups[1])
        assertEquals(setOf(groups[2]), setOf(groups[3], groups[4]))
        assertEquals(3, groups.distinct().size)
        assertEquals(mapOf("name" to "login"), fields[0].first.form)
        assertEquals(listOf("site.com"), fields.map { it.first.domain }.distinct())
        assertEquals("https", fields[0].first.scheme)
    }

    @Test
    fun `çerçevedeki alanların alan adı kendi belgesinin olmalı`() {
        val frame = ViewInfo(webDomain = "login.baska.com", webScheme = "https", children = listOf(input("user", "text"), input("pass", "password")))
        val page = ViewInfo(webDomain = "site.com", webScheme = "http", children = listOf(input("q", "text"), frame))
        val fields = ScreenFields.collect(listOf(ViewInfo(children = listOf(page))))
        assertEquals(listOf("site.com", "login.baska.com", "login.baska.com"), fields.map { it.first.domain })
        assertEquals(listOf("http", "https", "https"), fields.map { it.first.scheme })
        // Ayrı belge ayrı form: site.com'un kutusu çerçevenin formuna karışmaz
        assertEquals(2, fields.map { it.first.group }.distinct().size)
    }

    @Test
    fun `yerel uygulamada pencere bir form, görünmeyen üst görünüm alanı gizler`() {
        // TextInputLayout: her kutunun üstünde ayrı kap; yine aynı form
        fun wrapped(field: ViewInfo) = ViewInfo(children = listOf(ViewInfo(children = listOf(field))))
        val user = ViewInfo(key = "u", field = FormField(0, inputType = EMAIL, idEntry = "et_email"))
        val pass = ViewInfo(key = "p", field = FormField(0, inputType = PASSWORD, idEntry = "et_password"), focused = true)
        val hidden = ViewInfo(visible = false, children = listOf(ViewInfo(key = "h", field = FormField(0, inputType = PASSWORD))))
        val dialog = ViewInfo(children = listOf(ViewInfo(key = "d", field = FormField(0, inputType = TEXT))))
        val fields = ScreenFields.collect(listOf(ViewInfo(children = listOf(wrapped(user), wrapped(pass), hidden)), dialog))
        assertEquals(listOf("u", "p", "h", "d"), fields.map { it.second })
        assertEquals(listOf(true, true, false, true), fields.map { it.first.visible })
        assertEquals(listOf(false, true, false, false), fields.map { it.first.focused })
        val groups = fields.map { it.first.group }
        assertEquals(setOf(groups[0]), setOf(groups[1], groups[2]))
        assertEquals(2, groups.distinct().size)
        assertNull(fields[0].first.domain)
    }

    // Chrome (FormData.fillViewStructure) ve GeckoView alan adını her düğüme yazar: aynı alan adı yeni belge başlatmamalı
    private fun web(node: ViewInfo, domain: String = "site.com", scheme: String = "https"): ViewInfo =
        node.copy(webDomain = domain, webScheme = scheme, children = node.children.map { child ->
            if (child.webDomain != null) child else web(child, domain, scheme)
        })

    @Test
    fun `Chrome'un her alana alan adı yazdığı giriş formu tek form olmalı`() {
        val page = web(ViewInfo(children = listOf(form(input("email", "email"), input("password", "password"), name = "login"))))
        val fields = ScreenFields.collect(listOf(ViewInfo(children = listOf(page))))
        assertEquals(1, fields.map { it.first.group }.distinct().size)
        assertEquals(mapOf("name" to "login"), fields[0].first.form)
        val forms = LoginFormParser.read(fields.map { it.first })
        assertEquals(LoginForm(0, 1), forms.login)
        assertEquals(SaveForm(LoginKind.GIRIS, 0, 1), forms.save)
        assertEquals("site.com", forms.domain)
    }

    @Test
    fun `GeckoView'in her düğüme alan adı yazdığı formsuz sayfa tek form olmalı`() {
        val box = { field: ViewInfo -> ViewInfo(children = listOf(ViewInfo(children = listOf(field)))) }
        val page = web(ViewInfo(children = listOf(box(input("user", "text")), box(input("pass", "password")))))
        val fields = ScreenFields.collect(listOf(ViewInfo(children = listOf(page))))
        assertEquals(1, fields.map { it.first.group }.distinct().size)
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(fields.map { it.first }))
    }

    @Test
    fun `Chrome'un tek forma kattığı başka sitenin çerçevesindeki alanlar ayrı form olmalı`() {
        // Chrome çerçevelerin alanlarını sayfanın formuna katar, her alana kendi belgesinin alan adını yazar
        val frameUser = web(input("user", "text"), "login.baska.com")
        val framePass = web(input("pass", "password"), "login.baska.com")
        val page = web(ViewInfo(children = listOf(form(input("q", "text"), frameUser, framePass))), scheme = "http")
        val fields = ScreenFields.collect(listOf(ViewInfo(children = listOf(page))))
        assertEquals(listOf("site.com", "login.baska.com", "login.baska.com"), fields.map { it.first.domain })
        assertEquals(listOf("http", "https", "https"), fields.map { it.first.scheme })
        val groups = fields.map { it.first.group }
        assertEquals(groups[1], groups[2])
        assertEquals(2, groups.distinct().size)
        // Sayfanın formunun adı çerçevenin alanlarına geçmez
        assertEquals(emptyMap<String, String>(), fields[1].first.form)
        val forms = LoginFormParser.read(fields.map { it.first.copy(focused = it.second == "pass") })
        assertEquals(LoginForm(1, 2), forms.login)
        assertEquals("login.baska.com", forms.domain)
    }

    @Test
    fun `web görünümünün boyutunda bildirilen kutu ancak formda gerçek boyutlu kutu varken gizli sayılmalı`() {
        // GeckoView display:none kutuyu web görünümünün bütün boyutuyla bildirir; klavye açılıp görünüm kısalınca da eski
        // boyutla (firefox-sosyal-ag-giris.json)
        fun gecko(vararg inputs: ViewInfo) = ViewInfo(width = 1080, height = 2219, children = listOf(
            ViewInfo(width = 1080, height = 1399, children = listOf(web(ViewInfo(htmlTag = "html", width = 414, height = 786, children = inputs.toList())))),
        ))
        val hiddenCopy = ScreenFields.collect(listOf(gecko(
            input("hidden_email", "email", 1080, 2219), input("email", "email", 366, 48), input("password", "password", 366, 48),
            input("hidden_password", "password", 1080, 2219),
        ))).map { it.first }
        assertEquals(listOf(true, false, false, true), hiddenCopy.map { it.fillsView })
        assertEquals(LoginForm(1, 2), LoginFormParser.parse(hiddenCopy))
        assertEquals(SaveForm(LoginKind.GIRIS, 1, 2), LoginFormParser.saveForm(hiddenCopy))
        // Bütün kutuları web görünümü boyutunda bildirilen sayfa (Firefox'ta bankanın sayfası, firefox-banka-giris.json): boyuta bakılmaz
        val allFullSize = ScreenFields.collect(listOf(gecko(input("tckn", "text", 1080, 2219), input("sifre", "password", 1080, 2219)))).map { it.first }
        assertEquals(LoginForm(0, 1), LoginFormParser.parse(allFullSize))
        // Uygulamanın kendi kutusu kabı kadar olabilir: işaret yalnız web kutusunda
        val native = ViewInfo(width = 1080, height = 118, children = listOf(ViewInfo(key = "u", field = FormField(0, inputType = EMAIL), width = 1080, height = 118)))
        assertEquals(listOf(false), ScreenFields.collect(listOf(native)).map { it.first.fillsView })
    }

    @Test
    fun `alanın boyutu ve sayfadaki etiketi alınmalı`() {
        val area = ViewInfo(key = "m", htmlTag = "textarea", field = FormField(0, html = mapOf("name" to "m")), width = 0, height = 0)
        val field = ScreenFields.collect(listOf(ViewInfo(webDomain = "site.com", children = listOf(area)))).single().first
        assertEquals("textarea", field.tag)
        assertEquals(0, field.width)
        assertEquals(0, field.height)
    }
}
