package com.codeyzer.pass.guncelleme

import com.codeyzer.pass.TestData
import com.codeyzer.pass.guncelleme.StoreUpdates.Answer
import com.codeyzer.pass.guncelleme.StoreUpdates.Store
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Yeni sürüm denetiminin kararları (StoreUpdatePlugin): kurulum kaynağı, ortak sürüm dosyasının okunması (sözleşme ve örnekler
 * test-verileri/surumler/surumler.json; iPhone ve arayüz aynı dosyayla sınanır), mağaza sayfaları.
 */
class StoreUpdatesTest {
    private val contract = TestData.json("surumler/surumler.json")

    @Test
    fun `dosyanın adresi ve mağaza satırları sözleşmeyle aynı`() {
        assertEquals(contract.getString("url"), StoreUpdates.VERSIONS_URL)
        val keys = contract.getJSONObject("keys")
        for (store in Store.values()) assertEquals(store.key, true, keys.has(store.key))
    }

    @Test
    fun `kurulum kaynağı mağazayı seçer, elle ya da bilinmeyen kaynaktan kurulan denetlenmez`() {
        assertEquals(Store.GOOGLE_PLAY, StoreUpdates.store("com.android.vending"))
        assertEquals(Store.APP_GALLERY, StoreUpdates.store("com.huawei.appmarket"))
        for (other in listOf(null, "", "com.android.shell", "com.google.android.packageinstaller", "com.xiaomi.mipicks", "COM.ANDROID.VENDING")) {
            assertNull(other, StoreUpdates.store(other))
        }
    }

    @Test
    fun `geçerli dosyalardan yalnız geçerli sürüm satırları okunur`() {
        val valid = contract.getJSONArray("valid")
        for (i in 0 until valid.length()) {
            val case = valid.getJSONObject(i)
            // Android yalnız kendi mağazalarının satırlarını okur (appStore iPhone'un)
            val android = Store.values().map { it.key }.toSet()
            val expected = (TestData.plain(case.getJSONObject("found")) as Map<*, *>).filterKeys { it in android }
            assertEquals(case.getString("file"), expected, StoreUpdates.parse(case.getString("file")))
        }
    }

    @Test
    fun `satır varsa found, dosya ya da satır yoksa none, başka durumda error`() {
        val file = contract.getJSONObject("example").toString()
        assertEquals(Answer("found", "4.0.1"), StoreUpdates.answer(200, file, Store.GOOGLE_PLAY))
        assertEquals(Answer("found", "4.0.0"), StoreUpdates.answer(200, file, Store.APP_GALLERY))
        assertEquals(Answer.NONE, StoreUpdates.answer(200, """{"appStore":"4.0.1"}""", Store.APP_GALLERY))
        assertEquals(Answer.NONE, StoreUpdates.answer(404, null, Store.GOOGLE_PLAY))
        assertEquals(Answer.ERROR, StoreUpdates.answer(500, file, Store.GOOGLE_PLAY))
        assertEquals(Answer.ERROR, StoreUpdates.answer(200, null, Store.GOOGLE_PLAY))
        val invalid = contract.getJSONArray("invalid")
        for (i in 0 until invalid.length()) {
            assertEquals(invalid.getString(i), Answer.ERROR, StoreUpdates.answer(200, invalid.getString(i), Store.GOOGLE_PLAY))
        }
    }

    @Test
    fun `mağaza sayfası önce mağazanın kendi uygulamasında, sonra tarayıcıda`() {
        assertEquals(
            listOf(
                "market://details?id=com.codeyzer.pass" to "com.android.vending",
                "https://play.google.com/store/apps/details?id=com.codeyzer.pass" to null,
            ),
            Store.GOOGLE_PLAY.pages,
        )
        assertEquals(
            listOf(
                "appmarket://details?id=com.codeyzer.pass" to "com.huawei.appmarket",
                "https://appgallery.huawei.com/app/C120092289" to null,
            ),
            Store.APP_GALLERY.pages,
        )
    }
}
