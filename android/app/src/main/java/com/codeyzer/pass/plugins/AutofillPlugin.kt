package com.codeyzer.pass.plugins

import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.view.autofill.AutofillManager
import androidx.activity.result.ActivityResult
import com.codeyzer.pass.autofill.BrowserApprovals
import com.codeyzer.pass.autofill.PendingLogins
import com.codeyzer.pass.autofill.Suggestions
import com.codeyzer.pass.vault.VaultFiles
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * AutofillService (Android): iOS'taki AutofillPlugin'in sözleşmesi (src/services/autofill/autofillServiceFactory.ts).
 * Parolaları otomatik doldurma servisi verir (autofill/CodeyzerAutofillService), kasayı istek anında doğrulamayla açar.
 * Burada öneri kimlikleri (alanın altında kilit açılmadan görünen hesaplar, autofill/Suggestions), sistemde seçili hizmetin
 * Codeyzer Pass olup olmadığı ve seçtirmek, Chrome gibi kendi ayarı olan tarayıcıların doldurmayı sisteme bırakıp
 * bırakmadığı ve kullanıcının güvendiği ikinci kat tarayıcılar (Ayarlar › İzinler).
 */
@CapacitorPlugin(name = "Autofill")
class AutofillPlugin : Plugin() {
    /** Servis kaydedilecek bir parola bekletince web tarafına haber (VaultApp kasa açıksa hemen yazar). */
    private val pending: () -> Unit = { notifyListeners("loginsPending", JSObject()) }

    override fun load() {
        PendingLogins.onAdded = pending
    }

    override fun handleOnDestroy() {
        if (PendingLogins.onAdded === pending) PendingLogins.onAdded = null
        super.handleOnDestroy()
    }

    // Uygulama bağlamından: etkinlik otomatik doldurmayı kendi ekranlarına "yok" der (OwnScreens)
    private fun enabled(): Boolean =
        context.applicationContext.getSystemService(AutofillManager::class.java)?.hasEnabledAutofillServices() == true

    private fun chooser(): Intent = Intent(Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE).setData(Uri.parse("package:${context.packageName}"))

    @PluginMethod
    fun status(call: PluginCall) {
        call.resolve(JSObject().put("enabled", enabled()))
    }

    /**
     * Alanın altında kilit açılmadan önerilecek hesaplar (autofill/Suggestions): iPhone'daki öneri kimlikleri gibi.
     * Otomatik doldurma kapalıyken tutulmaz (iPhone'da da sistem kabul etmez); açılınca uygulama yeniden yazar.
     */
    @PluginMethod
    fun updateIdentities(call: PluginCall) {
        if (!enabled()) {
            Suggestions.clear(context)
            return call.resolve(JSObject().put("stored", false))
        }
        val identities = call.getArray("identities") ?: JSArray()
        runCatching { Suggestions.write(context, Suggestions.fromIdentities(identities.toString())) }
            .onFailure { return call.reject("Öneriler yazılamadı.") }
        call.resolve(JSObject().put("stored", true))
    }

    /** Sistem "Codeyzer Pass'i otomatik doldurma hizmeti yap" diye sorar; seçiliyse soru gelmez. */
    @PluginMethod
    fun requestEnable(call: PluginCall) {
        if (enabled()) return call.resolve(JSObject().put("enabled", true))
        startActivityForResult(call, chooser(), "afterRequest")
    }

    @ActivityCallback
    private fun afterRequest(call: PluginCall, result: ActivityResult) {
        call.resolve(JSObject().put("enabled", enabled()))
    }

