package com.codeyzer.pass.drive

import com.google.android.gms.common.api.CommonStatusCodes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Play hizmetlerinin belirteç reddi arayüze hangi kodla gider (inceleme bulgusu E11): geçici hata kodsuz (bağlantı koptu
 * sayılmaz), hesap sorunu 'drive-hesap' (Ayarlar › İzinler "bağlantı koptu" der).
 */
class DriveFailureTest {
    @Test
    fun `ağ yokken ve zaman aşımında kod yok`() {
        assertNull(DriveFailure.tokenCode(CommonStatusCodes.NETWORK_ERROR))
        assertNull(DriveFailure.tokenCode(CommonStatusCodes.TIMEOUT))
        assertNull(DriveFailure.tokenCode(CommonStatusCodes.INTERRUPTED))
        assertNull(DriveFailure.tokenCode(CommonStatusCodes.INTERNAL_ERROR))
        // Play hizmetlerine o an bağlanılamadı
        assertNull(DriveFailure.tokenCode(CommonStatusCodes.API_NOT_CONNECTED))
        assertNull(DriveFailure.tokenCode(CommonStatusCodes.RECONNECTION_TIMED_OUT))
    }

    @Test
    fun `hesap ve ayar sorunu bağlantı koptu sayılır`() {
        assertEquals("drive-hesap", DriveFailure.tokenCode(CommonStatusCodes.SIGN_IN_REQUIRED))
        assertEquals("drive-hesap", DriveFailure.tokenCode(CommonStatusCodes.INVALID_ACCOUNT))
        assertEquals("drive-hesap", DriveFailure.tokenCode(CommonStatusCodes.DEVELOPER_ERROR))
        // ApiException olmayan hata: sebebi bilinmiyor, önceki gibi
        assertEquals("drive-hesap", DriveFailure.tokenCode(null))
    }
}
