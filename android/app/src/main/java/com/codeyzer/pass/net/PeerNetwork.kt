package com.codeyzer.pass.net

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.util.Log
import com.codeyzer.pass.BuildConfig
import java.io.BufferedOutputStream
import java.io.DataOutputStream
import java.io.IOException
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Cihazlar arası ağ (Android): iOS ve Mac'in Swift çekirdeğiyle (apple/Sources/CodeyzerAg/PeerNetwork.swift) ve masaüstünün
 * Node sürümüyle (desktop/src/network.ts) aynı protokol:
 * - "_codeyzer._tcp" ilanı ve taraması NSD ile (Android'in mDNS'i); örnek adı her keşif döneminde değişir, TXT kaydı
 *   etiketleri taşır. Adres uygulama katmanı için opaktır ("nsd:<örnek adı>"), bağlanırken çözülen adres kullanılır.
 * - TCP'de bağlantı başına tek istek–tek cevap; mesaj 4 bayt (büyük endian) uzunluk + UTF-8 JSON.
 * - İstek mühürlü zarftır, cevap {"envelope": …, "failed": …} nesnesidir. Bu katman JSON'u yorumlamaz, sadece taşır.
 * Durum tek iş parçacığında değişir; bağlantılar ayrı iş parçacıklarında.
 *
 * Hata ayıklama derlemesi ne olduğunu `CzAg` etiketiyle günlüğe yazar (`adb logcat -s CzAg`; ANDROID_UYGULAMASI.md 14):
 * bulunan ve kaybolan servis adı, çözümleme (adres, hata kodu, süre dolması, geç sonuç), bağlanamama, askıya alma ve dönüş
 * (port). TXT kaydı (etiketler) ve mesajlar yazılmaz.
 */
class PeerNetwork(context: Context) {
    data class Advertisement(val instanceName: String, val txt: Map<String, String>)

    companion object {
        const val SERVICE_TYPE = "_codeyzer._tcp"
        /** Çekirdeğin zarf sınırı (16 MB karakter) ve JSON payı. */
        const val MAX_FRAME_BYTES = 17 * 1024 * 1024
        /** Eşleştirmede QR sahibi kullanıcının onayını bekler (en çok 2 dk); bağlantı o kadar açık kalır. */
        const val EXCHANGE_TIMEOUT_MS = 180_000
        /** Aynı ağdaki cihaza bağlantı bir saniyeden kısa sürer; ilanını geri çekmiş cihaza deneme bu sürede düşer. */
        const val CONNECT_TIMEOUT_MS = 5_000
        /** Bağlanmak için ad çözülürken beklenen en uzun süre: sıradaki bir çözümleme de (her biri CONNECT_TIMEOUT_MS) bitebilsin. */
        const val RESOLVE_WAIT_MS = CONNECT_TIMEOUT_MS * 2L
        /** Bağlantı kurmanın en uzun süresi, yeniden çözüm ve ikinci bağlantı dahil (Reconnect). */
        val CONNECT_BUDGET_MS = Reconnect.worstCaseMs(RESOLVE_WAIT_MS, CONNECT_TIMEOUT_MS.toLong())
        private const val MAX_CONNECTIONS = 16
        /** Tek bir adres bütün yuvaları tutamaz: aynı ağdaki biri gelen eşitlemeyi tıkayamasın (inceleme bulgusu G8). */
        private const val MAX_PER_ADDRESS = 4
        /**
         * Bağlanan isteğini bu sürede göndermeli: boşta ya da damla damla bayt göndererek tutulan bağlantı yuvayı en çok bu
         * kadar tutar (G8). İstek geldikten sonra cevap EXCHANGE_TIMEOUT_MS boyunca beklenebilir.
         */
        const val FIRST_FRAME_MS = 15_000L
        /** Kendi ilanlarımız taramada da görünür; son dönemlerin adları hatırlanıp süzülür. */
        private const val OWN_NAME_MEMORY = 8
        private const val ADDRESS_PREFIX = "nsd:"
        /**
         * Bilinen ve çözülmeyi bekleyen servis sınırı (inceleme bulgusu S19): Apple'daki (PeerNetwork.maxServices) ve
         * masaüstündeki (desktop/src/mdns.ts › MAX_INSTANCES) sınırla aynı.
         */
        const val MAX_SERVICES = 256
        /** Unutulan servislerden uç noktası bilinmeye devam edenler (FoundServices). */
        private const val REMEMBERED_ENDPOINTS = 16
        /** Başlamayan tarama ve kaydedilemeyen ilan bu süre sonra yeniden denenir (S19; önceden hiç denenmiyordu). */
        const val RETRY_MS = 30_000L
        private const val LOG_TAG = "CzAg"

        /** Yalnız hata ayıklama derlemesinde (yayında R8 kodunu siler). */
        private inline fun debugLog(message: () -> String) {
            if (BuildConfig.DEBUG) Log.d(LOG_TAG, message())
        }
    }

