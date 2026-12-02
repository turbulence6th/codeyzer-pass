package com.codeyzer.pass.vault

import com.codeyzer.pass.posta.Base64Url
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Otomatik doldurmanın listesindeki hesap: parola yok (kasa açılınca bütün kayıtlar çözülmez, 30 Kasım 2026). Kaydın şifreli
 * özetinden (summary) gelir; özeti olmayan eski kayıtta tam içerikten çıkarılır, parola yine burada durmaz. Parola yalnız
 * seçilen hesap için VaultCrypto.credentialById ile çözülür.
 */
data class VaultEntry(
    val id: String,
    val title: String,
    val host: String?,
    val username: String,
    /** Kayıtta parola var mı (yalnız doğrulama kodu olan kayıtta yok). */
    val hasPassword: Boolean,
    /**
     * Bağlı Android uygulamaları (paket adları), sırayla: ilki kaydın android alanında, diğerleri androidApps'te (uygulamadaki
     * androidAppsOf; aynı hesap birden çok uygulamada, inceleme bulgusu O4).
     */
    val apps: List<String>,
    /**
     * Hesap http ile kaydedildi: adresi açıkça http:// ile başlıyor (uygulamadaki savedOverHttp). Şifrelenmemiş sayfaya
     * sadece bu hesaplar onaysız doldurulur.
     */
    val http: Boolean = false,
    /**
     * Bağlı uygulamaların imza sertifikası özetleri (paket adı → SHA-256; kaydın androidCerts alanı, uygulamadaki
     * androidCertsOf): uygulama ancak imzası tutarsa eşleşir (AppLinks.allows, inceleme bulgusu O11).
     */
    val appCerts: Map<String, Set<String>> = emptyMap(),
)

/** Doldurulacak hesap: seçilen kaydın tam içeriğinden, yalnız doldururken bellekte (inceleme bulgusu O12). */
class VaultCredential(val entry: VaultEntry, val password: String) {
    // Parola günlüğe ya da hata iletisine düşmesin
    override fun toString(): String = "VaultCredential(${entry.id})"
}

/**
 * Kasa kayıtlarının çözülmesi; uygulamadaki LocalCipher'ın biçimiyle birebir (src/core/crypto/LocalCipher.ts) ve
 * iPhone'daki çözücünün karşılığı (apple/Sources/CodeyzerKasa/VaultCrypto.swift): AES-256-GCM, 12 bayt IV, etiket şifreli
 * metnin sonunda, AAD = JSON.stringify(["codeyzer-local-v1", id, hlc, deleted]). Kaydın liste bilgisi (özet) ayrı şifrelidir:
 * aynı anahtar, summaryIv, AAD = JSON.stringify(["codeyzer-local-summary-v1", id, hlc, deleted, iv]); özet başka kayda, başka
 * damgaya ve başka tam içeriğe taşınamaz (test-verileri/yerel-kasa/ornekler.json). Küçük şifreli bloklar (encryptBlob) da
 * aynı anahtarla, AAD = JSON.stringify(["codeyzer-local-blob-v1", ad]).
 */
object VaultCrypto {
    /** Adı olmayan kaydın listedeki adı (öneri dosyasına da yazılır); ekran onu uygulamanın dilinde gösterir (AppTexts.title). */
    const val UNTITLED = "Adsız kayıt"

    private const val LOCAL_CONTEXT = "codeyzer-local-v1"
    private const val SUMMARY_CONTEXT = "codeyzer-local-summary-v1"
    private const val BLOB_CONTEXT = "codeyzer-local-blob-v1"
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    private val random = SecureRandom()
    /** İmza sertifikası özeti: SHA-256, iki nokta üst üsteyle ayrılmış büyük harfli onaltılık (TrustedBrowsers.fingerprint). */
    private val CERT_FINGERPRINT = Regex("^[0-9A-F]{2}(:[0-9A-F]{2}){31}$")

    fun isCertFingerprint(value: String): Boolean = CERT_FINGERPRINT.matches(value)

    class UnreadableException : Exception("Kasa okunamadı.")

    /** Cihaz anahtarlarındaki (codeyzer.anahtarlar) yerel kasa anahtarı. */
    fun localKey(keysJson: String): ByteArray {
        val raw = runCatching { JSONObject(keysJson).optString("localKey") }.getOrNull()?.let(Base64Url::decode)
        if (raw == null || raw.size != 32) throw UnreadableException()
        return raw
    }

    /**
     * Şifreli kayıtlardan (codeyzer.kayitlar) listedeki hesaplar; silinmiş ve okunamayan kayıtlar atlanır (uygulama da
     * listelemez). Özeti açılan kaydın tam içeriği çözülmez; özeti olmayan ya da açılmayan (eski) kayıt tam içerikten okunur,
     * listede yine yalnız liste bilgisi kalır.
     */
    fun entries(key: ByteArray, recordsJson: String?): List<VaultEntry> =
        records(recordsJson).filter(::listed).mapNotNull { summaryEntry(key, it) ?: openFull(key, it)?.entry }.toList()

