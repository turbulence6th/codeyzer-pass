package com.codeyzer.pass.autofill

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** SHA-256 özeti, TrustedBrowsers.fingerprint biçiminde: "AB:AB:…" (32 bayt). */
private fun imza(bayt: String) = List(32) { bayt }.joinToString(":")

/** Hiçbir izin yok: ikinci kattaki paket izin bekler. */
private val izinYok: (BrowserApproval) -> Boolean = { false }

/**
 * Herkese açık anahtarlar: özel anahtarı yayımlanmış sertifikalar, onlarla herkes uygulama imzalayabilir. Listede hiçbiri
 * hiçbir pakette kabul edilmemeli (inceleme bulgusu H22).
 * - AOSP'nin test anahtarları: https://android.googlesource.com/platform/build/+/refs/heads/main/target/product/security/
 *   (`?format=TEXT` base64 verir; 29 Kasım 2026'da indirildi, `openssl x509 -noout -fingerprint -sha256`). verity yalnız
 *   Android 8–13 dallarında (android-13.0.0_r1), ana dalda yok; testkey, platform, shared ve media android-8.0.0_r1'den beri
 *   aynı. fsverity-release ana dalda DER olarak (.x509.der).
 * - Chromium'un depodaki hata ayıklama anahtarı: https://chromium.googlesource.com/chromium/src/+/refs/heads/main/build/android/chromium-debug.keystore
 *   (takma ad chromiumdebugkey, parola chromium; `keytool -list -v`).
 */
private val HERKESE_ACIK = mapOf(
    "AOSP testkey" to "A4:0D:A8:0A:59:D1:70:CA:A9:50:CF:15:C1:8C:45:4D:47:A3:9B:26:98:9D:8B:64:0E:CD:74:5B:A7:1B:F5:DC",
    "AOSP platform" to "C8:A2:E9:BC:CF:59:7C:2F:B6:DC:66:BE:E2:93:FC:13:F2:FC:47:EC:77:BC:6B:2B:0D:52:C1:1F:51:19:2A:B8",
    "AOSP shared" to "28:BB:FE:4A:7B:97:E7:46:81:DC:55:C2:FB:B6:CC:B8:D6:C7:49:63:73:3F:6A:F6:AE:74:D8:C3:A6:E8:79:FD",
    "AOSP media" to "46:59:83:F7:79:1F:2A:BE:B4:3E:A2:CB:DC:7F:21:A8:26:0B:72:BC:08:A5:5C:83:9F:C1:A4:3B:C7:41:A8:1E",
    "AOSP networkstack" to "E1:DB:AD:CE:60:DC:08:0D:15:B5:8A:01:4B:0D:CF:94:00:E2:4D:E2:3F:A0:0B:28:7A:5A:98:2B:FE:BD:A2:EE",
    "AOSP bluetooth" to "A6:CC:C5:00:FF:0E:74:21:20:0E:B6:6A:7F:E1:74:EF:1B:00:E5:2C:A9:17:27:07:0C:BE:DF:06:1F:F7:6C:35",
    "AOSP nfc" to "FA:E9:12:2A:87:21:D6:E2:A1:96:D2:22:4D:FF:CF:77:3C:91:27:E2:BB:95:6C:BD:DB:40:B0:09:19:2F:FD:FD",
    "AOSP sdk_sandbox" to "AB:F2:1F:9E:2A:F1:D8:81:CC:67:3F:DD:CE:FA:6E:D9:C2:69:A4:37:BD:64:B2:79:CF:45:84:4C:FD:58:91:26",
    "AOSP cts_uicc_2021" to "CE:7B:2B:47:AE:2B:75:52:C8:F9:2C:C2:91:24:27:98:83:04:1F:B6:23:A5:F1:94:A8:2C:9B:F1:5D:49:2A:A0",
    "AOSP fsverity-release" to "9F:97:31:5D:A5:EC:FF:D9:5B:78:C1:EE:B2:1D:3B:3C:27:1B:C3:0D:AB:61:C0:FA:74:2C:89:E6:20:BE:AC:7D",
    "AOSP verity" to "8A:D1:27:AB:AE:82:85:B5:82:EA:36:74:5F:22:0A:B8:FE:39:7F:FB:3B:06:8D:F1:9C:A2:2D:12:2C:7B:3B:86",
    "Chromium hata ayıklama anahtarı" to "32:A2:FC:74:D7:31:10:58:59:E5:A8:5D:F1:6D:95:F1:02:D8:5B:22:09:9B:80:64:C5:D8:91:5C:61:DA:D1:E0",
)