    /** Çözümlemeyi bekleyen: bir tarama ya da bağlanmak için adı çözen istek (resolveNow). */
    private sealed class Waiter {
        data class Browse(val id: String) : Waiter()
        class Now(val done: (NsdServiceInfo?) -> Unit) : Waiter()
    }

    /** Çözülen servisin bağlanılacak adresi. */
    private class Service(val address: InetSocketAddress)

    /** Gelen istek: cevap reply(id, body) ile verilir. */
    var onRequest: ((id: String, envelope: String) -> Unit)? = null
    var onFound: ((browseId: String, address: String, txt: Map<String, String>) -> Unit)? = null
    /** İlan geri çekildi (ör. uygulama arka plana geçti): o adres artık yakında sayılmaz. */
    var onLost: ((browseId: String, address: String) -> Unit)? = null
    /** Tarama başladı: Android'de uygulamaya ayrı yerel ağ izni sorulmaz. */
    var onAccess: ((state: String) -> Unit)? = null

    private val nsd = context.getSystemService(NsdManager::class.java)
    private val state = Executors.newSingleThreadScheduledExecutor()
    private val io = Executors.newCachedThreadPool()

    private var advertisement: Advertisement? = null
    private var server: ServerSocket? = null
    private var registration: NsdManager.RegistrationListener? = null
    private val ownNames = ArrayDeque<String>()
    private val browseIds = LinkedHashSet<String>()
    private val discoveries = HashMap<String, NsdManager.DiscoveryListener>()
    /** Bulunan servisler ve uç noktaları; yalnız durum iş parçacığında (S19). */
    private val found = FoundServices<Service>(MAX_SERVICES, REMEMBERED_ENDPOINTS)
    private val incoming = ConcurrentHashMap<String, Incoming>()
    private val slots = IncomingSlots(MAX_CONNECTIONS, MAX_PER_ADDRESS)
    private val resolves = ResolveQueue<NsdServiceInfo, Waiter>(MAX_SERVICES)
    private var resolving: Any? = null
    private var suspended = false
    @Volatile var access = "unknown"
        private set

    // --- İlan ve dinleme ---

    fun serve(advertisement: Advertisement, completion: (Throwable?) -> Unit) = state.execute {
        this.advertisement = advertisement
        completion(if (suspended) null else runCatching { publish(advertisement) }.exceptionOrNull())
    }

    fun updateAdvertisement(advertisement: Advertisement) = state.execute {
        if (this.advertisement == null || this.advertisement == advertisement) return@execute
        this.advertisement = advertisement
        if (!suspended) runCatching { publish(advertisement) }
    }

    fun stop(completion: () -> Unit) = state.execute {
        advertisement = null
        withdraw()
        browseIds.clear()
        stopDiscoveries()
        incoming.keys.toList().forEach(::close)
        found.clear()
        resolves.clear().forEach { (it as? Waiter.Now)?.done?.invoke(null) }
        completion()
    }

    /** Uygulama arka plana geçince ilan geri çekilir: askıdaki uygulama cevap veremez, eşler boşuna beklemesin. */
    fun suspend() = state.execute {
        debugLog { "askıya alındı (port ${server?.localPort})" }
        suspended = true
        withdraw()
        stopDiscoveries()
        // Duran taramaların gördükleri bırakılır: arada kaybolanlar birikmesin, sürdürülen tarama bulduklarını yeniden bildirir
        browseIds.forEach(::forgetBrowse)
    }

