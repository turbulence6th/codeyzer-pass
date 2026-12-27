package com.codeyzer.pass.posta

import android.content.Context
import com.codeyzer.pass.net.PeerNetwork
import com.codeyzer.pass.vault.VaultFiles
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Kasa kilitliyken ve uygulama kapalıyken aynı ağdan almak (iPhone'daki PostaFetcher'ın karşılığı; dokumanlar/
 * SUNUCUSUZ_SENKRON_MIMARISI.md 13.8): ağ sırlarıyla aynı ağdaki eşleri bulur, bu cihaza bırakılmış mektupları ister
 * (`getir`) ve açmadan gelen kutusuna yazar. Kasa anahtarı gerekmez; mektupları uygulama kasa açılınca birleştirir. Arka
 * plan işi (PostaWorker) çağırır. Bu cihaz arka plandayken bağlantı kabul etmez: sadece kendisi sorar.
 */
object PostaFetcher {
    private const val RECORDS = "codeyzer.kayitlar"
    private const val REGISTRY = "codeyzer.cihaz-listesi"
    private const val SETTINGS = "codeyzer.ayarlar"
    /** Kendi sorgumuzun cevap bekleme süresi: cevap aynı ağda milisaniyeler içinde gelir. */
    private const val QUERY_MS = 4_000L
    /** Eş `getir`e hemen cevap verir (eşleştirmedeki gibi kullanıcı beklenmez). */
    private const val REPLY_TIMEOUT_MS = 15_000
    /**
     * Bir alışverişin en uzun süresi: bağlantı kurmak (ad çözümü, bağlantı, yeniden çözüm ve ikinci bağlantı;
     * PeerNetwork.CONNECT_BUDGET_MS) ve cevap. Önceden bağlantının üç denemesi sayılıyordu, yeniden çözümle yetmiyordu.
     */
    internal val EXCHANGE_WAIT_MS = PeerNetwork.CONNECT_BUDGET_MS + REPLY_TIMEOUT_MS
    /** Süre dolduğunda başlamış konuşmaların bitmesi beklenir. */
    private const val FINISH_MS = 30_000L
    private const val MAX_ROUNDS = 5

    /** Duyulan ilan, konuşulan eş ve gelen kutusuna eklenen mektup sayısı. */
    class Outcome(val heard: Int, val peers: Int, val letters: Int)

    /** Ağ katmanı bir kez kurulur: her çalışmada yenisi kendi iş parçacıklarını bırakırdı. */
    private var shared: PeerNetwork? = null

    /**
     * Eşleşmiş cihaz yoksa ya da aynı ağda eşitleme kapalıysa null: hiç aranmaz. foreground: uygulama şu an önde mi (ayrılıyorumdan
     * hemen önce sorulur; PostRequests.farewell).
     */
    @Synchronized
    fun fetch(context: Context, foreground: () -> Boolean): Outcome? {
        if (!autoSync(context)) return null
        val secrets = NetworkSecrets.load(context)?.takeIf { it.peers.isNotEmpty() } ?: return null
        val network = shared ?: PeerNetwork(context.applicationContext).also { shared = it }
        val browseId = UUID.randomUUID().toString()
        val heard = ConcurrentHashMap.newKeySet<String>()
        val contacted = ConcurrentHashMap.newKeySet<String>()
        val added = AtomicInteger()
        val tasks = Executors.newCachedThreadPool()
        val background = secrets.peers.count { it.advertisesInBackground }
        val backgroundDone = AtomicInteger()
        // İlanı tanınan her eşle bir kez konuşulur (iki aramadan hangisi önce duyarsa)
        fun contact(instance: String, txt: Map<String, String>, address: String) {
            heard.add(instance.lowercase())
            val peer = Discovery.identify(txt, secrets.peers) ?: return
            if (!contacted.add(peer.deviceId)) return
            tasks.execute {
                try {
                    added.addAndGet(fetchFrom(context, network, secrets.selfId, peer, address, foreground))
                } finally {
                    if (peer.advertisesInBackground) backgroundDone.incrementAndGet()
                }
            }
        }
        // Sistemin araması (NSD) arka plandaki uygulamaya cevapları ulaştırmıyor (HyperOS 3, Android 16): kendi
        // sorgumuz da gönderilir, cevabı doğrudan bize gelir (MdnsQuery)
        network.onFound = { _, address, txt -> contact(address.removePrefix("nsd:"), txt, address) }
        val start = System.currentTimeMillis()
        try {
            network.browse(browseId)
            runCatching {
                MdnsQuery.browse("${PeerNetwork.SERVICE_TYPE}.local", QUERY_MS) { services ->
                    services.forEach { contact(it.instance, it.txt, "${it.address.hostAddress}:${it.port}") }
                    contacted.size == secrets.peers.size
                }
            }
            while (SearchWindow.keepSearching(System.currentTimeMillis() - start, background, backgroundDone.get(), contacted.isNotEmpty())) {
                Thread.sleep(SearchWindow.POLL_MS)
            }
        } finally {
            network.stopBrowse(browseId)
            tasks.shutdown()
            tasks.awaitTermination(FINISH_MS, TimeUnit.MILLISECONDS)
            network.onFound = null
            network.stop {}
        }
        return Outcome(heard.size, contacted.size, added.get())
    }