class BrowsersTest {
    private val listText by lazy { File("src/main/assets/privileged_apps.json").readText() }
    private val bundled by lazy { TrustedBrowsers.parse(listText) }

    /** Listedeki bütün imzalar: paket, derleme türü ve özet. */
    private val entries by lazy {
        val apps = JSONObject(listText).getJSONArray("apps")
        (0 until apps.length()).flatMap { index ->
            val info = apps.getJSONObject(index).getJSONObject("info")
            val signatures = info.getJSONArray("signatures")
            (0 until signatures.length()).map { entry ->
                val signature = signatures.getJSONObject(entry)
                Triple(info.getString("package_name"), signature.getString("build"), signature.getString("cert_fingerprint_sha256").uppercase())
            }
        }
    }

    @Test
    fun `sertifika özeti Google'ın listesindeki biçimde olmalı`() {
        // SHA-256("abc"), büyük harf ve iki nokta
        assertEquals(
            "BA:78:16:BF:8F:01:CF:EA:41:41:40:DE:5D:AE:22:23:B0:03:61:A3:96:17:7A:9C:B4:10:FF:61:F2:00:15:AD",
            TrustedBrowsers.fingerprint("abc".toByteArray()),
        )
    }

    @Test
    fun `birinci kattaki tarayıcının imzası tutarsa doğrudan güvenilmeli, tutmazsa ya da paket listede yoksa güvenilmemeli`() {
        val list = TrustedBrowsers(mapOf("com.android.chrome" to setOf(imza("AA")), "com.ornek.tarayici" to setOf(imza("BB"))))
        assertEquals(BrowserTrust.Trusted, list.trust("com.android.chrome", listOf(imza("AA")), izinYok))
        // Anahtarı döndürülmüş uygulama: önceki sertifikalardan biri tutması yeter; özetin harfi büyük ya da küçük olabilir
        assertEquals(BrowserTrust.Trusted, list.trust("com.android.chrome", listOf(imza("CC"), imza("aa")), izinYok))
        // Aynı paket adıyla yüklenmiş başka uygulama: imza tutmaz
        assertEquals(BrowserTrust.Untrusted, list.trust("com.android.chrome", listOf(imza("CC")), izinYok))
        assertEquals(BrowserTrust.Untrusted, list.trust("com.android.chrome", emptyList(), izinYok))
        // Listede olmayan uygulama, listedeki bir imzayla da
        assertEquals(BrowserTrust.Untrusted, list.trust("com.baska.uygulama", listOf(imza("AA")), izinYok))
    }

    @Test
    fun `ikinci kattaki tarayıcıya ancak kullanıcı o paket ve imza için güvendiyse güvenilmeli`() {
        val list = TrustedBrowsers(mapOf("com.chrome.beta" to setOf(imza("AA"), imza("BB"))))
        val izin = BrowserApproval("com.chrome.beta", imza("AA"))
        // İzin yok: doğrulanmamış uygulama gibi, izin istenecek paket ve tutan özetle
        assertEquals(BrowserTrust.NeedsApproval(izin), list.trust("com.chrome.beta", listOf(imza("AA")), izinYok))
        assertEquals(BrowserTrust.Trusted, list.trust("com.chrome.beta", listOf(imza("AA")), { it == izin }))
        // İzin imzaya bağlı: listedeki öteki imzayla yüklenen aynı adlı uygulama ayrıca izin ister
        assertEquals(
            BrowserTrust.NeedsApproval(BrowserApproval("com.chrome.beta", imza("BB"))),
            list.trust("com.chrome.beta", listOf(imza("BB")), { it == izin }),
        )
        // İzin olsa da imzası listede olmayan uygulamaya güvenilmez
        assertEquals(BrowserTrust.Untrusted, list.trust("com.chrome.beta", listOf(imza("CC")), { true }))
        // Döndürülmüş anahtar: izin önceki sertifikaya verildiyse de geçerli
        assertEquals(BrowserTrust.Trusted, list.trust("com.chrome.beta", listOf(imza("CC"), imza("AA")), { it == izin }))
    }

