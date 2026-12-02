package com.codeyzer.pass.net

import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.IOException
import java.io.InputStream

/**
 * Bağlantıdan tek çerçeve: 4 bayt (büyük endian) uzunluk + gövde. Gövde parça parça okunur, bellek gelen bayt kadar
 * büyür (inceleme bulgusu G8): uzunluğa güvenip diziyi baştan ayırmak, 16 bağlantıda 17'şer MB'la telefonun belleğini
 * bitirebiliyordu (OutOfMemoryError, uygulama düşerdi). Yer ayırmak için karşı tarafın o kadar baytı gerçekten göndermesi
 * gerekir.
 */
object FrameReader {
    private const val CHUNK_BYTES = 64 * 1024

    fun read(input: InputStream, maxBytes: Int): ByteArray {
        val header = ByteArray(4)
        fill(input, header)
        val length = ((header[0].toInt() and 0xFF) shl 24) or ((header[1].toInt() and 0xFF) shl 16) or
            ((header[2].toInt() and 0xFF) shl 8) or (header[3].toInt() and 0xFF)
        if (length < 0 || length > maxBytes) throw IOException("Mesaj çok büyük.")
        val body = ByteArrayOutputStream(minOf(length, CHUNK_BYTES))
        val chunk = ByteArray(minOf(length, CHUNK_BYTES).coerceAtLeast(1))
        var remaining = length
        while (remaining > 0) {
            val read = input.read(chunk, 0, minOf(remaining, chunk.size))
            if (read < 0) throw EOFException("Bağlantı erken kapandı.")
            body.write(chunk, 0, read)
            remaining -= read
        }
        return body.toByteArray()
    }

    private fun fill(input: InputStream, target: ByteArray) {
        var offset = 0
        while (offset < target.size) {
            val read = input.read(target, offset, target.size - offset)
            if (read < 0) throw EOFException("Bağlantı erken kapandı.")
            offset += read
        }
    }
}
