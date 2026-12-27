package com.codeyzer.pass.degerlendirme

import com.codeyzer.pass.guncelleme.StoreUpdates

/**
 * Mağaza değerlendirmesinin kararları (StoreReviewPlugin; arayüzde StoreReview; ANDROID_UYGULAMASI.md 14.6): sistemle konuşan
 * kısım eklentide, burada yalnız düz değerler (AGENTS.md 9). Ne zaman isteneceğine arayüz karar verir (src/app/reviewPrompt.ts);
 * hangi pencerenin açılacağını kurulum kaynağı seçer (StoreUpdates.store, yeni sürüm denetimiyle aynı kural; cihazın adı ya da
 * üreticisi değil). Elle, adb'yle ya da bilinmeyen bir kaynaktan kurulan uygulamada pencere yok: hiçbir şey açılmaz.
 * Uygulama önde değilken (arka plana geçti, ekran kapanıyor) de istenmez.
 */
object StoreReviews {
    /**
     * AppGallery'nin uygulama içi yorum penceresi: uygulamadan çıkmadan yıldız ve yorum. Sonuç bekleyen çağrıyla açılır
     * (AppGallery puanlanacak uygulamayı çağıran paketten anlar); HMS SDK'sı gerekmez. Codeyzer Screen'de Huawei PCE-W29'da
     * denendi (9 Kasım 2026); Huawei'nin herkese açık belgesi bulunamadı, kodlar üçüncü taraf sarmalayıcılardan.
     */
    const val APP_GALLERY_COMMENT_ACTION = "com.huawei.appmarket.intent.action.guidecomment"
    const val APP_GALLERY_PACKAGE = StoreUpdates.HUAWEI_APP_MARKET

    enum class Flow {
        /** Google Play'in In-App Review penceresi (com.google.android.play:review). */
        PLAY_IN_APP_REVIEW,

        /** AppGallery'nin uygulama içi yorum penceresi (APP_GALLERY_COMMENT_ACTION). */
        APP_GALLERY_COMMENT,
    }

    /**
     * Kurulum kaynağının mağazasından pencere; mağaza bilinmiyorsa ya da uygulama önde değilse (foreground: etkinlik en az
     * RESUMED) null. AppGallery'nin dönüş kodu (puanladı, yorumladı, vazgeçti) okunmaz, günlüğe de yazılmaz: uygulama
     * kullanıcının puan verip vermediğini bilmez (gizlilik politikası).
     */
    fun flow(store: StoreUpdates.Store?, foreground: Boolean): Flow? = if (!foreground) null else when (store) {
        StoreUpdates.Store.GOOGLE_PLAY -> Flow.PLAY_IN_APP_REVIEW
        StoreUpdates.Store.APP_GALLERY -> Flow.APP_GALLERY_COMMENT
        null -> null
    }
}
