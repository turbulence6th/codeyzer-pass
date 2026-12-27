package com.codeyzer.pass.plugins

import android.content.ActivityNotFoundException
import android.content.Intent
import android.util.Log
import androidx.activity.result.ActivityResult
import androidx.lifecycle.Lifecycle
import com.codeyzer.pass.degerlendirme.StoreReviews
import com.codeyzer.pass.guncelleme.InstallSource
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.play.core.review.ReviewManagerFactory

/**
 * Mağaza değerlendirmesi, Android (arayüzde StoreReview; ANDROID_UYGULAMASI.md 14.6): mağazanın kendi penceresini ister. Ne
 * zaman isteneceği arayüzde (src/app/reviewPrompt.ts), hangi pencerenin açılacağı kurulum kaynağında (degerlendirme/StoreReviews):
 * Google Play'den kurulan Play'in In-App Review penceresini, AppGallery'den kurulan AppGallery'nin uygulama içi yorum
 * penceresini açar; elle kurulan uygulamada ve uygulama önde değilken hiçbir şey açılmaz (requested: false, arayüz sorulmuş
 * saymaz). Çağrı pencere kapanınca biter: arayüz o sürede çıkışı kilit saymaz (leaveLock.ts › guardLeaving). Pencereyi gösterip
 * göstermemeye mağaza karar verir (kota) ve söylemez; hata kullanıcıya gösterilmez. Uygulama ağa bağlanmaz: Play'in
 * kütüphanesi Play Store uygulamasıyla konuşur, AppGallery'ninki bir sistem çağrısıdır (HMS SDK'sı yok).
 */
@CapacitorPlugin(name = "StoreReview")
class StoreReviewPlugin : Plugin() {
    companion object {
        private const val TAG = "CodeyzerDegerlendirme"
    }

    @PluginMethod
    fun request(call: PluginCall) {
        val foreground = activity?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) == true
        when (StoreReviews.flow(InstallSource.store(context), foreground)) {
            StoreReviews.Flow.PLAY_IN_APP_REVIEW -> play(call)
            StoreReviews.Flow.APP_GALLERY_COMMENT -> appGallery(call)
            null -> resolve(call, false)
        }
    }

    /** Google Play: önce pencerenin bilgisi istenir, sonra pencere; Play Store yoksa ya da istek düşerse requested: false. */
    private fun play(call: PluginCall) {
        val host = activity ?: return resolve(call, false)
        val manager = runCatching { ReviewManagerFactory.create(context) }.getOrElse { error ->
            Log.i(TAG, "Play'in değerlendirme penceresi kurulamadı", error)
            return resolve(call, false)
        }
        manager.requestReviewFlow().addOnCompleteListener { info ->
            if (!info.isSuccessful) {
                Log.i(TAG, "Play'in değerlendirme penceresi alınamadı", info.exception)
                return@addOnCompleteListener resolve(call, false)
            }
            // Pencerenin gösterilip gösterilmediğini Play söylemez (kota): istek gitti. Çağrı pencere kapanınca biter (Play'in
            // görevi gösterilmeyen pencerede hemen biter)
            runCatching { manager.launchReviewFlow(host, info.result) }
                .onSuccess { flow -> flow.addOnCompleteListener { resolve(call, true) } }
                .onFailure { error ->
                    Log.i(TAG, "Play'in değerlendirme penceresi açılamadı", error)
                    resolve(call, false)
                }
        }
    }

    /**
     * AppGallery: sonuç bekleyen çağrıyla (AppGallery puanlanacak uygulamayı çağırandan anlar); açılamazsa requested: false.
     * Capacitor çağrıyı başlatırken saklar: açılamayınca bırakılır, askıda kalmaz.
     */
    private fun appGallery(call: PluginCall) {
        val intent = Intent(StoreReviews.APP_GALLERY_COMMENT_ACTION).setPackage(StoreReviews.APP_GALLERY_PACKAGE)
        try {
            startActivityForResult(call, intent, "afterComment")
        } catch (error: ActivityNotFoundException) {
            Log.i(TAG, "AppGallery'nin yorum penceresi yok", error)
            bridge.releaseCall(call)
            resolve(call, false)
        } catch (error: SecurityException) {
            Log.i(TAG, "AppGallery'nin yorum penceresi açılamadı", error)
            bridge.releaseCall(call)
            resolve(call, false)
        }
    }

    /**
     * Pencere kapandı. Dönüş kodu (puanladı, yorumladı, vazgeçti) okunmaz, günlüğe de yazılmaz (StoreReviews.flow); mağaza
     * sayfası kendiliğinden açılmaz (kullanıcı düğmeye basmadı). Uygulama arada kapatılıp yeniden açıldıysa çağrı yoktur.
     */
    @ActivityCallback
    private fun afterComment(call: PluginCall?, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        Log.i(TAG, "AppGallery yorum penceresi kapandı")
        if (call == null) return
        bridge.releaseCall(call)
        resolve(call, true)
    }

    private fun resolve(call: PluginCall, requested: Boolean) = call.resolve(JSObject().put("requested", requested))
}
