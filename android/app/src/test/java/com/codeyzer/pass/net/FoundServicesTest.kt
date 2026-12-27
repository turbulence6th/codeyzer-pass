package com.codeyzer.pass.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// Taramada bulunan servisler (inceleme bulgusu S19; Swift'teki PeerNetworkTests'in FoundServices testlerinin karşılığı)
class FoundServicesTest {
    @Test
    fun `sınır dolunca yeni servis alınmamalı, bilinen güncellenmeli, kaybolanın yeri boşalmalı`() {
        val services = FoundServices<String>(max = 3)
        assertEquals(listOf(true, true, true), listOf("a", "b", "c").map { services.found(it, "uç-$it", "tarama") })
        assertFalse("sınır dolu: yeni servis bildirilmez", services.found("d", "uç-d", "tarama"))
        assertNull(services.endpoint("d"))
        assertTrue("bilinen servis sınır doluyken de güncellenir", services.found("a", "yeni-uç", "tarama"))
        assertEquals("yeni-uç", services.endpoint("a"))
        assertTrue(services.lost("b", "tarama"))
        assertNull(services.endpoint("b"))
        assertTrue("kaybolanın yeri boşaldı", services.found("d", "uç-d", "tarama"))
        assertEquals(3, services.size)
        // Bilinmeyen servisin kaybı bildirilmez
        assertFalse(services.lost("yok", "tarama"))
    }

    @Test
    fun `dönem dönem değişen adlar birikmemeli`() {
        val services = FoundServices<String>(max = PeerNetwork.MAX_SERVICES)
        for (epoch in 0 until 5_000) {
            assertTrue("$epoch. dönem", services.found("ad-$epoch", "uç", "tarama"))
            if (epoch > 0) assertTrue(services.lost("ad-${epoch - 1}", "tarama"))
        }
        assertEquals(1, services.size)
        assertEquals(256, PeerNetwork.MAX_SERVICES)
    }

    @Test
    fun `bir servisi iki tarama görebilmeli, kaybı her taramaya ayrı bildirilmeli`() {
        val services = FoundServices<String>(max = 8)
        services.found("ortak", "uç", "eşitleme")
        services.found("ortak", "uç", "eşleştirme")
        services.found("yalnız", "uç", "eşleştirme")
        assertFalse("bu tarama onu bilmiyordu", services.lost("yalnız", "eşitleme"))
        assertTrue(services.lost("ortak", "eşitleme"))
        assertNotNull("diğer tarama hâlâ görüyor", services.endpoint("ortak"))
        assertFalse("ikinci kez bildirilmez", services.lost("ortak", "eşitleme"))
        services.found("ortak", "uç", "eşitleme")
        services.forget("eşleştirme")
        assertNotNull(services.endpoint("ortak"))
        assertNull(services.endpoint("yalnız"))
        assertEquals(1, services.size)
        services.clear()
        assertEquals(0, services.size)
    }

    @Test
    fun `unutulanın uç noktası son birkaç tane içinde kaldıkça bilinmeli, ağ durunca bilinmemeli`() {
        val services = FoundServices<String>(max = 8, remembered = 2)
        listOf("a", "b", "c").forEach { services.found(it, "uç-$it", "posta") }
        // Posta turu taramayı bırakır ama sonraki istekleri sürer: uç noktası yeniden çözümlemesiz bilinir
        services.forget("posta")
        assertEquals(0, services.size)
        assertNull("en eskisi düştü", services.endpoint("a"))
        assertEquals("uç-b", services.endpoint("b"))
        assertEquals("uç-c", services.endpoint("c"))
        // Unutulan yeniden bulunursa yeniden sayılır, unutulanlardan çıkar
        assertTrue(services.found("b", "yeni-b", "posta"))
        assertEquals(1, services.size)
        assertTrue(services.lost("b", "posta"))
        assertEquals("yeni-b", services.endpoint("b"))
        // Kaybolan da hatırlanır ama bulunmuş sayılmaz: kaybı yeniden bildirilmez
        assertFalse(services.lost("b", "posta"))
        services.clear()
        assertNull(services.endpoint("b"))
        assertNull(services.endpoint("c"))
    }

    // Bağlanılamayan uç nokta (eş askıya alınıp döndü, portu değişti; 25 Aralık 2026): önceden önbellekteki eski port hep
    // kullanılıyordu, yeniden çözülmüyordu

    @Test
    fun `bağlanılamayan uç noktası geçersiz sayılmalı, servis bilinmeye devam etmeli, yeniden çözülen adres kullanılmalı`() {
        val services = FoundServices<String>(max = 8, remembered = 2)
        services.found("tablet", "eski-port", "eşitleme")
        services.invalidate("tablet")
        assertNull("bağlanırken yeniden çözülür", services.endpoint("tablet"))
        assertEquals("servis hâlâ bilinir", 1, services.size)
        services.refresh("tablet", "yeni-port")
        assertEquals("yeni-port", services.endpoint("tablet"))
        // Tarama yeniden bulursa da güncellenir
        services.invalidate("tablet")
        assertTrue(services.found("tablet", "üçüncü-port", "eşitleme"))
        assertEquals("üçüncü-port", services.endpoint("tablet"))
        // Geçersiz sayılan servis kaybolunca kaybı yine bildirilir, eski uç noktası hatırlanmaz
        services.invalidate("tablet")
        assertTrue(services.lost("tablet", "eşitleme"))
        assertNull(services.endpoint("tablet"))
    }

    @Test
    fun `unutulanın uç noktası da geçersiz sayılabilmeli, bilinmeyen adın yeniden çözülen adresi hatırlanmalı`() {
        val services = FoundServices<String>(max = 8, remembered = 2)
        services.found("tablet", "eski-port", "posta")
        services.forget("posta")
        assertEquals("eski-port", services.endpoint("tablet"))
        services.invalidate("tablet")
        assertNull(services.endpoint("tablet"))
        services.refresh("tablet", "yeni-port")
        assertEquals("yeni-port", services.endpoint("tablet"))
        assertEquals("bulunmuş sayılmaz", 0, services.size)
        assertFalse(services.lost("tablet", "posta"))
        services.invalidate("yok")
        assertNull(services.endpoint("yok"))
    }
}
