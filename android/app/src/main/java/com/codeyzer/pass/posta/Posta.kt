package com.codeyzer.pass.posta

import android.content.Context
import com.codeyzer.pass.vault.VaultSecrets
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Kasa kilitliyken eşitlemenin (dokumanlar/SUNUCUSUZ_SENKRON_MIMARISI.md bölüm 13) Android tarafı: uygulamadaki
 * çekirdekle (src/core/discovery.ts, src/core/post.ts) ve Apple tarafıyla (apple/Sources/CodeyzerKasa/Posta.swift) birebir
 * aynı ağ sırları, keşif etiketi ve posta çerçevesi. Zarflar burada açılmaz: kasa anahtarı gerekmez.
 */

/**
 * Bir eşle kasa kilitliyken konuşmak için: kimliği, platformu, keşif ve posta anahtarları (src/app/networkSecrets.ts;
 * platform açık bilgideki `info.platform`).
 */
class PeerSecret(val deviceId: String, val discovery: ByteArray, val post: ByteArray, val platform: String = "") {
    /**
     * Arka planda da ilan verir mi: masaüstü uygulaması bildirim alanında ya da menü çubuğunda hep çalışır; telefon ve tablet
     * arka planda ilan vermez (8.2, 14.2). Platformu bilinmeyen eş beklenir.
     */
    val advertisesInBackground: Boolean get() = platform != "ios" && platform != "android"
}

/**
 * Ağ sırları (`codeyzer.ag-sirlari`): uygulama kasa açıkken türetip doğrulamasız Keystore anahtarıyla saklar
 * (VaultSecrets.sealBackground). Kasa anahtarı değildir; hiçbir mektubu açamaz.
 */
class NetworkSecrets(val selfId: String, val peers: List<PeerSecret>) {
    companion object {
        private const val KEY = "codeyzer.ag-sirlari"

        fun load(context: Context): NetworkSecrets? =
            runCatching { VaultSecrets.openBackground(context, KEY) }.getOrNull()?.let(::parse)

        fun parse(json: String): NetworkSecrets? {
            val stored = runCatching { JSONObject(json) }.getOrNull() ?: return null
            val selfId = stored.optString("self")
            val peers = stored.optJSONArray("peers")
            if (stored.optInt("v") != 1 || selfId.isEmpty() || peers == null) return null
            return NetworkSecrets(selfId, (0 until peers.length()).mapNotNull { index ->
                val peer = peers.optJSONObject(index) ?: return@mapNotNull null
                val deviceId = peer.optJSONObject("info")?.optString("deviceId").orEmpty()
                val platform = peer.optJSONObject("info")?.optString("platform").orEmpty()
                val discovery = Base64Url.decode(peer.optString("discovery"))
                val post = Base64Url.decode(peer.optString("post"))
                if (deviceId.isEmpty() || discovery == null || post == null) null else PeerSecret(deviceId, discovery, post, platform)
            })
        }
    }
}

/**
 * İlan her eş için o döneme ait kısa bir HMAC etiketi taşır (src/core/discovery.ts); saat kaymasına karşı komşu dönemler
 * de kabul edilir. İlanda cihazın kimliği, adı ya da anahtarı yoktur.
 */
object Discovery {
    private const val EPOCH_MS = 10 * 60 * 1000L
    private const val CONTEXT = "codeyzer-discovery-v1"
    private const val TAG_BYTES = 8
    private const val TAG_LENGTH = 11
    private const val MAX_TAGS = 64
    private val ENTRY = Regex("^t[0-9]{1,2}$")

    fun tag(key: ByteArray, epoch: Long): String {
        val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key, "HmacSHA256")) }
        // canonicalJson([CONTEXT, "tag", epoch]): dizeler kaçış gerektirmez
        return Base64Url.encode(mac.doFinal("[\"$CONTEXT\",\"tag\",$epoch]".toByteArray(Charsets.UTF_8)).copyOf(TAG_BYTES))
    }

    /** İlanın hangi eşe ait olduğunu bulur; tanınmayan ya da bozuk ilanda null. */
    fun identify(txt: Map<String, String>, peers: List<PeerSecret>, now: Long = System.currentTimeMillis()): PeerSecret? {
        val advertised = tags(txt)
        if (advertised.isEmpty()) return null
        val epoch = Math.floorDiv(now, EPOCH_MS)
        return peers.firstOrNull { peer -> listOf(epoch, epoch - 1, epoch + 1).any { tag(peer.discovery, it) in advertised } }
    }

    private fun tags(txt: Map<String, String>): Set<String> {
        val tags = LinkedHashSet<String>()
        if (txt["v"] != "1") return tags
        for ((key, value) in txt) {
            if (!ENTRY.matches(key) || value.length % TAG_LENGTH != 0) continue
            for (start in value.indices step TAG_LENGTH) {
                if (tags.size >= MAX_TAGS) break
                tags.add(value.substring(start, start + TAG_LENGTH))
            }
        }
        return tags
    }
}

