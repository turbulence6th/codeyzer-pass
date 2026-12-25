package com.codeyzer.pass.plugins

import android.app.ActivityManager
import android.app.AppOpsManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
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
import com.codeyzer.pass.izin.BackgroundPage
import com.codeyzer.pass.izin.BackgroundSettings
import com.codeyzer.pass.izin.PageIntent
import com.codeyzer.pass.izin.ResolvedActivity

/**
 * Ayarlar › İzinler'in Android tarafı (src/services/permissions/permissionServiceFactory.ts; iOS'taki PermissionsPlugin'le
 * aynı sözleşme): uygulama kapalıyken eşitlemeyi (PostaWorker) engelleyen ayarlar. Pil: arka plan etkinliği kısıtlanmışsa
 * iş hiç çalışmaz, pil optimizasyonu açıksa (varsayılan) Android işi saatlerce erteleyebilir. Xiaomi (MIUI, HyperOS):
 * otomatik başlatma kapalıyken sistem arka plan işini hiç başlatmaz, uygulama bilgisi sayfasından açılır. Pil ayarının sayfası
 * üreticiye göre değişir (izin/BackgroundSettings.kt): durumla birlikte hangi sayfanın açılacağı da bildirilir (`page`),
 * arayüz o sayfanın kendi adlarıyla ne seçileceğini yazar.
 */
@CapacitorPlugin(name = "Permissions")
class PermissionsPlugin : Plugin() {
    companion object {
        /** MIUI'nin otomatik başlatma izni: AppOps'ta MIUI'ye özel işlem. */
        private const val MIUI_AUTOSTART = 10008
    }

    @PluginMethod
    fun status(call: PluginCall) = answer(call)

    /** Değiştirmek kullanıcının elinde: ilgili sayfa açılır, uygulamaya dönünce durum yeniden sorulur. */
    @PluginMethod
    fun request(call: PluginCall) {
        when (call.getString("kind")) {
            "backgroundRefresh" -> answer(call, openBackgroundPage())
            "autostart" -> answer(call, openFirst(autostartPages()))
            else -> {
                openAppDetails()
                answer(call)
            }
        }
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        openAppDetails()
        call.resolve()
    }

    /** opened: request'te gerçekten açılan sayfa; durum sorulunca açılacak olan (ilk açılabilen). */
    private fun answer(call: PluginCall, opened: BackgroundPage? = null) {
        val result = JSObject()
        val state = when (call.getString("kind")) {
            "backgroundRefresh" -> background().also {
                result.put("page", (opened ?: backgroundPages().firstOrNull()?.first?.page ?: BackgroundPage.APP_DETAILS).id)
            }
            "autostart" -> (autostart() ?: return call.reject("Otomatik başlatmanın durumu okunamadı.", "bilinmiyor")).also {
                result.put("page", (opened ?: autostartPages().firstOrNull()?.first?.page ?: BackgroundPage.APP_DETAILS).id)
            }
            else -> "unavailable"
        }
        call.resolve(result.put("state", state))
    }

    private fun backgroundRestricted(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
        context.getSystemService(ActivityManager::class.java).isBackgroundRestricted

    private fun background(): String {
        return when {
            backgroundRestricted() -> "denied"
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

    /**
     * Bu cihazda açılabilen adaylar, sırasıyla: sayfa bir uygulamaya çözülmeli, dışa açık olmalı (üretici kaldırmış olabilir)
     * ve tutmadığımız bir izin istememeli (BackgroundSettings.openable).
     */
    private fun backgroundPages(): List<Pair<PageIntent, Intent>> {
        val label = context.applicationInfo.loadLabel(context.packageManager).toString()
        val candidates = BackgroundSettings.candidates(Build.MANUFACTURER, Build.BRAND, Build.VERSION.SDK_INT, backgroundRestricted(), context.packageName, label)
        val intents = candidates.associateWith { intentOf(it) }
        return BackgroundSettings.openable(candidates) { resolved(intents.getValue(it)) }.map { it to intents.getValue(it) }
    }

    private fun autostartPages(): List<Pair<PageIntent, Intent>> {
        val candidates = BackgroundSettings.autostartCandidates(Build.MANUFACTURER, Build.BRAND)
        val intents = candidates.associateWith { intentOf(it) }
        return BackgroundSettings.openable(candidates) { resolved(intents.getValue(it)) }.map { it to intents.getValue(it) }
    }

    private fun intentOf(page: PageIntent): Intent = Intent().apply {
        page.action?.let { action = it }
        if (page.packageName != null && page.className != null) component = ComponentName(page.packageName, page.className)
        if (page.packageData) data = Uri.fromParts("package", context.packageName, null)
        page.extras.forEach { (key, value) -> putExtra(key, value) }
    }

    @Suppress("DEPRECATION")
    private fun resolved(intent: Intent): ResolvedActivity? {
        val info = context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo ?: return null
        val permission = info.permission
        val held = permission != null && context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED
        return ResolvedActivity(info.exported, permission, held)
    }

    /**
     * İlk açılabilen; açılmazsa (üreticinin engeli) sıradaki, en sonunda uygulama bilgisi. Açılan sayfa döner: arayüzün metni
     * onu anlatır.
     */
    private fun openBackgroundPage(): BackgroundPage = openFirst(backgroundPages())

    private fun openFirst(pages: List<Pair<PageIntent, Intent>>): BackgroundPage {
        val opened = pages.firstOrNull { (_, intent) -> runCatching { activity.startActivity(intent) }.isSuccess }
        if (opened != null) return opened.first.page
        openAppDetails()
        return BackgroundPage.APP_DETAILS
    }

    private fun openAppDetails() {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
        runCatching { activity.startActivity(intent) }
    }
}