    fun resume() = state.execute {
        if (!suspended) return@execute
        suspended = false
        advertisement?.let { runCatching { publish(it) } }
        // Dinleyen yuva yeniden açıldı: port değişti, eşlerin önbelleğindeki eski port geçersiz (exchange yeniden çözer)
        debugLog { "döndü (port ${server?.localPort})" }
        browseIds.forEach(::startDiscovery)
    }

    /** Ad değişmese de yeniden kaydedilir: TXT kaydını güncellemenin taşınabilir yolu budur. */
    private fun publish(advertisement: Advertisement) {
        val port = server?.localPort ?: startServer()
        registration?.let { runCatching { nsd.unregisterService(it) } }
        remember(advertisement.instanceName)
        val info = NsdServiceInfo().apply {
            serviceName = advertisement.instanceName
            serviceType = SERVICE_TYPE
            setPort(port)
            advertisement.txt.forEach { (key, value) -> setAttribute(key, value) }
        }
        val listener = object : NsdManager.RegistrationListener {
            // Ad çakışırsa NSD yeniden adlandırır ("ad (2)"): kendi ilanı taramada süzülsün diye hatırlanır
            override fun onServiceRegistered(registered: NsdServiceInfo) = state.execute { remember(registered.serviceName) }

            // Kaydedilemeyen ilan aralıkla yeniden denenir (S19): o arada eşler bu cihazı bulamaz
            override fun onRegistrationFailed(failed: NsdServiceInfo, errorCode: Int) = state.execute {
                if (registration !== this) return@execute
                registration = null
                state.schedule(Runnable {
                    // O anki ilan (parametre değil): arada güncellenmiş ya da geri çekilmiş olabilir
                    val current = this@PeerNetwork.advertisement
                    if (current != null && !suspended && registration == null) runCatching { publish(current) }
                }, RETRY_MS, TimeUnit.MILLISECONDS)
            }

            override fun onServiceUnregistered(info: NsdServiceInfo) {}
            override fun onUnregistrationFailed(info: NsdServiceInfo, errorCode: Int) {}
        }
        registration = listener
        nsd.registerService(info, NsdManager.PROTOCOL_DNS_SD, listener)
    }

    private fun withdraw() {
        registration?.let { runCatching { nsd.unregisterService(it) } }
        registration = null
        runCatching { server?.close() }
        server = null
    }

    private fun remember(name: String) {
        ownNames.remove(name)
        ownNames.addLast(name)
        while (ownNames.size > OWN_NAME_MEMORY) ownNames.removeFirst()
    }

    private fun startServer(): Int {
        val socket = ServerSocket(0)
        server = socket
        io.execute {
            while (!socket.isClosed) {
                val client = try {
                    socket.accept()
                } catch (error: IOException) {
                    break
                }
                accept(client)
            }
        }
        return socket.localPort
    }

    /** Gelen bağlantı ve yuvasını aldığı adres (kapanınca yuva geri verilir). */
    private class Incoming(val socket: Socket, val address: String)