    @Test
    fun `izin yalnız ikinci katta sorulmalı`() {
        val list = TrustedBrowsers(mapOf("com.android.chrome" to setOf(imza("AA")), "com.chrome.beta" to setOf(imza("AA"))))
        var sorulan = 0
        val say: (BrowserApproval) -> Boolean = { sorulan++; false }
        list.trust("com.android.chrome", listOf(imza("AA")), say)
        list.trust("com.ornek.uygulama", listOf(imza("AA")), say)
        list.trust("com.chrome.beta", listOf(imza("CC")), say)
        assertEquals(0, sorulan)
        list.trust("com.chrome.beta", listOf(imza("AA")), say)
        assertEquals(1, sorulan)
    }

    @Test
    fun `birinci kat kodda olmalı, listedeki diğer her şey ikinci kat, listede olmayanın katı yok`() {
        val list = TrustedBrowsers(mapOf("com.android.chrome" to setOf(imza("AA")), "com.chrome.canary" to setOf(imza("BB"))))
        assertEquals(BrowserTier.STABLE, list.tier("com.android.chrome"))
        assertEquals(BrowserTier.APPROVAL, list.tier("com.chrome.canary"))
        assertNull(list.tier("com.ornek.uygulama"))
        // Birinci kattaki paket listede değilse güvenilmez: kat listeyi genişletmez
        assertNull(list.tier("org.mozilla.firefox"))
        assertEquals(BrowserTrust.Untrusted, list.trust("org.mozilla.firefox", listOf(imza("AA")), { true }))
    }

    @Test
    fun `Google'ın listesinden yalnız Android'in mağaza imzaları okunmalı, bir yerde geliştirme imzası olan özet hiçbir pakette kabul edilmemeli`() {
        val json = """
            {"apps": [
              {"type": "android", "info": {"package_name": "com.android.chrome", "signatures": [
                {"build": "release", "cert_fingerprint_sha256": "f0:fd:6c"},
                {"build": "userdebug", "cert_fingerprint_sha256": "19:75:b2"}
              ]}},
              {"type": "android", "info": {"package_name": "com.google.android.gms", "signatures": [
                {"build": "release", "cert_fingerprint_sha256": "7c:e8:3c"},
                {"build": "release", "cert_fingerprint_sha256": "19:75:B2"}
              ]}},
              {"type": "android", "info": {"package_name": "com.ornek.gelistirme", "signatures": [
                {"build": "userdebug", "cert_fingerprint_sha256": "aa:aa"}
              ]}},
              {"type": "android", "info": {"package_name": "com.ornek.yeni", "signatures": [
                {"build": "eng", "cert_fingerprint_sha256": "bb:bb"}, {"build": "release", "cert_fingerprint_sha256": "bb:bb"}
              ]}},
              {"type": "ios", "info": {"package_name": "com.apple.safari", "signatures": [{"build": "release", "cert_fingerprint_sha256": "aa"}]}}
            ]}
        """.trimIndent()
        val parsed = TrustedBrowsers.parse(json)
        // Chrome'un userdebug imzası Google Play hizmetleri altında "release" görünse de kabul edilmez
        assertEquals(mapOf("com.android.chrome" to setOf("F0:FD:6C"), "com.google.android.gms" to setOf("7C:E8:3C")), parsed.fingerprints)
        assertNull(parsed.tier("com.ornek.gelistirme"))
    }

    @Test
    fun `uygulamadaki listede Chrome ve Brave tabletteki imzalarıyla olmalı`() {
        // apksigner verify --print-certs ile tabletteki paketlerden okundu
        assertTrue("F0:FD:6C:5B:41:0F:25:CB:25:C3:B5:33:46:C8:97:2F:AE:30:F8:EE:74:11:DF:91:04:80:AD:6B:2D:60:DB:83" in bundled.fingerprints.getValue("com.android.chrome"))
        assertTrue("9C:2D:B7:05:13:51:5F:DB:FB:BC:58:5B:3E:DF:3D:71:23:D4:DC:67:C9:4F:FD:30:63:61:C1:D7:9B:BF:18:AC" in bundled.fingerprints.getValue("com.brave.browser"))
        // Sadece geliştirme imzası olan paket listede yok
        assertNull(bundled.tier("com.google.android.apps.chrome"))
    }

