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
}
