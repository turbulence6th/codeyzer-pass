package com.codeyzer.pass.posta

import com.codeyzer.pass.vault.KeyFiles
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/**
 * Gelen kutusu: uygulama (JS, src/app/postOffice.ts) ve arka plan işi (PostaWorker: aynı ağ ve Drive) aynı dosyaya yazar
 * (inceleme bulgusu O3).
 */
class InboxTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val files by lazy { KeyFiles(folder.root) }
    private val inbox by lazy { Inbox(files) }

    @Test
    fun `mektup uygulamanın biçiminde eklenmeli, aynısı ikinci kez eklenmemeli`() {
        val first = inbox.append(mapOf("mac" to listOf(letter("a"), letter("a")), "ipad" to listOf(letter("b"))), now = 1_700_000_000_000)
        assertEquals(2, first.added)
        assertEquals(setOf("a", "b"), first.stored)
        // Kutuda zaten olan da duruyor sayılır: buluttan silinebilir
        val second = inbox.append(mapOf("mac" to listOf(letter("b"), letter("c"))))
        assertEquals(1, second.added)
        assertEquals(setOf("b", "c"), second.stored)
        assertEquals(setOf("a", "b", "c"), inbox.ids())

        // { v: 1, letters: [{ envelope, from, receivedAt }] }
        val raw = JSONObject(files.read(Inbox.KEY)!!)
        assertEquals(1, raw.getInt("v"))
        val letters = raw.getJSONArray("letters")
        assertEquals("mac", letters.getJSONObject(0).getString("from"))
        assertEquals("ipad", letters.getJSONObject(1).getString("from"))
        assertEquals(1_700_000_000_000, letters.getJSONObject(0).getLong("receivedAt"))
        assertEquals("a", letters.getJSONObject(0).getJSONObject("envelope").getString("epk"))
    }

    @Test
    fun `uygulamanın yazdığı kutu okunmalı`() {
        files.write(Inbox.KEY, """{"v":1,"letters":[{"envelope":{"v":1,"epk":"e/1","sid":"s","ct":"c"},"from":"mac","receivedAt":1700000000000}]}""")
        assertEquals(setOf("e/1"), inbox.ids())
        assertEquals(1, inbox.append(mapOf("mac" to listOf(letter("e/1"), letter("yeni")))).added)
        assertEquals(setOf("e/1", "yeni"), inbox.ids())
    }

    @Test
    fun `kutu doluyken yenisi alınmamalı, eskisi düşmemeli (inceleme bulgusu H7)`() {
        inbox.append(mapOf("mac" to listOf(letter("gercek"))))
        val result = inbox.append(mapOf("sahte" to (0 until 600).map { letter("m$it") }, "ipad" to listOf(letter("sonra"))))
        assertEquals(499, result.added)
        assertEquals(500, inbox.ids().size)
        assertTrue("gercek" in inbox.ids())
        // Sığmayan kutuda durmuyor: buluttan silinmez; dolunca sonraki gönderenin mektubu da beklemede
        assertTrue("m498" in result.stored)
        assertFalse("m499" in result.stored)
        assertFalse("sonra" in result.stored)
        // Dolu kutuya yenisi girmez; zaten olan durur sayılır
        val again = inbox.append(mapOf("mac" to listOf(letter("yeni"), letter("gercek"))))
        assertEquals(0, again.added)
        assertEquals(setOf("gercek"), again.stored)
    }

    @Test
    fun `toplam boyut sınırı aşılmamalı, sıra korunmalı`() {
        val big = { epk: String -> JSONObject().put("v", 1).put("epk", epk).put("sid", "s").put("ct", "x".repeat(6 * 1024 * 1024)) }
        val result = inbox.append(mapOf("mac" to listOf(big("a"), big("b"), big("c"), letter("d"))))
        assertEquals(2, result.added)
        assertEquals(setOf("a", "b"), result.stored)
        assertEquals(setOf("a", "b"), inbox.ids())
    }

    @Test
    fun `bir bakışın sınırı sırayla sayı ve toplam boyut olmalı, ilk mektup her zaman alınmalı`() {
        assertEquals(500, FetchLimit.select((0 until 600).toList()) { 1L }.size)
        val mb = 1024L * 1024
        assertEquals(listOf(6 * mb, 6 * mb), FetchLimit.select(listOf(6 * mb, 6 * mb, 6 * mb, 1L)) { it })
        assertEquals(listOf(17 * mb), FetchLimit.select(listOf(17 * mb, 1L)) { it })
        assertEquals(emptyList<Long>(), FetchLimit.select(emptyList<Long>()) { it })
        assertEquals(Inbox.LIMIT, FetchLimit.LETTERS)
        assertEquals(Inbox.MAX_BYTES, FetchLimit.BYTES)
    }

    @Test
    fun `JS okuduktan sonra arka plan işinin eklediği mektup JS'in yazmasıyla ezilmemeli`() {
        inbox.append(mapOf("mac" to listOf(letter("a"))))
        val readByJs = files.read(Inbox.KEY)
        // Arka plan işi Drive'dan b'yi ekler; JS a'yı birleştirip kutuyu boşaltmak ister (StorageService.replaceItem)
        inbox.append(mapOf("mac" to listOf(letter("b"))))
        assertFalse(files.replace(Inbox.KEY, null, readByJs))
        assertEquals(setOf("a", "b"), inbox.ids())
    }

    private fun letter(epk: String) = JSONObject().put("v", 1).put("epk", epk).put("sid", "s").put("ct", "c")
}
