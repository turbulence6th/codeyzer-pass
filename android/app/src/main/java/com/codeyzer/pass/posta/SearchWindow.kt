package com.codeyzer.pass.posta

/**
 * Arka plan işinin aynı ağdaki eşleri ne kadar arayacağı (PostaFetcher; inceleme bulgusu E8). Telefonlar ve tabletler arka
 * planda ilan vermez (8.2, 14.2): bütün eşleri beklemek her çalışmayı 20 sn'ye uzatıyordu. Arka planda ilan veren eşlerin
 * (masaüstü) hepsiyle konuşulunca biter. Bizim eşlerimizden hiçbirinin ilanı duyulmazsa QUIET_MS'te bırakılır (aynı ağda
 * yoklar); biri duyulduysa ağ çalışıyordur, öbür masaüstleri en geç SEARCH_MS'e kadar beklenir. Masaüstü eşi yoksa önde
 * olabilecek bir telefonun ilanı için QUIET_MS dinlenir. Duyulan eşlerle başlayan konuşmalar ayrıca bitirilir.
 */
object SearchWindow {
    const val QUIET_MS = 5_000L
    const val SEARCH_MS = 20_000L
    const val POLL_MS = 100L

    fun keepSearching(elapsedMs: Long, backgroundPeers: Int, backgroundDone: Int, heardPeer: Boolean): Boolean = when {
        backgroundPeers > 0 && backgroundDone >= backgroundPeers -> false
        elapsedMs < QUIET_MS -> true
        !heardPeer || backgroundDone >= backgroundPeers -> false
        else -> elapsedMs < SEARCH_MS
    }
}
