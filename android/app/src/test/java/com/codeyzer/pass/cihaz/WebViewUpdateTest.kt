package com.codeyzer.pass.cihaz

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Bu cihazın web görünümü nereden güncellenir (KARMA_MUHUR.md 3.14 › gösterge): Google'ın web görünümü Play Store'dan,
 * üreticinin kendi web görünümü (Huawei'nin com.huawei.webview'i) ya da Play'siz cihaz yalnız sistem güncellemesiyle.
 */
class WebViewUpdateTest {
    @Test
    fun `Google'ın web görünümü ve Chrome, Play Store varsa mağazadan`() {
        for (pkg in listOf("com.google.android.webview", "com.android.chrome", "com.chrome.beta", "com.google.android.webview.beta")) {
            assertEquals(pkg, "store", WebViewUpdate.source(pkg, storeInstalled = true))
        }
    }

    @Test
    fun `üreticinin web görünümü, Play'siz cihaz ya da bilinmeyen paket sistem güncellemesiyle`() {
        // Huawei PCE-W29, HarmonyOS 4: com.huawei.webview 114, Play Store yok (23 Aralık 2026)
        assertEquals("system", WebViewUpdate.source("com.huawei.webview", storeInstalled = false))
        assertEquals("system", WebViewUpdate.source("com.huawei.webview", storeInstalled = true))
        assertEquals("system", WebViewUpdate.source("com.google.android.webview", storeInstalled = false))
        assertEquals("system", WebViewUpdate.source("com.android.webview", storeInstalled = true))
        assertEquals("system", WebViewUpdate.source(null, storeInstalled = true))
    }
}
