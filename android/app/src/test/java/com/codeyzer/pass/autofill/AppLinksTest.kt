package com.codeyzer.pass.autofill

import com.codeyzer.pass.vault.VaultCrypto
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// Uygulamanın LocalCipher.encryptBlob'uyla, kasa çözücü testlerindeki anahtarla şifrelenmiş bekleyen bağlantılar
/** SHA-256 özeti, TrustedBrowsers.fingerprint biçiminde: "AB:AB:…" (32 bayt). */
private fun imza(bayt: String) = List(32) { bayt }.joinToString(":")

private const val KEYS = """{"v":1,"localKey":"AwoRGB8mLTQ7QklQV15lbHN6gYiPlp2kq7K5wMfO1dw"}"""
private const val JS_BLOB = """{"v":1,"iv":"X8ih8-311_7DNMyV","ciphertext":"9ua_M0_r9CV2t9p3QJjZa9usrmgBQsA6PkoCSW2F9k3TvXDoMPQHYTq2fId-G8cARr6T_Z_u0NFoenDjQNjo8n31IgnnvNoaolS2helFkVhbNpGdfvgRBF0o-s-AIvFVVLfLA-WiXlz9lATrBXicITlJ"}"""

class AppLinksTest {
    private val key = VaultCrypto.localKey(KEYS)

    @Test
    fun `uygulamanın şifrelediği bağlantılar açılmalı (önceki sürümün tek paket adı)`() {
        assertEquals(
            mapOf("2f6c1a7e-0d3b-4e2a-9c51-7a8b9c0d1e2f" to listOf(AppLink("com.github.android")), "tırnak \"id\"" to listOf(AppLink("com.isbank.mobile"))),
            AppLinks.read(key, JS_BLOB),
        )
    }

    @Test
    fun `aynı kayda bağlanan ikinci uygulama birincinin yanına eklenmeli (inceleme bulgusu O4)`() {
        val first = AppLinks.add(key, null, "kayit-1", "com.instagram.android")
        val second = AppLinks.add(key, first, "kayit-1", "com.instagram.barcelona")
        val again = AppLinks.add(key, second, "kayit-1", "com.instagram.android")
        val third = AppLinks.add(key, again, "kayit-2", "com.baska")
        // Aynı bağlantı bloğa iki kez yazılmaz (uygulama bloğu doğrudan okur)
        val once = JSONObject(checkNotNull(VaultCrypto.openBlob(key, AppLinks.BLOB_NAME, again))).getJSONArray("kayit-1")
        assertEquals("""["com.instagram.android","com.instagram.barcelona"]""", once.toString())

        assertEquals(
            mapOf("kayit-1" to listOf(AppLink("com.instagram.android"), AppLink("com.instagram.barcelona")), "kayit-2" to listOf(AppLink("com.baska"))),
            AppLinks.read(key, third),
        )
        // Uygulamanın okuduğu biçim (VaultApp.applyAppLinks): kayıt başına paket adı listesi
        val written = JSONObject(checkNotNull(VaultCrypto.openBlob(key, AppLinks.BLOB_NAME, third)))
        assertEquals(setOf("kayit-1", "kayit-2"), written.keys().asSequence().toSet())
        assertEquals("""["com.instagram.android","com.instagram.barcelona"]""", written.getJSONArray("kayit-1").toString())
        assertEquals("""["com.baska"]""", written.getJSONArray("kayit-2").toString())
        // Blok adı AAD'dedir: başka adla açılmaz
        assertEquals(null, VaultCrypto.openBlob(key, "simgeler", third))
    }

    @Test
    fun `listedeki geçersiz paket adı atılmalı, geçerliler kalmalı`() {
        val blob = VaultCrypto.sealBlob(
            key,
            AppLinks.BLOB_NAME,
            """{"a":["com.ornek.bir","../kotu",7,"com.ornek.iki","com.ornek.bir"],"b":["tek"],"c":{"x":"com.ornek.uc"}}""",
        )
        assertEquals(mapOf("a" to listOf(AppLink("com.ornek.bir"), AppLink("com.ornek.iki"))), AppLinks.read(key, blob))
    }

