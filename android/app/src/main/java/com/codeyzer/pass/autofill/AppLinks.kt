package com.codeyzer.pass.autofill

import com.codeyzer.pass.vault.VaultCrypto
import org.json.JSONArray
import org.json.JSONObject

/**
 * Hesabın bir uygulamaya bağlantısı: paket adı ve bağlantı kurulurken uygulamanın imza sertifikası özetleri (SHA-256,
 * TrustedBrowsers.fingerprint biçimi). Özetsiz bağlantı önceki sürümün kurduğu ya da kayda elle yazılandır.
 */
data class AppLink(val packageName: String, val certs: Set<String> = emptySet())

/**
 * Otomatik doldurmada hesabın uygulamalara bağlanması: kayıt kimliği → bağlantılar (aynı hesap birden çok uygulamada:
 * Instagram ve Threads; inceleme bulgusu O4). Kaydı yazmak çekirdeğin işi (imzalı HLC, eşitleme), bu yüzden servis
 * bağlantıyı kasa anahtarıyla şifreli bekletir (codeyzer.android-baglantilari, LocalCipher bloğu); uygulama kilidi açılınca
 * kayda ekler (paket adları android ve androidApps'e, imza özetleri androidCerts'e) ve siler (VaultApp.applyAppLinks). O
 * zamana kadar servis bağlantıyı eşleştirmede kullanır. Hangi hesabın hangi uygulamada kullanıldığı da gizli bilgidir: diske
 * açık yazılmaz. Blokta bağlantı paket adıdır ya da imza özetleriyle { package, certs }; önceki sürüm kayıt başına tek paket
 * adı yazıyordu: o da okunur.
 */
object AppLinks {
    /** Depo anahtarı (StorageService) ve bloğun adı (AAD); uygulamadaki APP_LINKS ile aynı. */
    const val STORE_KEY = "codeyzer.android-baglantilari"
    const val BLOB_NAME = "android-baglantilari"
    private val PACKAGE = Regex("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$")

    fun isPackageName(value: String): Boolean = value.length <= 255 && PACKAGE.matches(value)

    /** SHA-256, iki nokta üst üsteyle ayrılmış büyük harfli onaltılık (TrustedBrowsers.fingerprint; uygulamadaki CERT_FINGERPRINT). */
    fun isFingerprint(value: String): Boolean = VaultCrypto.isCertFingerprint(value)

    /** Bekleyen bağlantılar: geçersiz paket adı ve özet atılır, aynı uygulamanın özetleri birleşir; blok yoksa ya da açılamazsa boş. */
    fun read(key: ByteArray, stored: String?): Map<String, List<AppLink>> {
        val json = VaultCrypto.openBlob(key, BLOB_NAME, stored) ?: return emptyMap()
        val links = runCatching { JSONObject(json) }.getOrNull() ?: return emptyMap()
        return links.keys().asSequence().mapNotNull { id ->
            val value = links.opt(id)
            val entries = if (value is JSONArray) (0 until value.length()).map(value::opt) else listOf(value)
            merge(entries.mapNotNull(::entry)).takeIf { it.isNotEmpty() }?.let { id to it }
        }.toMap()
    }

    /** Bağlantı eklenmiş yeni blok: kaydın diğer bağlantıları kalır, aynı uygulamanın özetleri birleşir. */
    fun add(key: ByteArray, stored: String?, recordId: String, packageName: String, certs: Collection<String> = emptyList()): String {
        require(isPackageName(packageName)) { "Geçersiz paket adı." }
        val links = read(key, stored).toMutableMap()
        links[recordId] = merge(links[recordId].orEmpty() + AppLink(packageName, certs.filter(::isFingerprint).toSet()))
        val json = JSONObject()
        links.forEach { (id, list) -> json.put(id, JSONArray(list.map(::encode))) }
        return VaultCrypto.sealBlob(key, BLOB_NAME, json.toString())
    }

    /**
     * İsteyen uygulama hesaba bağlı mı (inceleme bulgusu O11): paket adı kayıtta (apps) ya da bekleyen bağlantıda olmalı; bu
     * uygulama için imza özeti kaydedildiyse (certs, bekleyen bağlantının özetleri) uygulamanın sertifikalarından biri
     * tutmalı. Aynı paket adıyla dışarıdan yüklenmiş uygulamanın imzası tutmaz (TrustedBrowsers'taki kural). Özetsiz
     * bağlantı (elle yazılan, önceki sürümün kurduğu) paket adıyla eşleşir.
     */
    fun allows(apps: Collection<String>, certs: Map<String, Set<String>>, pending: List<AppLink>, packageName: String, fingerprints: Set<String>): Boolean {
        val linked = packageName in apps || pending.any { it.packageName == packageName }
        if (!linked) return false
        val known = certs[packageName].orEmpty() + pending.filter { it.packageName == packageName }.flatMap { it.certs }
        return known.isEmpty() || known.any(fingerprints::contains)
    }

    private fun entry(value: Any?): AppLink? = when (value) {
        is String -> value.takeIf(::isPackageName)?.let { AppLink(it) }
        is JSONObject -> value.optString("package").takeIf(::isPackageName)?.let { name ->
            val certs = value.optJSONArray("certs")
            AppLink(name, (0 until (certs?.length() ?: 0)).mapNotNull { certs?.opt(it) as? String }.filter(::isFingerprint).toSet())
        }
        else -> null
    }

    /** Aynı uygulamanın bağlantıları tek bağlantı olur, özetleri birleşir; sıra ilk görünüşe göre. */
    private fun merge(links: List<AppLink>): List<AppLink> =
        links.groupBy { it.packageName }.map { (name, same) -> AppLink(name, same.flatMap { it.certs }.toSet()) }

    /** Özetsiz bağlantı önceki sürümün biçimiyle (paket adı) yazılır. */
    private fun encode(link: AppLink): Any =
        if (link.certs.isEmpty()) link.packageName else JSONObject().put("package", link.packageName).put("certs", JSONArray(link.certs.toList()))
}
