package com.codeyzer.pass.autofill

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import com.codeyzer.pass.vault.VaultFiles
import org.json.JSONObject
import java.security.MessageDigest

/** Listedeki paketin katı (TrustedBrowsers): birinci kata doğrudan, ikinci kata kullanıcının izniyle güvenilir. */
enum class BrowserTier { STABLE, APPROVAL }

/** Sayfanın alan adına güven kararı (TrustedBrowsers.trust). */
sealed interface BrowserTrust {
    /** Birinci kat ya da kullanıcının güvendiği ikinci kat tarayıcı: bildirdiği alan adına güvenilir. */
    data object Trusted : BrowserTrust

    /**
     * İkinci kat: imzası listede, kullanıcı bu paket ve imzaya henüz güvenmedi. O zamana kadar doğrulanmamış uygulama
     * sayılır (inceleme bulgusu H4). approval: kullanıcı güvenirse saklanacak paket adı ve listede tutan imza özeti.
     */
    data class NeedsApproval(val approval: BrowserApproval) : BrowserTrust

    /** Listede yok, imzası listedekiyle tutmuyor ya da yalnız geliştirme imzası var: doğrulanmamış uygulama. */
    data object Untrusted : BrowserTrust
}

/**
 * Sayfanın alan adını doğru bildirdiğine güvenilen tarayıcılar (inceleme bulgusu H22). Kaynak, Google'ın geçiş anahtarları
 * için yayımladığı liste (assets/privileged_apps.json, Google'ın biçiminde; yenilemek için scripts/android-listeleri.mjs):
 * paket adı ve imza sertifikasının SHA-256 özeti. Liste geniş (beta, canary ve nightly sürümleri, kurumsal ve tarayıcı
 * olmayan uygulamalar), bu yüzden iki kat:
 * - Birinci kat (STABLE): yaygın tarayıcıların kararlı sürümleri ve Google Play hizmetleri; doğrudan güvenilir.
 * - İkinci kat: listedeki diğer her şey; ancak kullanıcı o paket ve imza için "Bu tarayıcıya güven" dediyse
 *   (BrowserApprovals). Yoksa doğrulanmamış uygulama sayılır, bildirdiği site yalnız öneridir.
 * Katlar kodda durur, listenin kendisi Google'ın dosyası: liste yenilenince katlar değişmez, yeni gelen paket ikinci katta
 * başlar. Bir yerde geliştirme imzası (userdebug) olarak geçen özet hiçbir katta, hiçbir pakette kabul edilmez: listede
 * AOSP'nin herkese açık platform anahtarı Samsung Internet'in, Chromium'un depodaki hata ayıklama anahtarı Edge'in
 * geliştirme paketlerinin userdebug imzasıdır; Chrome'un userdebug imzası Google Play hizmetleri altında "release" diye de
 * geçiyordu. Başka bir uygulamanın bildirdiği alan adına güvenilmez: kendi web görünümünde bir bankanın sayfasını açan
 * uygulama, doldurulan parolayı da okuyabilir (AutoSpill). Paket adı yetmez: aynı adla yüklenmiş başka bir uygulamanın imzası
 * tutmaz.
 */
class TrustedBrowsers(internal val fingerprints: Map<String, Set<String>>) {
    /** Paketin katı; listede yoksa ya da kabul edilen özeti yoksa null. */
    fun tier(packageName: String): BrowserTier? = when {
        fingerprints[packageName].isNullOrEmpty() -> null
        packageName in STABLE -> BrowserTier.STABLE
        else -> BrowserTier.APPROVAL
    }

    /**
     * certs: uygulamanın imza sertifikalarının özetleri (fingerprint biçiminde; anahtarı döndürülmüş uygulamada öncekiler
     * de). approved: kullanıcı bu paket ve özete güvendi mi (BrowserApprovals.trusts); yalnız ikinci katta sorulur.
     */
    fun trust(packageName: String, certs: Collection<String>, approved: (BrowserApproval) -> Boolean): BrowserTrust {
        val allowed = fingerprints[packageName] ?: return BrowserTrust.Untrusted
        val matching = certs.map { it.uppercase() }.filter(allowed::contains).distinct().sorted()
        if (matching.isEmpty()) return BrowserTrust.Untrusted
        if (packageName in STABLE) return BrowserTrust.Trusted
        val approvals = matching.map { BrowserApproval(packageName, it) }
        return if (approvals.any(approved)) BrowserTrust.Trusted else BrowserTrust.NeedsApproval(approvals.first())
    }

