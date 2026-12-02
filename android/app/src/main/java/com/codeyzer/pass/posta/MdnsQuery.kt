package com.codeyzer.pass.posta

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.DatagramPacket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.MulticastSocket
import java.net.NetworkInterface
import java.net.SocketTimeoutException
import java.security.SecureRandom

/**
 * Aynı ağdaki ilanları kendi sorgumuzla bulmak (RFC 6762 6.7, "legacy unicast"): sorgu 5353 dışındaki bir porttan çok
 * noktaya gönderilir, cevap doğrudan bu porta tek noktaya gelir. Arka plandaki uygulamaya sistemin aramasının (NSD)
 * cevapları ulaşmıyor; tek noktaya gelen cevap ekran kapalıyken de süzülmez. Apple'ın mDNSResponder'ı PTR sorgusuna
 * ilanın SRV, TXT ve A kayıtlarını aynı pakette ekler (Mac menü çubuğunda hep açıktır).
 */
object MdnsQuery {
    class Service(val instance: String, val address: InetAddress, val port: Int, val txt: Map<String, String>)

    /** Bir cevaptaki kayıtlar (adlar küçük harfle). */
    class Records {
        val pointers = HashMap<String, MutableSet<String>>()
        val services = HashMap<String, Pair<String, Int>>()
        val texts = HashMap<String, Map<String, String>>()
        val addresses = HashMap<String, Inet4Address>()
    }

    private const val PORT = 5353
    private const val TYPE_A = 1
    private const val TYPE_PTR = 12
    private const val TYPE_TXT = 16
    private const val TYPE_SRV = 33
    private const val CLASS_IN = 1
    /** Kayıp pakete karşı sorgu birkaç kez gönderilir. */
    private val SEND_AT_MS = longArrayOf(0, 1_000, 2_500)
    private val random = SecureRandom()

    /** `type`: "_codeyzer._tcp.local". Süre boyunca gelen bütün cevaplar birleştirilir; done true dönünce erken biter. */
    fun browse(type: String, timeoutMs: Long, done: (List<Service>) -> Boolean = { false }): List<Service> {
        val group = InetAddress.getByAddress(byteArrayOf(224.toByte(), 0, 0, 251.toByte()))
        val id = random.nextInt(0x10000)
        val query = query(id, type)
        val records = Records()
        val interfaces = lanInterfaces()
        // Bu cihazın kendi ilanı (uygulama öndeyken) eşin ilanı sanılmasın: keşif etiketleri iki yönde aynıdır
        val own = interfaces.flatMap { it.inetAddresses.toList() }.toSet()
        val found = { services(records, type).filter { it.address !in own } }
        MulticastSocket(0).use { socket ->
            socket.timeToLive = 255
            val start = System.currentTimeMillis()
            var sent = 0
            val buffer = ByteArray(9_000)
            while (true) {
                val elapsed = System.currentTimeMillis() - start
                if (elapsed >= timeoutMs) break
                while (sent < SEND_AT_MS.size && elapsed >= SEND_AT_MS[sent]) {
                    send(socket, interfaces, DatagramPacket(query, query.size, group, PORT))
                    sent++
                }
                val nextSend = if (sent < SEND_AT_MS.size) SEND_AT_MS[sent] else timeoutMs
                socket.soTimeout = (minOf(nextSend, timeoutMs) - elapsed).coerceAtLeast(1).toInt()
                val packet = DatagramPacket(buffer, buffer.size)
                try {
                    socket.receive(packet)
                } catch (timeout: SocketTimeoutException) {
                    continue
                }
                // Sadece bu sorgunun cevabı (legacy unicast cevabı sorgunun kimliğini taşır)
                runCatching { if (readShort(packet.data, 0) == id) parse(packet.data, packet.length, records) }
                if (done(found())) break
            }
        }
        return found()
    }

    /** Ağ geçidi olan yerel ağ arayüzleri (Wi-Fi, Ethernet): sorgu her birinden gönderilir. */
    private fun lanInterfaces(): List<NetworkInterface> =
        NetworkInterface.getNetworkInterfaces()?.toList().orEmpty().filter { network ->
            runCatching { network.isUp && !network.isLoopback && network.supportsMulticast() }.getOrDefault(false) &&
                network.inetAddresses.toList().any { it is Inet4Address && it.isSiteLocalAddress }
        }

    private fun send(socket: MulticastSocket, interfaces: List<NetworkInterface>, packet: DatagramPacket) {
        if (interfaces.isEmpty()) {
            runCatching { socket.send(packet) }
            return
        }
        for (network in interfaces) {
            runCatching {
                socket.networkInterface = network
                socket.send(packet)
            }
        }
    }

