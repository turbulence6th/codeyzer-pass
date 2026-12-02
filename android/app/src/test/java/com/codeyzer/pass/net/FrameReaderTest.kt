package com.codeyzer.pass.net

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.EOFException
import java.io.IOException
import java.io.InputStream

// Bağlantıdan çerçeve okuma (inceleme bulgusu G8): uzunluk okunur okunmaz 17 MB'lık dizi ayrılıyordu; 16 bağlantıda
// telefonun belleği bitebiliyordu
class FrameReaderTest {
    private fun frame(body: ByteArray, length: Int = body.size): ByteArray =
        byteArrayOf((length ushr 24).toByte(), (length ushr 16).toByte(), (length ushr 8).toByte(), length.toByte()) + body

    /** Ağdaki gibi: her okumada en çok birkaç bayt verir; verilen toplam bayt sayılır. */
    private class Trickle(private val data: ByteArray, private val step: Int) : InputStream() {
        var given = 0
        override fun read(): Int = if (given < data.size) data[given++].toInt() and 0xFF else -1
        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            if (given >= data.size) return -1
            val count = minOf(step, length, data.size - given)
            System.arraycopy(data, given, buffer, offset, count)
            given += count
            return count
        }
    }

    @Test
    fun `çerçeve parça parça gelse de olduğu gibi okunmalı`() {
        val body = ByteArray(200_000) { (it * 31 + 7).toByte() }
        assertArrayEquals(body, FrameReader.read(Trickle(frame(body), step = 3_000), maxBytes = 1_000_000))
        assertArrayEquals(ByteArray(0), FrameReader.read(ByteArrayInputStream(frame(ByteArray(0))), maxBytes = 10))
    }

    @Test
    fun `sınırı aşan uzunluk gövde okunmadan reddedilmeli`() {
        val error = assertThrows(IOException::class.java) {
            FrameReader.read(ByteArrayInputStream(frame(ByteArray(0), length = 2_000)), maxBytes = 1_000)
        }
        assertEquals("Mesaj çok büyük.", error.message)
        assertThrows(IOException::class.java) { FrameReader.read(ByteArrayInputStream(frame(ByteArray(0), length = -1)), maxBytes = 1_000) }
    }

    @Test
    fun `büyük uzunluk söyleyip az gönderen bağlantı için uzunluk kadar yer ayrılmamalı`() {
        // 17 MB söyler, 10 bayt gönderip kapanır: okuma gelen kadar ilerler ve bağlantı kapanınca düşer
        val input = Trickle(frame(ByteArray(10), length = 17 * 1024 * 1024), step = 64 * 1024)
        assertThrows(EOFException::class.java) { FrameReader.read(input, maxBytes = 17 * 1024 * 1024) }
        assertEquals(14, input.given)
    }

    @Test
    fun `başlığı yarım kalan bağlantı reddedilmeli`() {
        assertThrows(EOFException::class.java) { FrameReader.read(ByteArrayInputStream(byteArrayOf(0, 0)), maxBytes = 10) }
        assertTrue(runCatching { FrameReader.read(ByteArrayInputStream(ByteArray(0)), maxBytes = 10) }.exceptionOrNull() is EOFException)
    }
}
