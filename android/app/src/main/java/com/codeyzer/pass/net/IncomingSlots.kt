package com.codeyzer.pass.net

/**
 * Gelen bağlantı yuvaları: toplam ve adres başına sınır (inceleme bulgusu G8). Tek bir adres bütün yuvaları tutup gelen
 * eşitlemeyi tıkayamaz. Bağlantıyı kabul eden ve kapatan iş parçacıkları paylaşır.
 */
class IncomingSlots(private val max: Int, private val maxPerAddress: Int) {
    private var total = 0
    private val byAddress = HashMap<String, Int>()

    /** Yuva verildiyse true; bağlantı kapanınca release ile geri verilir. */
    @Synchronized
    fun take(address: String): Boolean {
        val used = byAddress[address] ?: 0
        if (total >= max || used >= maxPerAddress) return false
        total++
        byAddress[address] = used + 1
        return true
    }

    @Synchronized
    fun release(address: String) {
        val used = byAddress[address] ?: return
        total--
        if (used == 1) byAddress.remove(address) else byAddress[address] = used - 1
    }
}
