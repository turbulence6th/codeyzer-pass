package com.codeyzer.pass.drive

import com.codeyzer.pass.TestData
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Alındı işareti (POSTA_VE_BULUT.md 3.12 › Alındı işareti; 27 Aralık 2026): arka plan işi mektubu gelen kutusuna alınca Drive'dan
 * silmez, yerinde işaretler. Ortak örnek test-verileri/posta/alindi.json (uygulamada alindiIsareti.test.ts, iPhone'da
 * DriveKutusuTests.swift).
 */
class DriveLettersTest {
    private val sample = TestData.json("posta/alindi.json")

    private fun strings(name: String, of: JSONObject): List<String> {
        val array = of.getJSONArray(name)
        return (0 until array.length()).map { array.getString(it) }
    }

    @Test
    fun `işaretli mektuplardan gelen kutusunda duranlar indirilmez, olmayan yeniden alınır`() {
        val box = sample.getJSONArray("kutu")
        val files = (0 until box.length()).map { box.getJSONObject(it) }
        val receiver = sample.getJSONObject("alici")
        val plan = DriveLetters.plan(files, strings("gelenKutusu", receiver).toSet())
        assertEquals(strings("indirilecek", receiver), plan.download.map { it.id })
        assertEquals(strings("isaretliIndirilecek", receiver), plan.download.filter { it.held }.map { it.id })
        assertEquals(strings("atlanacak", receiver), plan.skip.map { it.id })
    }

    @Test
    fun `işaretleme isteği ve kutu sorgusu uygulamanınkiyle aynı`() {
        val drive = sample.getJSONObject("drive")
        val hold = drive.getJSONObject("isaretle")
        assertEquals(TestData.plain(hold.getJSONObject("govde")), TestData.plain(JSONObject(DriveLetters.HOLD_BODY)))
        assertEquals(TestData.plain(hold.getJSONObject("baslik")), TestData.plain(JSONObject(DriveLetters.HOLD_HEADERS as Map<*, *>)))
        assertEquals(hold.getString("yontem"), DriveLetters.HOLD_METHOD)
        assertEquals(drive.getString("kutuSorgusu"), DriveLetters.boxQuery("casper"))
    }

    @Test
    fun `işaretleme yalnız kalıcı olarak reddedilince mektup silinir, geçici hatada kutuda kalır`() {
        val rule = sample.getJSONObject("isaretlenemeyince")
        val refused = rule.getJSONArray("silinir")
        val kept = rule.getJSONArray("kalir")
        for (i in 0 until refused.length()) assertEquals("${refused.getInt(i)}", true, DriveLetters.holdRefusedForGood(refused.getInt(i)))
        for (i in 0 until kept.length()) {
            val status = kept.getInt(i).takeIf { it != 0 }
            assertEquals("$status", false, DriveLetters.holdRefusedForGood(status))
        }
    }
}
