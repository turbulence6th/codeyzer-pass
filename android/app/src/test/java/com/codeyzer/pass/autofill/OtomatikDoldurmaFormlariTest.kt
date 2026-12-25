package com.codeyzer.pass.autofill

import com.codeyzer.pass.TestData
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Gerçek uygulamaların ve tarayıcıların emülatörde otomatik doldurmaya bildirdiği ekran yapıları
 * (test-verileri/otomatik-doldurma-formlari/; ANDROID_UYGULAMASI.md 14.2, 14.5): geliştirme derlemesinin değersiz yapı
 * kaydından (ScreenDump) alınıp yalnız ayrıştırıcının okuduğu niteliklerle küçültüldü. Her örnek ekranı (pencereler),
 * etkinliği ve beklenen sonucu (ScreenDump.result biçiminde: alanların anahtarlarıyla) taşır; aciklama neden öyle
 * beklendiğini yazar.
 */
class OtomatikDoldurmaFormlariTest {
    private fun view(json: JSONObject): ViewInfo {
        val html = json.optJSONObject("html")?.let { o -> o.keys().asSequence().associateWith { o.getString(it) } }.orEmpty()
        val field = json.optJSONObject("field")?.let { f ->
            FormField(
                index = 0,
                hints = f.optJSONArray("hints")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty(),
                inputType = f.optInt("inputType", 0),
                idEntry = f.optString("idEntry").ifEmpty { null },
                hint = f.optString("hint").ifEmpty { null },
                html = html,
            )
        }
        return ViewInfo(
            key = json.optString("anahtar").ifEmpty { null },
            field = field,
            webDomain = json.optString("webDomain").ifEmpty { null },
            webScheme = json.optString("webScheme").ifEmpty { null },
            htmlTag = json.optString("htmlTag").ifEmpty { null },
            html = html,
            visible = json.optBoolean("visible", true),
            width = if (json.has("width")) json.getInt("width") else null,
            height = if (json.has("height")) json.getInt("height") else null,
            focused = json.optBoolean("focused", false),
            children = json.optJSONArray("children")?.let(::views).orEmpty(),
        )
    }

    private fun views(array: JSONArray) = (0 until array.length()).map { view(array.getJSONObject(it)) }

    private fun samples(): List<Pair<String, JSONObject>> {
        val dir = File(javaClass.getResource("/otomatik-doldurma-formlari")!!.toURI())
        return dir.listFiles { f -> f.name.endsWith(".json") }!!.sortedBy { it.name }
            .map { it.name to TestData.json("otomatik-doldurma-formlari/${it.name}") }
    }

    @Test
    fun `örneklerin sonucu beklenen olmalı`() {
        val samples = samples()
        assertTrue("örnek yok", samples.isNotEmpty())
        val failures = samples.mapNotNull { (name, sample) ->
            val fields = ScreenFields.collect(views(sample.getJSONArray("pencereler")))
            // Anahtarlar alanların sırasıyla verilir (ScreenDump): a0, a1...
            assertEquals(name, fields.indices.map { "a$it" }, fields.map { it.second })
            val forms = LoginFormParser.read(fields.map { it.first }, sample.optString("etkinlik").ifEmpty { null })
            val actual = TestData.plain(ScreenDump.result(forms))
            val expected = TestData.plain(sample.getJSONObject("beklenen"))
            if (actual == expected) null else "$name: beklenen $expected, çıkan $actual"
        }
        assertEquals(failures.joinToString("\n"), 0, failures.size)
    }

    @Test
    fun `yapı kaydı formun adresindeki yol parametresini (jsessionid) yazmamalı`() {
        val dumped = ScreenDump.json("org.mozilla.firefox", "org.mozilla.fenix.HomeActivity", listOf(
            ViewInfo(webDomain = "site.com", webScheme = "https", children = listOf(
                ViewInfo(htmlTag = "form", html = mapOf("action" to "/giris;jsessionid=OTURUM123?x=1"), children = listOf(
                    ViewInfo(key = 1, htmlTag = "input", html = mapOf("type" to "password"), field = FormField(0, html = mapOf("type" to "password"))),
                )),
            )),
        ))
        assertTrue(dumped.toString(), !dumped.toString().contains("OTURUM123") && !dumped.toString().contains("jsessionid"))
        val fields = ScreenFields.collect(views(dumped.getJSONArray("pencereler")))
        assertEquals(mapOf("action" to "/giris"), fields[0].first.form)
    }

    @Test
    fun `yapı kaydı okunduğu gibi geri yazılmalı`() {
        val dumped = ScreenDump.json("org.mozilla.firefox", "org.mozilla.fenix.HomeActivity", listOf(
            ViewInfo(children = listOf(
                ViewInfo(webDomain = "site.com", webScheme = "https", children = listOf(
                    ViewInfo(htmlTag = "form", html = mapOf("id" to "login", "class" to "x", "action" to "/giris?T=oturum-jetonu#x"), children = listOf(
                        ViewInfo(key = 1, htmlTag = "input", html = mapOf("type" to "email", "value" to "gizli@ornek.com"),
                            field = FormField(0, hints = listOf("username"), html = mapOf("type" to "email")), width = 300, height = 40, focused = true),
                        ViewInfo(key = 2, visible = false, field = FormField(0, inputType = 0x81, idEntry = "pw", hint = "Parola")),
                    )),
                )),
                ViewInfo(children = listOf(ViewInfo())),
            )),
        ))
        val text = dumped.toString()
        // Değer, okunmayan nitelikler ve formun adresindeki sorgu (oturum jetonu olabilir) yazılmaz, alanı olmayan dal atılır
        assertTrue(!text.contains("gizli@ornek.com") && !text.contains("class") && !text.contains("oturum-jetonu"))
        val fields = ScreenFields.collect(views(dumped.getJSONArray("pencereler")))
        assertEquals(listOf("a0", "a1"), fields.map { it.second })
        assertEquals(listOf("username"), fields[0].first.hints)
        assertEquals(mapOf("id" to "login", "action" to "/giris"), fields[0].first.form)
        assertEquals("site.com", fields[0].first.domain)
        assertEquals(true, fields[0].first.focused)
        assertEquals(false, fields[1].first.visible)
        assertEquals("Parola", fields[1].first.hint)
    }
}
