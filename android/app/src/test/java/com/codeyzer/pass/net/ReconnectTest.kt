package com.codeyzer.pass.net

import com.codeyzer.pass.posta.PostaFetcher
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException

// Bağlanılamayınca adres bir kez yeniden çözülür ve bir kez daha denenir (25 Aralık 2026)
class ReconnectTest {
    @Test
    fun `ilk bağlantı tutarsa yeniden çözülmemeli`() {
        val result = Reconnect.connect("eski", { "bağlandı:$it" }) { fail("çözülmemeli"); null }
        assertEquals("bağlandı:eski", result)
    }

    @Test
    fun `bağlanılamayınca yeniden çözülen adrese bir kez daha bağlanmalı`() {
        val tried = mutableListOf<String>()
        val result = Reconnect.connect("eski", {
            tried += it
            if (it == "eski") throw IOException("Connection refused") else "bağlandı:$it"
        }) { "yeni" }
        assertEquals("bağlandı:yeni", result)
        assertEquals(listOf("eski", "yeni"), tried)
    }

    @Test
    fun `yeniden çözülemezse ilk hata dönmeli`() {
        val refused = IOException("Connection refused")
        try {
            Reconnect.connect("eski", { throw refused }) { null }
            fail("hata beklenirdi")
        } catch (error: IOException) {
            assertSame(refused, error)
        }
    }

    @Test
    fun `ikinci deneme de tutmazsa denemeler bitmeli`() {
        var attempts = 0
        try {
            Reconnect.connect("eski", { attempts++; throw IOException("timeout") }) { "yeni" }
            fail("hata beklenirdi")
        } catch (error: IOException) {
            assertEquals(2, attempts)
        }
    }

    @Test
    fun `en uzun bağlantı kurma ad çözümü, bağlantı, yeniden çözüm ve ikinci bağlantıdır, bekleyenin süresi bunu kapsamalı`() {
        // Her adım süresinin sonunda düşer: geçen süre çağıranın beklemesini aşmamalı
        var elapsed = 0L
        val resolveMs = PeerNetwork.RESOLVE_WAIT_MS
        val connectMs = PeerNetwork.CONNECT_TIMEOUT_MS.toLong()
        elapsed += resolveMs
        try {
            Reconnect.connect("eski", { elapsed += connectMs; throw IOException("timeout") }) { elapsed += resolveMs; "yeni" }
            fail("hata beklenirdi")
        } catch (_: IOException) {
        }
        assertEquals(Reconnect.worstCaseMs(resolveMs, connectMs), elapsed)
        assertEquals(PeerNetwork.CONNECT_BUDGET_MS, elapsed)
        assertEquals("ad çözümü sıradaki bir çözümlemeyi de bekler", 2L * PeerNetwork.CONNECT_TIMEOUT_MS, resolveMs)
        // Arka plandaki posta alımı (PostaFetcher) bağlantı kurmayı ve cevabı birlikte bekler
        assertEquals(PeerNetwork.CONNECT_BUDGET_MS + 15_000L, PostaFetcher.EXCHANGE_WAIT_MS)
    }
}
