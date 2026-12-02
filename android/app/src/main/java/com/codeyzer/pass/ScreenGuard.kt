package com.codeyzer.pass

import android.app.Activity
import android.os.Build
import android.view.WindowManager

/**
 * Uygulamanın ekran koruması (inceleme bulgusu H21): ekran görüntüsü, ekran kaydı ve ekran paylaşımı uygulamanın ekranını
 * boş görür (FLAG_SECURE); son uygulamalar ekranının önizlemesi Android 13 ve sonrasında her durumda kapalıdır
 * (setRecentsScreenshotEnabled). Uygulama her açılışta korumalı başlar (MainActivity, içerik çizilmeden); kullanıcı Ayarlar ›
 * Güvenlik'te ekran görüntüsüne izin verdiyse arayüz yüklenince koruma kalkar, kasa kilitliyken de (ScreenCapturePlugin;
 * ayar cihaza özeldir: src/app/settings.ts › allowScreenCapture). İzin yalnız ekran görüntüsü ve kaydı içindir. Android 12
 * ve öncesinde önizlemeyi ayrıca kapatmanın yolu yok: izin verilince önizlemede de ekran görünür. QR tarayıcı da aynı
 * izne uyar (kamerada kurulum ve eşleştirme kodları görünür). Otomatik doldurma ekranı izne bakmaz, hep korumalıdır
 * (AutofillActivity). Pencereyle ilgili her iş ana iş parçacığında.
 */
object ScreenGuard {
    /** Arayüzün son bildirdiği izin; süreç ve ana ekran her açılışta izinsiz başlar. */
    @Volatile
    var allowed = false
        private set

    /** Ana ekran açılırken, içerik çizilmeden: izin arayüz yüklenince yeniden bildirilir. */
    fun start(activity: Activity) {
        allowed = false
        follow(activity)
    }

    /** Uygulamanın bir ekranı açılırken: o anki izin ve kapalı son uygulamalar önizlemesi. */
    fun follow(activity: Activity) {
        apply(activity)
        if (Build.VERSION.SDK_INT >= 33) activity.setRecentsScreenshotEnabled(false)
    }

    /** Arayüz ayarı bildirdi (açılışta ve ayar değişince). */
    fun allow(activity: Activity, allowed: Boolean) {
        this.allowed = allowed
        apply(activity)
    }

    private fun apply(activity: Activity) {
        if (allowed) activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
}
