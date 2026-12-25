package com.codeyzer.pass.izin

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Arka planda eşitleme satırına dokununca açılacak sayfa (ANDROID_UYGULAMASI.md 14.2): üreticiye ve Android sürümüne göre
 * sıralı adaylar, sonuncusu her zaman uygulama bilgisi. Eklenti ilk çözülebileni açar ve hangi sayfayı açacağını bildirir.
 */
class BackgroundSettingsTest {
    private val pkg = "com.codeyzer.pass"
    private val label = "Codeyzer Pass"

    private fun adaylar(manufacturer: String, brand: String = manufacturer, sdk: Int = 34, restricted: Boolean = false) =
        BackgroundSettings.candidates(manufacturer, brand, sdk, restricted, pkg, label)

    private val uygulamaBilgisi =
        PageIntent(BackgroundPage.APP_DETAILS, action = "android.settings.APPLICATION_DETAILS_SETTINGS", packageData = true)
    private val pilSayfasi = listOf(
        PageIntent(BackgroundPage.APP_BATTERY, action = "android.settings.VIEW_ADVANCED_POWER_USAGE_DETAIL", packageData = true),
        PageIntent(BackgroundPage.APP_BATTERY, action = "android.settings.APP_BATTERY_SETTINGS", packageData = true),
    )
    /** Satırın ölçtüğü ayarın (isIgnoringBatteryOptimizations) listesi; izin istemez, her Android'de var. */
    private val optimizasyon = PageIntent(BackgroundPage.BATTERY_OPTIMIZATION, action = "android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS")

    @Test
    fun `Pixel ve Samsung Android 12 ve sonrasında uygulamanın pil sayfası, yoksa pil optimizasyonu listesi, en son uygulama bilgisi`() {
        assertEquals(pilSayfasi + optimizasyon + uygulamaBilgisi, adaylar("Google", "google", sdk = 31))
        assertEquals(pilSayfasi + optimizasyon + uygulamaBilgisi, adaylar("samsung", sdk = 35))
    }

    @Test
    fun `Android 12 öncesinde pil sayfası açılmaz, pil optimizasyonu listesi açılır`() {
        assertEquals(listOf(optimizasyon, uygulamaBilgisi), adaylar("Google", sdk = 30))
        assertEquals(listOf(optimizasyon, uygulamaBilgisi), adaylar("samsung", sdk = 26))
    }

    @Test
    fun `arka plan etkinliği kısıtlıyken pil optimizasyonu listesi önerilmez, kısıtlama orada kalkmaz`() {
        assertEquals(pilSayfasi + uygulamaBilgisi, adaylar("Google", sdk = 34, restricted = true))
        assertEquals(listOf(uygulamaBilgisi), adaylar("samsung", sdk = 29, restricted = true))
    }

    @Test
    fun `Xiaomi, Redmi, POCO önce kendi Pil tasarrufu sayfası, uygulamanın paketi ve adıyla`() {
        val pilTasarrufu = PageIntent(
            BackgroundPage.BATTERY_SAVER,
            packageName = "com.miui.powerkeeper",
            className = "com.miui.powerkeeper.ui.HiddenAppsConfigActivity",
            extras = mapOf("package_name" to pkg, "package_label" to label),
        )
        assertEquals(listOf(pilTasarrufu) + pilSayfasi + optimizasyon + uygulamaBilgisi, adaylar("Xiaomi", "Redmi", sdk = 36))
        assertEquals(listOf(pilTasarrufu) + pilSayfasi + optimizasyon + uygulamaBilgisi, adaylar("Xiaomi", "POCO", sdk = 33))
        // Arka plan kısıtlıyken de: MIUI'de kısıtlama o sayfadan kalkar
        assertEquals(listOf(pilTasarrufu, uygulamaBilgisi), adaylar("Xiaomi", "xiaomi", sdk = 30, restricted = true))
    }

