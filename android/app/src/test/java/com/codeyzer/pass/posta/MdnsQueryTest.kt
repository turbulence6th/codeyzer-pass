package com.codeyzer.pass.posta

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.IOException

private const val TAGS = "MIAuzbkrVHE3k9lmVDU1WErMqfUY9RDPwby6xx2gsJYY"

class MdnsQueryTest {
    /**
     * Apple'ın mDNSResponder'ının PTR sorgusuna verdiği tek noktaya cevabın yapısı (dig ile görüldüğü gibi): cevapta PTR,
     * ek bölümde SRV, TXT, A ve AAAA; adlar sıkıştırılmış.
     */
    private fun reply(id: Int): ByteArray {
        val out = ByteArrayOutputStream()
        fun short(value: Int) {
            out.write(value shr 8 and 0xff)
            out.write(value and 0xff)
        }
        fun int(value: Int) {
            short(value ushr 16)
            short(value and 0xffff)
        }
        fun label(text: String) {
            val bytes = text.toByteArray(Charsets.UTF_8)
            out.write(bytes.size)
            out.write(bytes)
        }
        fun pointer(offset: Int) = short(0xc000 or offset)
        short(id)
        short(0x8400)
        short(1)
        short(1)
        short(0)
        short(4)
        val question = out.size()
        label("_codeyzer")
        label("_tcp")
        label("local")
        out.write(0)
        short(12)
        short(1)
        val local = question + 1 + 9 + 1 + 4
        // Cevap: hizmet türü → örnek adı
        pointer(question)
        short(12)
        short(1)
        int(10)
        short(15)
        val instance = out.size()
        label("V4IiUn5NuAMT")
        pointer(question)
        // SRV: port ve sunucunun adı
        pointer(instance)
        short(33)
        short(0x8001)
        int(10)
        short(12)
        short(0)
        short(0)
        short(53652)
        val host = out.size()
        label("Mac")
        pointer(local)
        // TXT: etiketler
        pointer(instance)
        short(16)
        short(0x8001)
        int(10)
        val entries = listOf("t0=$TAGS", "v=1").map { it.toByteArray(Charsets.UTF_8) }
        short(entries.sumOf { it.size + 1 })
        entries.forEach {
            out.write(it.size)
            out.write(it)
        }
        // A ve (yok sayılan) AAAA
        pointer(host)
        short(1)
        short(0x8001)
        int(10)
        short(4)
        out.write(byteArrayOf(192.toByte(), 168.toByte(), 1, 17))
        pointer(host)
        short(28)
        short(0x8001)
        int(10)
        short(16)
        out.write(ByteArray(16))
        return out.toByteArray()
    }

    @Test
    fun `Mac'in cevabından ilan, adres, port ve etiketler okunmalı`() {
        val packet = reply(0x1234)
        val records = MdnsQuery.Records()

        MdnsQuery.parse(packet, packet.size, records)
        val services = MdnsQuery.services(records, "_codeyzer._tcp.local")

        assertEquals(1, services.size)
        assertEquals("192.168.1.17", services[0].address.hostAddress)
        assertEquals(53652, services[0].port)
        assertEquals(mapOf("t0" to TAGS, "v" to "1"), services[0].txt)
    }

    @Test
    fun `adresi ya da etiketleri gelmeyen ilan sayılmamalı`() {
        val records = MdnsQuery.Records()
        records.pointers["_codeyzer._tcp.local"] = mutableSetOf("eksik._codeyzer._tcp.local")
        records.services["eksik._codeyzer._tcp.local"] = "mac.local" to 1234

        assertTrue(MdnsQuery.services(records, "_codeyzer._tcp.local").isEmpty())
    }

    @Test
    fun `sorgu hizmet türü için tek PTR sorusu taşımalı`() {
        val query = MdnsQuery.query(0xbeef, "_codeyzer._tcp.local")

        assertArrayEquals(byteArrayOf(0xbe.toByte(), 0xef.toByte(), 0, 0, 0, 1, 0, 0, 0, 0, 0, 0), query.copyOf(12))
        assertEquals("\u0009_codeyzer\u0004_tcp\u0005local\u0000", String(query, 12, query.size - 16, Charsets.UTF_8))
        assertArrayEquals(byteArrayOf(0, 12, 0, 1), query.copyOfRange(query.size - 4, query.size))
    }

    @Test
    fun `yarım ya da döngülü ad içeren mesaj reddedilmeli`() {
        val half = reply(1).copyOf(60)
        assertThrows(IOException::class.java) { MdnsQuery.parse(half, half.size, MdnsQuery.Records()) }
        // Soru adı kendini gösteren sıkıştırma işaretçisi
        val loop = byteArrayOf(0, 0, 0x84.toByte(), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0xc0.toByte(), 12, 0, 12, 0, 1)
        assertThrows(IOException::class.java) { MdnsQuery.parse(loop, loop.size, MdnsQuery.Records()) }
    }
}
