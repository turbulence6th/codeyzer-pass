package com.codeyzer.pass.net

/**
 * Çözülmeyi bekleyen servis adları (inceleme bulgusu S19). NSD aynı anda tek çözümleme yapar (API 34 öncesi): adlar
 * sırayla çözülür, takılan her ad sırayı en çok 5 sn tutar. Kuyruk ada göre tekrarsızdır: aynı adı bekleyenler (eşitleme
 * ve eşleştirme taraması, bağlanmak için adı çözen istek) tek çözümlemenin sonucunu alır. En çok `max` ad bekler: sahte
 * ilan seli kuyruğu ve belleği şişiremez; sınır doluyken yeni ad alınmaz. Bekleyeni kalmayan ad (servis kayboldu, tarama
 * durdu) çözülmeden atılır. Önceden kuyruk sınırsızdı, aynı ad defalarca girebiliyordu, kaybolan ad da sırasını bekliyordu.
 *
 * Info: çözümlemeye verilen servis bilgisi (ilk girenin bilgisi kullanılır). Tek iş parçacığında kullanılır.
 */
class ResolveQueue<Info, Waiter>(val max: Int) {
    class Pending<Info, Waiter>(val name: String, val info: Info, val waiters: MutableSet<Waiter>)

    private val waiting = LinkedHashMap<String, Pending<Info, Waiter>>()

    val size: Int get() = waiting.size

    /** Adı bekleyenlere ekler; ad kuyruktaysa yeniden girmez. Sınır doluyken yeni ad alınmaz: false. */
    fun add(name: String, info: Info, waiter: Waiter): Boolean {
        val pending = waiting[name] ?: if (waiting.size < max) Pending(name, info, LinkedHashSet<Waiter>()) else return false
        pending.waiters.add(waiter)
        waiting[name] = pending
        return true
    }

    /** Sıradaki ad ve onu bekleyenler (kuyruktan çıkar); kuyruk boşsa null. */
    fun next(): Pending<Info, Waiter>? {
        val name = waiting.keys.firstOrNull() ?: return null
        return waiting.remove(name)
    }

    /** Bekleyen artık beklemiyor (servis kayboldu); bekleyeni kalmayan ad atılır. */
    fun drop(name: String, waiter: Waiter) {
        val pending = waiting[name] ?: return
        pending.waiters.remove(waiter)
        if (pending.waiters.isEmpty()) waiting.remove(name)
    }

    /** Bekleyen hiçbir adı beklemiyor (tarama durdu). */
    fun dropAll(waiter: Waiter) {
        waiting.keys.toList().forEach { drop(it, waiter) }
    }

    /** Hepsini bırakır; bekleyenler döner (sonuçsuz kalmasınlar diye çağıran onlara haber verir). */
    fun clear(): List<Waiter> = waiting.values.flatMap { it.waiters }.also { waiting.clear() }
}
