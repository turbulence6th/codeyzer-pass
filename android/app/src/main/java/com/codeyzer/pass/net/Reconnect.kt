package com.codeyzer.pass.net

import java.io.IOException

/**
 * Bilinen adrese bağlanılamayınca (bağlantı reddedildi ya da zaman aşımı: eş askıya alınıp döndü, portu değişti; 25 Aralık
 * 2026) ad bir kez yeniden çözülür ve bir kez daha bağlanılır. Yalnız bağlantı kurulurken: istek gönderildikten sonraki hata
 * yeniden denenmez (istek eşe ulaşmış olabilir). Sistem bilmeyen düz işlev: bağlanmayı ve çözmeyi çağıran verir.
 */
object Reconnect {
    /**
     * Bağlantı kurmanın en uzun süresi: ad çözülür (önbellekte yoksa), bağlanılır, olmazsa ad yeniden çözülür ve bir kez daha
     * bağlanılır. Bağlantıyı bekleyen (PostaFetcher) bundan ve cevabın süresinden kısa beklemez.
     */
    fun worstCaseMs(resolveMs: Long, connectMs: Long): Long = 2 * (resolveMs + connectMs)

    fun <Address, Connection> connect(first: Address, connect: (Address) -> Connection, refresh: () -> Address?): Connection =
        try {
            connect(first)
        } catch (error: IOException) {
            val fresh = refresh() ?: throw error
            connect(fresh)
        }
}
