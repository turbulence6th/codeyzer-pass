package com.codeyzer.pass.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// Gelen bağlantı yuvaları (inceleme bulgusu G8): tek bir adres bütün yuvaları tutup gelen eşitlemeyi tıkayamamalı
class IncomingSlotsTest {
    @Test
    fun `adres başına ve toplam sınır uygulanmalı`() {
        val slots = IncomingSlots(max = 5, maxPerAddress = 2)
        assertEquals(listOf(true, true, false), List(3) { slots.take("192.168.1.30") })
        assertEquals(listOf(true, true, true, false), listOf("a", "a", "b", "c").map(slots::take))
    }

    @Test
    fun `kapanan bağlantı yuvasını geri vermeli, yuva almamış adres bir şey geri veremez`() {
        val slots = IncomingSlots(max = 2, maxPerAddress = 2)
        assertTrue(slots.take("a"))
        assertTrue(slots.take("a"))
        assertFalse(slots.take("b"))
        slots.release("a")
        assertTrue(slots.take("b"))
        slots.release("yok")
        assertFalse(slots.take("c"))
    }
}
