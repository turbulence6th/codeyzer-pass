package com.codeyzer.pass.autofill

import com.codeyzer.pass.TestData
import com.codeyzer.pass.vault.KeyFiles
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/**
 * Otomatik doldurmada kaydedilen parolalar: servis yazar, çekirdek okur (src/app/savedLogins.ts). Kaydın ve dosyanın
 * biçimi iki tarafın ortak örneklerinde (test-verileri/otomatik-doldurma-kaydi/kayit.json).
 */
/** SHA-256 özeti, TrustedBrowsers.fingerprint biçiminde (32 bayt). */
private val IMZA = List(32) { "AB" }.joinToString(":")

class PendingLoginsTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val files by lazy { KeyFiles(folder.root) }
    private val pending by lazy { PendingLogins(files) }
    private val vectors = TestData.json("otomatik-doldurma-kaydi/kayit.json")

    @Test
    fun `kayıt çekirdeğin biçiminde yazılmalı (ortak örnekler)`() {
        val valid = vectors.getJSONArray("valid")
        assertEquals(7, valid.length())
        for (index in 0 until valid.length()) {
            val example = valid.getJSONObject(index)
            val json = example.getJSONObject("json")
            val login = CapturedLogin(
                kind = LoginKind.of(json.getString("kind"))!!,
                user = json.getString("user"),
                password = json.getString("password"),
                current = json.optString("current").ifEmpty { null },
                url = json.optString("url").ifEmpty { null },
                app = json.optString("app").ifEmpty { null },
                appCerts = json.optJSONArray("appCerts")?.let { certs -> (0 until certs.length()).map(certs::getString) }.orEmpty(),
                title = json.optString("title").ifEmpty { null },
            )
            assertEquals(example.getString("name"), TestData.plain(json), TestData.plain(login.toJson()))
        }
    }

    @Test
    fun `boş imza listesi, boş ad ve boş mevcut parola yazılmamalı`() {
        val login = CapturedLogin(LoginKind.GIRIS, user = "deniz", password = "p", current = "", app = "com.ornek.eski", appCerts = emptyList(), title = " ")
        assertEquals(TestData.plain(JSONObject("""{"kind":"giris","app":"com.ornek.eski","user":"deniz","password":"p"}""")), TestData.plain(login.toJson()))
    }

    @Test
    fun `bekleyen kayıtlar ortak dosya biçiminde eklenmeli`() {
        val store = vectors.getJSONObject("store").getJSONObject("json")
        val items = store.getJSONArray("items")
        for (index in 0 until items.length()) {
            val item = items.getJSONObject(index)
            pending.add(JSONObject().put("epk", item.getString("epk")).put("ct", item.getString("ct")), at = item.getLong("at"))
        }
        assertEquals(TestData.plain(store), TestData.plain(JSONObject(files.read(PendingLogins.STORE_KEY)!!)))
    }

    @Test
    fun `aynı kutu ikinci kez eklenmemeli`() {
        val box = JSONObject().put("epk", "BAynı").put("ct", "x")
        pending.add(box, at = 1)
        pending.add(box, at = 2)
        val items = JSONObject(files.read(PendingLogins.STORE_KEY)!!).getJSONArray("items")
        assertEquals(1, items.length())
        assertEquals(1L, items.getJSONObject(0).getLong("at"))
    }

    @Test
    fun `sınır aşılınca en eski düşmeli`() {
        for (index in 0..PendingLogins.LIMIT) pending.add(JSONObject().put("epk", "B$index").put("ct", "x"), at = index.toLong())
        val items = JSONObject(files.read(PendingLogins.STORE_KEY)!!).getJSONArray("items")
        assertEquals(PendingLogins.LIMIT, items.length())
        assertEquals("B1", items.getJSONObject(0).getString("epk"))
        assertEquals("B${PendingLogins.LIMIT}", items.getJSONObject(items.length() - 1).getString("epk"))
    }

    @Test
    fun `okunamayan dosyanın yerine yenisi yazılmalı`() {
        files.write(PendingLogins.STORE_KEY, "{bozuk")
        pending.add(JSONObject().put("epk", "B1").put("ct", "x"), at = 5)
        assertEquals(1, JSONObject(files.read(PendingLogins.STORE_KEY)!!).getJSONArray("items").length())
    }

    @Test
    fun `mühürlenecek anahtar çekirdeğin dosyasından okunmalı (ortak örnek)`() {
        val saveKey = vectors.getJSONObject("saveKey")
        val json = saveKey.getJSONObject("json")
        assertEquals(json.getString("ecdhPublicKey"), PendingLogins.saveKey(json.toString()))
        val invalid = saveKey.getJSONArray("invalid")
        for (index in 0 until invalid.length()) {
            val example = invalid.getJSONObject(index)
            assertNull(example.getString("name"), PendingLogins.saveKey(example.getString("raw")))
        }
        assertNull(PendingLogins.saveKey(null))
    }

    @Test
    fun `yakalanan değerlerden kayıt, kullanıcı adı kırpılır, parola kırpılmaz, mevcut parola yalnız değiştirmede`() {
        val site = SaveTarget.Site("https://ornek.com")
        val login = PendingLogins.loginOf(LoginKind.GIRIS, user = "  deniz ", password = " p ", current = "x", target = site, title = "Tarayıcı")
        // Sayfada uygulamanın adı yazılmaz: kayıt sitenin adıyla açılır
        assertEquals(CapturedLogin(LoginKind.GIRIS, user = "deniz", password = " p ", url = "https://ornek.com"), login)
        val app = SaveTarget.App("com.ornek", listOf(IMZA))
        val change = PendingLogins.loginOf(LoginKind.DEGISTIR, user = null, password = "yeni", current = "eski", target = app, title = "Örnek")
        assertEquals(CapturedLogin(LoginKind.DEGISTIR, user = "", password = "yeni", current = "eski", app = "com.ornek", appCerts = listOf(IMZA), title = "Örnek"), change)
    }

    /**
     * Sistemin kaydetme penceresi (inceleme bulgusu H11): sistem kullanıcı adını CharSequenceTransformation'la yazar; burada
     * aynı adımlar (ifade bulunursa yerine koyma, bulunmazsa satır olduğu gibi kalır).
     */
    @Test
    fun `kaydetme penceresinde yer ve kullanıcı adı görünmeli, parola görünmemeli (H11)`() {
        fun shown(value: String, place: String = "github.com"): String? {
            val matcher = SaveDescription.USERNAME.matcher(value)
            return if (matcher.find()) matcher.replaceAll(SaveDescription.substitution(place)) else null
        }
        assertEquals("github.com · deniz", shown("  deniz "))
        assertEquals("github.com · deniz@ornek.com", shown("deniz@ornek.com"))
        // Boş kutuda satır "github.com · kullanıcı adı yok" kalır
        assertNull(shown(""))
        assertNull(shown("   "))
        // Yerin adındaki $ ve \ kullanıcı adını bozmaz
        assertEquals("Kasa \$ \\ Uygulaması · deniz", shown("deniz", "Kasa \$ \\ Uygulaması"))
        // Yerin adı: sitede alan adı, uygulamada adı ya da paket adı
        assertEquals("github.com", SaveDescription.place(SaveTarget.Site("https://www.github.com")) { "Tarayıcı" })
        assertEquals("intranet.ornek.com", SaveDescription.place(SaveTarget.Site("http://intranet.ornek.com:8080")) { null })
        assertEquals("Örnek", SaveDescription.place(SaveTarget.App("com.ornek", emptyList())) { "Örnek" })
        assertEquals("com.ornek", SaveDescription.place(SaveTarget.App("com.ornek", emptyList())) { null })
        assertEquals("com.ornek", SaveDescription.place(SaveTarget.App("com.ornek", emptyList())) { " " })
    }

    @Test
    fun `parola boşsa kayıt olmamalı`() {
        val kind = LoginKind.GIRIS
        val site = SaveTarget.Site("https://ornek.com")
        assertNull(PendingLogins.loginOf(kind, user = "deniz", password = "", current = null, target = site))
        assertNull(PendingLogins.loginOf(kind, user = "deniz", password = null, current = null, target = site))
    }

    /**
     * Kaydetmenin yeri isteğin yapısından (inceleme bulgusu H12): doldurma isteğinde de kaydetme isteğinde de aynı kural;
     * istemci durumundaki site ya da uygulama artık okunmaz.
     */
    @Test
    fun `kaydetmenin yeri sayfa yalnız doğrulanmış tarayıcıdan, değilse uygulama ve imzası olmalı`() {
        val own = "com.codeyzer.pass"
        assertEquals(SaveTarget.Site("https://xn--rnek-4qa.com"), SaveTarget.of("com.android.chrome", own, "Örnek.com", "https", trustedBrowser = true, listOf(IMZA)))
        assertEquals(SaveTarget.Site("http://intranet.ornek.com"), SaveTarget.of("com.android.chrome", own, "intranet.ornek.com", "http", trustedBrowser = true, emptyList()))
        // Kendi web görünümünde bir sayfa bildiren uygulama: adresi kendisi söylüyor, kaydedilmez (uygulama olarak da değil)
        assertNull(SaveTarget.of("com.ornek.webview", own, "banka.com", "https", trustedBrowser = false, listOf(IMZA)))
        assertNull(SaveTarget.of("com.android.chrome", own, "ornek.com", "ftp", trustedBrowser = true, listOf(IMZA)))
        // Uygulama: paket adı ve geçerli imza özetleri, sıralı ve tekrarsız
        val ikinci = List(32) { "CD" }.joinToString(":")
        assertEquals(SaveTarget.App("com.ornek", listOf(IMZA, ikinci)), SaveTarget.of("com.ornek", own, null, null, trustedBrowser = false, listOf(ikinci, IMZA, "bozuk", IMZA)))
        assertEquals(SaveTarget.App("com.ornek", emptyList()), SaveTarget.of("com.ornek", own, null, null, trustedBrowser = false, emptyList()))
        // Codeyzer Pass'in kendi ekranları, paketi bilinmeyen ya da geçersiz yapı kaydedilmez
        assertNull(SaveTarget.of(own, own, null, null, trustedBrowser = false, listOf(IMZA)))
        assertNull(SaveTarget.of(null, own, null, null, trustedBrowser = false, emptyList()))
        assertNull(SaveTarget.of("ornek", own, null, null, trustedBrowser = false, emptyList()))
    }

    @Test
    fun `sitenin adresi şema ve ASCII alan adı olmalı`() {
        assertEquals("https://xn--rnek-4qa.com", PendingLogins.originOf("https", "Örnek.com"))
        assertEquals("http://intranet.ornek.com", PendingLogins.originOf("http", "intranet.ornek.com"))
        // Şema bilinmiyorsa (Android 9'dan önce) https
        assertEquals("https://ornek.com", PendingLogins.originOf(null, "ornek.com"))
        assertNull(PendingLogins.originOf("ftp", "ornek.com"))
        assertNull(PendingLogins.originOf("https", ""))
    }

    @Test
    fun `eklenince uygulamaya haber verilmeli, aynı kutu eklenmeyince verilmemeli`() {
        var calls = 0
        PendingLogins.onAdded = { calls++ }
        try {
            val box = JSONObject().put("epk", "BHaber").put("ct", "x")
            pending.add(box, at = 1)
            pending.add(box, at = 2)
            assertEquals(1, calls)
        } finally {
            PendingLogins.onAdded = null
        }
    }
}