    /** Seçili hizmeti değiştirmek için: Android 14'te parola ve hesap sağlayıcıları sayfası, öncesinde seçim penceresi. */
    @PluginMethod
    fun openSettings(call: PluginCall) {
        val intent = if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_CREDENTIAL_PROVIDER) else chooser()
        runCatching { activity.startActivity(intent) }.onFailure { activity.startActivity(Intent(Settings.ACTION_SETTINGS)) }
        call.resolve()
    }

    /**
     * Kendi otomatik doldurma ayarı olan tarayıcılar (Chrome 135 ve sonrası, aynı ayarı taşıyan Chromium tabanlılar):
     * Otomatik doldurma hizmetleri'nde "Başka bir hizmet kullanarak otomatik doldur" seçilmezse kendi parola yöneticisini
     * kullanır, sistemin hizmetine sormaz. Ayar sayfasını açan ekranı olanlar listelenir; durum tarayıcının içerik
     * sağlayıcısından okunur (sağlayıcısı kapalıysa bilinmiyor: Brave).
     */
    @PluginMethod
    fun browsers(call: PluginCall) {
        val manager = context.packageManager
        val list = JSArray()
        manager.queryIntentActivities(browserSettings(null), 0).map { it.activityInfo.packageName }.distinct().forEach { id ->
            val name = runCatching { manager.getApplicationLabel(manager.getApplicationInfo(id, 0)).toString() }.getOrDefault(id)
            val browser = JSObject().put("id", id).put("name", name)
            thirdPartyMode(id)?.let { browser.put("enabled", it) }
            list.put(browser)
        }
        call.resolve(JSObject().put("browsers", list))
    }

    @PluginMethod
    fun openBrowserSettings(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("Tarayıcı belirtilmedi.")
        runCatching { activity.startActivity(browserSettings(id)) }.onFailure { return call.reject("Tarayıcının ayarı açılamadı.") }
        call.resolve()
    }

    /**
     * Kullanıcının güvendiği ikinci kat tarayıcılar (autofill/TrustedBrowsers, BrowserApprovals; inceleme bulgusu H22):
     * Ayarlar › İzinler'de görülür ve geri alınır. Adı yüklü uygulamadan; kaldırılmışsa paket adı (izin aynı imzayla yeniden
     * kurulunca geçerli olur).
     */
    @PluginMethod
    fun approvedBrowsers(call: PluginCall) {
        val manager = context.packageManager
        val list = JSArray()
        val approvals = runCatching { BrowserApprovals.read(VaultFiles.of(context)) }.getOrElse { return call.reject("Güvenilen tarayıcılar okunamadı.") }
        approvals.packages.forEach { id ->
            val name = runCatching { manager.getApplicationLabel(manager.getApplicationInfo(id, 0)).toString() }.getOrDefault(id)
            list.put(JSObject().put("id", id).put("name", name))
        }
        call.resolve(JSObject().put("browsers", list))
    }

    /** Tarayıcıya güven geri alınır (her imza özetiyle); bir dahaki karşılaşmada bilgi yeniden gösterilir. */
    @PluginMethod
    fun revokeBrowser(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("Tarayıcı belirtilmedi.")
        runCatching { BrowserApprovals.change(VaultFiles.of(context)) { it.revoke(id) } }.onFailure { return call.reject("Tarayıcının izni geri alınamadı.") }
        call.resolve()
    }

    /** Tarayıcının otomatik doldurma ayarını açan ekran (Chrome'da AutofillOptionsLauncher: Otomatik doldurma hizmetleri). */
    private fun browserSettings(packageName: String?): Intent = Intent(Intent.ACTION_APPLICATION_PREFERENCES)
        .addCategory(Intent.CATEGORY_DEFAULT)
        .addCategory(Intent.CATEGORY_APP_BROWSER)
        .addCategory(Intent.CATEGORY_PREFERENCE)
        .apply { if (packageName != null) setPackage(packageName) }

    /** true: doldurmayı sistemin hizmetine bırakıyor; false: kendi parola yöneticisi; sağlayıcı yoksa ya da okunamazsa null. */
    private fun thirdPartyMode(packageName: String): Boolean? {
        val authority = "$packageName.AutofillThirdPartyModeContentProvider"
        if (context.packageManager.resolveContentProvider(authority, 0) == null) return null
        val uri = Uri.Builder().scheme(ContentResolver.SCHEME_CONTENT).authority(authority).path("autofill_third_party_mode").build()
        return runCatching {
            context.contentResolver.query(uri, arrayOf("autofill_third_party_state"), null, null, null)?.use { cursor ->
                val column = cursor.getColumnIndex("autofill_third_party_state")
                if (column >= 0 && cursor.moveToFirst()) cursor.getInt(column) != 0 else null
            }
        }.getOrNull()
    }
}
