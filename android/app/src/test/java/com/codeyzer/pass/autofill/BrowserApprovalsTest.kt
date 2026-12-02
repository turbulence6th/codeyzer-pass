package com.codeyzer.pass.autofill

import com.codeyzer.pass.vault.KeyFiles
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

/** SHA-256 özeti, TrustedBrowsers.fingerprint biçiminde: "AB:AB:…" (32 bayt). */
private fun imza(bayt: String) = List(32) { bayt }.joinToString(":")

/** Kullanıcının ikinci kat tarayıcılar için kararları (inceleme bulgusu H22): codeyzer.guvenilen-tarayicilar. */
class BrowserApprovalsTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val files by lazy { KeyFiles(File(folder.root, "kasa")) }
    private val beta = BrowserApproval("com.chrome.beta", imza("AA"))
    private val nightly = BrowserApproval("org.mozilla.fenix", imza("BB"))

    @Test
    fun `güvenmek izni ve bilgiyi, şimdi değil yalnız bilgiyi saklamalı`() {
        val trusted = BrowserApprovals().trust(beta)
        assertTrue(trusted.trusts(beta))
        assertTrue(trusted.asked(beta))
        val asked = BrowserApprovals().ask(nightly)
        assertFalse(asked.trusts(nightly))
        assertTrue(asked.asked(nightly))
        assertFalse(asked.asked(beta))
    }

    @Test
    fun `izin paket adına ve imza özetine bağlı olmalı`() {
        val approvals = BrowserApprovals().trust(beta)
        // Aynı adla başka bir imzayla yüklenen uygulama, aynı imzayla başka paket adı
        assertFalse(approvals.trusts(BrowserApproval("com.chrome.beta", imza("CC"))))
        assertFalse(approvals.trusts(BrowserApproval("com.chrome.dev", imza("AA"))))
        assertFalse(approvals.asked(BrowserApproval("com.chrome.beta", imza("CC"))))
    }

    @Test
    fun `geri almak paketin bütün izinlerini ve bilgisini silmeli, öbür paketlere dokunmamalı`() {
        val rotated = BrowserApproval("com.chrome.beta", imza("CC"))
        val approvals = BrowserApprovals().trust(beta).trust(rotated).trust(nightly).ask(BrowserApproval("com.chrome.beta", imza("DD")))
        assertEquals(listOf("com.chrome.beta", "org.mozilla.fenix"), approvals.packages)

        val revoked = approvals.revoke("com.chrome.beta")
        assertFalse(revoked.trusts(beta))
        assertFalse(revoked.trusts(rotated))
        // Bilgi de gider: tarayıcıyla bir dahaki karşılaşmada yeniden gösterilir
        assertFalse(revoked.asked(beta))
        assertFalse(revoked.asked(BrowserApproval("com.chrome.beta", imza("DD"))))
        assertTrue(revoked.trusts(nightly))
        assertEquals(listOf("org.mozilla.fenix"), revoked.packages)
    }

    @Test
    fun `depo biçimi okunup yazılabilmeli, sıra değişmez, aynı izin bir kez`() {
        val approvals = BrowserApprovals().trust(nightly).trust(beta).trust(beta).ask(BrowserApproval("com.yandex.browser.beta", imza("EE")))
        val json = JSONObject(approvals.encode())
        assertEquals(1, json.getInt("v"))
        assertEquals(2, json.getJSONArray("trusted").length())
        assertEquals("com.chrome.beta", json.getJSONArray("trusted").getJSONObject(0).getString("package"))
        assertEquals(imza("AA"), json.getJSONArray("trusted").getJSONObject(0).getString("cert"))
        assertEquals(approvals.encode(), BrowserApprovals.decode(approvals.encode()).encode())

        val decoded = BrowserApprovals.decode(approvals.encode())
        assertEquals(approvals.trusted, decoded.trusted)
        assertEquals(approvals.asked, decoded.asked)
    }

    @Test
    fun `bozuk dosya ve geçersiz öğe izin sayılmamalı`() {
        assertEquals(emptySet<BrowserApproval>(), BrowserApprovals.decode(null).trusted)
        assertEquals(emptySet<BrowserApproval>(), BrowserApprovals.decode("bozuk {").trusted)
        assertEquals(emptySet<BrowserApproval>(), BrowserApprovals.decode("""{"v": 1, "trusted": "com.chrome.beta"}""").trusted)
        val mixed = """
            {"v": 1, "trusted": [
              {"package": "com.chrome.beta", "cert": "${imza("AA")}"},
              {"package": "geçersiz paket", "cert": "${imza("AA")}"},
              {"package": "com.chrome.dev", "cert": "aa:bb"},
              {"package": "com.chrome.canary"},
              "com.chrome.beta"
            ]}
        """.trimIndent()
        assertEquals(setOf(beta), BrowserApprovals.decode(mixed).trusted)
    }

    @Test
    fun `kasa klasörüne yazılmalı, her değişiklik okuyup yazarak öncekinin üstüne eklenmeli`() {
        assertEquals(emptySet<BrowserApproval>(), BrowserApprovals.read(files).trusted)
        BrowserApprovals.change(files) { it.trust(beta) }
        BrowserApprovals.change(files) { it.ask(nightly) }
        val stored = BrowserApprovals.read(files)
        assertTrue(stored.trusts(beta))
        assertTrue(stored.asked(nightly))
        assertTrue(File(folder.root, "kasa/${BrowserApprovals.STORE_KEY}.depo").exists())

        BrowserApprovals.change(files) { it.revoke("com.chrome.beta") }
        assertFalse(BrowserApprovals.read(files).trusts(beta))
        assertTrue(BrowserApprovals.read(files).asked(nightly))
    }

    @Test
    fun `güvenilen ikinci kat tarayıcının bildirdiği alan adına güvenilmeli, geri alınınca yeniden izin istemeli`() {
        val list = TrustedBrowsers(mapOf("com.chrome.beta" to setOf(imza("AA"))))
        val trust = { list.trust("com.chrome.beta", listOf(imza("AA"))) { BrowserApprovals.read(files).trusts(it) } }
        assertEquals(BrowserTrust.NeedsApproval(beta), trust())
        BrowserApprovals.change(files) { it.trust(beta) }
        assertEquals(BrowserTrust.Trusted, trust())
        BrowserApprovals.change(files) { it.revoke("com.chrome.beta") }
        assertEquals(BrowserTrust.NeedsApproval(beta), trust())
    }
}
