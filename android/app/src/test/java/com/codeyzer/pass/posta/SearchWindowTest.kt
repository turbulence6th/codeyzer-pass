package com.codeyzer.pass.posta

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// Arka plan işinin aynı ağdaki eşleri arama süresi (inceleme bulgusu E8): önceden her çalışma bütün eşleri, arka planda
// ilan vermeyen telefonları da bekleyip 20 sn sürüyordu
class SearchWindowTest {
    @Test
    fun `masaüstlerinin hepsiyle konuşulunca hemen bitmeli, telefonlar beklenmemeli`() {
        assertFalse(SearchWindow.keepSearching(800, backgroundPeers = 1, backgroundDone = 1, heardPeer = true))
        assertFalse(SearchWindow.keepSearching(800, backgroundPeers = 2, backgroundDone = 2, heardPeer = true))
    }

    @Test
    fun `hiçbir eşin ilanı duyulmazsa 5 sn'de bırakılmalı`() {
        assertTrue(SearchWindow.keepSearching(4_900, backgroundPeers = 2, backgroundDone = 0, heardPeer = false))
        assertFalse(SearchWindow.keepSearching(5_000, backgroundPeers = 2, backgroundDone = 0, heardPeer = false))
    }

    @Test
    fun `bir eş duyulduysa öbür masaüstleri en geç 20 sn beklenmeli`() {
        assertTrue(SearchWindow.keepSearching(12_000, backgroundPeers = 2, backgroundDone = 1, heardPeer = true))
        assertFalse(SearchWindow.keepSearching(20_000, backgroundPeers = 2, backgroundDone = 1, heardPeer = true))
    }

    @Test
    fun `masaüstü eşi yoksa önde olabilecek bir telefon için 5 sn dinlenmeli`() {
        assertTrue(SearchWindow.keepSearching(3_000, backgroundPeers = 0, backgroundDone = 0, heardPeer = false))
        assertFalse(SearchWindow.keepSearching(5_000, backgroundPeers = 0, backgroundDone = 0, heardPeer = true))
        assertFalse(SearchWindow.keepSearching(5_000, backgroundPeers = 0, backgroundDone = 0, heardPeer = false))
    }
}
