package com.codeyzer.pass.autofill

import com.codeyzer.pass.TestData
import com.codeyzer.pass.vault.VaultCrypto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Bağlı siteler (CHROME_EKLENTISI.md 6.15): paketteki liste (assets/linked_sites.json, scripts/bagli-siteler.mjs yazar)
 * uygulamanın ve iPhone'un örnekleriyle (test-verileri/bagli-siteler/eslesme.json); sonra kuralın kendisi kurgu listeyle.
 */
class LinkedSitesTest {
    companion object {
        val list: LinkedSites by lazy { LinkedSites(File("src/main/assets/linked_sites.json").readText(), SitesTest.list::site) }
    }

    private fun host(url: String) = VaultCrypto.hostOf(url)!!

    @Test
    fun `ortak örnekler - aynı site, bağlı site ya da hiçbiri`() {
        val cases = TestData.json("bagli-siteler/eslesme.json").getJSONArray("matches")
        assertTrue(cases.length() > 10)
        for (index in 0 until cases.length()) {
            val case = cases.getJSONObject(index)
            val expected = if (case.isNull("match")) null else when (case.getString("match")) {
                "ayni" -> SiteMatch.SAME
                "bagli" -> SiteMatch.LINKED
                else -> error(case.toString())
            }
            assertEquals(case.toString(), expected, list.match(host(case.getString("record")), host(case.getString("page"))))
        }
    }

    @Test
    fun `ortak örnekler - kaydın önerilebileceği bağlı alan adları`() {
        val cases = TestData.json("bagli-siteler/eslesme.json").getJSONArray("targets")
        for (index in 0 until cases.length()) {
            val case = cases.getJSONObject(index)
            val targets = case.getJSONArray("targets").let { array -> (0 until array.length()).map(array::getString) }
            val record = case.getString("record")
            assertEquals(record, targets, list.targets(host(record)))
            // Tersi: kayıt her hedef sayfada bağlı sayılır
            for (target in targets) assertTrue("$record → $target", list.linked(host(record), target))
        }
    }

    @Test
    fun `iki yönlü grup ve tek yönlü bağ`() {
        val linked = LinkedSites("""{"shared": [["a.com", "b.com", "c.com"], ["c.com", "d.com"]], "oneWay": [{"from": ["eski.com", "eski2.com"], "to": ["yeni.com"]}]}""", SitesTest.list::site)
        assertEquals(SiteMatch.LINKED, linked.match("a.com", "b.com"))
        assertEquals(SiteMatch.LINKED, linked.match("b.com", "a.com"))
        assertNull(linked.match("a.com", "d.com"))
        assertEquals(listOf("a.com", "b.com", "d.com"), linked.targets("c.com"))
        assertEquals(SiteMatch.LINKED, linked.match("eski.com", "yeni.com"))
        assertNull(linked.match("yeni.com", "eski.com"))
        assertNull(linked.match("eski.com", "eski2.com"))
        assertTrue(linked.linked("giris.eski.com", "www.yeni.com"))
        assertFalse(linked.linked("yeni.com", "eski.com"))
        assertEquals(SiteMatch.SAME, linked.match("x.com", "x.com"))
        assertEquals(SiteMatch.SAME, linked.match("a.com", "giris.a.com"))
        assertNull(linked.match("", "a.com"))
    }

    @Test
    fun `= ile yazılan alan siteye genişlemez - sayfada o alan ve alt alanları, kayıtta kaydın alanı o alan ya da alt alanı`() {
        val alanlar = LinkedSites(
            """{"shared": [["meh.com", "=shop.univision.com"]], "oneWay": [{"from": ["heroku.com", "=soundok.koivis.com"], "to": ["=verify.salesforce.com"]}]}""",
            SitesTest.list::site,
        )
        assertEquals(SiteMatch.LINKED, alanlar.match("heroku.com", "verify.salesforce.com"))
        assertEquals(SiteMatch.LINKED, alanlar.match("heroku.com", "eu.verify.salesforce.com"))
        assertNull(alanlar.match("heroku.com", "evilcorp.my.salesforce.com"))
        assertNull(alanlar.match("heroku.com", "salesforce.com"))
        assertNull(alanlar.match("heroku.com", "xverify.salesforce.com"))
        assertEquals(SiteMatch.LINKED, alanlar.match("meh.com", "shop.univision.com"))
        assertNull(alanlar.match("meh.com", "univision.com"))
        assertEquals(SiteMatch.LINKED, alanlar.match("soundok.koivis.com", "verify.salesforce.com"))
        assertEquals(SiteMatch.LINKED, alanlar.match("www.soundok.koivis.com", "verify.salesforce.com"))
        assertNull(alanlar.match("koivis.com", "verify.salesforce.com"))
        assertNull(alanlar.match("xsoundok.koivis.com", "verify.salesforce.com"))
        assertEquals(SiteMatch.LINKED, alanlar.match("shop.univision.com", "meh.com"))
        assertNull(alanlar.match("univision.com", "meh.com"))
        assertEquals(SiteMatch.SAME, alanlar.match("univision.com", "shop.univision.com"))
        assertEquals(listOf("verify.salesforce.com"), alanlar.targets("heroku.com"))
        assertEquals(listOf("verify.salesforce.com"), alanlar.targets("soundok.koivis.com"))
        assertEquals(emptyList<String>(), alanlar.targets("koivis.com"))
        assertEquals(listOf("shop.univision.com"), alanlar.targets("meh.com"))
        assertEquals(listOf("meh.com"), alanlar.targets("shop.univision.com"))
        assertEquals(emptyList<String>(), alanlar.targets("univision.com"))
    }

    @Test
    fun `bozuk liste boş liste sayılır - doldurma düşmez`() {
        val broken = LinkedSites("{", SitesTest.list::site)
        assertNull(broken.match("a.com", "b.com"))
        assertEquals(SiteMatch.SAME, broken.match("a.com", "a.com"))
    }
}
