package com.codeyzer.pass.plugins

import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.webkit.WebView
import com.codeyzer.pass.cihaz.WebViewUpdate
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * DeviceInfoService (Android): cihazın kullanıcıya görünen adı (Ayarlar › Telefon hakkında › Cihaz adı, ör. "Redmi Pad 2");
 * yoksa üreticinin model adı. Tarayıcı kimliği sadece model kodunu verir (25040RP0AG). webView: web görünümünün nereden
 * güncellendiği (WebViewUpdate; Ayarlar'daki kuantum notu).
 */
@CapacitorPlugin(name = "DeviceName")
class DeviceNamePlugin : Plugin() {
    @PluginMethod
    fun get(call: PluginCall) {
        val name = Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME)?.trim().orEmpty()
        call.resolve(JSObject().put("name", name.ifEmpty { "${Build.MANUFACTURER} ${Build.MODEL}".trim() }))
    }

    @PluginMethod
    fun webView(call: PluginCall) {
        val webView = WebView.getCurrentWebViewPackage()?.packageName
        val store = runCatching { context.packageManager.getPackageInfo("com.android.vending", 0) }.isSuccess
        call.resolve(JSObject().put("update", WebViewUpdate.source(webView, store)))
    }
}