/**
 * Eşler arası posta anahtarıyla AES-256-GCM (src/core/post.ts). İsteğin AAD'si ["codeyzer-posta-v1",1,"istek"], cevabınki
 * ["codeyzer-posta-v1",1,"cevap",id]: cevap isteğe bağlıdır, eski bir cevap yeni isteğe yapıştırılamaz.
 */
object PostFrame {
    private const val CONTEXT = "codeyzer-posta-v1"
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    private const val ID_BYTES = 16
    private val random = SecureRandom()

    class Sealed(val body: String, val id: String)

    /** İsteği mühürler: taşıma katmanına gidecek JSON ve cevabı açarken gereken istek kimliği. */
    fun sealRequest(key: ByteArray, from: String, request: JSONObject): Sealed {
        val id = Base64Url.encode(ByteArray(ID_BYTES).also(random::nextBytes))
        val iv = ByteArray(IV_BYTES).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, iv))
            updateAAD(aad("\"istek\""))
        }
        val sealed = cipher.doFinal(request.put("id", id).put("from", from).toString().toByteArray(Charsets.UTF_8))
        // WebCrypto biçimi: iv ‖ şifreli metin ‖ etiket
        return Sealed(JSONObject().put("v", 1).put("posta", Base64Url.encode(iv + sealed)).toString(), id)
    }

    /** Cevabı açar; başka bir isteğin cevabı ya da kurcalanmış çerçeve reddedilir (hata fırlatır). */
    fun openReply(key: ByteArray, id: String, frame: JSONObject?): JSONObject {
        val packed = frame?.takeIf { it.optInt("v") == 1 }?.optString("posta")?.let(Base64Url::decode)
        require(packed != null && packed.size > IV_BYTES + TAG_BITS / 8) { "Posta cevabı okunamadı." }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, packed, 0, IV_BYTES))
            // İstek kimliği base64url'dir, kaçış gerektirmez
            updateAAD(aad("\"cevap\",\"$id\""))
        }
        return JSONObject(String(cipher.doFinal(packed, IV_BYTES, packed.size - IV_BYTES), Charsets.UTF_8))
    }

    /** canonicalJson([CONTEXT, 1, ...]) baytları: uygulamadakiyle birebir aynı olmalı. */
    private fun aad(rest: String): ByteArray = "[\"$CONTEXT\",1,$rest]".toByteArray(Charsets.UTF_8)
}

/** Posta istekleri (src/core/post.ts): uygulamanın ve iPhone'un kurduğuyla birebir aynı (test-verileri/posta). */
object PostRequests {
    /**
     * "Ayrılıyorum" (AWAY_REQUEST): mektupsuz, kısa özetsiz `birak`, `away: true`. Arka plan işi bir eşle konuşmayı bitirince
     * gönderir: eş bu cihazı hemen bağlı saymaz olur, kartındaki "Bağlı" kalkar (POSTA_VE_BULUT.md 3.8 › Kart). Önceki sürüm
     * alanı tanımaz, yoklama sayar. Her çağrı yeni nesne (mühürleme kimliği ve göndereni ekler).
     */
    fun away(): JSONObject = JSONObject().put("type", "birak").put("letters", JSONArray()).put("away", true)

    /**
     * Arka plan işinin konuşma sonundaki ayrılıyorumu: yalnız eş cevap verdiyse ve uygulama o an önde değilse (iş sürerken
     * uygulama açıldıysa arayüz eşle konuşuyordur, geç giden ayrılıyorum eşin kartındaki "Bağlı"yı kaldırırdı; 27 Aralık 2026
     * incelemesi, bulgu G). Ortak örnek test-verileri/posta/ayriliyorum.json › arkaPlanIsi.
     */
    fun farewell(answered: Boolean, foreground: Boolean): JSONObject? = if (answered && !foreground) away() else null
}

/** Dolgusuz base64url (src/core/encoding.ts). */
object Base64Url {
    fun encode(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    fun decode(text: String): ByteArray? = if (text.isEmpty()) null else runCatching { Base64.getUrlDecoder().decode(text) }.getOrNull()
}