    fun query(id: Int, name: String): ByteArray {
        val out = ByteArrayOutputStream()
        fun short(value: Int) {
            out.write(value shr 8 and 0xff)
            out.write(value and 0xff)
        }
        short(id)
        short(0) // standart sorgu
        short(1) // bir soru
        short(0)
        short(0)
        short(0)
        for (label in name.trimEnd('.').split('.')) {
            val bytes = label.toByteArray(Charsets.UTF_8)
            out.write(bytes.size)
            out.write(bytes)
        }
        out.write(0)
        short(TYPE_PTR)
        short(CLASS_IN)
        return out.toByteArray()
    }

    /** DNS mesajını okur (ad sıkıştırması dahil); bozuk mesajda hata fırlatır. */
    fun parse(data: ByteArray, length: Int, records: Records) {
        if (length < 12) throw IOException("Kısa mDNS mesajı.")
        val questions = readShort(data, 4)
        val count = readShort(data, 6) + readShort(data, 8) + readShort(data, 10)
        var offset = 12
        repeat(questions) {
            offset = readName(data, length, offset).second + 4
        }
        repeat(count) {
            val (name, afterName) = readName(data, length, offset)
            if (afterName + 10 > length) throw IOException("Yarım mDNS kaydı.")
            val type = readShort(data, afterName)
            val size = readShort(data, afterName + 8)
            val start = afterName + 10
            if (start + size > length) throw IOException("Yarım mDNS kaydı.")
            val key = name.lowercase()
            when (type) {
                TYPE_PTR -> records.pointers.getOrPut(key) { LinkedHashSet() }.add(readName(data, length, start).first.lowercase())
                TYPE_SRV -> if (size >= 7) records.services[key] = readName(data, length, start + 6).first.lowercase() to readShort(data, start + 4)
                TYPE_TXT -> records.texts[key] = readText(data, start, size)
                TYPE_A -> if (size == 4) records.addresses[key] = InetAddress.getByAddress(data.copyOfRange(start, start + 4)) as Inet4Address
            }
            offset = start + size
        }
    }

    fun services(records: Records, type: String): List<Service> =
        records.pointers[type.trimEnd('.').lowercase()].orEmpty().mapNotNull { instance ->
            val (host, port) = records.services[instance] ?: return@mapNotNull null
            val address = records.addresses[host] ?: return@mapNotNull null
            val txt = records.texts[instance] ?: return@mapNotNull null
            Service(instance.substringBefore('.'), address, port, txt)
        }

    private fun readShort(data: ByteArray, offset: Int): Int =
        (data[offset].toInt() and 0xff shl 8) or (data[offset + 1].toInt() and 0xff)

    /** Ad ve adın ardından gelen konum; sıkıştırma işaretçileri izlenir (döngüye karşı sınırlı). */
    private fun readName(data: ByteArray, length: Int, from: Int): Pair<String, Int> {
        val labels = ArrayList<String>()
        var offset = from
        var end = -1
        var jumps = 0
        while (true) {
            if (offset >= length) throw IOException("Yarım mDNS adı.")
            val size = data[offset].toInt() and 0xff
            when {
                size == 0 -> {
                    if (end < 0) end = offset + 1
                    break
                }
                size and 0xc0 == 0xc0 -> {
                    if (offset + 1 >= length || ++jumps > 16) throw IOException("Bozuk mDNS adı.")
                    if (end < 0) end = offset + 2
                    offset = (size and 0x3f shl 8) or (data[offset + 1].toInt() and 0xff)
                }
                else -> {
                    if (offset + 1 + size > length) throw IOException("Yarım mDNS adı.")
                    labels.add(String(data, offset + 1, size, Charsets.UTF_8))
                    offset += 1 + size
                }
            }
        }
        return labels.joinToString(".") to end
    }

    /** TXT: uzunluk önekli "anahtar=değer" dizeleri. */
    private fun readText(data: ByteArray, start: Int, size: Int): Map<String, String> {
        val entries = LinkedHashMap<String, String>()
        var offset = start
        while (offset < start + size) {
            val length = data[offset].toInt() and 0xff
            if (offset + 1 + length > start + size) break
            val entry = String(data, offset + 1, length, Charsets.UTF_8)
            if (entry.isNotEmpty()) entries[entry.substringBefore('=')] = entry.substringAfter('=', "")
            offset += 1 + length
        }
        return entries
    }
}
