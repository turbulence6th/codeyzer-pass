package com.codeyzer.pass.net

/**
 * Çözülmeyi bekleyen servis adları (inceleme bulgusu S19). NSD aynı anda tek çözümleme yapar (API 34 öncesi): adlar
 * sırayla çözülür, takılan her ad sırayı en çok 5 sn tutar. Kuyruk ada göre tekrarsızdır: aynı adı bekleyenler (eşitleme
 * ve eşleştirme taraması, bağlanmak için adı çözen istek) tek çözümlemenin sonucunu alır. En çok `max` ad bekler: sahte
 * ilan seli kuyruğu ve belleği şişiremez; sınır doluyken yeni ad alınmaz. Bekleyeni kalmayan ad (servis kayboldu, tarama
 * durdu) çözülmeden atılır. Önceden kuyruk sınırsızdı, aynı ad defalarca girebiliyordu, kaybolan ad da sırasını bekliyordu.
 *
 * Çözülemeyen ad (süre doldu ya da NSD hata verdi; 25 Aralık 2026) ad kaybolmadıkça RETRY_DELAYS_MS aralıklarla yeniden
 * denenir: önceden tek deneme düşünce ad sessizce kayboluyordu, eş ancak ilanı değişince (10 dakikaya kadar) görünüyordu.
 * Yeniden denemeyi bekleyen ad da sınıra sayılır; kaybolunca (drop) denenmez. Süresi dolduktan sonra gelen sonuç ad hâlâ
 * bekleniyorsa bekleyenlere verilir (late). Zamanlamayı çağıran yapar: failed bekleme süresini döner, süre dolunca retry.
 *
 * Info: çözümlemeye verilen servis bilgisi (ilk girenin bilgisi kullanılır). Tek iş parçacığında kullanılır.
 */
class ResolveQueue<Info, Waiter>(val max: Int) {
    class Pending<Info, Waiter>(val name: String, val info: Info, val waiters: MutableSet<Waiter>)

    companion object {
        /** Çözülemeyen adın yeniden denenmeden önceki beklemeleri; sonra ad bırakılır (yeniden bulunana kadar). */
        val RETRY_DELAYS_MS = listOf(2_000L, 10_000L, 30_000L)
    }

    private val waiting = LinkedHashMap<String, Pending<Info, Waiter>>()
    /** Yeniden denenme zamanını bekleyen adlar. */
    private val delayed = LinkedHashMap<String, Pending<Info, Waiter>>()
    /** Ad → art arda başarısız çözümleme sayısı. */
    private val attempts = HashMap<String, Int>()
    /** Çözülmekte olan ad: kaybolursa bekleyeni ondan da çıkar (yeniden denenmez, sonucu bildirilmez). */
    private var active: Pending<Info, Waiter>? = null

    val size: Int get() = waiting.size + delayed.size

    /**
     * Adı bekleyenlere ekler; ad kuyruktaysa yeniden girmez. Yeniden denenmeyi bekleyen ad (yeniden bulundu) beklemeden
     * kuyruğa girer. Kuyruğa yeniden giren adın denemeleri baştan sayılır (yeni ilan, yeni istek). Sınır doluyken yeni ad
     * alınmaz: false.
     */
    fun add(name: String, info: Info, waiter: Waiter): Boolean {
        val queued = waiting[name]
        val pending = queued ?: delayed.remove(name) ?: if (size < max) Pending(name, info, LinkedHashSet<Waiter>()) else return false
        if (queued == null) attempts.remove(name)
        pending.waiters.add(waiter)
        waiting[name] = pending
        return true
    }

    /** Sıradaki ad ve onu bekleyenler (kuyruktan çıkar); kuyruk boşsa null. */
    fun next(): Pending<Info, Waiter>? {
        val name = waiting.keys.firstOrNull() ?: return null
        return waiting.remove(name).also { active = it }
    }

    /**
     * Ad çözülemedi: bekleyenleri (yalnız yeniden denemeyi bekleyebilecekler, ör. taramalar) için ad bir süre sonra yeniden
     * denenir. Bekleme süresi döner; bekleyen yoksa ya da denemeler bittiyse null (ad bırakılır, sayacı sıfırlanır). Ad
     * çözülürken yeniden kuyruğa girdiyse (yeniden bulundu) bekleyenler ona katılır, null: sırası gelince çözülür; hem sırada
     * hem yeniden denemede durup iki kez çözülmez, iki kez bildirilmez.
     */
    fun failed(name: String, info: Info, waiters: Collection<Waiter>): Long? {
        waiting[name]?.let { queued ->
            queued.waiters.addAll(waiters)
            return null
        }
        val attempt = attempts[name] ?: 0
        if (waiters.isEmpty() || attempt >= RETRY_DELAYS_MS.size) {
            attempts.remove(name)
            return null
        }
        attempts[name] = attempt + 1
        val pending = delayed[name] ?: Pending(name, info, LinkedHashSet<Waiter>())
        pending.waiters.addAll(waiters)
        delayed[name] = pending
        return RETRY_DELAYS_MS[attempt]
    }

    /** Yeniden deneme zamanı geldi: ad hâlâ bekleniyorsa kuyruğa döner (true). */
    fun retry(name: String): Boolean {
        val pending = delayed.remove(name) ?: return false
        if (waiting[name] == null) waiting[name] = pending else waiting[name]!!.waiters.addAll(pending.waiters)
        return true
    }

    /**
     * Ad çözüldü: sayacı sıfırlanır, yeniden denemeyi bekliyorsa oradan da çıkar (yeniden çözülmez); oradaki bekleyenler
     * döner, sonuç onlara da verilir.
     */
    fun resolved(name: String): Set<Waiter> {
        attempts.remove(name)
        return delayed.remove(name)?.waiters ?: emptySet()
    }

    /**
     * Süresi dolduktan sonra gelen sonuç: ad hâlâ bekleniyorsa (yeniden denemeyi ya da sırasını bekliyor) bekleyenleri
     * kuyruktan çıkar ve döner; beklenmiyorsa (kayboldu) boş.
     */
    fun late(name: String): Set<Waiter> {
        val waiters = LinkedHashSet<Waiter>()
        delayed.remove(name)?.let { waiters.addAll(it.waiters) }
        waiting.remove(name)?.let { waiters.addAll(it.waiters) }
        if (waiters.isNotEmpty()) attempts.remove(name)
        return waiters
    }

    /** Bekleyen artık beklemiyor (servis kayboldu); bekleyeni kalmayan ad atılır, yeniden denenmez. */
    fun drop(name: String, waiter: Waiter) {
        active?.takeIf { it.name == name }?.waiters?.remove(waiter)
        for (map in listOf(waiting, delayed)) {
            val pending = map[name] ?: continue
            pending.waiters.remove(waiter)
            if (pending.waiters.isEmpty()) map.remove(name)
        }
        if (waiting[name] == null && delayed[name] == null) attempts.remove(name)
    }

    /** Bekleyen hiçbir adı beklemiyor (tarama durdu). */
    fun dropAll(waiter: Waiter) {
        (waiting.keys + delayed.keys).toList().forEach { drop(it, waiter) }
    }

    /** Hepsini bırakır; bekleyenler döner (sonuçsuz kalmasınlar diye çağıran onlara haber verir). */
    fun clear(): List<Waiter> =
        (waiting.values + delayed.values).flatMap { it.waiters }.also {
            waiting.clear()
            delayed.clear()
            attempts.clear()
            active = null
        }
}