    /**
     * Tek kayıt, tam içeriğiyle: öneriden ya da listeden seçilen hesap (inceleme bulgusu O12). Kimlik diskte açıktır; kasanın
     * geri kalanı çözülmez, parolaları doldurma ekranı açık kaldıkça bellekte durmaz. Kayıt yoksa, silinmişse ya da tam
     * içeriği çözülemiyorsa (kurcalanmış; özeti sağlam olsa da) null.
     */
    fun credentialById(key: ByteArray, recordsJson: String?, id: String): VaultCredential? =
        records(recordsJson).filter { it.optString("id") == id && listed(it) }.firstNotNullOfOrNull { openFull(key, it) }

    /**
     * Kaydın şifreli özetinden liste öğesi; özet yoksa, açılmıyorsa (başka kayda, damgaya ya da tam içeriğe ait, bozuk) ya da
     * çözümlenemiyorsa null: o zaman tam içerik okunur. Özetin sürümüne (v) bakılmaz, alanlar yalnız genişler.
     */
    fun summaryEntry(key: ByteArray, record: JSONObject): VaultEntry? = runCatching {
        if (!listed(record) || !record.has("summary") || !record.has("summaryIv")) return null
        val id = record.getString("id")
        val aad = summaryAad(id, record.getString("hlc"), false, record.getString("iv"))
        val plaintext = decrypt(key, record.getString("summaryIv"), record.getString("summary"), aad)
        val summary = try { JSONObject(String(plaintext, Charsets.UTF_8)) } finally { plaintext.fill(0) }
        val meta = summary.optJSONObject("metadata")
        entry(
            id = id,
            username = summary.getString("kullaniciAdi"),
            hasPassword = summary.getBoolean("parola"),
            serviceName = meta?.text("serviceName"),
            url = meta?.text("url"),
            apps = apps(meta),
            appCerts = appCerts(meta),
        )
    }.getOrNull()

    private fun records(recordsJson: String?): Sequence<JSONObject> {
        if (recordsJson == null) return emptySequence()
        val records = runCatching { JSONArray(recordsJson) }.getOrNull() ?: throw UnreadableException()
        return (0 until records.length()).asSequence().mapNotNull(records::optJSONObject)
    }

    /** Listelenebilir kayıt: bilinen biçim, silme işareti değil (silme işaretinin özeti de yoktur). */
    private fun listed(record: JSONObject): Boolean = record.optInt("v") == 1 && !record.optBoolean("deleted")

    private fun openFull(key: ByteArray, record: JSONObject): VaultCredential? = runCatching {
        val id = record.getString("id")
        val hlc = record.getString("hlc")
        val plaintext = decrypt(key, record.getString("iv"), record.getString("ciphertext"), aad(id, hlc, false))
        // Düz metin JSON'a çevrilir çevrilmez sıfırlanır (org.json dizgi ister)
        val payload = try { JSONObject(String(plaintext, Charsets.UTF_8)) } finally { plaintext.fill(0) }
        val data = payload.getJSONObject("data")
        val meta = payload.optJSONObject("metadata")
        // Parola ilk sürümlerde "sifre" alanındaydı (uygulamada normalizeParolaPayload): ikisi de okunur
        val password = data.text("parola") ?: data.getString("sifre")
        val entry = entry(
            id = id,
            username = data.getString("kullaniciAdi"),
            hasPassword = password.isNotEmpty(),
            serviceName = meta?.text("serviceName"),
            url = meta?.text("url"),
            apps = apps(meta),
            appCerts = appCerts(meta),
        )
        VaultCredential(entry, password)
    }.getOrNull()

    /** Listede görünen ad uygulamadakiyle aynı: site adı, yoksa alan adı, ilk Android uygulaması. */
    fun entry(
        id: String, username: String, hasPassword: Boolean, serviceName: String?, url: String?, apps: List<String>,
        appCerts: Map<String, Collection<String>> = emptyMap(),
    ): VaultEntry {
        val host = hostOf(url)
        val linked = apps.map(String::trim).filter(String::isNotEmpty).distinct()
        val title = listOfNotNull(serviceName?.trim(), host, linked.firstOrNull()).firstOrNull { it.isNotEmpty() } ?: UNTITLED
        val http = url?.trimStart()?.startsWith("http://", ignoreCase = true) == true
        // Yalnız bağlı uygulamaların geçerli özetleri
        val certs = appCerts.filterKeys { it in linked }.mapValues { (_, list) -> list.filter(::isCertFingerprint).toSet() }.filterValues { it.isNotEmpty() }
        return VaultEntry(id, title, host, username, hasPassword, linked, http, certs)
    }

