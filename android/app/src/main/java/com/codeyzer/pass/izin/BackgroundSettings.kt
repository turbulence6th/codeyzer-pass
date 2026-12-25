package com.codeyzer.pass.izin

/**
 * Arka planda eşitleme satırının açtığı sayfa; arayüz metni buna göre seçer (src/ui/backgroundNotice.ts). appBattery:
 * uygulamanın pil sayfası (Android 12 ve sonrası; "Kısıtlanmamış", Android 14'ten beri "Arka planda kullanıma izin ver"in
 * altında), batterySaver: Xiaomi'nin uygulama başına Pil tasarrufu sayfası ("Kısıtlama yok"), appLaunch: Huawei ve
 * Honor'ın Uygulama başlatma listesi, batteryOptimization: Android'in Pil optimizasyonu listesi (satırın ölçtüğü ayar,
 * `isIgnoringBatteryOptimizations`; izin istemez), appDetails: uygulama bilgisi (her cihazda var, son çare),
 * autostartList: Xiaomi'nin Güvenlik › "Arka planda otomatik başlatma" listesi (otomatik başlatma satırı).
 */
enum class BackgroundPage(val id: String) {
    APP_BATTERY("appBattery"),
    BATTERY_SAVER("batterySaver"),
    APP_LAUNCH("appLaunch"),
    BATTERY_OPTIMIZATION("batteryOptimization"),
    APP_DETAILS("appDetails"),
    AUTOSTART_LIST("autostartList"),
}

/** Bir Intent'in sistem sınıfı olmadan tarifi; eklenti Intent'e çevirir. packageData: `package:<uygulama>` verisi. */
data class PageIntent(
    val page: BackgroundPage,
    val action: String? = null,
    val packageName: String? = null,
    val className: String? = null,
    val packageData: Boolean = false,
    val extras: Map<String, String> = emptyMap(),
)

/**
 * Adayın bu cihazda çözüldüğü etkinlik (PackageManager.resolveActivity): dışa açık mı, açmak için izin istiyor mu ve o izin
 * bizde var mı. Eklenti sistem sınıfından doldurur; seçim saf kalır (BackgroundSettings.openable).
 */
data class ResolvedActivity(val exported: Boolean, val permission: String?, val permissionHeld: Boolean)

/**
 * Arka planda eşitlemeyi yavaşlatan ya da durduran ayarın sayfası, üreticiye göre sıralı adaylar (ANDROID_UYGULAMASI.md
 * 14.2). Üreticilerin sayfaları belgesizdir, sürümle değişebilir: eklenti yalnız çözülebilen ve dışa açık olanı açar,
 * hiçbiri yoksa uygulama bilgisi. Pil izni için sistem penceresi (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) yok: Google
 * Play bu izni sınırlı durumlara verir.
 */
object BackgroundSettings {
    private const val APP_DETAILS = "android.settings.APPLICATION_DETAILS_SETTINGS"

    /**
     * AOSP'nin uygulama pil sayfası (`fuelgauge.AdvancedPowerUsageDetailActivity`, gizli sabit): Android 12'den önce
     * açılmıyor (XXPermissions'ın denemesi); bazı sürümlerde aynı sayfanın eylemi `APP_BATTERY_SETTINGS`.
     */
    private val appBattery = listOf(
        PageIntent(BackgroundPage.APP_BATTERY, action = "android.settings.VIEW_ADVANCED_POWER_USAGE_DETAIL", packageData = true),
        PageIntent(BackgroundPage.APP_BATTERY, action = "android.settings.APP_BATTERY_SETTINGS", packageData = true),
    )

