package com.codeyzer.pass.plugins

import android.app.Activity
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.codeyzer.pass.drive.DriveFailure
import com.codeyzer.pass.drive.GoogleDriveAccess
import com.codeyzer.pass.drive.PlayServices
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.auth.GoogleAuthUtil
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import java.util.concurrent.Executors

/**
 * Google Drive posta kutusunun Android tarafı (src/services/cloudPost/driveTransportFactory.ts): izin Google Play
 * hizmetlerinden (AuthorizationClient), sadece uygulamanın gizli Drive klasörü için (drive.appdata). Uygulama paketi ve
 * imzası Google Cloud'daki Android istemcisiyle eşleşir; kodda istemci kimliği yok. Uzun süreli belirteci Play hizmetleri
 * tutar: izin bir kez verildikten sonra erişim belirteci sorulmadan gelir (kasa kilitliyken de). Google Play hizmetleri
 * olmayan cihazda (Huawei) bağlanılamaz. Bağlıyken uygulama kapalıyken de Drive kutusuna bakılır (PostaWorker).
 */
@CapacitorPlugin(name = "GoogleDrive")
class GoogleDrivePlugin : Plugin() {
    private lateinit var consent: ActivityResultLauncher<IntentSenderRequest>
    private var pending: PluginCall? = null
    /** Play hizmetlerinin belirteç önbelleğini silmek ana iş parçacığında yapılamaz. */
    private val io = Executors.newSingleThreadExecutor()

    override fun load() {
        // Google'ın izin ekranı bir IntentSender'dır: başlatıcı etkinlik oluşturulurken kaydedilir
        consent = activity.registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult(), ::afterConsent)
    }

    /** Google Play hizmetleri olmayan cihazda (Huawei) Drive kullanılamaz: uygulama ayarı hiç göstermez (PlayServices). */
    @PluginMethod
    fun available(call: PluginCall) {
        val status = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
        call.resolve(JSObject().put("available", PlayServices.usable(status)))
    }

    /** Kullanıcı açınca: Google'ın hesap seçme ve izin ekranı (izin daha önce verildiyse ekran çıkmaz). */
    @PluginMethod
    fun connect(call: PluginCall) {
        Identity.getAuthorizationClient(activity).authorize(GoogleDriveAccess.request())
            .addOnSuccessListener { result ->
                val intent = result.pendingIntent
                if (result.hasResolution() && intent != null) {
                    pending?.reject("Google girişi yeniden başlatıldı.", "iptal")
                    pending = call
                    consent.launch(IntentSenderRequest.Builder(intent.intentSender).build())
                } else {
                    connected(call, result.accessToken)
                }
            }
            .addOnFailureListener { error -> call.reject(failureMessage(error), "drive-hesap") }
    }

    private fun afterConsent(result: ActivityResult) {
        val call = pending ?: return
        pending = null
        if (result.resultCode != Activity.RESULT_OK) return call.reject("Google Drive izni verilmedi.", "iptal")
        try {
            connected(call, Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(result.data).accessToken)
        } catch (error: ApiException) {
            call.reject(failureMessage(error), "drive-hesap")
        }
    }

    /**
     * Sorulmadan: izin verilmişse erişim belirteci, verilmemişse ya da kaldırıldıysa 'drive-hesap'. Geçici hata (ağ yok)
     * kodsuz reddedilir (DriveFailure). stale: reddedilen belirteç. Bağlı işaretine dokunmaz: izin Google'da kaldığı için
     * bağlantı kesildikten sonra da belirteç gelir; bağlantıyı kesmeden önce başlamış bir turun belirteci işareti yeniden
     * koysaydı arka plan işi (PostaWorker) Drive'a bakmaya devam ederdi (POSTA_VE_BULUT.md 3.12). İşareti yalnız connect koyar.
     */
    @PluginMethod
    fun token(call: PluginCall) {
        val stale = call.getString("stale")
        io.execute {
            if (!stale.isNullOrEmpty()) runCatching { GoogleAuthUtil.clearToken(context, stale) }
            Identity.getAuthorizationClient(context).authorize(GoogleDriveAccess.request())
                .addOnSuccessListener { result ->
                    if (result.hasResolution()) call.reject("Google Drive bağlı değil.", DriveFailure.ACCOUNT)
                    else resolveToken(call, result.accessToken)
                }
                .addOnFailureListener { error ->
                    val code = DriveFailure.tokenCode((error as? ApiException)?.statusCode)
                    if (code == null) call.reject(failureMessage(error)) else call.reject(failureMessage(error), code)
                }
        }
    }

    /**
     * Yalnız bu cihazın bağlantısı kesilir: Play hizmetlerinin önbelleğindeki belirteç silinir. İzin Google'da geri alınmaz;
     * Google izni hesap ve uygulama başına verir, geri almak aynı hesaba bağlı bütün cihazları keserdi (POSTA_VE_BULUT.md 3.12).
     */
    @PluginMethod
    fun disconnect(call: PluginCall) {
        val token = call.getString("token")
        GoogleDriveAccess.setConnected(context, false)
        io.execute {
            if (!token.isNullOrEmpty()) runCatching { GoogleAuthUtil.clearToken(context, token) }
            call.resolve()
        }
    }

    /** Kullanıcı bağlandı: uygulama kapalıyken de Drive kutusuna bakılsın. */
    private fun connected(call: PluginCall, token: String?) {
        if (!token.isNullOrEmpty()) GoogleDriveAccess.setConnected(context, true)
        resolveToken(call, token)
    }

    private fun resolveToken(call: PluginCall, token: String?) {
        if (token.isNullOrEmpty()) call.reject("Google erişim belirteci vermedi.", "drive-hesap")
        else call.resolve(JSObject().put("token", token))
    }

    /** Uygulamanın paketi ve imzası Google Cloud'daki Android istemcisinde yoksa Google DEVELOPER_ERROR döner. */
    private fun failureMessage(error: Exception): String = when ((error as? ApiException)?.statusCode) {
        CommonStatusCodes.DEVELOPER_ERROR -> "Google girişi bu sürüm için ayarlanmamış (Google Cloud'daki Android istemcisi)."
        CommonStatusCodes.NETWORK_ERROR -> "Google'a ulaşılamadı; internet bağlantını kontrol et."
        else -> error.message ?: "Google'a bağlanılamadı."
    }
}
