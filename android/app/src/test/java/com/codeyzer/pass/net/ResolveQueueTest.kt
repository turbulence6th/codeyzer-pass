package com.codeyzer.pass.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// Çözülmeyi bekleyen adlar (inceleme bulgusu S19): tekrarsız, sınırlı; bekleyeni kalmayan ad çözülmeden atılır
class ResolveQueueTest {
    @Test
    fun `aynı ad yeniden girmemeli, onu bekleyenler tek çözümlemenin sonucunu almalı`() {
        val queue = ResolveQueue<String, String>(max = 8)
        assertTrue(queue.add("eş", "ilk-bilgi", "eşitleme"))
        assertTrue(queue.add("eş", "ikinci-bilgi", "eşleştirme"))
        assertTrue(queue.add("eş", "ikinci-bilgi", "eşitleme"))
        assertTrue(queue.add("öteki", "bilgi", "eşitleme"))
        assertEquals(2, queue.size)
        val first = queue.next()!!
        assertEquals("eş", first.name)
        assertEquals("ilk girenin bilgisi", "ilk-bilgi", first.info)
        assertEquals(setOf("eşitleme", "eşleştirme"), first.waiters)
        assertEquals("öteki", queue.next()?.name)
        assertNull(queue.next())
    }

    @Test
    fun `sınır doluyken yeni ad alınmamalı, kuyruktaki ad bekleyen almaya devam etmeli`() {
        val queue = ResolveQueue<String, String>(max = 2)
        assertTrue(queue.add("a", "bilgi", "tarama"))
        assertTrue(queue.add("b", "bilgi", "tarama"))
        assertFalse(queue.add("c", "bilgi", "tarama"))
        assertTrue(queue.add("a", "bilgi", "istek"))
        queue.next()
        assertTrue("sırası gelen çıktı, yer açıldı", queue.add("c", "bilgi", "tarama"))
    }

    @Test
    fun `sahte ilan seli kuyruğu şişirmemeli, kaybolan ad sırasını beklememeli`() {
        val queue = ResolveQueue<String, String>(max = PeerNetwork.MAX_SERVICES)
        // Bulunup hemen kaybolan binlerce ad: kuyrukta hiçbiri kalmaz
        for (index in 0 until 10_000) {
            queue.add("sahte-$index", "bilgi", "tarama")
            queue.drop("sahte-$index", "tarama")
        }
        assertEquals(0, queue.size)
        // Kaybolmayan sel sınırda durur
        for (index in 0 until 10_000) queue.add("sahte-$index", "bilgi", "tarama")
        assertEquals(PeerNetwork.MAX_SERVICES, queue.size)
    }