    /** Kaydın bütün uygulamaları: android ve androidApps (bozuk alan yok sayılır); tekrar ve boş ad entry'de atılır. */
    private fun apps(meta: JSONObject?): List<String> {
        val others = meta?.optJSONArray("androidApps")
        return listOfNotNull(meta?.text("android")) + (0 until (others?.length() ?: 0)).mapNotNull { others?.opt(it) as? String }
    }

    /** Kaydın androidCerts alanı: paket adı → imza özetleri (bozuk alan yok sayılır; bağlı olmayan uygulamanınki entry'de atılır). */
    private fun appCerts(meta: JSONObject?): Map<String, List<String>> {
        val certs = meta?.optJSONObject("androidCerts") ?: return emptyMap()
        return certs.keys().asSequence().associateWith { name ->
            val list = certs.optJSONArray(name)
            (0 until (list?.length() ?: 0)).mapNotNull { list?.opt(it) as? String }
        }
    }

    /** encryptBlob'un tersi; anahtar ya da ad uymuyorsa, veri değiştirildiyse null. */
    fun openBlob(key: ByteArray, name: String, storedJson: String?): String? = runCatching {
        val stored = JSONObject(storedJson ?: return null)
        if (stored.optInt("v") != 1) return null
        String(decrypt(key, stored.getString("iv"), stored.getString("ciphertext"), blobAad(name)), Charsets.UTF_8)
    }.getOrNull()

    /** LocalCipher.encryptBlob'un karşılığı: uygulama decryptBlob ile açar. */
    fun sealBlob(key: ByteArray, name: String, json: String): String {
        val iv = ByteArray(IV_BYTES).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, iv))
            updateAAD(blobAad(name))
        }
        val sealed = cipher.doFinal(json.toByteArray(Charsets.UTF_8))
        return JSONObject().put("v", 1).put("iv", Base64Url.encode(iv)).put("ciphertext", Base64Url.encode(sealed)).toString()
    }

    fun aad(id: String, hlc: String, deleted: Boolean): ByteArray =
        "[${jsonString(LOCAL_CONTEXT)},${jsonString(id)},${jsonString(hlc)},$deleted]".toByteArray(Charsets.UTF_8)

    fun summaryAad(id: String, hlc: String, deleted: Boolean, iv: String): ByteArray =
        "[${jsonString(SUMMARY_CONTEXT)},${jsonString(id)},${jsonString(hlc)},$deleted,${jsonString(iv)}]".toByteArray(Charsets.UTF_8)

    private fun blobAad(name: String): ByteArray = "[${jsonString(BLOB_CONTEXT)},${jsonString(name)}]".toByteArray(Charsets.UTF_8)

    private fun decrypt(key: ByteArray, iv: String, ciphertext: String, aad: ByteArray): ByteArray {
        val ivBytes = Base64Url.decode(iv) ?: throw UnreadableException()
        val sealed = Base64Url.decode(ciphertext) ?: throw UnreadableException()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, ivBytes))
            updateAAD(aad)
        }
        return cipher.doFinal(sealed)
    }

    /** JSON.stringify'ın dize kaçışlarının aynısı (eşleşmeyen vekil karakterler dahil); AAD baytları birebir eşleşmeli. */
    fun jsonString(value: String): String {
        val out = StringBuilder("\"")
        var index = 0
        while (index < value.length) {
            val char = value[index]
            when {
                char == '"' -> out.append("\\\"")
                char == '\\' -> out.append("\\\\")
                char == '\b' -> out.append("\\b")
                char == '\u000C' -> out.append("\\f")
                char == '\n' -> out.append("\\n")
                char == '\r' -> out.append("\\r")
                char == '\t' -> out.append("\\t")
                char < ' ' -> out.append(String.format("\\u%04x", char.code))
                char.isHighSurrogate() && index + 1 < value.length && value[index + 1].isLowSurrogate() -> {
                    out.append(char).append(value[index + 1])
                    index++
                }
                char.isSurrogate() -> out.append(String.format("\\u%04x", char.code))
                else -> out.append(char)
            }
            index++
        }
        return out.append('"').toString()
    }

    /** recordView.ts › hostOf ile aynı: "github.com/login" → "github.com", "www." atılır. */
    fun hostOf(url: String?): String? {
        val text = url?.trim().orEmpty()
        if (text.isEmpty()) return null
        val authority = text.substringAfter("://", text).substringBefore('/').substringBefore('?').substringBefore('#')
        val host = authority.substringAfterLast('@').substringBefore(':').lowercase()
        if (host.isEmpty()) return null
        return host.removePrefix("www.").ifEmpty { null }
    }

    /** Alan yoksa ya da null'sa null (org.json'ın optString'i null için "null" döner). */
    private fun JSONObject.text(name: String): String? = if (has(name) && !isNull(name)) getString(name) else null
}
