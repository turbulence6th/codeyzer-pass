package com.codeyzer.pass.plugins

import android.app.ActivityManager
import android.app.AppOpsManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Ayarlar › İzinler'in Android tarafı (src/services/permissions/permissionServiceFactory.ts; iOS'taki PermissionsPlugin'le
 * aynı sözleşme): uygulama kapalıyken eşitlemeyi (PostaWorker) engelleyen ayarlar. Pil: arka plan etkinliği kısıtlanmışsa
 * iş hiç çalışmaz, pil optimizasyonu açıksa (varsayılan) Android işi saatlerce erteleyebilir. Xiaomi (MIUI, HyperOS):
 * otomatik başlatma kapalıyken sistem arka plan işini hiç başlatmaz. İkisi de uygulama bilgisi sayfasından değişir.
 */
@CapacitorPlugin(name = "Permissions")
class PermissionsPlugin : Plugin() {
    companion object {
        /** MIUI'nin otomatik başlatma izni: AppOps'ta MIUI'ye özel işlem. */
        private const val MIUI_AUTOSTART = 10008
    }

    @PluginMethod
    fun status(call: PluginCall) = answer(call)

    /** Değiştirmek kullanıcının elinde: uygulama bilgisi açılır, uygulamaya dönünce durum yeniden sorulur. */
    @PluginMethod
    fun request(call: PluginCall) {
        openAppDetails()
        answer(call)
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        openAppDetails()
        call.resolve()
    }

    private fun answer(call: PluginCall) {
        val state = when (call.getString("kind")) {
            "backgroundRefresh" -> background()
            "autostart" -> autostart() ?: return call.reject("Otomatik başlatmanın durumu okunamadı.", "bilinmiyor")
            else -> "unavailable"
        }
        call.resolve(JSObject().put("state", state))
    }

    private fun background(): String {
        val restricted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
            context.getSystemService(ActivityManager::class.java).isBackgroundRestricted
        return when {
            restricted -> "denied"
            !context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName) -> "restricted"
            else -> "granted"
        }
    }

    /** Sadece Xiaomi'de; durum AppOps'un gizli çağrısıyla okunur, okunamazsa null (satır yine görünür). */
    private fun autostart(): String? {
        if (!Build.MANUFACTURER.equals("Xiaomi", ignoreCase = true)) return "unavailable"
        return runCatching {
            val check = AppOpsManager::class.java.getMethod(
                "checkOpNoThrow", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, String::class.java
            )
            val mode = check.invoke(context.getSystemService(AppOpsManager::class.java), MIUI_AUTOSTART, Process.myUid(), context.packageName)
            if (mode == AppOpsManager.MODE_ALLOWED) "granted" else "denied"
        }.getOrNull()
    }

    private fun openAppDetails() {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
        runCatching { activity.startActivity(intent) }
    }
}