    @Test
    fun `yanlış anahtar, bozuk blok ve geçersiz paket adı boş sayılmalı`() {
        val other = VaultCrypto.localKey("""{"v":1,"localKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}""")
        assertEquals(emptyMap<String, List<AppLink>>(), AppLinks.read(other, JS_BLOB))
        assertEquals(emptyMap<String, List<AppLink>>(), AppLinks.read(key, "{bozuk"))
        assertEquals(emptyMap<String, List<AppLink>>(), AppLinks.read(key, null))
        assertTrue(AppLinks.isPackageName("com.pozitron.iscep"))
        assertFalse(AppLinks.isPackageName("tek"))
        assertFalse(AppLinks.isPackageName("com.ornek/../x"))
    }

    @Test
    fun `bağlantı imza özetleriyle yazılmalı, aynı uygulamanın özetleri birleşmeli (inceleme bulgusu O11)`() {
        val a = imza("AB")
        val b = imza("CD")
        val first = AppLinks.add(key, null, "kayit-1", "com.instagram.android", listOf(a, "bozuk", imza("ab")))
        val second = AppLinks.add(key, first, "kayit-1", "com.instagram.android", listOf(b))
        val third = AppLinks.add(key, second, "kayit-1", "com.instagram.barcelona")
        assertEquals(mapOf("kayit-1" to listOf(AppLink("com.instagram.android", setOf(a, b)), AppLink("com.instagram.barcelona"))), AppLinks.read(key, third))
        // Uygulamanın okuduğu biçim (VaultApp.applyAppLinks): özetli bağlantı { package, certs }, özetsiz paket adı
        val written = JSONObject(checkNotNull(VaultCrypto.openBlob(key, AppLinks.BLOB_NAME, third))).getJSONArray("kayit-1")
        assertEquals("com.instagram.android", written.getJSONObject(0).getString("package"))
        assertEquals("""["$a","$b"]""", written.getJSONObject(0).getJSONArray("certs").toString())
        assertEquals("com.instagram.barcelona", written.getString(1))
    }

    @Test
    fun `bağlantıda imza özeti varsa uygulama ancak imzası tutarsa hesaba bağlı sayılmalı (inceleme bulgusu O11)`() {
        val gercek = imza("AB")
        val sahte = imza("EE")
        val kayitta = mapOf("com.instagram.android" to setOf(gercek))
        val apps = listOf("com.instagram.android")
        assertTrue(AppLinks.allows(apps, kayitta, emptyList(), "com.instagram.android", setOf(gercek)))
        // Aynı paket adıyla dışarıdan yüklenmiş uygulama ya da imzası okunamayan
        assertFalse(AppLinks.allows(apps, kayitta, emptyList(), "com.instagram.android", setOf(sahte)))
        assertFalse(AppLinks.allows(apps, kayitta, emptyList(), "com.instagram.android", emptySet()))
        // Anahtarı döndürülmüş uygulama: sertifikalarından biri yeter
        assertTrue(AppLinks.allows(apps, kayitta, emptyList(), "com.instagram.android", setOf(sahte, gercek)))
        // Özetsiz bağlantı (elle yazılan, önceki sürümün kurduğu) paket adıyla eşleşir
        assertTrue(AppLinks.allows(apps, emptyMap(), emptyList(), "com.instagram.android", setOf(sahte)))
        // Bekleyen bağlantının özeti de sayılır; özetsiz bekleyen bağlantı kayıttaki özeti geçersiz kılmaz
        assertTrue(AppLinks.allows(emptyList(), emptyMap(), listOf(AppLink("com.ornek", setOf(gercek))), "com.ornek", setOf(gercek)))
        assertFalse(AppLinks.allows(emptyList(), emptyMap(), listOf(AppLink("com.ornek", setOf(gercek))), "com.ornek", setOf(sahte)))
        assertFalse(AppLinks.allows(listOf("com.ornek"), mapOf("com.ornek" to setOf(gercek)), listOf(AppLink("com.ornek")), "com.ornek", setOf(sahte)))
        assertFalse(AppLinks.allows(listOf("com.ornek"), emptyMap(), emptyList(), "com.baska", setOf(gercek)))
    }
}
