package com.codeyzer.pass.plugins

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import com.codeyzer.pass.guncelleme.StoreUpdates
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Yeni sürüm denetimi, Android (arayüzde StoreUpdate; DUYURU_BILDIRIMLERI.md 17): mağazada yayındaki sürüm GitHub'daki ortak
 * sürüm dosyasından okunur, hangi satırın okunacağını kurulum kaynağı belirler (kararlar guncelleme/StoreUpdates'te).
 * "Güncelle" o mağazanın uygulama sayfasını açar. Elle ya da bilinmeyen kaynaktan kurulan uygulama denetlenmez ve hiçbir yere
 * bağlanmaz. İstekte hesap, çerez ve cihaza özgü kimlik yok, önbellek kullanılmaz; arka plan işi yok, yalnız arayüz sorunca
 * çalışır. Üçüncü taraf kütüphane yok.
 */
@CapacitorPlugin(name = "StoreUpdate")
class StoreUpdatePlugin : Plugin() {
    companion object {
        private const val TAG = "CodeyzerGuncelleme"
        private const val TIMEOUT_MS = 15_000
    }

    /** Ağ işi tek iş parçacığında sırayla. */
    private val worker = Executors.newSingleThreadExecutor()

    @PluginMethod
    fun isSupported(call: PluginCall) = call.resolve(JSObject().put("supported", store() != null))

    /** found (mağazada yayındaki sürüm) | none | unsupported | error. */
    @PluginMethod
    fun check(call: PluginCall) {
        val store = store() ?: return resolve(call, StoreUpdates.Answer.UNSUPPORTED)
        worker.execute {
            val answer = runCatching { fetch() }
                .map { (status, body) -> StoreUpdates.answer(status, body, store) }
                .getOrElse { error ->
                    Log.w(TAG, "sürüm dosyası okunamadı", error)
                    StoreUpdates.Answer.ERROR
                }
            resolve(call, answer)
        }
    }

    /** Mağazanın uygulama sayfası: mağazanın kendi uygulaması, açılamazsa tarayıcı. Kurulum kaynağı bilinmiyorsa Google Play. */
    @PluginMethod
    fun open(call: PluginCall) {
        val pages = (store() ?: StoreUpdates.Store.GOOGLE_PLAY).pages
        val host = activity
        for ((address, opener) in pages) {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(address)).apply {
                opener?.let { setPackage(it) }
                if (host == null) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (runCatching { (host ?: context).startActivity(intent) }.isSuccess) return call.resolve()
        }
        call.reject("Mağaza açılamadı.", "magaza-yok")
    }

    /** Kurulum kaynağı yalnız yerel sorgu: Android 11 ve sonrasında getInstallSourceInfo, öncesinde getInstallerPackageName. */
    private fun store(): StoreUpdates.Store? = StoreUpdates.store(
        runCatching {
            val packages = context.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) packages.getInstallSourceInfo(context.packageName).installingPackageName
            else @Suppress("DEPRECATION") packages.getInstallerPackageName(context.packageName)
        }.getOrNull(),
    )

    /** Ortak sürüm dosyası: durum kodu ve gövde (en çok MAX_BYTES). GitHub'ın indirme yönlendirmesi izlenir (https → https). */
    private fun fetch(): Pair<Int, String?> {
        val connection = URL(StoreUpdates.VERSIONS_URL).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.useCaches = false
            connection.instanceFollowRedirects = true
            connection.setRequestProperty("User-Agent", "codeyzer-pass")
            connection.setRequestProperty("Accept", "application/json, application/octet-stream")
            val status = connection.responseCode
            if (status != HttpURLConnection.HTTP_OK) return status to null
            val bytes = connection.inputStream.use(::readLimited) ?: return status to null
            return status to bytes.toString(Charsets.UTF_8)
        } finally {
            connection.disconnect()
        }
    }

    /** En çok MAX_BYTES; fazlası varsa null (readNBytes Android 13'ten önce yok). */
    private fun readLimited(input: java.io.InputStream): ByteArray? {
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(8 * 1024)
        while (true) {
            val read = input.read(buffer)
            if (read < 0) return out.toByteArray()
            if (out.size() + read > StoreUpdates.MAX_BYTES) return null
            out.write(buffer, 0, read)
        }
    }

    private fun resolve(call: PluginCall, answer: StoreUpdates.Answer) =
        call.resolve(JSObject().put("state", answer.state).apply { answer.version?.let { put("version", it) } })
}
