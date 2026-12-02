package com.codeyzer.pass.drive

import com.google.android.gms.common.ConnectionResult

/**
 * Google Drive bu cihazda kullanılabilir mi (GoogleDrivePlugin.available; arayüzde DriveTransport.isAvailable). Google'ın
 * girişi Google Play hizmetlerini ister: hizmetleri olmayan cihazda (Huawei'nin AppGallery cihazları) Ayarlar › Eşitleme'de
 * Drive satırı hiç görünmez, dokununca hata vermez. Güncellenmesi gereken ya da güncellenmekte olan hizmet kullanılabilir
 * sayılır: giriş güncellemeyi kendisi ister. Kapatılmış ya da sahte hizmet kullanılamaz.
 */
object PlayServices {
    private val USABLE = setOf(
        ConnectionResult.SUCCESS,
        ConnectionResult.SERVICE_VERSION_UPDATE_REQUIRED,
        ConnectionResult.SERVICE_UPDATING,
    )

    /** status: GoogleApiAvailability.isGooglePlayServicesAvailable'ın sonucu. */
    fun usable(status: Int): Boolean = status in USABLE
}
