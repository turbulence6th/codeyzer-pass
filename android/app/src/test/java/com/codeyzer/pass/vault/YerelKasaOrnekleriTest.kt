package com.codeyzer.pass.vault

import com.codeyzer.pass.TestData
import com.codeyzer.pass.posta.Base64Url
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Yerel kasa deposunun ortak örnekleri (test-verileri/yerel-kasa/ornekler.json; TEST_STRATEJISI.md 9.5): otomatik doldurmanın
 * listesi kayıtların şifreli özetinden kurulur, tam içerik (parola) yalnız seçilen hesap için çözülür. Özeti olmayan, açılmayan
 * ya da başka kayda taşınmış özetli kayıt tam içerikten okunur; listede yine parola durmaz.
 */
class YerelKasaOrnekleriTest {
    private val fixture = TestData.json("yerel-kasa/ornekler.json")
    private val key = Base64Url.decode(fixture.getString("localKey"))!!
    private val cases = fixture.getJSONArray("cases").let { list -> (0 until list.length()).map(list::getJSONObject) }

    private fun records(vararg stored: JSONObject) = JSONArray().apply { stored.forEach { put(it) } }.toString()

    private fun strings(array: JSONArray?) = (0 until (array?.length() ?: 0)).map { array!!.getString(it) }

    /** Örneğin özetinden beklenen liste öğesi (başlık kuralı VaultCrypto.entry'de; burada alanların okunması denenir). */
    private fun expected(id: String, summary: JSONObject): VaultEntry {
        val meta = summary.optJSONObject("metadata") ?: JSONObject()
        val apps = listOfNotNull(meta.optString("android").ifEmpty { null }) + strings(meta.optJSONArray("androidApps"))
        val certs = meta.optJSONObject("androidCerts")?.let { c -> c.keys().asSequence().associateWith { strings(c.getJSONArray(it)) } }.orEmpty()
        return VaultCrypto.entry(
            id, summary.getString("kullaniciAdi"), summary.getBoolean("parola"),
            meta.optString("serviceName").ifEmpty { null }, meta.optString("url").ifEmpty { null }, apps, certs,
        )
    }

    @Test
    fun `liste bilgisi her örnekte doğru olmalı, silme işareti listelenmemeli`() {
        for (case in cases) {
            val name = case.getString("name")
            val stored = case.getJSONObject("stored")
            val entries = VaultCrypto.entries(key, records(stored))
            if (case.isNull("summary")) {
                assertEquals(name, emptyList<VaultEntry>(), entries)
                continue
            }
            assertEquals(name, listOf(expected(stored.getString("id"), case.getJSONObject("summary"))), entries)
        }
    }

    @Test
    fun `özet kullanılabiliyorsa liste tam içerik çözülmeden kurulmalı`() {
        for (case in cases) {
            val name = case.getString("name")
            val fromSummary = VaultCrypto.summaryEntry(key, case.getJSONObject("stored"))
            if (case.getBoolean("summaryUsed")) {
                assertEquals(name, expected(case.getJSONObject("stored").getString("id"), case.getJSONObject("summary")), fromSummary)
            } else {
                assertNull(name, fromSummary)
            }
        }
        // Tam içeriği bozuk kayıt listede özetiyle görünür (çözülseydi atlanırdı)
        val broken = cases.single { it.getBoolean("summaryUsed") && it.isNull("payload") }.getJSONObject("stored")
        assertEquals(listOf(broken.getString("id")), VaultCrypto.entries(key, records(broken)).map { it.id })
    }

    @Test
    fun `seçilen hesabın parolası yalnız o kayıttan çözülmeli, tam içerik bozuksa hiç`() {
        val all = records(*cases.map { it.getJSONObject("stored") }.toTypedArray())
        val listed = VaultCrypto.entries(key, all)
        assertEquals(cases.filterNot { it.isNull("summary") }.map { it.getJSONObject("stored").getString("id") }, listed.map { it.id })
        for (case in cases) {
            val name = case.getString("name")
            val id = case.getJSONObject("stored").getString("id")
            val credential = VaultCrypto.credentialById(key, all, id)
            if (case.isNull("payload")) {
                assertNull(name, credential)
                continue
            }
            val data = case.getJSONObject("payload").getJSONObject("data")
            // Parola ilk sürümlerde "sifre" alanındaydı
            val password = if (data.has("parola")) data.getString("parola") else data.getString("sifre")
            assertNotNull(name, credential)
            assertEquals(name, password, credential!!.password)
            // Seçilen hesabın bilgisi listedekiyle aynı
            assertEquals(name, listed.single { it.id == id }, credential.entry)
        }
        assertNull(VaultCrypto.credentialById(key, all, "olmayan"))
    }

    @Test
    fun `listede parola bilgisi yalnız var olup olmadığı olmalı`() {
        val github = VaultCrypto.entries(key, records(cases.first().getJSONObject("stored"))).single()
        assertEquals("GitHub", github.title)
        assertEquals("github.com", github.host)
        assertEquals("deniz@ornek.com", github.username)
        assertEquals(listOf("com.github.android", "com.github.android.beta"), github.apps)
        assertTrue(github.hasPassword)
        assertFalse(github.http)
        // Parolası boş kayıt (yalnız doğrulama kodu)
        val bank = cases.single { it.optJSONObject("summary")?.optBoolean("parola", true) == false }.getJSONObject("stored")
        assertFalse(VaultCrypto.entries(key, records(bank)).single().hasPassword)
    }

    @Test
    fun `özetin bilinmeyen alanı (parolanın yerel izi) yok sayılmalı, listeye girmemeli`() {
        val all = records(*cases.map { it.getJSONObject("stored") }.toTypedArray())
        val dump = VaultCrypto.entries(key, all).toString()
        val fingerprints = cases.mapNotNull { it.optJSONObject("summary")?.optString("iz")?.ifEmpty { null } }
        assertTrue(fingerprints.size >= 4)
        for (fingerprint in fingerprints) assertFalse(fingerprint, dump.contains(fingerprint))
    }
}
