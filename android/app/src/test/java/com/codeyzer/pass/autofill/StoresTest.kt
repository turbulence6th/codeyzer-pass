package com.codeyzer.pass.autofill

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class StoresTest {
    @Test
    fun `bilinen mağazanın adı, bilinmeyen için null`() {
        assertEquals("Google Play", Stores.name("com.android.vending"))
        assertEquals("AppGallery", Stores.name("com.huawei.appmarket"))
        assertNull(Stores.name("com.android.shell"))
    }
}