    private fun accept(client: Socket) {
        val address = client.inetAddress?.hostAddress ?: ""
        if (!slots.take(address)) {
            runCatching { client.close() }
            return
        }
        val id = UUID.randomUUID().toString()
        incoming[id] = Incoming(client, address)
        val received = AtomicBoolean(false)
        state.schedule(Runnable { if (!received.get()) close(id) }, FIRST_FRAME_MS, TimeUnit.MILLISECONDS)
        state.schedule(Runnable { close(id) }, EXCHANGE_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
        io.execute {
            try {
                client.soTimeout = EXCHANGE_TIMEOUT_MS
                val body = readFrame(client)
                received.set(true)
                onRequest?.invoke(id, body)
            } catch (error: Throwable) {
                // Bellek yetmezliği de (OutOfMemoryError): tek bir bağlantı uygulamayı düşürmesin
                close(id)
            }
        }
    }

    /** İsteğin cevabını gönderip bağlantıyı kapatır. */
    fun reply(id: String, body: String) {
        val client = incoming[id]?.socket ?: return
        io.execute {
            runCatching {
                writeFrame(client, body.toByteArray(Charsets.UTF_8))
                client.shutdownOutput()
            }
            close(id)
        }
    }

    private fun close(id: String) {
        incoming.remove(id)?.let {
            runCatching { it.socket.close() }
            slots.release(it.address)
        }
    }

    // --- Tarama ---

    fun browse(id: String) = state.execute {
        if (!browseIds.add(id) || suspended) return@execute
        startDiscovery(id)
    }

    fun stopBrowse(id: String) = state.execute {
        browseIds.remove(id)
        discoveries.remove(id)?.let { runCatching { nsd.stopServiceDiscovery(it) } }
        forgetBrowse(id)
    }

    /** Taramanın gördükleri ve bekleyen çözümlemeleri bırakılır (bildirilmeden). */
    private fun forgetBrowse(id: String) {
        found.forget(id)
        resolves.dropAll(Waiter.Browse(id))
    }

    private fun stopDiscoveries() {
        discoveries.values.forEach { runCatching { nsd.stopServiceDiscovery(it) } }
        discoveries.clear()
    }

    private fun startDiscovery(id: String) {
        val listener = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(serviceType: String) {
                if (access != "granted") {
                    access = "granted"
                    onAccess?.invoke(access)
                }
            }

            // Başlamayan tarama aralıkla yeniden denenir (S19; önceden uygulama yeniden taratana kadar tarama yoktu)
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) = state.execute {
                if (discoveries[id] !== this) return@execute
                discoveries.remove(id)
                state.schedule(Runnable {
                    if (id in browseIds && !suspended && id !in discoveries) startDiscovery(id)
                }, RETRY_MS, TimeUnit.MILLISECONDS)
            }

            override fun onDiscoveryStopped(serviceType: String) {}
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}

            override fun onServiceFound(info: NsdServiceInfo) = state.execute {
                if (discoveries[id] !== this || info.serviceName in ownNames) return@execute
                debugLog { "bulundu ${info.serviceName}" }
                resolve(info.serviceName, info, Waiter.Browse(id))
            }

