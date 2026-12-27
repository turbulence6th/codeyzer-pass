package com.codeyzer.pass.degerlendirme

import com.codeyzer.pass.degerlendirme.StoreReviews.Flow
import com.codeyzer.pass.guncelleme.StoreUpdates.Store
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Mağaza değerlendirmesinin kararları (StoreReviewPlugin; ANDROID_UYGULAMASI.md 14.6): hangi pencerenin açılacağını kurulum
 * kaynağı seçer (cihazın adı değil), elle kurulan uygulamada hiçbiri; uygulama önde değilken hiçbiri. AppGallery'nin dönüş
 * kodu (puanladı, yorumladı, vazgeçti) okunmaz, günlüğe de yazılmaz.
 */
class StoreReviewsTest {
    @Test
    fun `Google Play'den kurulan Play'in penceresini, AppGallery'den kurulan AppGallery'ninkini açar`() {
        assertEquals(Flow.PLAY_IN_APP_REVIEW, StoreReviews.flow(Store.GOOGLE_PLAY, foreground = true))
        assertEquals(Flow.APP_GALLERY_COMMENT, StoreReviews.flow(Store.APP_GALLERY, foreground = true))
    }

    @Test
    fun `elle ya da bilinmeyen kaynaktan kurulan uygulamada pencere yok`() {
        assertNull(StoreReviews.flow(null, foreground = true))
    }

    @Test
    fun `uygulama önde değilken (arka planda, ekran kapanıyor) pencere istenmez`() {
        assertNull(StoreReviews.flow(Store.GOOGLE_PLAY, foreground = false))
        assertNull(StoreReviews.flow(Store.APP_GALLERY, foreground = false))
    }

    @Test
    fun `AppGallery'nin uygulama içi yorum eylemi ve paketi sabit`() {
        assertEquals("com.huawei.appmarket.intent.action.guidecomment", StoreReviews.APP_GALLERY_COMMENT_ACTION)
        assertEquals("com.huawei.appmarket", StoreReviews.APP_GALLERY_PACKAGE)
    }
}
