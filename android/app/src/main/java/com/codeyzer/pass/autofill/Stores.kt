package com.codeyzer.pass.autofill

/**
 * Uygulamayı yükleyen mağazanın adı (otomatik doldurmanın doğrulanmamış uygulama onayı; inceleme bulgusu H4). Sistem
 * mağazanın adını verir; mağaza görünmüyorsa bilinenlerin adı, değilse paket adı yazılır. Adlar markadır, çevrilmez.
 */
object Stores {
    private val NAMES = mapOf(
        "com.android.vending" to "Google Play",
        "com.huawei.appmarket" to "AppGallery",
        "com.sec.android.app.samsungapps" to "Galaxy Store",
        "com.xiaomi.market" to "GetApps",
        "com.xiaomi.mipicks" to "GetApps",
        "com.amazon.venezia" to "Amazon Appstore",
    )

    fun name(installer: String): String? = NAMES[installer]
}
