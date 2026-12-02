package com.codeyzer.pass.plugins

import com.codeyzer.pass.ScreenGuard
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * ScreenCaptureService (src/services/screenCapture/): uygulamanın ekranı ekran görüntüsüne ve kaydına açık mı (inceleme
 * bulgusu H21). Uygulama korumalı açılır (MainActivity › ScreenGuard.start); arayüz ayarı açılışta ve değişince bildirir.
 * Pencerenin bayrağı ana iş parçacığında değişir.
 */
@CapacitorPlugin(name = "ScreenCapture")
class ScreenCapturePlugin : Plugin() {
    @PluginMethod
    fun setAllowed(call: PluginCall) {
        val allowed = call.getBoolean("allowed") ?: return call.reject("İzin belirtilmedi.")
        val activity = activity ?: return call.reject("Ekran yok.")
        activity.runOnUiThread {
            ScreenGuard.allow(activity, allowed)
            call.resolve()
        }
    }
}
