package com.codeyzer.pass.drive

import com.google.android.gms.common.ConnectionResult
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Google Play hizmetleri olmayan cihazda (Huawei) Drive ayarı görünmez; güncelleme bekleyen hizmet kullanılabilir sayılır. */
class PlayServicesTest {
    @Test
    fun `hizmet varsa ya da güncellenecekse kullanılabilir`() {
        assertTrue(PlayServices.usable(ConnectionResult.SUCCESS))
        assertTrue(PlayServices.usable(ConnectionResult.SERVICE_VERSION_UPDATE_REQUIRED))
        assertTrue(PlayServices.usable(ConnectionResult.SERVICE_UPDATING))
    }

    @Test
    fun `hizmet yoksa, kapalıysa ya da sahteyse kullanılamaz`() {
        assertFalse(PlayServices.usable(ConnectionResult.SERVICE_MISSING))
        assertFalse(PlayServices.usable(ConnectionResult.SERVICE_DISABLED))
        assertFalse(PlayServices.usable(ConnectionResult.SERVICE_INVALID))
    }
}
