package com.codeyzer.pass.plugins

import android.os.Build
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * DeviceInfoService (Android): cihazın kullanıcıya görünen adı (Ayarlar › Telefon hakkında › Cihaz adı, ör. "Redmi Pad 2");
 * yoksa üreticinin model adı. Tarayıcı kimliği sadece model kodunu verir (25040RP0AG).
 */
@CapacitorPlugin(name = "DeviceName")
class DeviceNamePlugin : Plugin() {
    @PluginMethod
    fun get(call: PluginCall) {
        val name = Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME)?.trim().orEmpty()
        call.resolve(JSObject().put("name", name.ifEmpty { "${Build.MANUFACTURER} ${Build.MODEL}".trim() }))
    }

}