    @Test
    fun `başka bekleyeni olan ad kalmalı, duran tarama yalnız kendi beklediklerini bırakmalı`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("ortak", "bilgi", "eşitleme")
        queue.add("ortak", "bilgi", "eşleştirme")
        queue.add("yalnız", "bilgi", "eşleştirme")
        queue.drop("ortak", "eşitleme")
        queue.drop("yok", "eşitleme")
        assertEquals(2, queue.size)
        queue.dropAll("eşleştirme")
        assertEquals(0, queue.size)
        queue.add("a", "bilgi", "tarama")
        queue.add("a", "bilgi", "istek")
        queue.add("b", "bilgi", "istek-2")
        assertEquals("bekleyenlere haber verilsin", listOf("tarama", "istek", "istek-2"), queue.clear())
        assertEquals(0, queue.size)
    }

    // Çözülemeyen ad yeniden denenir (25 Aralık 2026): önceden tek deneme düşünce ad sessizce kayboluyordu, eş görünmüyordu

    @Test
    fun `çözülemeyen ad kaybolmadıkça 2, 10 ve 30 sn sonra yeniden denenmeli, sonra bırakılmalı`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        val delays = mutableListOf<Long?>()
        repeat(4) {
            val pending = queue.next()!!
            val delay = queue.failed(pending.name, pending.info, pending.waiters)
            delays += delay
            if (delay != null) assertTrue("zamanı gelince kuyruğa döner", queue.retry("tablet"))
        }
        assertEquals(listOf(2_000L, 10_000L, 30_000L, null), delays)
        assertEquals(ResolveQueue.RETRY_DELAYS_MS, listOf(2_000L, 10_000L, 30_000L))
        assertEquals(0, queue.size)
        assertNull(queue.next())
    }

    @Test
    fun `yeniden denemeyi beklerken kaybolan ad denenmemeli, sayacı sıfırlanmalı`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        val pending = queue.next()!!
        assertEquals(2_000L, queue.failed(pending.name, pending.info, pending.waiters))
        assertEquals("yeniden denemeyi bekleyen de sayılır", 1, queue.size)
        queue.drop("tablet", "tarama")
        assertEquals(0, queue.size)
        assertFalse(queue.retry("tablet"))
        assertNull(queue.next())
        queue.add("tablet", "bilgi", "tarama")
        val again = queue.next()!!
        assertEquals(2_000L, queue.failed(again.name, again.info, again.waiters))
    }

    @Test
    fun `çözülen adın sayacı sıfırlanmalı`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        var pending = queue.next()!!
        queue.failed(pending.name, pending.info, pending.waiters)
        queue.retry("tablet")
        queue.next()
        queue.resolved("tablet")
        queue.add("tablet", "bilgi", "tarama")
        pending = queue.next()!!
        assertEquals(2_000L, queue.failed(pending.name, pending.info, pending.waiters))
    }

    @Test
    fun `bekleyeni olmayan çözümleme yeniden denenmemeli`() {
        val queue = ResolveQueue<String, String>(max = 8)
        assertNull(queue.failed("tablet", "bilgi", emptyList()))
        assertEquals(0, queue.size)
    }

    @Test
    fun `süresi dolduktan sonra gelen sonuç ad hâlâ bekleniyorsa bekleyenlere verilmeli`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        val pending = queue.next()!!
        queue.failed(pending.name, pending.info, pending.waiters)
        assertEquals(setOf("tarama"), queue.late("tablet"))
        assertEquals("sonuç verildi, yeniden denenmez", 0, queue.size)
        assertFalse(queue.retry("tablet"))
        // Kuyrukta sırasını bekleyen ad da (yeniden bulundu) geç sonucu alır
        queue.add("öteki", "bilgi", "tarama")
        assertEquals(setOf("tarama"), queue.late("öteki"))
        assertNull(queue.next())
        // Kaybolan adın geç sonucu atılır
        assertEquals(emptySet<String>(), queue.late("yok"))
    }

    @Test
    fun `yeniden denemeyi bekleyen ad yeniden bulunursa hemen kuyruğa girmeli`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        val pending = queue.next()!!
        queue.failed(pending.name, pending.info, pending.waiters)
        queue.add("tablet", "bilgi", "istek")
        assertEquals(1, queue.size)
        assertEquals(setOf("tarama", "istek"), queue.next()!!.waiters)
        assertFalse("zamanlayıcı boşa düşer", queue.retry("tablet"))
    }

    @Test
    fun `yeniden denemeyi bekleyenler sınıra sayılmalı, duran tarama onları da bırakmalı, clear onları da döndürmeli`() {
        val queue = ResolveQueue<String, String>(max = 2)
        queue.add("a", "bilgi", "tarama")
        val pending = queue.next()!!
        queue.failed(pending.name, pending.info, pending.waiters)
        assertTrue(queue.add("b", "bilgi", "tarama"))
        assertFalse(queue.add("c", "bilgi", "tarama"))
        assertEquals(listOf("tarama", "tarama"), queue.clear())
        assertEquals(0, queue.size)
        queue.add("a", "bilgi", "tarama")
        val again = queue.next()!!
        queue.failed(again.name, again.info, again.waiters)
        queue.dropAll("tarama")
        assertEquals(0, queue.size)
        assertFalse(queue.retry("a"))
    }

    @Test
    fun `çözülürken kaybolan ad yeniden denenmemeli`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        val pending = queue.next()!!
        queue.drop("tablet", "tarama")
        assertEquals("sürmekte olan çözümlemenin bekleyeni de çıkar", emptySet<String>(), pending.waiters)
        assertNull(queue.failed(pending.name, pending.info, pending.waiters))
        assertEquals(0, queue.size)
    }

    @Test
    fun `çözülürken yeniden bulunan ad çözülemezse hem sırada hem yeniden denemede durmamalı, tek çözümleme, tek bildirim`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        val pending = queue.next()!!
        // Çözülürken ad yeniden bulundu: sıraya girdi
        queue.add("tablet", "bilgi", "tarama")
        assertNull("zaten sırada: zamanlayıcı kurulmaz", queue.failed(pending.name, pending.info, pending.waiters))
        assertEquals(1, queue.size)
        val again = queue.next()!!
        assertEquals(setOf("tarama"), again.waiters)
        assertEquals(emptySet<String>(), queue.resolved("tablet"))
        assertFalse("ikinci çözümleme olmaz", queue.retry("tablet"))
        assertNull(queue.next())
        assertEquals(0, queue.size)
    }

    @Test
    fun `çözülen ad yeniden denemeyi bekliyorsa oradan da çıkmalı, bekleyenleri sonucu almalı`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        val pending = queue.next()!!
        queue.failed(pending.name, pending.info, pending.waiters)
        assertEquals(setOf("tarama"), queue.resolved("tablet"))
        assertEquals(0, queue.size)
        assertFalse(queue.retry("tablet"))
    }

    @Test
    fun `yeniden denemeyi beklerken yeniden bulunan adın sayacı sıfırlanmalı`() {
        val queue = ResolveQueue<String, String>(max = 8)
        queue.add("tablet", "bilgi", "tarama")
        var pending = queue.next()!!
        assertEquals(2_000L, queue.failed(pending.name, pending.info, pending.waiters))
        queue.retry("tablet")
        pending = queue.next()!!
        assertEquals(10_000L, queue.failed(pending.name, pending.info, pending.waiters))
        // Ad yeniden bulundu (yeni ilan): denemeler baştan
        queue.add("tablet", "bilgi", "tarama")
        pending = queue.next()!!
        assertEquals(2_000L, queue.failed(pending.name, pending.info, pending.waiters))
    }
}
