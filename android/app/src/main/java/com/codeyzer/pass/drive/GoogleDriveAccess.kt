package com.codeyzer.pass.drive

import android.content.Context
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Tasks
import java.util.concurrent.TimeUnit

/**
 * Google Drive izni (Google Play hizmetleri): eklentiyle (GoogleDrivePlugin) arka plan işinin (PostaWorker) ortak
 * isteği. İzin yalnızca uygulamanın gizli Drive klasörü içindir (drive.appdata); uzun süreli belirteci Play hizmetleri tutar.
 */
object GoogleDriveAccess {
    private const val DRIVE_APPDATA = "https://www.googleapis.com/auth/drive.appdata"
    private const val PREFERENCES = "codeyzer-drive"
    private const val CONNECTED = "bagli"

    /** Kullanıcı Drive'a bağlandı mı: arka plan işi bağlı değilse Play hizmetlerine hiç sormaz. */
    fun isConnected(context: Context): Boolean = preferences(context).getBoolean(CONNECTED, false)

    fun setConnected(context: Context, connected: Boolean) {
        preferences(context).edit().putBoolean(CONNECTED, connected).apply()
    }

    private fun preferences(context: Context) = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

    fun request(): AuthorizationRequest =
        AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(DRIVE_APPDATA))).build()

    /** Sorulmadan, arka plan iş parçacığında: izin verilmişse erişim belirteci, verilmemişse ya da kaldırıldıysa null. */
    fun silentToken(context: Context): String? {
        val result = Tasks.await(Identity.getAuthorizationClient(context).authorize(request()), 30, TimeUnit.SECONDS)
        return if (result.hasResolution()) null else result.accessToken
    }
}