    companion object {
        private const val ASSET = "privileged_apps.json"

        /**
         * Birinci kat: yerleşik ve yaygın tarayıcıların kararlı sürümleri (Chrome, Firefox, Focus ve Almanca adı Klar, Edge,
         * Brave, Samsung Internet, Opera, Opera Mini, Vivaldi, DuckDuckGo, Yandex, GrapheneOS'un Vanadium'u, Whale, OPPO'nun
         * tarayıcısı) ve Google Play hizmetleri (Google'ın kendi giriş sayfaları). Kullanıcının kararı (29 Kasım 2026).
         */
        val STABLE: Set<String> = setOf(
            "com.android.chrome",
            "org.mozilla.firefox",
            "org.mozilla.focus",
            "org.mozilla.klar",
            "com.microsoft.emmx",
            "com.brave.browser",
            "com.sec.android.app.sbrowser",
            "com.opera.browser",
            "com.opera.mini.native",
            "com.vivaldi.browser",
            "com.duckduckgo.mobile.android",
            "com.yandex.browser",
            "app.vanadium.browser",
            "com.naver.whale",
            "com.heytap.browser",
            "com.google.android.gms",
        )

        @Volatile
        private var loaded: TrustedBrowsers? = null

        fun get(context: Context): TrustedBrowsers = loaded ?: synchronized(this) {
            loaded ?: parse(context.assets.open(ASSET).bufferedReader().use { it.readText() }).also { loaded = it }
        }

        /**
         * Uygulamanın bildirdiği alan adına güvenilir mi: listedeki katı, imzası ve gerekirse kullanıcının izni. İzinler
         * yalnız ikinci kattaki paket için okunur (Chrome'da ve listede olmayan uygulamada dosyaya bakılmaz); okunamazsa
         * izin yok sayılır.
         */
        fun trust(context: Context, packageName: String, certs: Collection<String>): BrowserTrust {
            val approvals by lazy { runCatching { BrowserApprovals.read(VaultFiles.of(context)) }.getOrDefault(BrowserApprovals()) }
            return get(context).trust(packageName, certs) { approvals.trusts(it) }
        }

        /**
         * Google'ın biçimi: apps[].info.package_name, signatures[].build ve cert_fingerprint_sha256. Yalnız Android'in
         * "release" imzaları sayılır; listenin herhangi bir yerinde başka bir derleme türüyle (userdebug) geçen özet hiçbir
         * pakette kabul edilmez.
         */
        fun parse(json: String): TrustedBrowsers {
            val apps = JSONObject(json).getJSONArray("apps")
            val release = ArrayList<Pair<String, String>>()
            val development = HashSet<String>()
            for (index in 0 until apps.length()) {
                val app = apps.optJSONObject(index) ?: continue
                val info = app.optJSONObject("info") ?: continue
                val name = info.optString("package_name").ifEmpty { null } ?: continue
                val signatures = info.optJSONArray("signatures") ?: continue
                for (entry in 0 until signatures.length()) {
                    val signature = signatures.optJSONObject(entry) ?: continue
                    val fingerprint = signature.optString("cert_fingerprint_sha256").uppercase().ifEmpty { null } ?: continue
                    when {
                        signature.optString("build") != "release" -> development += fingerprint
                        app.optString("type") == "android" -> release += name to fingerprint
                    }
                }
            }
            val fingerprints = release.filter { (_, fingerprint) -> fingerprint !in development }
                .groupBy({ it.first }, { it.second })
                .mapValues { (_, list) -> list.toSet() }
            return TrustedBrowsers(fingerprints)
        }

        private const val HEX = "0123456789ABCDEF"

        /** "F0:FD:6C:…" biçiminde SHA-256. */
        fun fingerprint(certificate: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(certificate).joinToString(":") { byte ->
                val value = byte.toInt() and 0xFF
                "${HEX[value shr 4]}${HEX[value and 0xF]}"
            }

        /** Uygulamanın imza sertifikaları; yüklü değilse ya da görünmüyorsa boş. */
        fun certificates(context: Context, packageName: String): List<ByteArray> = runCatching {
            val manager = context.packageManager
            if (Build.VERSION.SDK_INT >= 28) {
                val info = manager.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo ?: return emptyList()
                (if (info.hasMultipleSigners()) info.apkContentsSigners else info.signingCertificateHistory).map { it.toByteArray() }
            } else {
                @Suppress("DEPRECATION")
                manager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures.orEmpty().map { it.toByteArray() }
            }
        }.getOrDefault(emptyList())

        /** Her web adresini açan uygulama (tarayıcı): bir hesap ona bağlanmaz, bağlansaydı her sitede önerilirdi. */
        fun handlesWeb(context: Context, packageName: String): Boolean = runCatching {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://codeyzer.invalid/")).addCategory(Intent.CATEGORY_BROWSABLE)
            context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_ALL).any { it.activityInfo.packageName == packageName }
        }.getOrDefault(false)
    }
}