            // Kaybolan servis unutulur (S19); kaybı yalnız onu bulduğunu bildirdiğimiz taramaya bildirilir
            override fun onServiceLost(info: NsdServiceInfo) = state.execute {
                if (discoveries[id] !== this) return@execute
                debugLog { "kayboldu ${info.serviceName}" }
                resolves.drop(info.serviceName, Waiter.Browse(id))
                if (found.lost(info.serviceName, id)) onLost?.invoke(id, ADDRESS_PREFIX + info.serviceName)
            }
        }
        discoveries[id] = listener
        nsd.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, listener)
    }

    /** Çözülen servis taramaya bildirilir; sınır doluyken yeni servis bildirilmez (FoundServices). */
    private fun report(browseId: String, name: String, info: NsdServiceInfo) {
        if (name in ownNames || !discoveries.containsKey(browseId)) return
        val host = hostOf(info) ?: return
        if (!found.found(name, Service(InetSocketAddress(host, info.port)), browseId)) return
        val txt = info.attributes.mapValues { (_, value) -> value?.toString(Charsets.UTF_8).orEmpty() }
        onFound?.invoke(browseId, ADDRESS_PREFIX + name, txt)
    }

    private fun hostOf(info: NsdServiceInfo): InetAddress? =
        if (Build.VERSION.SDK_INT >= 34) {
            info.hostAddresses.firstOrNull { it is Inet4Address } ?: info.hostAddresses.firstOrNull()
        } else {
            @Suppress("DEPRECATION")
            info.host
        }

    /**
     * NSD aynı anda tek çözümleme yapar (API 34 öncesi): sırayla, takılana süre sınırı. Kuyruk ada göre tekrarsız ve
     * sınırlı (ResolveQueue, S19); doluyken gelen ad çözülmez. Çözülemeyen ad (hata, süre dolması, adressiz sonuç) taramalar
     * için ad kaybolmadıkça 2, 10 ve 30 sn sonra yeniden denenir; FAILURE_ALREADY_ACTIVE (API 34 öncesinde süresi dolan
     * çözümleme sistemde sürüyor) da böyle beklenip yeniden denenir. Süresi dolan çözümleme API 34 ve sonrasında durdurulur.
     * Geç gelen sonuç ad hâlâ bekleniyorsa kullanılır (25 Aralık 2026; önceden ad sessizce düşüyordu).
     */
    private fun resolve(name: String, info: NsdServiceInfo, waiter: Waiter) {
        if (!resolves.add(name, info, waiter)) {
            (waiter as? Waiter.Now)?.done?.invoke(null)
            return
        }
        if (resolving == null) nextResolve()
    }

    private fun nextResolve() {
        val pending = resolves.next() ?: run {
            resolving = null
            return
        }
        val token = Any()
        resolving = token
        debugLog { "çözülüyor ${pending.name}" }
        val listener = object : NsdManager.ResolveListener {
            override fun onServiceResolved(resolved: NsdServiceInfo) = state.execute {
                if (resolving === token) resolveSucceeded(pending, resolved) else resolvedLate(pending.name, resolved)
            }

            override fun onResolveFailed(failed: NsdServiceInfo, errorCode: Int) = state.execute {
                if (resolving !== token) return@execute
                debugLog { "çözülemedi ${pending.name} (kod $errorCode)" }
                resolveFailed(pending)
            }
        }
        state.schedule(Runnable {
            if (resolving !== token) return@Runnable
            debugLog { "çözümlemenin süresi doldu ${pending.name}" }
            if (Build.VERSION.SDK_INT >= 34) runCatching { nsd.stopServiceResolution(listener) }
            resolveFailed(pending)
        }, CONNECT_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
        @Suppress("DEPRECATION")
        nsd.resolveService(pending.info, listener)
    }

    private fun resolveSucceeded(pending: ResolveQueue.Pending<NsdServiceInfo, Waiter>, resolved: NsdServiceInfo) {
        val host = hostOf(resolved)
        if (host == null) {
            debugLog { "çözüldü ama adresi yok ${pending.name}" }
            return resolveFailed(pending)
        }
        debugLog { "çözüldü ${pending.name} ${host.hostAddress}:${resolved.port}" }
        deliver(pending.name, pending.waiters + resolves.resolved(pending.name), resolved)
        nextResolve()
    }

    /** Süresi dolduktan sonra gelen sonuç: ad hâlâ bekleniyorsa (yeniden denenmeyi ya da sırasını bekliyor) kullanılır. */
    private fun resolvedLate(name: String, resolved: NsdServiceInfo) {
        val host = hostOf(resolved) ?: return
        val waiters = resolves.late(name)
        debugLog { "geç sonuç $name ${host.hostAddress}:${resolved.port} ${if (waiters.isEmpty()) "atıldı" else "kullanıldı"}" }
        if (waiters.isEmpty()) return
        resolves.resolved(name)
        deliver(name, waiters, resolved)
    }

    /** Bağlanmak için bekleyen hemen sonuçsuz döner; taramalar için ad, denemeleri bitmediyse sonra yeniden denenir. */
    private fun resolveFailed(pending: ResolveQueue.Pending<NsdServiceInfo, Waiter>) {
        pending.waiters.filterIsInstance<Waiter.Now>().forEach { it.done(null) }
        val delay = resolves.failed(pending.name, pending.info, pending.waiters.filterIsInstance<Waiter.Browse>())
        if (delay != null) {
            debugLog { "yeniden çözülecek ${pending.name} ($delay ms sonra)" }
            state.schedule(Runnable {
                if (resolves.retry(pending.name) && resolving == null) nextResolve()
            }, delay, TimeUnit.MILLISECONDS)
        }
        nextResolve()
    }

    private fun deliver(name: String, waiters: Collection<Waiter>, resolved: NsdServiceInfo) {
        waiters.forEach { waiter ->
            when (waiter) {
                is Waiter.Now -> waiter.done(resolved)
                is Waiter.Browse -> report(waiter.id, name, resolved)
            }
        }
    }

    // --- Zarf alışverişi ---

    /** timeoutMs: cevabın beklendiği süre (eşleştirmede kullanıcının onayı beklenir; `getir` hemen cevaplanır). */
    fun exchange(address: String, body: String, timeoutMs: Int = EXCHANGE_TIMEOUT_MS, completion: (Result<String>) -> Unit) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        if (bytes.size > MAX_FRAME_BYTES) return completion(Result.failure(IOException("Mesaj çok büyük.")))
        io.execute {
            completion(runCatching {
                val target = endpoint(address) ?: throw IOException("Geçersiz cihaz adresi.")
                // Bilinen adrese bağlanılamazsa (eş askıya alınıp döndü, portu değişti) ad bir kez yeniden çözülür (Reconnect)
                Reconnect.connect(target, { connect(address, it) }) { reresolve(address) }.use { socket ->
                    socket.soTimeout = timeoutMs
                    writeFrame(socket, bytes)
                    readFrame(socket)
                }
            })
        }
    }

    /** "nsd:<ad>" (bilinen ya da yeniden çözülen), "host:port" ya da "[ipv6]:port". */
    private fun endpoint(address: String): InetSocketAddress? {
        if (address.startsWith(ADDRESS_PREFIX)) {
            val name = address.removePrefix(ADDRESS_PREFIX)
            // Bulunanlar durum iş parçacığında: bağlantının iş parçacığı oradan okur
            return state.submit(Callable { found.endpoint(name)?.address }).get() ?: resolveNow(name)
        }
        val colon = address.lastIndexOf(':')
        if (colon <= 0) return null
        val port = address.substring(colon + 1).toIntOrNull() ?: return null
        val host = address.substring(0, colon).trim('[', ']')
        return if (host.isEmpty()) null else InetSocketAddress(host, port)
    }

    private fun connect(address: String, target: InetSocketAddress): Socket {
        val socket = Socket()
        try {
            socket.connect(target, CONNECT_TIMEOUT_MS)
            return socket
        } catch (error: IOException) {
            runCatching { socket.close() }
            debugLog { "bağlanılamadı $address ${target.hostString}:${target.port} ($error)" }
            throw error
        }
    }

    /** "nsd:<ad>" adresinin önbellekteki uç noktası geçersiz sayılır, ad yeniden çözülür; başka adres yeniden çözülmez. */
    private fun reresolve(address: String): InetSocketAddress? {
        if (!address.startsWith(ADDRESS_PREFIX)) return null
        val name = address.removePrefix(ADDRESS_PREFIX)
        state.submit(Callable { found.invalidate(name) }).get()
        return resolveNow(name)
    }

    private fun resolveNow(name: String): InetSocketAddress? {
        val latch = CountDownLatch(1)
        var result: InetSocketAddress? = null
        val info = NsdServiceInfo().apply {
            serviceName = name
            serviceType = SERVICE_TYPE
        }
        state.execute {
            resolve(name, info, Waiter.Now { resolved ->
                val host = resolved?.let(::hostOf)
                if (resolved != null && host != null) {
                    val fresh = InetSocketAddress(host, resolved.port)
                    result = fresh
                    // Sonraki istekler yeniden çözmeden bağlansın (durum iş parçacığında)
                    found.refresh(name, Service(fresh))
                }
                latch.countDown()
            })
        }
        latch.await(RESOLVE_WAIT_MS, TimeUnit.MILLISECONDS)
        return result
    }

    // --- Çerçeve ---

    private fun writeFrame(socket: Socket, body: ByteArray) {
        val output = DataOutputStream(BufferedOutputStream(socket.getOutputStream()))
        output.writeInt(body.size)
        output.write(body)
        output.flush()
    }

    /** Gövde parça parça okunur (FrameReader): bellek, karşı tarafın gerçekten gönderdiği kadar büyür. */
    private fun readFrame(socket: Socket): String = String(FrameReader.read(socket.getInputStream(), MAX_FRAME_BYTES), Charsets.UTF_8)
}