    @Test
    fun `Huawei ve Honor önce pil optimizasyonu listesi, sonra Uygulama başlatma`() {
        val baslatma = listOf(
            PageIntent(BackgroundPage.APP_LAUNCH, packageName = "com.huawei.systemmanager", className = "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
            PageIntent(BackgroundPage.APP_LAUNCH, packageName = "com.huawei.systemmanager", className = "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"),
            PageIntent(BackgroundPage.APP_LAUNCH, packageName = "com.hihonor.systemmanager", className = "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
        )
        // HarmonyOS 4 (PCE-W29) Android 12 der. Uygulama başlatma orada yalnız sistem uygulamalarına açık
        // (signature|privileged izin) ve satırın ölçtüğü ayarı değiştirmez: ölçülen ayarın listesi önce (23 Aralık 2026)
        assertEquals(listOf(optimizasyon) + baslatma + pilSayfasi + uygulamaBilgisi, adaylar("HUAWEI", "HUAWEI", sdk = 31))
        assertEquals(listOf(optimizasyon) + baslatma + uygulamaBilgisi, adaylar("HUAWEI", "HONOR", sdk = 29))
        assertEquals(listOf(optimizasyon) + baslatma + pilSayfasi + uygulamaBilgisi, adaylar("HONOR", "HONOR", sdk = 33))
    }

    @Test
    fun `Huawei'de arka plan etkinliği kısıtlıysa kısıtlamanın durduğu pil sayfası açılır`() {
        assertEquals(pilSayfasi + uygulamaBilgisi, adaylar("HUAWEI", sdk = 31, restricted = true))
        assertEquals(listOf(uygulamaBilgisi), adaylar("HUAWEI", sdk = 28, restricted = true))
    }

    @Test
    fun `sayfaların arayüze giden adları`() {
        assertEquals(
            listOf("appBattery", "batterySaver", "appLaunch", "batteryOptimization", "appDetails", "autostartList"),
            listOf(BackgroundPage.APP_BATTERY, BackgroundPage.BATTERY_SAVER, BackgroundPage.APP_LAUNCH, BackgroundPage.BATTERY_OPTIMIZATION, BackgroundPage.APP_DETAILS, BackgroundPage.AUTOSTART_LIST).map { it.id },
        )
    }

    @Test
    fun `açılabilen adaylar, çözülmeyen, dışa kapalı ve tutmadığımız izni isteyen sayfa elenir`() {
        val huawei = adaylar("HUAWEI", sdk = 31).filter { it.page != BackgroundPage.BATTERY_OPTIMIZATION }
        val baslatma = huawei.first()
        val izinli = huawei[1]
        // EMUI'nin bazı sürümlerinde ilk Uygulama başlatma sayfası sistem izni ister: startActivity SecurityException verir
        val cozum: (PageIntent) -> ResolvedActivity? = {
            when (it) {
                baslatma -> ResolvedActivity(exported = true, permission = "com.huawei.permission.external_app_settings.USE_COMPONENT", permissionHeld = false)
                izinli -> ResolvedActivity(exported = true, permission = "android.permission.EXAMPLE", permissionHeld = true)
                huawei[2] -> null
                pilSayfasi[0] -> ResolvedActivity(exported = false, permission = null, permissionHeld = false)
                else -> ResolvedActivity(exported = true, permission = null, permissionHeld = false)
            }
        }
        assertEquals(listOf(izinli, pilSayfasi[1], uygulamaBilgisi), BackgroundSettings.openable(huawei, cozum))
        // Bildirilen sayfa açılacak olanla aynı: ilk açılabilen
        assertEquals(BackgroundPage.APP_LAUNCH, BackgroundSettings.openable(huawei, cozum).first().page)
        assertEquals(
            BackgroundPage.APP_BATTERY,
            BackgroundSettings.openable(huawei) { if (it.page == BackgroundPage.APP_LAUNCH) cozum(baslatma) else cozum(it) }.first().page,
        )
    }

    @Test
    fun `Xiaomi'de otomatik başlatma satırı Güvenlik uygulamasının listesini açar, yoksa uygulama bilgisini`() {
        // HyperOS 3'te (Redmi Pad 2, 25 Aralık 2026) uygulama bilgisinde Otomatik başlatma anahtarı yok: satır oraya
        // gönderiyordu, kullanıcı ayarı bulamadı. Anahtar Güvenlik › "Arka planda otomatik başlatma" listesinde
        val liste = PageIntent(
            BackgroundPage.AUTOSTART_LIST,
            packageName = "com.miui.securitycenter",
            className = "com.miui.permcenter.autostart.AutoStartManagementActivity",
        )
        assertEquals(listOf(liste, uygulamaBilgisi), BackgroundSettings.autostartCandidates("Xiaomi", "Redmi"))
        assertEquals(listOf(liste, uygulamaBilgisi), BackgroundSettings.autostartCandidates("Xiaomi", "POCO"))
        assertEquals(listOf(uygulamaBilgisi), BackgroundSettings.autostartCandidates("samsung", "samsung"))
        // Liste açılamazsa (üretici kaldırdı ya da dışa kapattı) uygulama bilgisi
        assertEquals(
            listOf(uygulamaBilgisi),
            BackgroundSettings.openable(BackgroundSettings.autostartCandidates("Xiaomi", "Redmi")) {
                if (it == liste) ResolvedActivity(exported = false, permission = null, permissionHeld = false)
                else ResolvedActivity(exported = true, permission = null, permissionHeld = false)
            },
        )
    }
}