    /**
     * Eş "daha var" dedikçe yeniden ister; her istekte özet ve gelen kutusundakiler tazelenir. Eş cevap verdiyse sonunda
     * "ayrılıyorum" denir: konuşma eşin kartında bu cihazı bağlı gösterdi, uygulama uyumaya dönünce hemen kalksın (POSTA_VE_BULUT.md
     * 3.8 › Kart; kaybolursa bir dakikada düşer). Bu arada uygulama açıldıysa denmez: arayüz eşle konuşuyordur.
     */
    private fun fetchFrom(context: Context, network: PeerNetwork, selfId: String, peer: PeerSecret, address: String, foreground: () -> Boolean): Int {
        val inbox = Inbox(VaultFiles.of(context))
        var added = 0
        var answered = false
        try {
            added = fetchRounds(context, network, selfId, peer, address, inbox) { answered = true }
        } finally {
            PostRequests.farewell(answered, foreground())?.let { farewell ->
                runCatching { exchange(network, address, PostFrame.sealRequest(peer.post, selfId, farewell).body) }
            }
        }
        return added
    }

    private fun fetchRounds(context: Context, network: PeerNetwork, selfId: String, peer: PeerSecret, address: String, inbox: Inbox, answered: () -> Unit): Int {
        var added = 0
        for (round in 0 until MAX_ROUNDS) {
            val request = JSONObject()
                .put("type", "getir")
                .put("records", recordSummary(context))
                .put("ops", opIds(context))
                .put("have", JSONArray(inbox.ids()))
            val sealed = PostFrame.sealRequest(peer.post, selfId, request)
            // Taşıma katmanının cevabı {"envelope": …, "failed": …}; "envelope" posta çerçevesidir
            val response = exchange(network, address, sealed.body)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: break
            if (response.optBoolean("failed")) break
            val reply = runCatching { PostFrame.openReply(peer.post, sealed.id, response.optJSONObject("envelope")) }.getOrNull() ?: break
            answered()
            val letters = reply.takeIf { it.optString("type") == "getir" }?.optJSONArray("letters") ?: break
            added += inbox.append(mapOf(peer.deviceId to (0 until letters.length()).mapNotNull(letters::optJSONObject))).added
            if (!reply.optBoolean("more")) break
        }
        return added
    }

    private fun exchange(network: PeerNetwork, address: String, body: String): String? {
        val done = CountDownLatch(1)
        var reply: String? = null
        network.exchange(address, body, REPLY_TIMEOUT_MS) { result ->
            reply = result.getOrNull()
            done.countDown()
        }
        done.await(EXCHANGE_WAIT_MS, TimeUnit.MILLISECONDS)
        return reply
    }

    /** Kayıt deposundaki [kimlik, hlc] özeti: depoda zaten açıktır (içerik kayıt başına şifreli). */
    private fun recordSummary(context: Context): JSONArray {
        val newest = HashMap<String, String>()
        val records = VaultFiles.read(context, RECORDS)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: JSONArray()
        for (i in 0 until records.length()) {
            val record = records.optJSONObject(i) ?: continue
            val id = record.optString("id")
            val hlc = record.optString("hlc")
            if (id.isEmpty() || hlc.isEmpty()) continue
            if (newest[id]?.let { it >= hlc } != true) newest[id] = hlc
        }
        return JSONArray().apply { newest.forEach { (id, hlc) -> put(JSONArray().put(id).put(hlc)) } }
    }

    /** Cihaz listesi işlemlerinin kimlikleri (imzalı işlemler depoda açık durur). */
    private fun opIds(context: Context): JSONArray {
        val ops = VaultFiles.read(context, REGISTRY)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: JSONArray()
        return JSONArray().apply {
            for (i in 0 until ops.length()) ops.optJSONObject(i)?.optString("opId")?.takeIf { it.isNotEmpty() }?.let(::put)
        }
    }

    /** Ayarlar › Eşitleme › "Aynı ağda otomatik eşitleme" (cihaza özel, varsayılan açık): kapalıysa ağ hiç açılmaz. */
    private fun autoSync(context: Context): Boolean {
        val settings = VaultFiles.read(context, SETTINGS)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return true
        return settings.optBoolean("autoSync", true)
    }
}
