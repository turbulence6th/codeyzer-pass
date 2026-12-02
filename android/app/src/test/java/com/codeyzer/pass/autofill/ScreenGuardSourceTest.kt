package com.codeyzer.pass.autofill

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Cihazda bulunan iki hata (30 Kasım 2026, Android 16 emülatörü) kodun yapısıyla sınanır; sistem sınıfları taklit edilmez
 * (TEST_STRATEJISI.md 9.4). Yorum satırları sayılmaz.
 */
class ScreenGuardSourceTest {
    private fun code(path: String) = File(path).readLines()
        .filterNot { it.trim().startsWith("//") || it.trim().startsWith("*") || it.trim().startsWith("/*") }

    /**
     * Otomatik doldurma ekranı hep korumalı (inceleme bulgusu H21): onay pencereleri etkinliğin FLAG_SECURE'unu almaz, her
     * biri kendi penceresidir. Güven sorusu ve "doğrulanmamış" penceresi ekran görüntüsünde görünüyordu.
     */
    @Test
    fun `doldurma ekranının pencereleri yalnız korumalı yardımcıyla gösterilir`() {
        val lines = code("src/main/java/com/codeyzer/pass/autofill/AutofillActivity.kt")
        val helper = lines.indexOfFirst { it.contains("fun AlertDialog.Builder.showSecure()") }
        assertTrue("showSecure yardımcısı yok", helper >= 0)
        // Yardımcının kendisi pencereyi gösterir; başka hiçbir yer show() çağırmaz
        val show = Regex("""\bshow\(\)""")
        val shows = lines.withIndex().filter { (_, line) -> show.containsMatchIn(line) }.map { it.index }
        assertEquals(1, shows.size)
        assertTrue(shows.single() in helper..helper + 4)
        val body = lines.subList(helper, helper + 5).joinToString("\n")
        // Bayrak gösterilmeden önce: ilk kare de korumalı
        assertTrue(body, body.indexOf("FLAG_SECURE") in 0 until show.find(body)!!.range.first)
    }
}
