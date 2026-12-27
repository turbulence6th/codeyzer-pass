package com.codeyzer.pass.net

/**
 * Taramada bulunan servisler (inceleme bulgusu S19; Apple'daki FoundServices'in karşılığı, G8): örnek adı → çözülen uç
 * nokta ve onu gören taramalar. Aynı ağdaki biri sınırsız sahte ilanla belleği ve uygulamaya giden "bulundu" olaylarını
 * şişiremesin: en çok `max` servis bilinir (Apple'ın, Windows'un ve Linux'un sınırıyla aynı). Dolunca yeni servis,
 * bilinenlerden biri kaybolana kadar alınmaz ve bildirilmez; bilinen servis güncellenmeye devam eder. Kaybolan servis
 * unutulur: eşlerin örnek adı her keşif döneminde (10 dk) değişir, eski adlar birikmez (önceden hiç silinmiyordu). Bir
 * servisi birden çok tarama görebilir (eşitleme ve eşleştirme); onu gören son tarama da kaybedince ya da durunca unutulur.
 *
 * Unutulan servisin uç noktası, son `remembered` tanesi içinde kaldıkça bilinmeye devam eder: tarama durduktan ya da
 * servis kaybolduktan hemen sonra süren istekler (arka plandaki posta turunun sonraki istekleri) yeniden çözümleme
 * beklemeden bağlanır; arka planda sistemin araması cevap alamıyor (PostaFetcher). Bu liste de sınırlıdır.
 *
 * Bağlanılamayan uç nokta (eş askıya alınıp döndü, portu değişti; 25 Aralık 2026) geçersiz sayılır (invalidate): servis
 * bilinmeye devam eder, bağlanırken ad yeniden çözülür ve bulunan adres yerine yazılır (refresh). Önceden önbellekteki eski
 * port hep kullanılıyordu.
 *
 * Tek iş parçacığında kullanılır (PeerNetwork'ün durum iş parçacığı); uç nokta tipi testte basit bir değerdir.
 */
class FoundServices<Endpoint>(val max: Int, private val remembered: Int = 0) {
    /** endpoint null: geçersiz sayıldı, bağlanırken yeniden çözülür. */
    private class Entry<E>(var endpoint: E?, val browseIds: MutableSet<String>)

    /** Bulunma sırasıyla: duran taramanın gördükleri en eskisinden unutulur, unutulanlardan önce o düşer. */
    private val entries = LinkedHashMap<String, Entry<Endpoint>>()
    /** Unutulan servislerin son uç noktaları, en eskisi önce. */
    private val forgotten = LinkedHashMap<String, Endpoint>()

    val size: Int get() = entries.size

    fun endpoint(name: String): Endpoint? = entries[name]?.endpoint ?: forgotten[name]

    /** Bulunan ya da değişen servis; uygulamaya bildirilecekse true. Sınır doluyken yeni servis alınmaz. */
    fun found(name: String, endpoint: Endpoint, browseId: String): Boolean {
        val entry = entries[name] ?: if (entries.size < max) Entry(endpoint, HashSet()) else return false
        entry.endpoint = endpoint
        entry.browseIds.add(browseId)
        entries[name] = entry
        forgotten.remove(name)
        return true
    }

    /** Kaybolan servis; bu tarama onu biliyorduysa true (kayboldu bildirilir). Onu gören tarama kalmayınca unutulur. */
    fun lost(name: String, browseId: String): Boolean {
        val entry = entries[name] ?: return false
        if (!entry.browseIds.remove(browseId)) return false
        if (entry.browseIds.isEmpty()) {
            entries.remove(name)
            entry.endpoint?.let { remember(name, it) }
        }
        return true
    }

    /**
     * Tarama durdu ya da yeniden kuruluyor: onun gördükleri bırakılır (bildirilmeden). Yeniden kurulan tarama bulduklarını
     * yeniden bildirir.
     */
    fun forget(browseId: String) {
        entries.keys.toList().forEach { lost(it, browseId) }
    }

    /** Uç noktasına bağlanılamadı: artık kullanılmaz (servis bilinmeye devam eder, kaybı yine bildirilir). */
    fun invalidate(name: String) {
        entries[name]?.endpoint = null
        forgotten.remove(name)
    }

    /** Ad bağlanmak için yeniden çözüldü: bilinen servisin uç noktası olur, bilinmeyenin unutulanlar arasında hatırlanır. */
    fun refresh(name: String, endpoint: Endpoint) {
        val entry = entries[name]
        if (entry != null) entry.endpoint = endpoint else remember(name, endpoint)
    }

    /** Ağ durdu: hiçbir şey bilinmez, unutulanların uç noktaları da. */
    fun clear() {
        entries.clear()
        forgotten.clear()
    }

    private fun remember(name: String, endpoint: Endpoint) {
        if (remembered <= 0) return
        forgotten.remove(name)
        forgotten[name] = endpoint
        while (forgotten.size > remembered) forgotten.remove(forgotten.keys.first())
    }
}