    /**
     * EMUI 9 ve sonrası, HarmonyOS: StartupNormalAppListActivity; EMUI 8: StartupAppControlActivity; Huawei'den ayrılan
     * Honor'ın kendi paketi (MagicOS). EMUI 5 ve öncesinin "Korumalı uygulamalar"ı (ProtectActivity) yok: en düşük sürüm
     * Android 8 (EMUI 8).
     */
    private val appLaunch = listOf(
        PageIntent(BackgroundPage.APP_LAUNCH, packageName = "com.huawei.systemmanager", className = "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
        PageIntent(BackgroundPage.APP_LAUNCH, packageName = "com.huawei.systemmanager", className = "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"),
        PageIntent(BackgroundPage.APP_LAUNCH, packageName = "com.hihonor.systemmanager", className = "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
    )

    /**
     * Satırın ölçtüğü ayarın listesi: seçim yapılınca durum değişir. Liste açılır, izin istemez; Play'in sınırladığı
     * `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` penceresi değildir.
     */
    private val batteryOptimization = PageIntent(BackgroundPage.BATTERY_OPTIMIZATION, action = "android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS")

    /**
     * Huawei ve Honor'da önce pil optimizasyonu listesi: HarmonyOS 4'te (PCE-W29) Uygulama başlatma yalnız sistem
     * uygulamalarına açık (signature|privileged izin) ve satırın ölçtüğü ayarı değiştirmez; kapatılsa da satır "Optimize
     * edilmiş" kalıyordu (23 Aralık 2026). Arka plan kısıtlıyken liste önerilmez: kısıtlama orada kalkmaz.
     * backgroundRestricted: arka plan etkinliği tamamen kısıtlanmış (`isBackgroundRestricted`); kısıtlama pil
     * sayfasındadır, Huawei'de de Uygulama başlatma'da değil.
     */
    fun candidates(manufacturer: String, brand: String, sdk: Int, backgroundRestricted: Boolean, appPackage: String, appLabel: String): List<PageIntent> {
        val names = listOf(manufacturer, brand).map { it.lowercase() }
        val xiaomi = names.any { it == "xiaomi" || it == "redmi" || it == "poco" }
        val huawei = names.any { it == "huawei" || it == "honor" }
        val battery = if (sdk >= 31) appBattery else emptyList()
        val vendor = when {
            // MIUI ve HyperOS'un uygulama başına pil tasarrufu (Security › Battery › App battery saver)
            xiaomi -> listOf(
                PageIntent(
                    BackgroundPage.BATTERY_SAVER,
                    packageName = "com.miui.powerkeeper",
                    className = "com.miui.powerkeeper.ui.HiddenAppsConfigActivity",
                    extras = mapOf("package_name" to appPackage, "package_label" to appLabel),
                ),
            )
            huawei && !backgroundRestricted -> listOf(batteryOptimization) + appLaunch
            else -> emptyList()
        }
        val optimization = if (backgroundRestricted || batteryOptimization in vendor) emptyList() else listOf(batteryOptimization)
        return vendor + battery + optimization + PageIntent(BackgroundPage.APP_DETAILS, action = APP_DETAILS, packageData = true)
    }

    /**
     * Otomatik başlatma satırının sayfası: Xiaomi'de Güvenlik uygulamasının "Arka planda otomatik başlatma" listesi, açılmazsa
     * uygulama bilgisi. HyperOS 3'te (Redmi Pad 2, 25 Aralık 2026) uygulama bilgisinde anahtar yok: satır oraya gönderiyordu,
     * kullanıcı ayarı bulamadı. MIUI'de de aynı liste var.
     */
    fun autostartCandidates(manufacturer: String, brand: String): List<PageIntent> {
        val xiaomi = listOf(manufacturer, brand).map { it.lowercase() }.any { it == "xiaomi" || it == "redmi" || it == "poco" }
        val list = PageIntent(
            BackgroundPage.AUTOSTART_LIST,
            packageName = "com.miui.securitycenter",
            className = "com.miui.permcenter.autostart.AutoStartManagementActivity",
        )
        val details = PageIntent(BackgroundPage.APP_DETAILS, action = APP_DETAILS, packageData = true)
        return if (xiaomi) listOf(list, details) else listOf(details)
    }

    /**
     * Açılabilen adaylar, sırasıyla: çözülmeyen (üretici kaldırmış), dışa kapalı ve tutmadığımız bir izni isteyen sayfa
     * (EMUI'nin bazı sürümlerinde Uygulama başlatma; startActivity SecurityException verir) elenir. Arayüze bildirilen sayfa
     * (`page`) bu listenin ilki, açılan da: metin açılan sayfayı anlatır.
     */
    fun openable(candidates: List<PageIntent>, resolve: (PageIntent) -> ResolvedActivity?): List<PageIntent> =
        candidates.filter { page ->
            val info = resolve(page)
            info != null && info.exported && (info.permission == null || info.permissionHeld)
        }
}
