package com.codeyzer.pass.drive

import com.google.android.gms.common.api.CommonStatusCodes

/**
 * Play hizmetlerinin belirteç reddi arayüze hangi kodla gider (src/services/cloudPost/driveTransportFactory.ts ›
 * NativeDriveTransport.token). Geçici hata (ağ yok, zaman aşımı, Play hizmetlerine o an bağlanılamadı) kodsuzdur: bağlantı
 * koptu sayılmaz, sonraki denemede belirteç gelir. Hesap ve ayar sorunu 'drive-hesap'tır: Ayarlar › İzinler "bağlantı
 * koptu" der. Önceden her ret 'drive-hesap' gidiyordu, ağı olmayan telefon bağlantı koptu görünüyordu (inceleme bulgusu E11).
 * İzni kaldırılan hesap reddedilmez, sonuç ekran ister (hasResolution): o da 'drive-hesap'tır (GoogleDrivePlugin.token).
 */
object DriveFailure {
    const val ACCOUNT = "drive-hesap"

    private val TRANSIENT = setOf(
        CommonStatusCodes.NETWORK_ERROR,
        CommonStatusCodes.INTERNAL_ERROR,
        CommonStatusCodes.INTERRUPTED,
        CommonStatusCodes.TIMEOUT,
        CommonStatusCodes.API_NOT_CONNECTED,
        CommonStatusCodes.REMOTE_EXCEPTION,
        CommonStatusCodes.CONNECTION_SUSPENDED_DURING_CALL,
        CommonStatusCodes.RECONNECTION_TIMED_OUT_DURING_UPDATE,
        CommonStatusCodes.RECONNECTION_TIMED_OUT,
    )

    /** statusCode: ApiException'ın kodu, ApiException değilse null (sebebi bilinmiyor: hesap sorunu sayılır). */
    fun tokenCode(statusCode: Int?): String? = if (statusCode in TRANSIENT) null else ACCOUNT
}
