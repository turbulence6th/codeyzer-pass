package com.codeyzer.pass.cihaz

/**
 * Bu cihazın web görünümü nereden güncellenir (KARMA_MUHUR.md 3.14 › gösterge): "store" Google'ın web görünümü (ya da onun
 * yerine geçen Chrome) ve Play Store var, kullanıcı güncelleyebilir; "system" üreticinin kendi web görünümü (Huawei'nin
 * com.huawei.webview'i), AOSP'ninki ya da Play'siz cihaz: yalnız sistem güncellemesiyle gelir. Ayarlar'daki kuantum notu
 * yapılamayacak bir şey istemesin diye (Huawei PCE-W29'da "Android System WebView'i güncelle (Play Store)" diyordu).
 */
object WebViewUpdate {
    private val GOOGLE = setOf(
        "com.google.android.webview",
        "com.google.android.webview.beta",
        "com.google.android.webview.dev",
        "com.google.android.webview.canary",
        "com.android.chrome",
        "com.chrome.beta",
        "com.chrome.dev",
        "com.chrome.canary",
    )

    fun source(webViewPackage: String?, storeInstalled: Boolean): String =
        if (storeInstalled && webViewPackage in GOOGLE) "store" else "system"
}