    @Test
    fun `uygulamadaki listede birinci kattaki her paket kabul edilen bir imzayla olmalı`() {
        // Liste yenilenince birinci kattan düşen paket burada görünür (kat kodda, liste Google'ın)
        val missing = TrustedBrowsers.STABLE.filter { bundled.tier(it) != BrowserTier.STABLE }
        assertEquals(emptyList<String>(), missing)
        assertEquals(16, TrustedBrowsers.STABLE.size)
    }

    @Test
    fun `uygulamadaki listede kararlı olmayan, kurumsal ve tarayıcı olmayan uygulamalar ikinci katta olmalı`() {
        for (name in listOf(
            "com.chrome.beta", "com.chrome.dev", "com.chrome.canary", "org.mozilla.firefox_beta", "org.mozilla.fenix",
            "com.microsoft.emmx.beta", "com.brave.browser_nightly", "com.sec.android.app.sbrowser.beta", "com.vivaldi.browser.snapshot",
            "com.yandex.browser.alpha", "com.opera.browser.beta", "org.chromium.chrome", "com.android.browser", "com.citrix.Receiver",
            "io.island.Island", "com.fido.fido2client", "com.oplus.credential", "com.amazon.cloud9",
        )) assertEquals(name, BrowserTier.APPROVAL, bundled.tier(name))
        // Yalnız geliştirme imzası olanlar hiçbir katta değil
        for (name in listOf("org.mozilla.fenix.debug", "org.mozilla.fennec_webauthndebug", "com.microsoft.emmx.local", "com.microsoft.emmx.rolling", "io.island.IslandDev")) {
            assertNull(name, bundled.tier(name))
        }
    }

    @Test
    fun `uygulamadaki listede geliştirme imzası olarak geçen özet hiçbir pakette kabul edilmemeli`() {
        val development = entries.filter { (_, build, _) -> build != "release" }.map { it.third }.toSet()
        val accepted = bundled.fingerprints.flatMap { (name, fingerprints) -> fingerprints.map { name to it } }
        assertEquals(emptyList<Pair<String, String>>(), accepted.filter { (_, fingerprint) -> fingerprint in development })
        // Bulgu: Chrome'un userdebug imzası Google Play hizmetleri altında "release" diye geçiyor
        val chromeDebug = "19:75:B2:F1:71:77:BC:89:A5:DF:F3:1F:9E:64:A6:CA:E2:81:A5:3D:C1:D1:D5:9B:1D:14:7F:E1:C8:2A:FA:00"
        assertTrue(Triple("com.google.android.gms", "release", chromeDebug) in entries)
        assertTrue(chromeDebug !in bundled.fingerprints.getValue("com.google.android.gms"))
    }

    @Test
    fun `herkese açık AOSP test anahtarları ve Chromium'un hata ayıklama anahtarı hiçbir katta kabul edilmemeli`() {
        val accepted = bundled.fingerprints.flatMap { (name, fingerprints) -> fingerprints.map { name to it } }
        val public = HERKESE_ACIK.entries.associate { (name, fingerprint) -> fingerprint to name }
        assertEquals(emptyList<String>(), accepted.mapNotNull { (name, fingerprint) -> public[fingerprint]?.let { "$name: $it" } })
        // Listede geçtikleri yerde (AOSP'nin platform anahtarı Samsung Internet'in, Chromium'unki Edge'in geliştirme
        // paketlerinin imzası) yalnız geliştirme imzası olarak geçebilirler: "release" olsalar kural da kabul etmezdi, ama
        // böyle bir liste incelenmeden alınmasın
        assertEquals(emptyList<Triple<String, String, String>>(), entries.filter { (_, build, fingerprint) -> fingerprint in public && build == "release" })
        assertTrue(HERKESE_ACIK.values.all { it.matches(Regex("^[0-9A-F]{2}(:[0-9A-F]{2}){31}$")) })
    }
}
